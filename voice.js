'use strict';
// 음성 명령 — 버튼 대신 말로 샷 위치 기록 (Web Speech API, 휴대폰 크롬·삼성 인터넷·사파리)
//   공 있는 곳에서 「이곳이야」 · 티에서 「티샷」 · OB티로 옮겼으면 「이곳은 오비티야」 · 해저드 드롭은 「이곳은 해저드티야」
//   그 자리에서 다시 치면 「오비로 다시 치고 있어」(「해저드 다시」) · 「투 퍼트」 · 「다음 홀」 · 「취소」
//   홀 끝나면 「트리플 쓰리퍼트」「보기 투퍼트」「6타 2퍼트」(타수·퍼트 한 번에) · 해저드 앞 이동 「해저드 1벌타 추가야」
//   그린 위에서 「이곳이 그린이야」(그린 중앙 등록) · 「그린 앞 끝」「그린 뒤 끝」
// parseVoice(문장) → { act, kind?, n? } | null  — 화면과 무관한 순수 함수(tools/tests/voice.js에서 node로 검사)
(function (root) {
  const NUM = { 영: 0, 공: 0, 한: 1, 하나: 1, 원: 1, 일: 1, 두: 2, 둘: 2, 투: 2, 이: 2, 세: 3, 셋: 3, 쓰리: 3, 삼: 3, 네: 4, 넷: 4, 포: 4, 사: 4, 다섯: 5, 오: 5, 파이브: 5,
    여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
  // 스코어 이름 → 파 기준(d) / 홀인원(n=1) / 양파(par2: 파의 두 배)
  const SCORE = [[/^(홀인원|에이스)/, { n: 1 }], [/^알바트로스/, { d: -3 }], [/^(더블파|양파)/, { par2: true }], [/^(쿼드러플|쿼드루플|쿼드)(보기)?/, { d: 4 }],
    [/^(트리플|트리풀|쓰리플|트리)(보기)?/, { d: 3 }], [/^더블(보기)?/, { d: 2 }], [/^보기/, { d: 1 }], [/^이글/, { d: -2 }], [/^버디/, { d: -1 }], [/^파(?!이)/, { d: 0 }]];
  const FILLER = /^(?:최종|스코어|점수|이번홀|이홀|오늘)*/;
  const TAIL = /^(?:로|으로|에|하고|이고|고)?(?:마무리|끝|끝났어|했어|했다|했음|쳤어|이야|야|입니다|예요|이에요|요|기록|기록해|해줘)*$/;
  function parseScore(rest) {
    const r = rest.replace(FILLER, '');
    if (!r) return null;
    const m = r.match(/^(\d{1,2}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)(?:타|개)/);
    if (m) { const n = /\d/.test(m[1]) ? +m[1] : NUM[m[1]]; return n >= 1 && n <= 15 && TAIL.test(r.slice(m[0].length)) ? { n } : null; }
    for (const [re, v] of SCORE) { const x = r.match(re); if (x && TAIL.test(r.slice(x[0].length))) return { ...v }; }
    return null;
  }
  function norm(raw) {
    return String(raw || '').toLowerCase()
      .replace(/o\s*\.?\s*b\b/g, '오비').replace(/아웃\s*오브\s*바운[즈드스]?/g, '오비')
      .replace(/tee\s*shot|tee/g, '티샷').replace(/[\s.,!?~'"]/g, '');
  }
  // 호출어(기본 「어플」, ☰에서 바꿈) — 문장 맨 앞만. 인식기가 「앱」으로 적어도 인정, 부르는 말 「어플아」·뒤 야/아/요도
  const HOLE_NUM = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 };
  const DEFAULT_WAKE = '어플', WAKE_ALIAS = { 어플: ['앱'] };
  // 고를 수 있는 호출어 — 실제 낱말(인식기가 정확히 적음)이면서 골프장 잡담엔 잘 안 나오는 말
  const WAKE_CHOICES = ['어플', '부엉이', '두루미', '펭귄', '코뿔소', '다람쥐', '해바라기'];
  let wakeWord = DEFAULT_WAKE;
  const setWakeWord = w => { wakeWord = norm(w) || DEFAULT_WAKE; };
  function splitWake(raw) {
    const t = norm(raw), w = wakeWord, forms = [w];
    if (w.length > 1 && w.endsWith('이')) forms.push(w.slice(0, -1) + '아');
    (WAKE_ALIAS[w] || []).forEach(a => forms.push(a));
    for (const f of forms) if (t.startsWith(f)) { const rest = t.slice(f.length).replace(/^(?:야|아|요)/, ''); return { wake: true, rest }; }
    return { wake: false, rest: t };
  }
  function parseVoice(raw) {
    const t = splitWake(raw).rest;   // 「어플 여기야」도 「여기야」로
    if (!t) return null;
    if (/도움말|사용법|뭐라고말|명령어/.test(t)) return { act: 'help' };
    if (/취소|잘못|지워|되돌려|없던걸로/.test(t)) return { act: 'undo' };
    // 홀 번호: 「3번홀이야」「3번 홀로 이동」→ 그 홀로, 「3번홀 보기 투퍼트」→ 그 홀 스코어(이동 없이), 「5번홀 티샷」→ 이동 후 티샷
    // (한글 「이번 홀」은 「이 홀」 뜻이라 2번홀로 보지 않음 — 인식기는 보통 숫자로 적음)
    const hm = t.match(/^(?:지금|이제|여기는|여기가|여기|이곳은|이곳이|이곳|다음은)?(\d{1,2}|십[일이삼사오육륙칠팔]?|[일삼사오육륙칠팔구])번?[홀올]/);
    if (hm) {
      const hs = hm[1], hole = /\d/.test(hs) ? +hs : (hs[0] === '십' ? 10 + (HOLE_NUM[hs[1]] || 0) : HOLE_NUM[hs]);
      if (hole >= 1 && hole <= 18) {
        const after = t.slice(hm[0].length).replace(/^(?:으로|로|이야|야|이다|입니다|에서|가자|가|이동|이동해|넘어가|넘어가자|바꿔|이에요|예요|요)+/, '');
        if (!after) return { act: 'goto', hole };
        const sub = parseVoice(after);
        if (sub && !['goto', 'next', 'prev', 'help', 'undo'].includes(sub.act)) return { ...sub, hole };
        return null;
      }
    }
    const pm = t.match(/(\d|다섯|하나|한|원|두|둘|투|세|셋|쓰리|네|넷|포)(?:번|개)?퍼(?:트|터|팅)(?:로|으로)?/) || t.match(/퍼(?:트|터|팅)(\d|다섯|하나|한|원|두|둘|투|세|셋|쓰리|네|넷|포|일|이|삼|사|오)(?:번|개)?/);
    const putts = pm ? (/\d/.test(pm[1]) ? +pm[1] : NUM[pm[1]]) : null;
    // 홀 최종 스코어: 「트리플 쓰리퍼트」「보기 투퍼트」「6타 2퍼트」「파」 — 퍼트 부분을 뺀 나머지가 스코어 이름일 때
    const rest = pm ? t.replace(pm[0], '') : t, sc = parseScore(rest);
    if (sc && (putts == null || putts <= 6)) return { act: 'score', ...sc, ...(putts != null ? { putts } : {}) };
    if (pm && putts >= 0 && putts <= 6) return { act: 'putts', n: putts };
    if (/다음[홀올]|넥스트홀|다음코스로|홀이동|홀넘겨|홀넘어가|홀넘기|홀바꿔/.test(t)) return { act: 'next' };
    if (/(이전|지난|앞|전)[홀올]/.test(t)) return { act: 'prev' };
    // 그린 위치 등록: 「이곳이 그린이야」「여기가 그린 중앙」(온그린 = 공 위치는 제외) · 「그린 앞 끝」「그린 뒤 끝」
    if (/그린/.test(t) && !/온그린|그린에올|그린위에공/.test(t)) {
      const e = t.match(/그린(?:의)?(앞|뒤)(?:쪽)?(?:끝|가장자리|에지|엣지)/);
      if (e) return { act: 'green', key: e[1] === '앞' ? 'f' : 'b' };
      if (/(?:이곳|여기|요기|이자리|이쪽)(?:이|가|은|는)?(?:바로)?그린|그린(?:이야|이다|이에요|입니다|중앙|가운데|센터|등록|위치|설정|으로)|^그린$/.test(t)) return { act: 'green', key: 'c' };
    }
    const kind = /오비/.test(t) ? 'ob' : /해저드|헤저드|패널티|페널티|워터|연못|물에|빠졌/.test(t) ? 'hz' : null;
    if (kind) {
      if (/다시|재타|제자리|한번더|또쳐|또치|리플레이/.test(t)) return { act: 'rep', kind };
      // 「해저드 1벌타 추가야」 = 공 있는 곳(해저드 옆)으로 옮겨서 침 → 서 있는 곳 기록 + 1벌타
      // OB는 「1벌타」면 제자리 재타, 「2벌타」·벌타 수 없음이면 OB티(로컬룰)
      const pn = t.match(/(\d|한|일|원|두|이|투)벌타/);
      if (pn || /벌타|추가|이동|옮겨/.test(t)) {
        const n = pn ? (/\d/.test(pn[1]) ? +pn[1] : NUM[pn[1]]) : 0;
        return kind === 'ob' && n === 1 ? { act: 'rep', kind } : { act: 'move', kind };
      }
      if (/티|드롭|여기|이곳|요기|이자리|특설|에서칠|에서쳐/.test(t)) return { act: 'move', kind };
      return { act: 'askPen', kind };
    }
    if (/티샷|티샵|티삿|티박스|티잉|티에서|^티야?$|^티(?:이|입니다|예요)?$/.test(t)) return { act: 'tee' };
    if (/이곳|이거|이것|여기|요기|여깄|여깃|이쪽|이자리|공위치|볼위치|공있|거기|저기|세컨|써드|서드|샷위치|기록해|찍어/.test(t)) return { act: 'shot' };
    return null;
  }
  root.parseVoice = parseVoice;
  if (typeof module !== 'undefined' && module.exports) module.exports = { parseVoice, norm, splitWake, setWakeWord };
  if (typeof document === 'undefined' || typeof store === 'undefined') return;

  // ---------- 화면 쪽 ----------
  const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
  const btn = document.getElementById('micBtn'), fab = document.getElementById('micFab'), tip = document.getElementById('voiceTip'), cardEl = document.getElementById('voiceCard');
  let rec = null, listening = false, autoBlocked = false, relisten = false, cardState = '', cardTimer = 0;
  let loopPaused = false, loopTimer = 0, loopDelay = 400, busy = false, loopSession = false, wakeUntil = 0;
  const autoOn = () => store.voiceAuto !== false, speakOn = () => store.voiceSpeak !== false, contOn = () => store.voiceCont === true;
  const wakeOn = () => store.voiceWake !== false;   // 계속 듣기에서 호출어 먼저 (기본 켜짐)
  const wakeName = () => store.voiceWakeWord || DEFAULT_WAKE;
  setWakeWord(wakeName());

  // ---------- 계속 듣기 (☰ 메뉴, 기본 꺼짐) ----------
  // 화면이 켜져 있는 라운드 중에는 버튼 없이 계속 들음: 한 번 듣기가 끝나면 0.4초 뒤 다시 시작.
  // 앱이 말하는 중·위치 재는 중·기록 처리 중엔 쉼(앱 목소리를 명령으로 듣지 않게). 동반자 대화 오인식을 줄이려고
  // 계속 듣기에선 짧은 말(14자 이내)만 명령으로 보고, 못 알아들은 말은 조용히 넘김. 🎤를 누르면 멈춤/다시 시작
  const loopWanted = () => !!(SR && contOn() && !loopPaused && !autoBlocked && document.visibilityState === 'visible' && round() && course() && !roundIsStale());
  function scheduleLoop(ms) { clearTimeout(loopTimer); loopTimer = setTimeout(loopTick, ms == null ? loopDelay : ms); }
  function loopTick() {
    loopTimer = 0;
    if (!loopWanted() || listening) return;
    if (busy || measuring || (root.speechSynthesis && speechSynthesis.speaking) || (typeof setup !== 'undefined' && setup)) { scheduleLoop(500); return; }
    listen('loop');
  }

  function paint() {
    if (btn) {
      btn.style.display = SR ? '' : 'none';
      btn.textContent = listening ? '🎤 듣는 중… (누르면 멈춤)' : '🎤 말로 기록';
      btn.classList.toggle('listening', listening);
    }
    if (fab) {   // 지도 위 큰 버튼: 라운드 중에만. 아직 한 번도 안 썼으면 깜빡임 + 「처음 한 번 눌러」 말풍선
      const on = !!(SR && round() && course());
      fab.style.display = on ? '' : 'none';
      const cont = contOn() && !loopPaused && !autoBlocked;
      fab.classList.toggle('listening', listening && !cont);
      fab.classList.toggle('cont', cont);
      fab.classList.toggle('paused', contOn() && (loopPaused || autoBlocked));
      fab.classList.toggle('first', on && !listening && !store.voiceOk && !contOn());
      fab.querySelector('small').textContent = cont ? '계속 듣기' : contOn() ? '멈춤' : listening ? '듣는 중' : '말하기';
      if (tip) tip.style.display = on && !store.voiceOk && !listening && cardState === '' ? 'block' : 'none';
    }
  }
  // 확인 카드: 듣는 중 / 알아들음 / 기록 완료 / 못 알아들음 — 말이 제대로 들어갔는지 눈으로 확인
  function card(state, html, ms) {
    if (!cardEl) return;
    clearTimeout(cardTimer); cardState = state;
    if (!state) { cardEl.style.display = 'none'; paint(); return; }
    cardEl.className = state; cardEl.innerHTML = html; cardEl.style.display = 'block'; paint();
    if (ms) cardTimer = setTimeout(() => card(''), ms);
  }
  const GPS_ACTS = new Set(['tee', 'shot', 'move', 'green']);
  function actLabel(c) {
    const pn = c.kind === 'ob' ? 'OB' : '해저드';
    return { tee: '⛳ 티샷 위치 기록', shot: '● 공 위치(샷) 기록', move: c.kind === 'ob' ? '🚫 OB티로 옮김 (2벌타)' : '💧 해저드 — 옮겨서 침 (1벌타)',
      rep: `🔁 ${pn} — 같은 자리에서 다시 (1벌타)`, askPen: `${pn} — 어떻게 칠지 다시 물어봄`, putts: `퍼트 ${c.n}`, score: '📋 홀 스코어 입력',
      green: c.key === 'c' ? '⛳ 그린 중앙 등록' : `⛳ 그린 ${c.key === 'f' ? '앞' : '뒤'} 끝 등록`, next: '▶ 다음 홀', prev: '◀ 이전 홀', goto: `⛳ ${c.hole}번홀로 이동`, undo: '↶ 마지막 기록 취소', help: '사용법' }[c.act] || c.act;
  }
  // 음성 안내: 화면 글자(m·OB·n샷)를 읽기 좋은 말로
  function spoken(s) {
    return String(s).replace(/(\d+)\s*m\b/g, '$1미터').replace(/(\d+)\s*yd\b/g, '$1야드').replace(/OB/g, '오비')
      .replace(/(\d+)샷/g, '$1번째 샷').replace(/±/g, '오차 ').replace(/[·→]/g, ', ').replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, '');
  }
  function say(text, then) {
    if (!text || !speakOn() || !root.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') { if (then) then(); return; }
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(spoken(text)); u.lang = 'ko-KR'; u.rate = 1.05;
      if (then) { u.onend = then; u.onerror = then; }
      speechSynthesis.speak(u);
    } catch (e) { if (then) then(); }
  }

  // 홀을 끝냈는데(퍼트 입력·타수 직접 입력) 홀을 안 넘긴 채 다음 홀 샷을 말하면 → 다음 홀로 넘기고 기록
  function moveOnIfDone(forTee) {
    const r = holeRec(); if (!r || holeIdx() >= 17) return '';
    const done = r.putts > 0 || (r.manual && r.strokes > 0) || (forTee && (r.shots.length > 1 || r.strokes > 0));
    if (!done) return '';
    goHole(1);
    return `${holeIdx() + 1}번홀로 넘어감. `;
  }
  const SCORE_NAME = d => d <= -3 ? '알바트로스' : d === -2 ? '이글' : d === -1 ? '버디' : d === 0 ? '파' : d === 1 ? '보기' : d === 2 ? '더블보기' : d === 3 ? '트리플보기' : `${d}오버`;
  // 홀 최종 스코어(타수·퍼트) 직접 입력 — 샷 기록보다 우선(manual)
  function setScore(cmd) {
    const idx = cmd.hole != null ? cmd.hole - 1 : holeIdx(), r = round().holes[idx], par = course().holes[idx].par;
    const n = cmd.n != null ? cmd.n : cmd.par2 ? par * 2 : par + cmd.d;
    if (n < 1) return null;
    r.strokes = n; r.manual = true;
    if (cmd.putts != null) r.putts = Math.min(cmd.putts, n);
    save(); render();
    const d = n - par, nm = n === 1 ? '홀인원' : SCORE_NAME(d);
    const msg = `${idx + 1}번홀 ${nm}. ${n}타` + (cmd.putts != null ? ` ${r.putts}퍼트` : '') + ' 기록';
    toast(`🎤 ${idx + 1}번홀 ${nm} · ${n}타${cmd.putts != null ? ` · ${r.putts}퍼트` : ''} 기록 — 다음 홀 티에서 「티샷」하면 자동으로 넘어갑니다`, 4000);
    return msg;
  }
  // 그린 위에 서서 「이곳이 그린이야」 → 지금 위치(1~2초 측정)를 이 홀 그린 중앙으로. 다른 홀 그린 같으면 확인
  async function setGreenHere(key) {
    const h = holeDef();
    if (key !== 'c' && !(h.green && h.green.c)) { toast('먼저 그린 한가운데서 「이곳이 그린이야」라고 말하세요', 3500); return '먼저 그린 한가운데서 이곳이 그린이야 라고 말해 주세요'; }
    if (!me) { toast('GPS 신호 대기 중'); return null; }
    const s = await stablePosition(); if (!s) return null;
    if (!greenPointOk(key, s.p)) { toast('그린 등록 안 함 — 홀 번호를 확인하세요', 3000); return '그린 등록을 취소했습니다'; }
    const old = h.green && h.green.c;
    if (key === 'c') {
      h.green = { ...(h.green || {}), c: s.p };
      ['f', 'b'].forEach(k => { if (h.green[k] && haversine(h.green[k], s.p) > 45) delete h.green[k]; });   // 중앙이 크게 바뀌면 앞·뒤는 다시
    } else h.green[key] = s.p;
    if (typeof setup !== 'undefined' && setup) { setup = null; showBanner(); }
    save(); render(); drawLayers();
    const nm = key === 'c' ? '그린 중앙' : key === 'f' ? '그린 앞 끝' : '그린 뒤 끝';
    toast(`⛳ ${holeIdx() + 1}번홀 ${nm} ${old && key === 'c' ? '다시 ' : ''}등록 (±${Math.round(s.acc)}m) — 다음 라운드부터 핀까지 거리가 나옵니다`, 4000);
    return `${holeIdx() + 1}번홀 ${nm} 등록`;
  }
  function undoLast() {
    const r = holeRec(); if (!r || !r.shots.length) return '취소할 샷 기록이 없습니다';
    const last = r.shots[r.shots.length - 1];
    let msg;
    if (repCount(last)) { const k = last.rep.pop(); if (!last.rep.length) delete last.rep; msg = `${PEN_NAME[k]} 재타 기록 취소`; }
    else { r.shots.pop(); msg = last.pen ? `${last.pen.label} 기록 취소` : r.shots.length ? '마지막 샷 위치 취소' : '티샷 위치 취소'; }
    autoStrokes(r); save(); render(); toast('↶ ' + msg, 2500);
    return msg;
  }
  async function run(cmd) {
    if (cmd.act === 'help') { helpSheet(); return; }
    if (!round() || !course()) { toast('먼저 라운드를 시작하세요 — 골프장을 고르면 말로 기록할 수 있습니다', 3000); return { fail: '먼저 라운드를 시작하세요' }; }
    if (sheet.classList.contains('show')) closeSheet();
    let pre = '', msg = null;
    const r0 = () => holeRec();
    // 홀 번호를 말했으면: 스코어·퍼트는 그 홀에 바로(화면 이동 없이), 나머지는 그 홀로 옮긴 뒤 실행 — 자동 다음 홀 넘김은 안 함
    const explicit = cmd.hole != null, mv = f => explicit ? '' : moveOnIfDone(f);
    if (explicit && !['score', 'putts', 'goto'].includes(cmd.act) && cmd.hole - 1 !== holeIdx()) { goHole(cmd.hole - 1 - holeIdx()); pre = `${cmd.hole}번홀. `; }
    if (cmd.act === 'tee') { pre = mv(true); msg = await recordTee(true); }
    else if (cmd.act === 'shot') { pre = mv(false); msg = await recordShot(true); }
    else if (cmd.act === 'rep') {
      pre = mv(false);
      if (!r0().shots.length && !(await recordTee(true))) return null;   // 티샷 OB 후 티에서 다시 → 지금 선 곳이 티
      msg = penReplay(cmd.kind);
    } else if (cmd.act === 'move') {
      pre = mv(false);
      let added = false;
      if (!r0().shots.length) {
        const t = teeForShot(true);
        if (!t) { toast('티 위치를 모릅니다 — 티에서 「티샷」이라고 말한 뒤 기록하세요', 4000); return { fail: '티 위치를 모릅니다. 티에서 티샷이라고 말해 주세요' }; }
        r0().shots = [t]; added = true;
      }
      msg = await penMove(cmd.kind);
      if (!msg && added) r0().shots = [];
    } else if (cmd.act === 'askPen') {
      penSheet(cmd.kind);
      const nm = cmd.kind === 'ob' ? '오비' : '해저드';
      card('ok', `<span class="vbig">✅ 확인했습니다 — ${cmd.kind === 'ob' ? 'OB' : '해저드'}</span>어떻게 칠지 말해 주세요: 「이곳은 ${nm}티야」 또는 「${nm}로 다시 치고 있어」`, 9000);
      say(`${nm}티에서 치면 이곳은 ${nm}티야, 같은 자리에서 다시 치면 ${nm}로 다시 치고 있어, 라고 말해 주세요`, () => { if (listening) relisten = true; else listen(true); });   // 지금 듣기가 끝난 뒤 다시 듣기
      return;
    } else if (cmd.act === 'undo') msg = undoLast();
    else if (cmd.act === 'score') msg = setScore(cmd);
    else if (cmd.act === 'green') msg = await setGreenHere(cmd.key);
    else if (cmd.act === 'goto') { if (cmd.hole - 1 !== holeIdx()) goHole(cmd.hole - 1 - holeIdx()); msg = `${holeIdx() + 1}번홀 파 ${holeDef().par}`; }
    else if (cmd.act === 'next' || cmd.act === 'prev') { goHole(cmd.act === 'next' ? 1 : -1); msg = `${holeIdx() + 1}번홀 파 ${holeDef().par}`; }
    else if (cmd.act === 'putts') {
      const pi = explicit ? cmd.hole - 1 : holeIdx(), r = round().holes[pi], ppar = course().holes[pi].par; r.putts = cmd.n;
      if (r.strokes && r.strokes < r.putts) r.strokes = r.putts;
      autoStrokes(r); save(); render();
      const d = r.strokes ? r.strokes - ppar : null;
      msg = `${explicit ? `${pi + 1}번홀 ` : ''}퍼트 ${cmd.n}` + (r.strokes ? `. ${pi + 1}번홀 ${r.strokes}타, ${d === 0 ? '파' : d < 0 ? `${-d}언더` : `${d}오버`}` : '');
      toast(`🎤 ${msg.replace(/\. /g, ' · ')}`, 3000);
    }
    if (cmd.act === 'shot' && !msg && !r0().shots.length && !holeDef().tee) return { fail: '티 위치를 모릅니다. 티에서 티샷이라고 말해 주세요' };
    return msg ? pre + msg : null;
  }
  // 알아들으면 바로 진동 + 「확인했습니다」(카드·소리) → 위치 측정이 끝나면 결과(기록 완료). 못 알아들으면 들린 말을 보여 주고 다시 요청
  function handle(alts, loop) {
    if (!store.voiceOk) { store.voiceOk = 1; save(); }
    // 계속 듣기 + 호출어: 「어플 …」로 시작하거나, 「어플」만 말한 뒤 7초 안의 말만 명령으로
    if (loop && wakeOn()) {
      const armed = Date.now() < wakeUntil;
      if (!armed) {
        const w = alts.map(splitWake).find(x => x.wake);
        if (!w) return;   // 호출어 없는 말(동반자 대화)은 무시
        if (!w.rest) {    // 「어플」만 → 대답하고 7초 동안 다음 말 기다림
          wakeUntil = Date.now() + 7000;
          if (navigator.vibrate) navigator.vibrate(40);
          card('ok', '<span class="vbig">🙋 네! 말씀하세요</span><small>「여기야」 「오비티야」 「트리플 쓰리퍼트」…</small>', 7000);
          say('네');
          return;
        }
        alts = alts.filter(a => splitWake(a).wake);
      }
      wakeUntil = 0;
    }
    for (const a of alts) {
      if (loop && splitWake(a).rest.length > 14) continue;   // 계속 듣기: 긴 말(대화)은 명령으로 보지 않음
      const c = parseVoice(a); if (!c) continue;
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
      const gps = GPS_ACTS.has(c.act);
      if (c.act !== 'help' && c.act !== 'askPen') {
        card('ok', `<span class="vbig">✅ 확인했습니다</span><span class="heard">「${esc(a)}」</span> → ${actLabel(c)}${gps ? '<br><small>📡 위치 재는 중 — 1~2초만 움직이지 마세요</small>' : ''}`, 0);
        if (gps) say('확인했습니다. 위치 재는 중');
      }
      busy = true;
      run(c).finally(() => { busy = false; }).then(res => {
        if (res === undefined) { if (cardState === 'ok' && c.act === 'help') card(''); return; }
        if (res && typeof res === 'object') { card('fail', `<span class="vbig">⚠️ 기록 안 함</span>${esc(res.fail)}`, 7000); say(res.fail); return; }
        if (!res) { card('fail', '<span class="vbig">⚠️ 기록하지 못했습니다</span>화면 위 안내를 확인하세요 (GPS 신호·취소)', 7000); say('기록하지 못했습니다'); return; }
        card('ok', `<span class="vbig">✅ 기록 완료</span>${esc(res.replace(/\. /g, ' · '))}`, 6000);
        say((gps ? '기록 완료. ' : '확인했습니다. ') + res);
      }).catch(e => { card(''); reportError(e); });
      return;
    }
    if (loop && !(wakeOn() && alts.some(a => splitWake(a).wake))) return;   // 계속 듣기 중 못 알아들은 말(동반자 대화 등)은 조용히 넘김 — 호출어를 불렀는데 못 알아들은 경우만 다시 요청
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    card('fail', `<span class="vbig">❓ 알아듣지 못했어요</span>들린 말: <span class="heard">「${esc(alts[0] || '')}」</span><br><small>「이곳이야」 「오비티야」 「트리플 쓰리퍼트」처럼 다시 말해 주세요 (🎤 다시 누르기)</small>`, 8000);
    say('알아듣지 못했어요. 다시 말해 주세요');
  }
  // mode: false = 🎤 누름, true = 화면 켤 때 자동 한 번, 'loop' = 계속 듣기
  function listen(mode) {
    const auto = !!mode, loop = mode === 'loop';
    if (!SR) { if (!auto) helpSheet(); return; }
    if (listening) {
      if (!loop && contOn() && loopSession) {   // 계속 듣기 중 🎤 누름 = 멈춤
        loopPaused = true; clearTimeout(loopTimer); loopTimer = 0;
        card('ok', '<span class="vbig">⏸ 계속 듣기 멈춤</span><small>🎤를 다시 누르면 다시 듣습니다</small>', 5000);
      }
      try { rec.abort(); } catch (e) { /* 이미 끝남 */ }
      return;
    }
    if (measuring) return;
    if (!loop && contOn()) { loopPaused = false; autoBlocked = false; }   // 멈춘 계속 듣기는 🎤 누르면 다시
    if (!loop && root.speechSynthesis && speechSynthesis.speaking) speechSynthesis.cancel();
    rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = false; rec.maxAlternatives = 5; rec.continuous = false;
    loopSession = loop || contOn();
    rec.onresult = e => { const res = e.results[0]; handle(Array.from({ length: res.length }, (x, i) => res[i].transcript), loop); };
    rec.onerror = e => {
      if (loop) {   // 계속 듣기: 말 없음은 그냥 다시, 인터넷 끊김은 5초 뒤, 권한 거부면 멈춤
        if (e.error === 'network') { loopDelay = 5000; if (!cardState) card('fail', '<span class="vbig">📶 인터넷 연결 필요</span>계속 듣기는 데이터가 연결되면 이어집니다', 5000); }
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { autoBlocked = true; card('fail', '<span class="vbig">🎤 계속 듣기 멈춤</span>마이크가 막혔습니다 — 🎤를 한 번 눌러 주세요', 7000); }
        return;
      }
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        if (auto) autoBlocked = true;
        else toast('🎤 마이크 권한이 꺼져 있습니다 — 주소창 왼쪽 자물쇠(또는 휴대폰 설정 → 앱 → 브라우저 → 권한)에서 마이크 허용', 6000);
      } else if (e.error === 'network') toast('🎤 음성 인식은 인터넷(데이터) 연결이 필요합니다', 4000);
      else if (e.error === 'no-speech' && !auto) card('fail', '<span class="vbig">🔇 말소리가 안 들렸어요</span>🎤를 누르고 바로 말하세요', 5000);
      if (e.error === 'network') card('fail', '<span class="vbig">📶 인터넷 연결 필요</span>음성 인식은 데이터 연결이 있어야 합니다', 6000);
      if ((e.error === 'not-allowed' || e.error === 'service-not-allowed') && !auto) card('fail', '<span class="vbig">🎤 마이크 허용 필요</span>주소창 자물쇠 → 권한 → 마이크 허용', 7000);
    };
    rec.onend = () => {
      listening = false; if (cardState === 'listen') card(''); paint();
      if (relisten) { relisten = false; setTimeout(() => listen(contOn() ? 'loop' : true), 300); }
      else if (loopWanted()) { scheduleLoop(loopDelay); loopDelay = 400; }
    };
    try {
      rec.start(); listening = true; paint();
      if (loop) return;   // 계속 듣기는 매번 진동·카드 없이 (🎤 버튼이 초록으로 깜빡임)
      if (navigator.vibrate) navigator.vibrate(auto ? [15, 60, 15] : 15);
      card('listen', `<span class="vbig">🎤 듣는 중… 지금 말하세요</span><small>「이곳이야」 「오비티야」 「해저드 1벌타 추가야」 「트리플 쓰리퍼트」${auto ? ' · 화면 켤 때 자동 (☰에서 끄기)' : ''}</small>`, 0);
    } catch (e) { listening = false; paint(); if (auto) autoBlocked = true; }
  }
  // 화면을 다시 켰을 때(진행 중 라운드): 한 번 써서 마이크 권한을 받은 뒤부터 바로 듣기
  function onResume() {
    if (SR && contOn() && store.voiceOk) { loopPaused = false; autoBlocked = false; if (!listening) scheduleLoop(700); return; }
    if (!SR || autoBlocked || !autoOn() || !store.voiceOk || listening) return;
    setTimeout(() => {
      if (document.visibilityState !== 'visible' || !round() || roundIsStale() || sheet.classList.contains('show') || setup) return;
      listen(true);
    }, 700);
  }
  function helpSheet() {
    const ex = (say, what) => `<tr><td style="padding:3px 6px 3px 0;white-space:nowrap"><b>「${say}」</b></td><td class="muted">${what}</td></tr>`;
    openSheet(`<h3>🎤 말로 기록</h3>
      ${SR ? '' : '<p style="color:#ffb3a8">이 브라우저는 음성 인식을 지원하지 않습니다. 휴대폰 <b>크롬</b>(안드로이드) 또는 <b>사파리</b>(아이폰)로 여세요. 카카오톡 안 브라우저는 안 됩니다.</p>'}
      <p class="muted" style="margin:0 0 6px">🎤 버튼을 누르고 말하면 버튼과 똑같이 기록합니다. 위치는 말한 순간 서 있는 곳(GPS)입니다.</p>
      <table style="font-size:14px;border-collapse:collapse">
        ${ex('티샷', '티에서 — 티 위치 기록 (홀을 끝냈으면 다음 홀로 넘어감)')}
        ${ex('이곳이야', '공 있는 곳에서 — 샷 위치 기록 (세컨·써드 모두 같은 말)')}
        ${ex('이곳은 오비티야', 'OB티(특설티)로 옮겨 칠 때 — 2벌타, 서 있는 곳 기록')}
        ${ex('이곳은 해저드티야', '해저드 드롭·해저드티 — 1벌타, 서 있는 곳 기록')}
        ${ex('오비로 다시 치고 있어', '그 자리에서 다시 칠 때 — 1벌타, 위치 그대로 (해저드면 「해저드 다시」)')}
        ${ex('해저드 1벌타 추가야', '공 있는 곳(해저드 옆)으로 옮겨서 칠 때 — 1벌타, 서 있는 곳 기록')}
        ${ex('트리플 쓰리퍼트', '홀 끝 — 타수·퍼트 한 번에 (보기 투퍼트·파·버디·더블·양파·6타 2퍼트)')}
        ${ex('투 퍼트', '퍼트 수만 입력 (원·투·쓰리 퍼트, 2퍼트)')}
        ${ex('이곳이 그린이야', '그린 한가운데 서서 — 이 홀 그린 위치 등록 (「그린 앞 끝」「그린 뒤 끝」도)')}
        ${ex('3번홀이야', '그 홀로 이동 (「다음 홀」「이전 홀」「홀 이동이야」 = 다음 홀)')}
        ${ex('3번홀 보기 투퍼트', '지난 홀 스코어를 나중에 — 화면 이동 없이 그 홀에 입력')}
        ${ex('취소', '마지막 기록 지우기')}
      </table>
      <p class="muted" style="margin:8px 0 0">· 티샷 위치를 깜빡해도 「이곳이야」라고 하면 등록된 티 또는 최근 GPS 이동 기록(티에서 30초 넘게 머문 곳)으로 티를 추정합니다.<br>
      · 한 번 🎤를 써서 마이크를 허용하면, 라운드 중 <b>화면을 다시 켤 때 바로 듣기</b>가 시작됩니다(진동 2번). 바로 말하면 됩니다. ☰ 메뉴에서 끌 수 있습니다.<br>
      · 기록 결과(거리·남은 거리·다음 몇 타째)를 소리로 알려 줍니다. 화면이 꺼진 상태에서는 휴대폰이 마이크를 막아 들을 수 없습니다.<br>
      · <b>계속 듣기</b>(☰ 메뉴)를 켜면 화면이 켜져 있는 동안 버튼 없이 계속 듣습니다(🎤 버튼 초록). 동반자 잡담과 헷갈리지 않게 <b>호출어 「${esc(wakeName())}」를 먼저</b> — 「${esc(wakeName())}, 여기야」처럼 한 번에, 또는 「${esc(wakeName())}」 → (네!) → 「여기야」. 호출어 없는 말은 무시합니다(☰에서 호출어 바꾸기·끄기). 배터리·데이터를 더 씁니다. 🎤를 누르면 멈춤/다시.<br>
      · 🎤 버튼을 누르고 말할 때는 호출어가 필요 없습니다(붙여도 됩니다).<br>
      · 음성 인식은 인터넷(데이터) 연결이 필요합니다.</p>
      <div class="list"><button data-act="voiceTry" class="primary">🎤 지금 말해 보기</button><button data-act="close">닫기</button></div>`);
  }
  function menuHtml() {
    return `<button data-act="voiceHelp">🎤 말로 기록 — 사용법 ${SR ? '' : '<span class="muted">(이 브라우저 미지원)</span>'}</button>
      ${SR ? `<button data-act="voiceCont">🎙️ 계속 듣기 (버튼 없이): <b>${contOn() ? '켜짐' : '꺼짐'}</b> <span class="muted">· 화면 켜진 동안 · 배터리↑ · 동반자 말 오인식 주의</span></button>
      ${contOn() ? `<button data-act="voiceWake">🙋 호출어 「${esc(wakeName())}」 먼저 말하기: <b>${wakeOn() ? '켜짐' : '꺼짐'}</b> <span class="muted">· 계속 듣기에서 잡담 무시</span></button>
      <button data-act="voiceWakeSheet">✏️ 호출어 고르기 <span class="muted">· 지금 「${esc(wakeName())}」</span></button>` : ''}
      <button data-act="voiceAuto">🎤 화면 켜면 바로 듣기: <b>${autoOn() ? '켜짐' : '꺼짐'}</b> <span class="muted">· 라운드 중</span></button>
      <button data-act="voiceSpeak">🔊 기록 결과 소리로 알림: <b>${speakOn() ? '켜짐' : '꺼짐'}</b></button>` : ''}`;
  }
  function wakeSheet() {
    const cur = wakeName();
    openSheet(`<h3>🙋 호출어 고르기</h3>
      <p class="muted" style="margin:0 0 6px">계속 듣기에서 명령 앞에 먼저 부르는 말입니다. 「<b>${esc(cur)}</b>, 여기야」처럼 한 번에, 또는 「${esc(cur)}」 → (네!) → 「여기야」. 동반자 잡담에 잘 안 나오는 말일수록 좋습니다.</p>
      <div class="list">${WAKE_CHOICES.map(w => `<button data-act="voiceWakePick" data-id="${w}" class="${w === cur ? 'primary' : ''}">${w === cur ? '✅ ' : ''}「${w}」${w === DEFAULT_WAKE ? ' <span class="muted">(기본 · 「앱」으로 들려도 인정)</span>' : ''}</button>`).join('')}
        <button data-act="voiceWakeWord">✏️ 직접 입력 ${WAKE_CHOICES.includes(cur) ? '' : `<span class="muted">· 지금 「${esc(cur)}」</span>`}</button>
        <button data-act="menu">← 메뉴</button></div>`);
  }
  function pickWake(w) {
    store.voiceWakeWord = w === DEFAULT_WAKE ? undefined : w; setWakeWord(w); save();
    toast(`🙋 호출어 「${w}」 — 「${w}, 여기야」처럼 말하세요`, 3500);
  }
  function onAct(a, id) {
    if (a === 'voiceHelp') helpSheet();
    else if (a === 'voiceWakeSheet') wakeSheet();
    else if (a === 'voiceWakePick') { pickWake(id); wakeSheet(); }
    else if (a === 'voiceTry') { closeSheet(); listen(false); }
    else if (a === 'voiceAuto') { store.voiceAuto = !autoOn(); save(); openMenu(); }
    else if (a === 'voiceSpeak') { store.voiceSpeak = !speakOn(); save(); openMenu(); }
    else if (a === 'voiceWake') { store.voiceWake = !wakeOn(); save(); openMenu(); toast(wakeOn() ? `🙋 호출어 켜짐 — 「${wakeName()}, 여기야」처럼 말하세요` : '호출어 꺼짐 — 짧은 명령은 바로 기록 (잡담 오인식 주의)', 3500); }
    else if (a === 'voiceWakeWord') {
      const v = prompt(`호출어를 입력하세요 (한글 2~5자, 평소 잘 안 쓰는 말 — 예: 어플·부엉이·코끼리·펭귄)\n지금: ${wakeName()}`, wakeName());
      if (v == null) return true;
      const w = norm(v);
      if (!/^[가-힣]{2,5}$/.test(w) && w !== '앱') toast('한글 2~5자로 입력하세요 (띄어쓰기 없이)', 3000);
      else if (parseVoice(w) || /^골프/.test(w)) toast(`「${w}」는 명령어·골프 용어와 겹쳐 쓸 수 없습니다`, 3500);
      else pickWake(w);
      wakeSheet();
    }
    else if (a === 'voiceCont') {
      store.voiceCont = !contOn(); loopPaused = false; autoBlocked = false; save(); openMenu();
      if (contOn()) {
        toast((round() ? '🎙️ 계속 듣기 켜짐' : '🎙️ 계속 듣기 켜짐 — 라운드를 시작하면 듣기 시작') + (wakeOn() ? ` · 「${wakeName()}, 여기야」처럼 호출어 먼저 (🎤 누르면 멈춤)` : ' · 🎤 누르면 멈춤'), 5000);
        if (loopWanted() && !listening) { scheduleLoop(300); }
      } else { clearTimeout(loopTimer); loopTimer = 0; if (listening && loopSession) try { rec.abort(); } catch (e) { /* 무시 */ } toast('계속 듣기 꺼짐 — 🎤를 눌러 말하세요', 2500); }
      paint();
    }
    else return false;
    return true;
  }
  if (btn) btn.addEventListener('click', () => listen(false));
  if (fab) fab.addEventListener('click', () => listen(false));
  // 화면이 바뀔 때마다(라운드 시작·끝) 지도 위 🎤 버튼 표시도 갱신
  const baseRender = root.render;
  if (typeof baseRender === 'function') root.render = function () {
    const r = baseRender.apply(this, arguments);
    try { paint(); if (loopWanted() && !listening && !loopTimer) scheduleLoop(800); } catch (e) { /* 무시 */ }
    return r;
  };
  document.addEventListener('visibilitychange', () => {   // 화면 꺼지면 계속 듣기 쉼 (켜지면 onResume이 다시 시작)
    if (document.visibilityState === 'hidden') { clearTimeout(loopTimer); loopTimer = 0; if (listening) try { rec.abort(); } catch (e) { /* 무시 */ } }
  });
  paint();
  root.GolfVoice = { listen, onResume, menuHtml, onAct, run, say, spoken, isListening: () => listening, isLooping: () => loopWanted() };
})(typeof window !== 'undefined' ? window : globalThis);
