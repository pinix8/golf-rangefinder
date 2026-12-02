'use strict';
// 고저차(오르막·내리막) — 골프장 높이 지도(elev/*.png, 국토지리정보원 1:5,000 수치지형도 등고선·표고점으로 만든 약 5m 격자)
//   elev/index.json: [{ id, name, file, n, s, w, e, width, height }] — 위경도 사각형 안을 width×height 칸으로 나눔(위쪽이 북)
//   PNG 한 칸: 높이 = R*256 + G + B/256 - 32768 (m), (0,0,0) = 자료 없음
//   GolfElev.at([lat, lng]) → 높이(m) 또는 null(자료 없는 곳·아직 안 읽음). 처음 필요할 때 그 골프장 파일만 읽고, 다 읽으면 화면 다시 그림
//   만드는 법: tools/research/elev-grid.py (2026-11-30 뉴서울CC부터)
(function (root) {
  let list = null, listing = null, listFailAt = 0, loadedN = 0;
  // 높이 지도(목록·PNG)를 다 받으면 화면 다시 그리기 — onGolfElev가 있으면 그쪽(지난 라운드 다시보기·스코어카드도 다시 그림, v60)
  function notify() { loadedN++; if (typeof root.onGolfElev === 'function') root.onGolfElev(); else if (typeof root.render === 'function') root.render(); }
  const grids = {};   // id → { meta, data: Float32Array | null, loading, failAt }
  const RETRY_MS = 15000;   // 골프장 통신이 약해 받기에 실패하면 15초 뒤 다시 시도 (v58 — 예전엔 한 번 실패하면 앱을 다시 켤 때까지 고저차가 꺼짐)
  function loadList() {
    if (list || listing || typeof fetch !== 'function' || Date.now() - listFailAt < RETRY_MS) return;
    listing = fetch('elev/index.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(j => { list = Array.isArray(j) ? j : []; listing = null; notify(); })
      .catch(() => { listing = null; listFailAt = Date.now(); });
  }
  function decode(meta, rgba) {   // RGBA 바이트 → 높이 배열 (자료 없음 = NaN)
    const n = meta.width * meta.height, out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
      out[i] = r || g || b ? r * 256 + g + b / 256 - 32768 : NaN;
    }
    return out;
  }
  function loadGrid(meta) {
    const g = grids[meta.id] || (grids[meta.id] = { meta, data: null, loading: false });
    if (g.data || g.loading || typeof Image === 'undefined' || Date.now() - (g.failAt || 0) < RETRY_MS) return g;
    g.loading = true;
    const img = new Image();
    img.onload = () => {
      try {
        const cv = document.createElement('canvas'); cv.width = meta.width; cv.height = meta.height;
        const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
        g.data = decode(meta, ctx.getImageData(0, 0, meta.width, meta.height).data);
        notify();
      } catch (e) { /* 캔버스를 못 쓰는 환경 — 고저차 없이 */ }
      g.loading = false;
    };
    img.onerror = () => { g.loading = false; g.failAt = Date.now(); };
    img.src = 'elev/' + meta.file;
    return g;
  }
  const inBox = (m, p) => p && p[0] <= m.n && p[0] >= m.s && p[1] >= m.w && p[1] <= m.e;
  // 붙어 있는 골프장(춘천 로드힐스·카스카디아 등)은 지도 범위가 조금 겹침 — 모두 같은 국토지리정보원 지형도로 만들어
  // 겹친 곳 높이는 같으므로, 점이 든 지도 중 자료가 있는 첫 지도를 씀
  function at(p) {
    if (!p) return null;
    loadList(); if (!list) return null;
    for (const meta of list) {
      if (!inBox(meta, p)) continue;
      const z = atIn(meta, p);
      if (z != null) return z;
    }
    return null;
  }
  function atIn(meta, p) {
    const g = loadGrid(meta); if (!g.data) return null;
    const x = (p[1] - meta.w) / (meta.e - meta.w) * (meta.width - 1), y = (meta.n - p[0]) / (meta.n - meta.s) * (meta.height - 1);
    const x0 = Math.min(Math.floor(x), meta.width - 2), y0 = Math.min(Math.floor(y), meta.height - 2), fx = x - x0, fy = y - y0;
    const v = (a, b) => g.data[b * meta.width + a];
    const z = v(x0, y0) * (1 - fx) * (1 - fy) + v(x0 + 1, y0) * fx * (1 - fy) + v(x0, y0 + 1) * (1 - fx) * fy + v(x0 + 1, y0 + 1) * fx * fy;
    return Number.isFinite(z) ? z : null;
  }
  // a에서 b를 볼 때 높이 차(+ 오르막 / − 내리막, m) — 둘 다 자료가 있을 때만
  function diff(a, b) { const za = at(a), zb = at(b); return za == null || zb == null ? null : zb - za; }
  // 점이 높이 지도 범위 안인지: true/false, 목록을 아직 못 받았으면 null
  function covers(p) { if (!p) return null; loadList(); if (!list) return null; return list.some(m => inBox(m, p)); }
  root.GolfElev = { at, diff, decode, covers, ready: () => loadedN, _grid: id => grids[id] && grids[id].data, _set(meta, data) { list = list || []; if (!list.some(m => m.id === meta.id)) list.push(meta); grids[meta.id] = { meta, data, loading: false }; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GolfElev;
})(typeof window !== 'undefined' ? window : globalThis);
