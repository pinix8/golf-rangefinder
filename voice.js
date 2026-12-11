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
      .replace(/tee\s*shot|tee/g, '티샷')
      .replace(/(\d)\s*\.\s*(\d)/g, '$1점$2')   // 「1.5m」 소수점은 「점」으로 (퍼트 거리)
      .replace(/(\d)\s+(?=\d)/g, '$1/')           // 「18 2퍼팅」처럼 숫자끼리 붙지 않게
      .replace(/[\s.,!?~'"]/g, '');
  }
  // 호출어(기본 「앱」 — 2026-11-30 사용자 요청: 「어플 여기야」보다 짧게 「앱 여기」, ☰에서 바꿈) — 문장 맨 앞만. 뒤 야/아/요도. 예전 「어플」도 그대로 인정
  const HOLE_NUM = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 };
  // 인식기가 「어플」을 비슷한 소리로 적는 경우도 인정 (2026-11-27 현장: 계속 말했는데 기록이 안 된 홀이 있었음)
  const OLD_WAKE = ['어플', '업플', '엎플', '어풀', '업풀', '애플', '에플', '얍플'];
  const DEFAULT_WAKE = '앱', WAKE_ALIAS = { 앱: ['엡', '얩', '앺', '앱스', 'apps', 'app', '에이피피', '에이피', ...OLD_WAKE], 어플: ['앱', '엡', ...OLD_WAKE] };
  // 고를 수 있는 호출어 — 실제 낱말(인식기가 정확히 적음)이면서 골프장 잡담엔 잘 안 나오는 말
  const WAKE_CHOICES = ['앱', '어플', '부엉이', '두루미', '펭귄', '코뿔소', '다람쥐', '해바라기'];
  let wakeWord = DEFAULT_WAKE;
  const setWakeWord = w => { wakeWord = norm(w) || DEFAULT_WAKE; };
  // 「마이크」 = 🎤 버튼을 누른 것과 같음(계속 듣기 중 말로 버튼 누르기) — 고른 호출어와 상관없이 항상 인정, 「마이크 여기야」처럼 호출어로도
  const MIC_WORDS = ['마이크', '마이끄', '마잌'];
  function splitWake(raw) {
    const t = norm(raw), w = wakeWord, forms = [w];
    if (w.length > 1 && w.endsWith('이')) forms.push(w.slice(0, -1) + '아');
    (WAKE_ALIAS[w] || []).forEach(a => forms.push(a));
    for (const f of [...MIC_WORDS, ...forms]) if (t.startsWith(f)) {
      const rest = t.slice(f.length).replace(/^(?:켜줘|켜요|켜|버튼|눌러줘|눌러|시작|야|아|요)+/, '');
      // 「앱」처럼 한 글자(·영문 app) 호출어: 「앱솔루트」「앱 깔았어」 같은 잡담은 호출어로 안 봄 — 뒤가 명령이거나 「앱」만 말했을 때만
      if (rest && (f.length === 1 || /^[a-z]/.test(f)) && !parseVoice(rest, true)) continue;
      return { wake: true, rest, mic: MIC_WORDS.includes(f) };
    }
    // 기본 「어플」은 인식기가 적는 모양이 제각각(어블·아플·오플·업풀·어쁠…) → 「(어·아·오·애·에·업·엎)+(플·풀·블·쁠·프)」 두 글자면 인정.
    // 뒤에 오는 말이 실제 명령일 때만 쓰이므로(parseVoice) 잡담 오인식은 적음 — 2026-11-27 현장: 「어플 여기야」를 여러 번 말해야 했음
    if ((w === DEFAULT_WAKE || w === '어플') && /^[어아오애에얘업엎앞][플풀블쁠프픈]/.test(t)) {
      const rest = t.slice(2).replace(/^(?:야|아|요)(?=.)/, '');
      if (rest && parseVoice(rest)) return { wake: true, rest, mic: false };   // 「아프다 진짜」 같은 잡담은 호출어로 안 봄
    }
    // 「앱」 한 글자는 인식기가 「앞」「업」으로 적기도 함 → 뒤가 실제 명령일 때만 (「앞 홀」「앞핀」처럼 원래 명령·잡담은 그대로)
    if (w === DEFAULT_WAKE && /^[앞업압엽]/.test(t)) {
      const rest = t.slice(1).replace(/^(?:야|아|요)(?=.)/, '');
      const a = rest && parseVoice(rest), b = a && parseVoice(t, true);   // 떼기 전에도 다른 명령(「앞 홀」=이전 홀)이면 호출어 아님
      if (a && (!b || b.act === a.act)) return { wake: true, rest, mic: false };
    }
    return { wake: false, rest: t };
  }
  // 퍼트 거리 기록: 「1퍼팅 18m 2퍼팅 1.5m 홀인」「1퍼팅 9m 2퍼팅 1m 3퍼팅 0.5m 컨시드(오케이)」 「보기 1퍼트 6미터 2퍼트 50센치 홀인」
  //  → { act: 'puttLog', list: [{ n, m }], putts, end: 'in'|'ok'|null, score? } — 거리가 하나도 없으면 null(기존 「투 퍼트」로)
  // 몇 번째 퍼트인지 — 한글로 세는 말 모두 (사용자 요청 2026-11-30): 일·원·한·하나·첫·첫째·첫번째·처음·제일 / 이·투·두·둘·둘째·두번째 /
  // 삼·쓰리·세·셋·셋째 / 사·포·네·넷·넷째 / 오·다섯 / 육·여섯 — 뒤에 번째·번·째·차 붙어도. 「마지막 퍼팅」은 앞 번호 다음
  const PUTT_N = { 맨처음: 1, 처음: 1, 제일: 1, 첫: 1, 하나: 1, 한: 1, 원: 1, 일: 1, 둘: 2, 두: 2, 투: 2, 이: 2, 셋: 3, 세: 3, 쓰리: 3, 삼: 3,
    넷: 4, 네: 4, 포: 4, 사: 4, 다섯: 5, 파이브: 5, 오: 5, 여섯: 6, 식스: 6, 육: 6, 마지막: 0, 라스트: 0, one: 1, two: 2, three: 3, four: 4 };
  const PUTT_NW = Object.keys(PUTT_N).sort((a, b) => b.length - a.length).join('|');
  // 인식기가 「퍼팅」을 비슷한 소리로 적는 모양까지 (2026-11-29 현장: 퍼트 거리 문장을 잘 못 알아들음)
  // v61 (2026-12-11 제보: 「1퍼팅 15미터 2퍼팅 1미터 홀인」을 못 알아들음): 「1펏」「1퍼」「파팅」 줄임·비슷한 소리도
  const PUTT_W = '(?:퍼팅|퍼트|퍼터|퍼딩|퍼링|퍼틴|퍼튼|퍼틱|버팅|버트|포팅|푸팅|펏팅|펏트|파팅|파트|putting|putt|펏|퍼(?![가-힣]))';
  const UNIT = '(?:m|미터|미타|메타|메다|meter|센치|센티|센찌|cm|야드|yd)';
  // 거리를 한글 숫자로 적은 경우 → 숫자로: 「십팔 미터」「일점오 미터」「오십 센치」「열 미터」「한 미터 반」
  const SINO = { 영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
  const NATIVE = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 };
  function korDist(s) {
    return s
      .replace(new RegExp(`((?:[이삼사오육칠팔구]?백)?(?:[이삼사오육칠팔구]?십)?[일이삼사오육칠팔구]?)(?:점([영공일이삼사오육칠팔구]+))?(?=${UNIT})`, 'g'), (all, w, f) => {
        if (!w && !f) return all;
        let v = 0, cur = 0;
        for (const ch of w) { if (ch === '백') { v += (cur || 1) * 100; cur = 0; } else if (ch === '십') { v += (cur || 1) * 10; cur = 0; } else cur = SINO[ch]; }
        v += cur;
        return f ? `${v}점${[...f].map(c => SINO[c]).join('')}` : String(v);
      })
      .replace(new RegExp(`(열|스물|스무)?(한|두|세|네|다섯|여섯|일곱|여덟|아홉)?(?=${UNIT})`, 'g'), (all, t, o) =>
        (t || o) ? String((t === '열' ? 10 : t ? 20 : 0) + (o ? NATIVE[o] : 0)) : all);
  }
  function parsePuttLog(t) {
    let s = korDist(t.replace(/컨시드|컨시트|컨시든|컨시|오케이|오께이|ok|오키|오케|기브|김미/g, '@ok')
      .replace(/홀인|홀린|호린|홀잉|올인|holein|홀컵인|홀아웃|골인|들어갔어|들어갔다|들어갔음|들어갔습니다|들어갔네|들어감|넣었어|넣었다|넣었음|성공/g, '@in'));
    // n번째 퍼팅 + (은·이·에·거리·약·한·정도…) + 거리(+단위) + (반 | 50센치처럼 덧붙인 센치)
    const re = new RegExp(`(\\d|${PUTT_NW})(번째|번|째|차)?(?:의)?${PUTT_W}(?:은|는|이|가|의|에서|에|거리|때|남은|약|한|정도|대략|/)*(\\d+(?:점\\d+)?)(${UNIT})?(?:(반)|(\\d{1,2})(?:센치|센티|cm)?(?!\\d|(?:번째|번|째|차)?(?:의)?${PUTT_W}))?`, 'g');
    const list = []; let m;
    while ((m = re.exec(s))) {
      if (m[1] === '이' && m[2] === '번') continue;   // 「이번 퍼팅」= 이 퍼팅(2번째 아님)
      let n = /\d/.test(m[1]) ? +m[1] : PUTT_N[m[1]];
      if (n === 0) n = list.reduce((a, x) => Math.max(a, x.n), 0) + 1;   // 「마지막 퍼팅 1미터」
      const u = m[4] || '';
      let d = parseFloat(m[3].replace('점', '.'));
      if (/센|cm/.test(u)) d /= 100;
      else if (/야드|yd/.test(u)) d *= 0.9144;
      else if (m[5]) d += 0.5;                                   // 「1미터 반」
      else if (m[6] && u) d += +m[6] / (m[6].length === 1 ? 10 : 100);   // 「1m 50」「1미터 5」
      if (n >= 1 && n <= 6 && d > 0 && d < 80) { const i = list.findIndex(x => x.n === n); const v = { n, m: Math.round(d * 10) / 10 }; if (i >= 0) list[i] = v; else list.push(v); }
    }
    if (!list.length) return null;
    list.sort((a, b) => a.n - b.n);
    const end = /@ok/.test(s) ? 'ok' : /@in/.test(s) ? 'in' : null;
    const rest = s.replace(re, '').replace(/@ok|@in|\//g, '').replace(/^(?:최종|스코어)+/, '').replace(/(?:로|으로|하고|그리고|해서|마무리|기록|했어|야|요)+$/, '');
    const sc = rest ? parseScore(rest) : null;
    return { act: 'puttLog', list, putts: list[list.length - 1].n, end, ...(sc ? { score: sc } : {}) };
  }
  // 홀 사후 기록 (v61, 2026-12-11 사용자 요청): 「9번홀 드라이버 200미터 세컨샷 130미터 써드샷 20미터 온그린 2퍼팅」
  //  → { act: 'rebuild', dists: [200, 130, 20], on, putts?, list?, end?, score? } — 샷마다 날아간 거리. 위치는 티→그린 홀 선 위에 어림(좌우 편차 무시)
  //  샷 거리가 2개 이상, 또는 1개 + 온그린·퍼트(파3)일 때만 (「세컨샷 여기」 같은 GPS 기록과 안 겹치게). 「남은 거리」 말은 제외
  const SHOT_WORD = /(?:드라이버|드라이브|우드|유틸|하이브리드|아이언|웨지|피칭|어프로치|칩샷|티샷|세컨|써드|서드|샷|번째)(?:로|으로|는|은|이|가|를|을|에)?$/;
  const SHOT_W1 = /드라이버|드라이브|우드|유틸|하이브리드|아이언|웨지|피칭|어프로치|칩샷|티샷|세컨|써드|서드|샷/;
  const DIST_RE = /(\d+(?:점\d+)?)(m|미터|미타|메타|메다|meter|야드|yd)?/g;
  // 샷 합치기 (v61, 2026-12-11 사용자 요청): 티샷 200m를 앱이 130m·70m 두 번으로 기록함 →
  //  「티샷 130미터와 세컨샷 70미터를 합쳐서 한 타로 해줘」「세컨샷이 두 번 찍혔어 하나로」「130미터랑 70미터 합쳐」
  //  → { act: 'merge', a?, b?, dists? } — a·b: 몇 번째 샷(티샷 1·세컨 2·써드 3…), dists: 말한 거리(구간 찾기용)
  const MERGE_W = /합쳐|합치|합해|합처|하나로|한타로|한번으로|한개로|한샷으로|묶어|붙여/;
  const ORD_RE = /(티샷|티샵|티삿|드라이버|세컨|세칸|써드|서드|쓰드|포스|(\d|첫|두|세|네|다섯|여섯)번?째(?:샷|타)?)/g;
  const ORD_N = { 첫: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6 };
  function parseMerge(t) {
    if (!MERGE_W.test(t) || /퍼트|퍼팅|그린/.test(t)) return null;
    const s = korDist(t), ords = []; let m;
    ORD_RE.lastIndex = 0;
    while ((m = ORD_RE.exec(s))) {
      const w = m[1], n = m[2] ? (/\d/.test(m[2]) ? +m[2] : ORD_N[m[2]]) : /^(티|드)/.test(w) ? 1 : /^세/.test(w) ? 2 : /^(써|서|쓰)/.test(w) ? 3 : 4;
      if (n >= 1 && n <= 12 && !ords.includes(n)) ords.push(n);
    }
    const dists = [...s.matchAll(/(\d+(?:점\d+)?)(?:m|미터|미타|메타|야드|yd)/g)].map(x => Math.round(parseFloat(x[1].replace('점', '.')) * (/야드|yd/.test(x[0]) ? 0.9144 : 1)));
    const dup = /(?:두|2)(?:번|개)(?!째)|중복|두번인식|두개로/.test(s);
    if (!ords.length && dists.length < 2) return null;
    const out = { act: 'merge' };
    if (ords.length >= 2) { out.a = Math.min(...ords); out.b = Math.max(...ords); }
    else if (ords.length === 1) { out.a = ords[0]; out.b = ords[0] + 1; }
    if (dists.length >= 2) out.dists = dists.slice(0, 2);
    if (ords.length === 1 && !dup && !out.dists) out.b = ords[0] + 1;   // 「세컨샷 합쳐줘」 = 세컨과 그다음
    return out;
  }
  function parseRebuild(t, holeSaid) {   // holeSaid: 「9번홀 …」처럼 홀 번호를 먼저 말함 → 샷 1개(「9번홀 드라이버 200미터」 뒤 끊김)도 인정

    if (/남았|남은|남음|까지|빠졌|누락|빼먹/.test(t) || MERGE_W.test(t)) return null;
    const s = korDist(t);
    const pi = s.search(new RegExp(`(?:\\d)?(?:번째|번|째|차)?${PUTT_W}|온그린|그린에올|그린온|원그린|그린위|그린에`));
    const head = pi >= 0 ? s.slice(0, pi) : s, tail = pi >= 0 ? s.slice(pi) : '';
    const dists = []; let m;
    DIST_RE.lastIndex = 0;
    while ((m = DIST_RE.exec(head))) {
      const after = head.slice(m.index + m[0].length);
      if (!m[2]) {   // 단위 없는 숫자는 「드라이버 200」처럼 샷 낱말 바로 뒤만 (「7번 아이언」의 7·「2타」는 제외)
        if (/^(?:번|타|개|홀|점|퍼|시|분|등)/.test(after) || !SHOT_WORD.test(head.slice(Math.max(0, m.index - 6), m.index))) continue;
      } else if (/^(?:번|타)/.test(after)) continue;
      let d = parseFloat(m[1].replace('점', '.'));
      if (/야드|yd/.test(m[2] || '')) d *= 0.9144;
      if (d >= 1 && d <= 420) dists.push(Math.round(d));
    }
    const on = /온그린|그린에올|그린온|원그린|그린위|그린에/.test(tail);
    const pl = tail ? parsePuttLog(tail) : null;
    let putts = pl ? pl.putts : null;
    if (putts == null && tail) {
      const pm = tail.match(/(\d|다섯|하나|한|원|두|둘|투|세|셋|쓰리|네|넷|포|일|이|삼|사)(?:번|개)?퍼(?:트|터|팅)/) || tail.match(/퍼(?:트|터|팅)(\d|하나|한|원|두|둘|투|세|셋|쓰리|네|넷|포|일|이|삼|사)(?:번|개)?/);
      if (pm) putts = /\d/.test(pm[1]) ? +pm[1] : NUM[pm[1]];
    }
    if (!dists.length || (dists.length < 2 && !on && putts == null && !(holeSaid && SHOT_W1.test(head))) || (dists.length < 2 && !SHOT_WORD.test(head.replace(DIST_RE, '').replace(/(?:m|미터|야드)/g, '')) && !/샷|드라이버|우드|아이언|유틸|웨지/.test(head))) return null;
    let score = pl && pl.score;
    if (!score) { const x = s.match(/(홀인원|알바트로스|더블파|양파|쿼드러플보기|트리플보기|트리플|더블보기|더블|보기|이글|버디|파)(?:로|으로|하고)?(?:마무리|끝|했어|이야|야|기록)*$/); if (x && x.index >= Math.max(pi, 0) && pi >= 0) score = parseScore(x[0]); }
    return { act: 'rebuild', dists, on, ...(putts != null && putts >= 0 && putts <= 6 ? { putts } : {}), ...(pl ? { list: pl.list, end: pl.end } : {}), ...(score ? { score } : {}) };
  }
  function parseVoice(raw, noWake) {   // noWake: 호출어를 떼지 않고 그대로 해석
    const t = noWake ? norm(raw) : splitWake(raw).rest;   // 「앱 여기」도 「여기」로
    if (!t) return null;
    if (/도움말|사용법|뭐라고말|명령어/.test(t)) return { act: 'help' };
    if (/취소|잘못|지워|되돌려|없던걸로/.test(t)) return { act: 'undo' };
    // 홀 번호: 「3번홀이야」「3번 홀로 이동」→ 그 홀로, 「3번홀 보기 투퍼트」→ 그 홀 스코어(이동 없이), 「5번홀 티샷」→ 이동 후 티샷
    // (한글 「이번 홀」은 「이 홀」 뜻이라 2번홀로 보지 않음 — 인식기는 보통 숫자로 적음)
    // v61: 「이번 홀은 11번홀이야」「지금은 11번 홀」「현재 11번홀」 = 그 홀로 옮기고 고정 (홀이 엉뚱하게 넘어갔을 때 바로잡기)
    const hm = t.match(/^(?:이번홀은|이번홀이|이번홀|이홀은|이홀이|지금은|지금이|현재는|현재|지금|이제|여기는|여기가|여기|이곳은|이곳이|이곳|다음은)?(\d{1,2}|십[일이삼사오육륙칠팔]?|[일삼사오육륙칠팔구])번?[홀올]/);
    if (hm) {
      const hs = hm[1], hole = /\d/.test(hs) ? +hs : (hs[0] === '십' ? 10 + (HOLE_NUM[hs[1]] || 0) : HOLE_NUM[hs]);
      if (hole >= 1 && hole <= 18) {
        const after = t.slice(hm[0].length).replace(/^(?:으로|로|이야|야|이다|입니다|에서|가자|가|이동|이동해|넘어가|넘어가자|바꿔|이에요|예요|요)+/, '');
        if (!after) return { act: 'goto', hole };
        const mg = parseMerge(after); if (mg) return { ...mg, hole };
        const rb = parseRebuild(after, true); if (rb) return { ...rb, hole };
        const sub = parseVoice(after);
        if (sub && !['goto', 'next', 'prev', 'help', 'undo'].includes(sub.act)) return { ...sub, hole };
        return null;
      }
    }
    const mg = parseMerge(t); if (mg) return mg;
    const rb = parseRebuild(t); if (rb) return rb;
    // 빠진 샷: 정신없어 샷 위치를 못 누르고 지나감 → 「샷 하나 빠졌어」「세컨샷 위치 누락」「두 개 빼먹었어」 = GPS 이동 기록에서 멈췄던 곳을 찾아 넣음 (2026-11-30 사용자 요청)
    if (/빠졌|빠뜨|빼먹|빼묵|누락|놓쳤|못찍|못눌|안찍|안눌|깜빡|까먹/.test(t) && /샷|위치|기록|자리|하나|한개|두개|세개|\d개/.test(t)
      && !/물에|해저드|헤저드|오비|워터|연못|벙커|패널티|페널티/.test(t)) {   // 「샷이 물에 빠졌어」는 해저드
      const cm = (t.match(/(\d|한|하나|두|둘|세|셋)(?:개|곳|군데)/) || t.match(/(하나|둘|셋)/)), cnt = cm ? (/\d/.test(cm[1]) ? +cm[1] : NUM[cm[1]]) : 0;
      return { act: 'missed', ...(cnt >= 1 && cnt <= 5 ? { n: cnt } : {}) };
    }
    const pl = parsePuttLog(t); if (pl) return pl;
    let pm = t.match(/(\d|다섯|하나|한|원|두|둘|투|세|셋|쓰리|네|넷|포|일|이|삼|사)(?:번|개)?퍼(?:트|터|팅)(?:로|으로)?/)   // 「이퍼팅」「삼퍼트」도 (2026-11-30)
    || t.match(/퍼(?:트|터|팅)(\d|다섯|하나|한|원|두|둘|투|세|셋|쓰리|네|넷|포|일|이|삼|사|오)(?:번|개)?/);
    if (pm && /^이번퍼/.test(pm[0])) pm = null;   // 「이번 퍼팅」= 이 퍼팅 (2퍼트 아님)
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
    // 온그린: 그린 위 공 옆에서 「온그린」「온그린이야」「그린에 올렸어」 → 공 위치 기록 + 온그린 표시
    if (/온그린|그린에올|그린위에공|그린온|원그린/.test(t)) return { act: 'shot', on: true };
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
  // 📳 톡톡 두 번 = 「여기야」 (2026-11-30 동반자 제안) — 가속도(중력 뺀 세기, m/s²)에서
  // 조용함(0.4초) → 짧은 충격 → 잠깐 잦아듦 → 0.12~0.65초 뒤 두 번째 충격 → 조용함(0.35초)일 때만. 세 번째 충격이면 취소
  // 걷기(0.5초마다 계속 흔들림)·카트 진동(계속)·주머니에 넣기(긴 흔들림)는 앞뒤 조용함 조건에서 걸러짐
  function knockDetector(th) {
    const hist = []; let state = 0, firstAt = 0, secondAt = 0, lastFire = -1e9;
    const calm = (a, b, lim) => hist.every(x => x.t < a || x.t >= b || x.m < lim);
    return function feed(t, m) {
      hist.push({ t, m }); while (hist.length && t - hist[0].t > 1500) hist.shift();
      if (t - lastFire < 3000) return false;
      if (m >= th) {
        if (state === 0) { if (calm(t - 400, t - 15, th * 0.45) && hist.some(x => x.t <= t - 300)) { state = 1; firstAt = t; } }
        else if (state === 1 && t - firstAt >= 120 && t - firstAt <= 650 && hist.some(x => x.t > firstAt + 15 && x.t < t - 15 && x.m < th * 0.5)) { state = 2; secondAt = t; }
        else if (state === 2 && t - secondAt > 100) state = 0;   // 세 번째 충격 = 톡톡이 아님
        return false;
      }
      if (state === 1 && t - firstAt > 650) state = 0;
      if (state === 2 && t - secondAt >= 350) { state = 0; if (calm(secondAt + 100, t + 1, th * 0.45)) { lastFire = t; return true; } }
      return false;
    };
  }
  const KNOCK_TH = { 1: 4, 2: 7, 3: 11 };   // 민감 · 보통 · 둔감 (m/s²)
  root.parseVoice = parseVoice;
  // 홀 선(티→…→그린) 위 s미터 지점 — 끝을 넘으면 마지막 구간 방향으로 연장
  function pathPoint(P, cum, d) {
    if (d <= 0) return P[0].slice();
    let i = 1; while (i < P.length - 1 && d > cum[i]) i++;
    const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
    return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f];
  }
  // 말한 샷 거리 → 홀 선 위 위치(누적 거리). 온그린이면 마지막 샷은 그린(핀 앞 첫 퍼트 거리)에 맞추고, 앞 샷이 그보다 멀면 비율로 줄임
  function rebuildPos(dists, L, on, firstPutt) {
    const pos = []; let a = 0; dists.forEach(x => { a += x; pos.push(a); });
    if (!on) return pos.map(x => Math.min(x, L + 30));
    const target = Math.max(L - Math.min(firstPutt || 4, 25), L * 0.6), last = pos.length - 1;
    if (last > 0 && pos[last - 1] > target - 5) { const k = (target * 0.85) / pos[last - 1]; for (let i = 0; i < last; i++) pos[i] *= k; }
    pos[last] = target;
    return pos;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { parseVoice, norm, splitWake, setWakeWord, parsePuttLog, parseRebuild, rebuildPos, pathPoint, knockDetector, KNOCK_TH };
  if (typeof document === 'undefined' || typeof store === 'undefined') return;

  // ---------- 화면 쪽 ----------
  const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
  const btn = document.getElementById('micBtn'), fab = document.getElementById('micFab'), chip = document.getElementById('contChip'), tip = document.getElementById('voiceTip'), cardEl = document.getElementById('voiceCard');
  let rec = null, listening = false, autoBlocked = false, relisten = false, cardState = '', cardTimer = 0;
  let putCont = null, rbCont = null, putSayT = 0, greenRefused = null, micNext = false, loopPaused = false, loopTimer = 0, loopDelay = 400, busy = false, busyT = 0, loopSession = false, wakeUntil = 0, listenT = 0, startFails = 0, resumeBeep = false;

  // ---------- 음성 기록 일지 — 라운드 뒤 「왜 기록이 안 됐지?」를 확인 (☰ → 📒) ----------
  // { t: 시각, h: 홀, s: 들린 말, r: 결과·실패 이유 } 최근 400개
  function vlog(heard, result) {
    try {
      const L = store.voiceLog || (store.voiceLog = []);
      L.push({ t: Date.now(), h: round() ? holeIdx() + 1 : 0, s: String(heard || '').slice(0, 80), r: String(result || '').slice(0, 90) });
      if (L.length > 400) L.splice(0, L.length - 400);
      save();
    } catch (e) { /* 무시 */ }
  }
  // 짧은 알림음 — 듣기 시작(높은 띵)·실패(낮은 소리). 화면 안 봐도 「지금 듣고 있다」를 알 수 있게
  let actx = null;
  function beep(freq, sec) {
    try {
      const AC = root.AudioContext || root.webkitAudioContext; if (!AC || !speakOn()) return;
      actx = actx || new AC(); if (actx.state === 'suspended') actx.resume();
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = freq; g.gain.setValueAtTime(0.25, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + sec);
      o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + sec);
    } catch (e) { /* 무시 */ }
  }
  // 마이크가 안 켜짐 → 조용히 멈추지 말고 크게 알림 (예전: 한 번 막히면 그 뒤 화면 켤 때 자동 듣기를 아예 안 함 — 12~16번홀 기록 0의 유력 원인)
  function micDown(why) {
    vlog('', '🎤 듣기 실패 — ' + why);
    if (navigator.vibrate) navigator.vibrate([500, 200, 500]);
    beep(300, 0.5);
    card('fail', `<span class="vbig">🎤 지금 듣지 않습니다</span>${esc(why)}<br><b>🎤 버튼을 한 번 눌러 주세요</b>`, 15000);
    say('마이크가 꺼졌습니다. 마이크 버튼을 눌러 주세요');
  }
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
    if (chip) {   // 지도 위 🎤 버튼 위: 계속 듣기 켜기/끄기 (라운드 중에만)
      const on = !!(SR && round() && course());
      chip.style.display = on ? '' : 'none';
      chip.classList.toggle('on', contOn());
      chip.innerHTML = contOn() ? '🎙️ 계속 듣기<br><b>켜짐</b>' : '🎙️ 계속 듣기<br><b>꺼짐</b>';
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
    return { tee: '⛳ 티샷 위치 기록', shot: c.on ? '⛳ 온그린 — 공 위치 기록' : '● 공 위치(샷) 기록', move: c.kind === 'ob' ? '🚫 OB티로 옮김 (2벌타)' : '💧 해저드 — 옮겨서 침 (1벌타)',
      rep: `🔁 ${pn} — 같은 자리에서 다시 (1벌타)`, askPen: `${pn} — 어떻게 칠지 다시 물어봄`, putts: `퍼트 ${c.n}`, puttLog: `⛳ 퍼트 ${c.putts}개 · 거리 기록`, score: '📋 홀 스코어 입력', merge: '🔗 샷 두 개를 한 타로 합치기', rebuild: `✏️ ${c.hole || ''}${c.hole ? '번홀 ' : ''}사후 기록 — 샷 ${(c.dists || []).length}개 그리기`,
      green: c.key === 'c' ? '⛳ 그린 중앙 등록' : `⛳ 그린 ${c.key === 'f' ? '앞' : '뒤'} 끝 등록`, next: '▶ 다음 홀', prev: '◀ 이전 홀', goto: `⛳ ${c.hole}번홀로 이동`, undo: '↶ 마지막 기록 취소', missed: '🧩 빠진 샷 위치 찾아 넣기', help: '사용법' }[c.act] || c.act;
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
  const holeDone = (r, forTee) => r.putts > 0 || (r.manual && r.strokes > 0) || (forTee && (r.shots.length > 1 || r.strokes > 0));
  // 이 명령이 기록될 홀 번호(자동 다음 홀 넘김까지 미리 계산) — 알아듣자마자 「17번홀 티샷 시작」처럼 말하려고
  function targetHole(c) {
    if (c.hole != null) return c.hole;
    if (!round() || !course()) return 0;
    const r = holeRec(), i = holeIdx();
    if (['tee', 'shot', 'rep', 'move'].includes(c.act) && r && i < 17 && holeDone(r, c.act === 'tee')) return i + 2;
    return i + 1;
  }
  // 알아듣자마자 하는 대답 — 방금 친 샷 이름을 앞에: 세컨샷 자리에서 「여기야」 → 「티샷 위치 확인합니다」
  function ackText(c) {
    const n = targetHole(c); if (!n) return '확인했습니다';
    const shots = (round().holes[n - 1] || { shots: [] }).shots, nm = shotName(shotsStrokes(shots) + 1);
    // 홀 번호를 매번 앞에 — 홀이 밀려 기록되면 그 자리에서 바로 알아차리게 (사용자 요청)
    if (c.act === 'tee') return `${n}번홀 티샷 시작입니다`;
    if (c.act === 'shot') return `${n}번홀 ${nm} ${c.on ? '온그린' : '위치'} 확인합니다`;
    if (c.act === 'move') return `${n}번홀 ` + (c.kind === 'ob' ? (shots.length <= 1 ? '티샷 오비티 확인합니다' : `${nm} 오비 확인합니다`) : `${nm} 해저드 확인합니다`);
    if (c.act === 'rep') return `${n}번홀 ${nm} ${c.kind === 'ob' ? '오비' : '해저드'}, 다시 치기 확인합니다`;
    if (c.act === 'green') return `${n}번홀 그린 위치 확인합니다`;
    return '확인했습니다';
  }
  function moveOnIfDone(forTee) {
    const r = holeRec(); if (!r || holeIdx() >= 17) return '';
    if (!holeDone(r, forTee)) return '';
    goHole(1, false, '말로 — 앞 홀 끝남');
    return `${holeIdx() + 1}번홀로 넘어감. ` + (lastHoleNote ? `${lastHoleNote}. ` : '');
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
  // 퍼트 거리 기록 → 퍼트 수 + 홀 사진에 「퍼트 ① 18m → ② 1.5m 홀인」. 스코어를 같이 말하면 타수도
  function setPuttLog(cmd) {
    const idx = cmd.hole != null ? cmd.hole - 1 : holeIdx(), r = round().holes[idx], par = course().holes[idx].par;
    // 「2퍼팅 1.5m 홀인」만 따로 말함(앞 문장이 끊겨 따로 기록됨) → 이미 적힌 1퍼팅 거리는 살려서 이어 붙임
    const first = cmd.list[0].n, prev = r.puttLog && first > 1 ? r.puttLog.list.filter(x => x.n < first) : [];
    const list = prev.concat(cmd.list);
    r.puttLog = { list, end: cmd.end }; r.putts = Math.max(cmd.putts, list[list.length - 1].n);
    if (cmd.score) { const sc = cmd.score; r.strokes = sc.n != null ? sc.n : sc.par2 ? par * 2 : par + sc.d; r.manual = true; if (r.strokes < r.putts) r.strokes = r.putts; }
    else if (r.manual && r.strokes) { if (r.strokes < r.putts) r.strokes = r.putts; }
    else autoStrokes(r);
    save(); render();
    const txt = puttText(r);
    toast(`🎤 ${idx + 1}번홀 ${txt}`, 4000);
    return `${idx + 1}번홀 퍼트 ${r.putts}개 기록. ${txt.replace(/^퍼트 /, '').replace(/[①-⑥] /g, '').replace(/ → /g, ', ')}` + (r.strokes ? `. ${r.strokes}타 ${r.strokes === 1 ? '홀인원' : SCORE_NAME(r.strokes - par)}` : '');
  }
  // 홀 사후 기록 (v61): 말한 샷 거리로 그 홀 궤적을 그림 — 티(이 홀 기록·등록 티·OSM 홀 선 시작) → 그린(등록·OSM 추정 핀) 홀 선 위에 어림
  // 좌우 편차는 무시(사용자: 정확하지 않아도 됨). 샷마다 말한 거리(sd)를 글자로, 위치는 추정 표시. 그 홀 기존 샷 기록은 바꿈(「취소」로 되돌림)
  function setRebuild(cmd) {
    const idx = cmd.hole != null ? cmd.hole - 1 : holeIdx(), c = course(), r = round().holes[idx], h = c.holes[idx], par = h.par;
    const hv = (typeof holeView === 'function' && holeView(c, idx)) || h, path = typeof osmPath === 'function' ? osmPath(c, idx) : null;
    const s0 = r.shots[0] && !r.shots[0].vr ? r.shots[0] : null;
    const tee = (s0 && s0.p) || h.tee || hv.teeEst || (path && path[0]), green = (hv.green && hv.green.c) || (path && path[path.length - 1]);
    let drawn = false;
    if (tee && green) {
      const P = [tee, ...(path && path.length > 2 ? path.slice(1, -1) : []), green], cum = [0];
      for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + haversine(P[i - 1], P[i]));
      const pos = rebuildPos(cmd.dists, cum[cum.length - 1], cmd.on, cmd.list && cmd.list[0] && cmd.list[0].m), t0 = Date.now();
      r.shots = [s0 ? { ...s0 } : { p: tee.slice(), acc: 0, t: t0, est: true, vr: 1 },
        ...pos.map((x, i) => ({ p: pathPoint(P, cum, x), acc: 0, t: t0, est: true, vr: 1, sd: cmd.dists[i], ...(cmd.on && i === pos.length - 1 ? { og: true } : {}) }))];
      drawn = true;
    }
    if (cmd.list) r.puttLog = { list: cmd.list, end: cmd.end || null };
    else if (cmd.putts != null) delete r.puttLog;
    if (cmd.putts != null) r.putts = cmd.putts;
    if (cmd.score) { const sc = cmd.score; r.strokes = sc.n != null ? sc.n : sc.par2 ? par * 2 : par + sc.d; r.manual = true; }
    else if (drawn) { r.manual = false; autoStrokes(r); }
    else { r.strokes = cmd.dists.length + (r.putts || 0); r.manual = true; }
    if (r.strokes < r.putts) r.strokes = r.putts;
    save(); render();
    if (drawn && typeof showFlowCard === 'function') showFlowCard(idx);
    const d = r.strokes - par;
    const msg = `${idx + 1}번홀 사후 기록. ` + cmd.dists.map((x, i) => `${shotName(i + 1)} ${x}미터`).join(', ') + (cmd.on ? ' 온그린' : '')
      + (cmd.putts != null ? `, ${r.putts}퍼트` : '') + `. ${r.strokes}타 ${r.strokes === 1 ? '홀인원' : SCORE_NAME(d)}`
      + (drawn ? '' : '. 티와 그린 위치를 몰라 그림 없이 타수만 기록');
    toast(`🎤 ${msg.replace(/\. /g, ' · ')}${drawn ? ' — 그림은 홀 선 위 어림 (✏️ 고치기로 옮기기)' : ''}`, 6000);
    return msg;
  }
  // 샷 합치기: a번째 샷과 b번째 샷 사이에 찍힌 점(a~b-1번째 샷이 떨어진 곳)을 지워 한 타로. 거리로 말하면 맞는 연속 두 구간을 찾음
  function mergeShots(cmd) {
    const idx = cmd.hole != null ? cmd.hole - 1 : holeIdx(), r = round().holes[idx], sh = r.shots, nums = shotNums(sh);
    const nm = n => shotName(n);
    if (sh.length < 3) return { fail: `${idx + 1}번홀은 합칠 샷이 없습니다 (샷 위치가 2개 이상 있어야 합니다)` };
    const leg = i => sh[i].sd || haversine(sh[i - 1].p, sh[i].p);
    const near = (x, y) => Math.abs(x - y) <= Math.max(15, y * 0.25);
    let from = -1, to = -1;   // 지울 점 인덱스 범위 [from, to]
    if (cmd.dists) {   // 거리가 맞는 연속 두 구간 (샷 이름도 말했으면 그 자리 우선)
      const cand = [];
      for (let i = 1; i + 1 < sh.length; i++) if (near(leg(i), cmd.dists[0]) && near(leg(i + 1), cmd.dists[1])) cand.push(i);
      const pick = cand.find(i => cmd.a == null || nums[i] === cmd.a) ?? cand[0];
      if (pick != null) from = to = pick;
    }
    if (from < 0 && cmd.a != null) {
      const b = cmd.b || cmd.a + 1;
      from = nums.findIndex((n, i) => i > 0 && n === cmd.a); to = nums.findIndex((n, i) => i > 0 && n === b - 1);
      if (from < 0 || to < from || to + 1 >= sh.length) return { fail: `${idx + 1}번홀에 ${nm(cmd.a)}${b ? `과 ${nm(b)}` : ''} 기록이 없습니다` };
    }
    if (from < 0) return { fail: `${idx + 1}번홀에서 ${cmd.dists.join('미터, ')}미터 샷을 찾지 못했습니다` };
    if (sh.slice(from, to + 2).some((x, k) => (k <= to - from && (x.pen || x.rep)) || (k > 0 && x.pen)))
      return { fail: 'OB·해저드가 낀 샷은 합칠 수 없습니다. 고치기에서 직접 지워 주세요' };
    const parts = []; for (let i = from; i <= to + 1; i++) parts.push(Math.round(leg(i)));
    const keep = sh[to + 1], allSd = sh.slice(from, to + 2).every(x => x.sd);
    if (allSd) keep.sd = parts.reduce((a, x) => a + x, 0); else delete keep.sd;
    sh.splice(from, to - from + 1);
    const n0 = shotNums(sh)[from];
    if (!r.manual) autoStrokes(r);
    save(); render();
    const tot = Math.round(keep.sd || haversine(sh[from - 1].p, keep.p));
    const msg = `${idx + 1}번홀 ${parts.map(x => `${x}미터`).join('와 ')}를 합쳐 ${nm(n0)} ${tot}미터 한 타로` + (r.strokes ? `. ${r.manual ? '적어 둔 ' : '지금 '}${r.strokes}타` : '');
    toast(`🔗 ${msg.replace(/\. /g, ' · ')} — 틀렸으면 「취소」`, 5000);
    return msg;
  }
  // 그린 위에 서서 「이곳이 그린이야」 → 지금 위치(1~2초 측정)를 이 홀 그린 중앙으로. 다른 홀 그린 같으면 확인
  async function setGreenHere(key) {
    const h = holeDef();
    if (key !== 'c' && !(h.green && h.green.c)) { toast('먼저 그린 한가운데서 「이곳이 그린이야」라고 말하세요', 3500); return '먼저 그린 한가운데서 이곳이 그린이야 라고 말해 주세요'; }
    if (!me) { toast('GPS 신호 대기 중'); return null; }
    const s = await stablePosition({ voice: true }); if (!s) return null;
    // 카드 거리와 크게 다르면 등록 안 함 → 1분 안에 같은 자리(15m)에서 한 번 더 말하면 그래도 등록 (확인창 대신)
    const again = greenRefused && greenRefused.key === key && Date.now() - greenRefused.t < 60000 && haversine(greenRefused.p, s.p) < 15;
    if (!again && !greenPointOk(key, s.p, true)) {
      greenRefused = { key, p: s.p, t: Date.now() };
      const why = posFail + '. 맞으면 같은 자리에서 한 번 더 말해 주세요';
      toast('⚠️ 그린 등록 안 함 — ' + why, 7000); return { fail: why };
    }
    greenRefused = null;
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
  // 되돌리기용 짧은 이름 — 「15번홀 OB 재타 기록 취소」처럼 대답
  function undoLabel(c) {
    const n = targetHole(c) || holeIdx() + 1, pn = c.kind === 'ob' ? 'OB' : '해저드';
    return `${n}번홀 ` + ({ tee: '티샷 위치', shot: c.on ? '온그린 위치' : '샷 위치', move: c.kind === 'ob' ? 'OB티 이동' : '해저드 드롭', rep: `${pn} 재타 기록`, putts: '퍼트 수',
      puttLog: '퍼트 거리', score: '스코어', green: '그린 위치', missed: '빠진 샷 넣기', rebuild: '사후 기록', merge: '샷 합치기' }[c.act] || '기록');
  }
  async function run(cmd) {
    if (cmd.act === 'help') { helpSheet(); return; }
    if (!round() || !course()) { toast('먼저 라운드를 시작하세요 — 골프장을 고르면 말로 기록할 수 있습니다', 3000); return { fail: '먼저 라운드를 시작하세요' }; }
    if (sheet.classList.contains('show')) closeSheet();
    // 기록하는 명령은 직전 상태를 저장 → 「앱 취소」·↶ 버튼·위쪽 큰 취소 버튼으로 한 번에 되돌림 (실패하면 저장 버림)
    const undoable = !['undo', 'goto', 'next', 'prev', 'askPen'].includes(cmd.act), ul = undoable && undoLabel(cmd);
    if (undoable) snap(ul);
    const res = await runCmd(cmd);
    if (undoable) { if (!res || typeof res === 'object') dropSnap(); else showUndoFab(ul, 'undo'); }
    return res;
  }
  async function runCmd(cmd) {
    let pre = '', msg = null;
    const r0 = () => holeRec();
    // 홀 번호를 말했으면: 스코어·퍼트는 그 홀에 바로(화면 이동 없이), 나머지는 그 홀로 옮긴 뒤 실행 — 자동 다음 홀 넘김은 안 함
    const explicit = cmd.hole != null, mv = f => explicit ? '' : moveOnIfDone(f);
    if (explicit && !['score', 'putts', 'puttLog', 'goto', 'rebuild', 'merge'].includes(cmd.act) && cmd.hole - 1 !== holeIdx()) { goHole(cmd.hole - 1 - holeIdx(), false, '말로 홀 번호'); pre = `${cmd.hole}번홀. `; }
    if (cmd.act === 'tee') { pre = mv(true); msg = await recordTee(true); }
    else if (cmd.act === 'shot') { pre = mv(false); msg = await recordShot(true, cmd.on); }
    else if (cmd.act === 'rep') {
      pre = mv(false);
      if (!r0().shots.length && !(await recordTee(true))) return null;   // 티샷 OB 후 티에서 다시 → 지금 선 곳이 티
      msg = `${holeIdx() + 1}번홀 ` + penReplay(cmd.kind);
    } else if (cmd.act === 'move') {
      pre = mv(false);
      let added = false;
      if (!r0().shots.length) {
        const t = teeForShot(true);
        if (!t) { toast('티 위치를 모릅니다 — 티에서 「티샷」이라고 말한 뒤 기록하세요', 4000); return { fail: '티 위치를 모릅니다. 티에서 티샷이라고 말해 주세요' }; }
        r0().shots = [t]; added = true;
      }
      msg = await penMove(cmd.kind, true);
      if (!msg && added) r0().shots = [];
    } else if (cmd.act === 'askPen') {
      penSheet(cmd.kind);
      const nm = cmd.kind === 'ob' ? '오비' : '해저드';
      card('ok', `<span class="vbig">✅ 확인했습니다 — ${cmd.kind === 'ob' ? 'OB' : '해저드'}</span>어떻게 칠지 말해 주세요: 「이곳은 ${nm}티야」 또는 「${nm}로 다시 치고 있어」`, 9000);
      say(`${nm}티에서 치면 이곳은 ${nm}티야, 같은 자리에서 다시 치면 ${nm}로 다시 치고 있어, 라고 말해 주세요`, () => { if (listening) relisten = true; else listen(true); });   // 지금 듣기가 끝난 뒤 다시 듣기
      return;
    } else if (cmd.act === 'undo') msg = undoAction() || '되돌릴 기록이 없습니다';
    else if (cmd.act === 'score') msg = setScore(cmd);
    else if (cmd.act === 'puttLog') msg = setPuttLog(cmd);
    else if (cmd.act === 'rebuild') msg = setRebuild(cmd);
    else if (cmd.act === 'merge') msg = mergeShots(cmd);
    else if (cmd.act === 'green') msg = await setGreenHere(cmd.key);
    else if (cmd.act === 'missed') msg = recoverMissed(cmd.n || 0);
    else if (cmd.act === 'goto') {
      // v61: 말로 홀을 정하면 그 홀을 「고정」 — 이 홀을 끝낼 때까지 GPS 자동 넘김이 앞 홀로 건너뛰지 않고, 쓸기로도 안 넘어감
      lastHoleNote = ''; const same = cmd.hole - 1 === holeIdx();
      if (!same) goHole(cmd.hole - 1 - holeIdx(), false, '말로 홀 지정');
      round().holeLock = holeIdx(); save();
      msg = `${holeIdx() + 1}번홀 파 ${holeDef().par}${same ? '. 맞습니다' : ''}. 이 홀로 고정합니다` + (lastHoleNote ? `. ${lastHoleNote}` : '');
      toast(`🔒 ${holeIdx() + 1}번홀 고정 — 이 홀을 끝낼 때까지 자동으로 다른 홀로 안 넘어갑니다`, 4000);
    }
    else if (cmd.act === 'next' || cmd.act === 'prev') { lastHoleNote = ''; goHole(cmd.act === 'next' ? 1 : -1, false, '말로'); msg = `${holeIdx() + 1}번홀 파 ${holeDef().par}` + (lastHoleNote ? `. ${lastHoleNote}` : ''); }
    else if (cmd.act === 'putts') {
      const pi = explicit ? cmd.hole - 1 : holeIdx(), r = round().holes[pi], ppar = course().holes[pi].par; r.putts = cmd.n;
      if (r.strokes && r.strokes < r.putts) r.strokes = r.putts;
      autoStrokes(r); save(); render();
      const d = r.strokes ? r.strokes - ppar : null;
      msg = `${pi + 1}번홀 퍼트 ${cmd.n}` + (r.strokes ? `. ${r.strokes}타, ${d === 0 ? '파' : d < 0 ? `${-d}언더` : `${d}오버`}` : '');   // 홀 번호는 항상 맨 앞
      toast(`🎤 ${msg.replace(/\. /g, ' · ')}`, 3000);
    }
    if (cmd.act === 'shot' && !msg && !r0().shots.length && !holeDef().tee) return { fail: '티 위치를 모릅니다. 티에서 티샷이라고 말해 주세요' };
    if (msg && typeof msg === 'object') return msg;   // { fail: 이유 }
    return msg ? pre + msg : null;
  }
  // 알아들으면 바로 진동 + 「확인했습니다」(카드·소리) → 위치 측정이 끝나면 결과(기록 완료). 못 알아들으면 들린 말을 보여 주고 다시 요청
  function handle(alts, loop) {
    if (!store.voiceOk) { store.voiceOk = 1; save(); }
    // 「마이크」만 말함 → 🎤 버튼 누른 것과 같이: 이번 듣기가 끝나면 「띵」 + 「듣는 중… 지금 말하세요」(호출어 없이 바로 명령)
    if (alts.some(a => { const w = splitWake(a); return w.mic && !w.rest; })) {
      micNext = true; wakeUntil = 0; vlog('마이크', '🎤 말로 버튼 누름 → 듣기 준비');
      if (navigator.vibrate) navigator.vibrate(40);
      return;
    }
    // 퍼트 거리 이어 말하기 — 휴대폰 인식기는 잠깐만 쉬어도 듣기를 끝내서 「1퍼팅 18미터」(쉼) 「2퍼팅 1.5미터 홀인」이 두 번에 나뉘어 들어옴
    // (2026-11-29 현장: 퍼트 거리 문장을 잘 못 알아들음). 퍼트를 말한 뒤 10초 안의 이어지는 말은 호출어 없이 앞말에 붙여 다시 해석
    let cont = false;
    const pc = putCont && Date.now() < putCont.until && round() && holeIdx() === putCont.idx ? putCont : null;
    if (pc && !(root.speechSynthesis && speechSynthesis.speaking)) {
      const base = parsePuttLog(pc.text);
      const join = alts.map(a => splitWake(a).rest).filter(t => t && !/^\d{1,2}번?홀/.test(t))   // 앱 대답(「13번홀 퍼트…」)이 다시 들린 것은 제외
        .map(t => pc.text + '/' + t).find(j => { const c = parsePuttLog(j); return c && (!base || c.list.length > base.list.length || (c.end && !base.end)); });
      if (join) { alts = [join]; cont = true; clearTimeout(putSayT); }
    }
    // v61: 사후 기록도 이어 말하기 — 「9번홀 드라이버 200미터 세컨샷 130미터」(쉼) 「써드샷 20미터 온그린 2퍼팅」 → 12초 안이면 앞말에 붙여 그 홀을 다시 그림
    const rc = !cont && rbCont && Date.now() < rbCont.until && round() ? rbCont : null;
    if (rc && !(root.speechSynthesis && speechSynthesis.speaking)) {
      const base = parseVoice(rc.text, true) || { dists: [] };
      const join = alts.map(a => splitWake(a).rest).filter(t => t && !/^\d{1,2}번?홀/.test(t)).map(t => rc.text + '/' + t).find(j => {
        const c = parseVoice(j, true);
        return c && c.act === 'rebuild' && (c.dists.length > base.dists.length || (c.putts != null && base.putts == null) || (c.on && !base.on) || (c.list && !base.list) || (c.score && !base.score));
      });
      if (join) { alts = [join]; cont = true; }
    }
    // 계속 듣기 + 호출어: 「어플 …」로 시작하거나, 「어플」만 말한 뒤 7초 안의 말만 명령으로
    if (loop && wakeOn() && !cont) {
      const armed = Date.now() < wakeUntil;
      if (!armed) {
        const w = alts.map(splitWake).find(x => x.wake);
        if (!w) {   // 호출어 없는 말(동반자 대화)은 무시 — 다만 명령처럼 들리면 화면에 「호출어 먼저」 안내(소리 없이)·일지에 남김
          const cmdLike = alts.find(a => splitWake(a).rest.length <= 14 && parseVoice(a));
          if (cmdLike) { vlog(cmdLike, '무시 — 호출어 없음'); card('fail', `<span class="vbig">🙋 「${esc(wakeName())}」 먼저 불러 주세요</span>들린 말: <span class="heard">「${esc(cmdLike)}」</span> — 기록 안 함`, 5000); }
          return;
        }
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
      const c = parseVoice(a); if (!c) continue;
      if (loop && splitWake(a).rest.length > 14 && c.act !== 'puttLog' && c.act !== 'rebuild' && c.act !== 'merge') continue;   // 계속 듣기: 긴 말(대화)은 명령으로 보지 않음 (퍼트 거리는 길어도 됨)
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
      const gps = GPS_ACTS.has(c.act);
      if (c.act === 'rep') { const ack = ackText(c); card('ok', `<span class="vbig">✅ ${esc(ack)}</span><span class="heard">「${esc(a)}」</span>`, 0); }
      else if (c.act !== 'help' && c.act !== 'askPen') {
        const ack = ackText(c);
        card('ok', `<span class="vbig">✅ ${esc(ack)}</span><span class="heard">「${esc(a)}」</span> → ${actLabel(c)}${gps ? '<br><small>📡 위치 재는 중 — 1~2초만 움직이지 마세요</small>' : ''}`, 0);
        if (gps) say(ack);
      }
      busy = true; busyT = Date.now();
      // 퍼트 거리를 말했는데 끝(홀인·컨시드)이 없음 = 말이 끊겼을 수 있음 → 이어 듣기 (🎤 누름이면 한 번 더 듣기)
      const more = c.act === 'puttLog' && !c.end;
      if (more && !loop) relisten = true;
      const failBuzz = () => { if (navigator.vibrate) navigator.vibrate([400, 150, 400]); beep(330, 0.35); };
      run(c).finally(() => { busy = false; }).then(res => {
        if (res === undefined) { vlog(a, actLabel(c)); if (cardState === 'ok' && c.act === 'help') card(''); return; }
        if (res && typeof res === 'object') { vlog(a, '실패 — ' + res.fail); failBuzz(); card('fail', `<span class="vbig">⚠️ 기록 안 함</span>${esc(res.fail)}`, 9000); say(res.fail); return; }
        if (!res) {   // 실패는 확실하게: 긴 진동 2번 + 낮은 소리 + 이유 + 다시 말해 달라고
          const why = (typeof posFail !== 'undefined' && posFail) || '기록하지 못했습니다';
          vlog(a, '실패 — ' + why); failBuzz();
          card('fail', `<span class="vbig">⚠️ 기록 안 함</span>${esc(why)}<br><small>다시 말해 주세요</small>`, 9000);
          say(`기록 안 됨. ${why}. 다시 말해 주세요`); return;
        }
        vlog(a, res);
        putCont = (c.act === 'puttLog' || c.act === 'putts') && !c.end ? { until: Date.now() + 10000, idx: holeIdx(), text: splitWake(a).rest } : null;
        rbCont = c.act === 'rebuild' && !c.end && !c.score ? { until: Date.now() + 12000, text: splitWake(a).rest } : null;
        clearTimeout(putSayT);
        if (more) {   // 대답은 4초 늦게 — 이어 말하는 중에 앱 소리가 겹치지 않게 (이어지는 말이 오면 그때 한 번에)
          beep(660, 0.1);
          card('ok', `<span class="vbig">✅ ${esc(res.replace(/\. /g, ' · '))}</span><small>더 있으면 이어서 말하세요 — 「2퍼팅 1미터 홀인」·끝은 「홀인」「컨시드」</small>`, 10000);
          putSayT = setTimeout(() => say(res), 4000);
          return;
        }
        card('ok', `<span class="vbig">✅ 기록 완료</span>${esc(res.replace(/\. /g, ' · '))}`, 6000);
        say((gps ? '기록 완료. ' : '') + res);   // 홀 번호가 맨 처음 들리게 (위치 없는 명령은 「확인했습니다」 생략)
      }).catch(e => { vlog(a, '오류 — ' + (e && e.message)); card(''); reportError(e); });
      return;
    }
    if (loop && !(wakeOn() && alts.some(a => splitWake(a).wake))) return;   // 계속 듣기 중 못 알아들은 말(동반자 대화 등)은 조용히 넘김 — 호출어를 불렀는데 못 알아들은 경우만 다시 요청
    vlog(alts[0] || '', '못 알아들음');
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    card('fail', `<span class="vbig">❓ 알아듣지 못했어요</span>들린 말: <span class="heard">「${esc(alts[0] || '')}」</span><br><small>「이곳이야」 「오비티야」 「트리플 쓰리퍼트」처럼 다시 말해 주세요 (🎤 다시 누르기)</small>`, 8000);
    say('알아듣지 못했어요. 다시 말해 주세요');
  }
  // mode: false = 🎤 누름, true = 화면 켤 때 자동 한 번, 'loop' = 계속 듣기
  function listen(mode) {
    const auto = !!mode, loop = mode === 'loop';
    if (!SR) { if (!auto) helpSheet(); return; }
    // 듣는 중 표시가 15초 넘게 남아 있음 = 끝 신호(onend)를 못 받고 멈춘 상태(화면 꺼짐 중 끊김 등) → 정리하고 새로 시작
    if (listening && Date.now() - listenT > 15000) dropRec();
    if (listening) {
      if (!loop && contOn() && loopSession) {   // 계속 듣기 중 🎤 누름 = 멈춤
        loopPaused = true; clearTimeout(loopTimer); loopTimer = 0;
        card('ok', '<span class="vbig">⏸ 계속 듣기 멈춤</span><small>🎤를 다시 누르면 다시 듣습니다</small>', 5000);
      }
      try { rec.abort(); } catch (e) { /* 이미 끝남 */ }
      return;
    }
    if (measuring) { if (!auto) toast('📡 위치 재는 중 — 끝난 뒤 다시 말하세요', 2000); return; }
    if (!loop && contOn()) { loopPaused = false; autoBlocked = false; }   // 멈춘 계속 듣기는 🎤 누르면 다시
    if (!loop && root.speechSynthesis && speechSynthesis.speaking) speechSynthesis.cancel();
    rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = false; rec.maxAlternatives = 5; rec.continuous = false;
    loopSession = loop || contOn();
    rec.onresult = e => { const res = e.results[0]; handle(Array.from({ length: res.length }, (x, i) => res[i].transcript), loop); };
    rec.onerror = e => {
      if (e.error === 'network') netDown();
      if (loop) {   // 계속 듣기: 말 없음은 그냥 다시, 인터넷 끊김은 5초 뒤, 권한 거부면 멈춤(크게 알림)
        if (e.error === 'network') { loopDelay = 5000; if (!cardState) card('fail', '<span class="vbig">📶 인터넷 연결 필요</span>계속 듣기는 데이터가 연결되면 이어집니다', 5000); }
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { autoBlocked = true; micDown('브라우저가 마이크를 막았습니다 (계속 듣기 멈춤)'); }
        return;
      }
      if (e.error === 'no-speech' && auto && !putCont) { vlog('', '말소리 없음 (화면 켤 때 자동 듣기)'); card('fail', '<span class="vbig">🔇 말소리가 안 들렸어요</span>🎤를 누르고 바로 말하세요', 4000); }
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        if (auto) { autoBlocked = true; micDown('브라우저가 화면 터치 없이 마이크를 켜지 못하게 막았습니다'); }   // 다음에 화면 켤 때 다시 시도(onResume)
        else toast('🎤 마이크 권한이 꺼져 있습니다 — 주소창 왼쪽 자물쇠(또는 휴대폰 설정 → 앱 → 브라우저 → 권한)에서 마이크 허용', 6000);
      } else if (e.error === 'network') toast('🎤 음성 인식은 인터넷(데이터) 연결이 필요합니다', 4000);
      else if (e.error === 'no-speech' && !auto) card('fail', '<span class="vbig">🔇 말소리가 안 들렸어요</span>🎤를 누르고 바로 말하세요', 5000);
      if (e.error === 'network') card('fail', '<span class="vbig">📶 인터넷 연결 필요</span>음성 인식은 데이터 연결이 있어야 합니다', 6000);
      if ((e.error === 'not-allowed' || e.error === 'service-not-allowed') && !auto) card('fail', '<span class="vbig">🎤 마이크 허용 필요</span>주소창 자물쇠 → 권한 → 마이크 허용', 7000);
    };
    rec.onend = () => {
      listening = false; if (cardState === 'listen') card(''); paint();
      if (micNext) { micNext = false; relisten = false; setTimeout(() => { beep(880, 0.12); listen(false); }, 250); }
      else if (relisten) { relisten = false; setTimeout(() => listen(contOn() ? 'loop' : true), 300); }
      else if (loopWanted()) { scheduleLoop(loopDelay); loopDelay = 400; }
    };
    try {
      rec.start(); listening = true; listenT = Date.now(); startFails = 0; paint();
      if (loop) { if (resumeBeep) { resumeBeep = false; beep(880, 0.12); } return; }   // 계속 듣기는 매번 진동·카드 없이 (🎤 버튼 초록) — 화면 켠 첫 듣기만 「띵」
      if (auto) beep(880, 0.12);   // 화면 켤 때 자동 듣기 시작 = 「띵」 (안 들리면 듣지 않는 상태)
      if (navigator.vibrate) navigator.vibrate(auto ? [15, 60, 15] : 15);
      card('listen', `<span class="vbig">🎤 듣는 중… 지금 말하세요</span><small>「이곳이야」 「오비티야」 「해저드 1벌타 추가야」 「트리플 쓰리퍼트」${auto ? ' · 화면 켤 때 자동 (☰에서 끄기)' : ''}</small>`, 0);
    } catch (e) {   // 이전 듣기가 덜 끝났을 때 등 → 정리하고 두 번까지 다시, 그래도 안 되면 크게 알림 (예전: 조용히 자동 듣기 영구 정지)
      dropRec(); startFails++;
      if (startFails <= 2) setTimeout(() => listen(mode), 700);
      else { startFails = 0; if (loop) autoBlocked = true; micDown('마이크를 켜지 못했습니다 (' + ((e && e.name) || '오류') + ')'); }
    }
  }
  // 끝 신호를 못 받은 인식기 정리 — 늦게 오는 신호가 엉뚱하게 처리되지 않게 연결을 끊음
  function dropRec() {
    if (rec) { rec.onresult = rec.onerror = rec.onend = null; try { rec.abort(); } catch (e) { /* 무시 */ } }
    rec = null; listening = false; paint();
  }
  let netTold = 0;
  function netDown() {
    vlog('', '📶 인터넷 연결 약함 — 음성 인식 실패');
    if (Date.now() - netTold < 60000) return; netTold = Date.now();
    if (navigator.vibrate) navigator.vibrate([400, 150, 400]);
    say('인터넷 연결이 약해 알아들을 수 없습니다. 버튼으로 기록해 주세요');
  }
  // 화면을 다시 켰을 때(진행 중 라운드): 한 번 써서 마이크 권한을 받은 뒤부터 바로 듣기
  function onResume() {
    if (listening) dropRec();   // 화면 꺼질 때 끊긴 인식기가 「듣는 중」으로 남아 있으면 다음 듣기를 영영 못 함 → 정리
    autoBlocked = false; resumeBeep = true;   // 지난번 막혔어도 화면을 켤 때마다 다시 시도
    if (SR && contOn() && store.voiceOk) { loopPaused = false; scheduleLoop(700); return; }
    if (!SR || !autoOn() || !store.voiceOk) return;
    setTimeout(() => {
      // 예전엔 메뉴·스코어 창이 열려 있으면 조용히 건너뜀 → 이제는 창이 열려 있어도 들음(명령을 알아들으면 창은 닫힘)
      if (document.visibilityState !== 'visible' || !round() || roundIsStale() || setup || listening) return;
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
        ${ex('온그린', '그린에 올린 공 옆에서 — 공 위치 기록 + 온그린 (그린 등록된 홀은 「여기야」만 해도 자동 판단)')}
        ${ex('1퍼팅 18미터 2퍼팅 1.5미터 홀인', '(여유 있을 때) 퍼트 거리까지 — 홀 사진에 「퍼트 ① 18m → ② 1.5m 홀인」. 번호는 일·첫·첫째·첫 번째·두 번째·이퍼팅·마지막 퍼팅 모두 됨. 마지막은 홀인 또는 컨시드·오케이. 중간에 쉬어도 10초 안에 이어 말하면 붙여서 기록. 「보기 1퍼팅…」처럼 스코어도 함께')}
        ${ex('이곳이 그린이야', '그린 한가운데 서서 — 이 홀 그린 위치 등록 (「그린 앞 끝」「그린 뒤 끝」도)')}
        ${ex('3번홀이야', '그 홀로 이동 (「다음 홀」「이전 홀」「홀 이동이야」 = 다음 홀)')}
        ${ex('3번홀 보기 투퍼트', '지난 홀 스코어를 나중에 — 화면 이동 없이 그 홀에 입력')}
        ${ex('이번 홀은 11번홀이야', '앱이 다른 홀에 가 있을 때 — 11번홀로 옮기고 고정(이 홀을 끝낼 때까지 자동으로 안 넘어감)')}
        ${ex('티샷 130미터와 세컨샷 70미터를 합쳐서 한 타로 해줘', '한 번 친 샷이 두 번으로 기록됐을 때 — 가운데 점을 지워 한 타(200m)로. 「세컨샷이 두 번 찍혔어 하나로」「130미터랑 70미터 합쳐」, 지난 홀은 「11번홀 …」 앞에. 직접 적은 타수(파 등)는 그대로')}
        ${ex('9번홀 드라이버 200미터 세컨샷 130미터 써드샷 20미터 온그린 2퍼팅', '기록 못 한 홀을 나중에 — 샷 거리대로 그 홀 궤적을 홀 선 위에 어림으로 그림 + 타수·퍼트. 「1퍼팅 8미터 2퍼팅 1미터 홀인」「보기」도 같이')}
        ${ex('취소', '방금 기록 되돌리기 — 샷 위치·퍼트·스코어·OB·그린 등록 모두 (기록하면 지도 위쪽에 큰 「↶ 취소」 버튼도 10초 동안)')}
        ${ex('샷 하나 빠졌어', '샷 위치를 못 누르고 지나갔을 때 — GPS 이동 기록에서 멈췄던 곳을 찾아 넣음 (「두 개 빠졌어」「3번홀 세컨샷 누락」). 틀리면 ✏️ 고치기에서 끌어 옮기기')}
      </table>
      <p class="muted" style="margin:8px 0 0">· 티샷 위치를 깜빡해도 「이곳이야」라고 하면 등록된 티 또는 최근 GPS 이동 기록(티에서 30초 넘게 머문 곳)으로 티를 추정합니다.<br>
      · 한 번 🎤를 써서 마이크를 허용하면, 라운드 중 <b>화면을 다시 켤 때 바로 듣기</b>가 시작됩니다(진동 2번). 바로 말하면 됩니다. ☰ 메뉴에서 끌 수 있습니다.<br>
      · <b>소리로 확인</b>: 화면 켤 때 「띵」 = 듣는 중(안 나면 🎤 누르기) · 「기록 완료」 = 저장됨 · <b>긴 진동 2번 + 「기록 안 됨」</b> = 저장 안 됨(이유를 말해 줌, 다시 말하기). GPS가 새로 잡히기 전엔 예전 위치로 기록하지 않고 기다립니다. ☰ 「📒 말로 기록 일지」에서 라운드 뒤 확인<br>
      · 기록 결과(거리·남은 거리·다음 몇 타째)를 소리로 알려 줍니다. 화면이 꺼진 상태에서는 휴대폰이 마이크를 막아 들을 수 없습니다.<br>
      · <b>계속 듣기</b>(☰ 메뉴)를 켜면 화면이 켜져 있는 동안 버튼 없이 계속 듣습니다(🎤 버튼 초록). 동반자 잡담과 헷갈리지 않게 <b>호출어 「${esc(wakeName())}」를 먼저</b> — 「${esc(wakeName())}, 여기야」처럼 한 번에, 또는 「${esc(wakeName())}」 → (네!) → 「여기야」. 호출어 없는 말은 무시합니다(☰에서 호출어 바꾸기·끄기). 배터리·데이터를 더 씁니다. 🎤를 누르면 멈춤/다시.<br>
      · 🎤 버튼을 누르고 말할 때는 호출어가 필요 없습니다(붙여도 됩니다).<br>
      · <b>「마이크」라고 말하면 🎤 버튼을 누른 것과 같습니다</b>(「띵」 → 「듣는 중… 지금 말하세요」 → 바로 명령). 앱이 듣고 있을 때만 되므로 <b>계속 듣기</b>를 켜 두세요. 「마이크 티샷」처럼 한 번에 말해도 됩니다.<br>
      · 음성 인식은 인터넷(데이터) 연결이 필요합니다.</p>
      <div class="list"><button data-act="voiceTry" class="primary">🎤 지금 말해 보기</button><button data-act="close">닫기</button></div>`);
  }
  function menuHtml() {
    return `<button data-act="voiceHelp">🎤 말로 기록 — 사용법 ${SR ? '' : '<span class="muted">(이 브라우저 미지원)</span>'}</button>
      ${SR ? `<button data-act="voiceLog">📒 말로 기록 일지 <span class="muted">· 들린 말·결과·실패 이유 (${(store.voiceLog || []).length}건)</span></button>` : ''}
      ${SR ? `<button data-act="voiceCont">🎙️ 계속 듣기 (버튼 없이): <b>${contOn() ? '켜짐' : '꺼짐'}</b> <span class="muted">· 화면 켜진 동안 · 배터리↑ · 동반자 말 오인식 주의</span></button>
      ${contOn() ? `<button data-act="voiceWake">🙋 호출어 「${esc(wakeName())}」 먼저 말하기: <b>${wakeOn() ? '켜짐' : '꺼짐'}</b> <span class="muted">· 계속 듣기에서 잡담 무시</span></button>
      <button data-act="voiceWakeSheet">✏️ 호출어 고르기 <span class="muted">· 지금 「${esc(wakeName())}」</span></button>` : ''}
      <button data-act="voiceAuto">🎤 화면 켜면 바로 듣기: <b>${autoOn() ? '켜짐' : '꺼짐'}</b> <span class="muted">· 라운드 중</span></button>
      <button data-act="voiceSpeak">🔊 기록 결과 소리로 알림: <b>${speakOn() ? '켜짐' : '꺼짐'}</b></button>` : ''}
      <button data-act="voiceKnockSheet">📳 휴대폰 톡톡 두 번 = 「여기야」: <b>${knockOn() ? '켜짐' : '꺼짐'}</b> <span class="muted">· 화면 켜진 동안</span></button>`;
  }
  function wakeSheet() {
    const cur = wakeName();
    openSheet(`<h3>🙋 호출어 고르기</h3>
      <p class="muted" style="margin:0 0 6px">계속 듣기에서 명령 앞에 먼저 부르는 말입니다. 「<b>${esc(cur)}</b>, 여기야」처럼 한 번에, 또는 「${esc(cur)}」 → (네!) → 「여기야」. 동반자 잡담에 잘 안 나오는 말일수록 좋습니다.</p>
      <div class="list">${WAKE_CHOICES.map(w => `<button data-act="voiceWakePick" data-id="${w}" class="${w === cur ? 'primary' : ''}">${w === cur ? '✅ ' : ''}「${w}」${w === DEFAULT_WAKE ? ' <span class="muted">(기본 · 「엡」「앞」「어플」로 들려도 인정)</span>' : ''}</button>`).join('')}
        <button data-act="voiceWakeWord">✏️ 직접 입력 ${WAKE_CHOICES.includes(cur) ? '' : `<span class="muted">· 지금 「${esc(cur)}」</span>`}</button>
        <button data-act="menu">← 메뉴</button></div>`);
  }
  function pickWake(w) {
    store.voiceWakeWord = w === DEFAULT_WAKE ? undefined : w; setWakeWord(w); save();
    toast(`🙋 호출어 「${w}」 — 「${w}, 여기야」처럼 말하세요`, 3500);
  }
  // 일지 화면: 최근 것부터, 날짜가 바뀌면 날짜 줄. 실패·무시는 빨간색
  function logSheet() {
    const L = (store.voiceLog || []).slice().reverse();
    let day = '';
    const rows = L.map(x => {
      const dt = new Date(x.t), dd = dt.toLocaleDateString('ko-KR'), hh = dt.toTimeString().slice(0, 8);
      const head = dd !== day ? `<p style="margin:10px 0 2px"><b>${esc(dd)}</b></p>` : ''; day = dd;
      const bad = /^(실패|무시|못 알아|🎤|📶|오류|말소리)/.test(x.r), mv = /^↔/.test(x.r);
      return head + `<div style="padding:5px 0;border-bottom:1px solid #2a3a2e;font-size:14px"><span class="muted">${hh}${x.h ? ` · ${x.h}번홀` : ''}</span>${x.s ? ` <span style="color:#ffd84d">「${esc(x.s)}」</span>` : ''}<br><span style="color:${bad ? '#ff8a80' : mv ? '#9ecbff' : '#b9f6ca'}">${esc(x.r)}</span></div>`;
    }).join('');
    openSheet(`<h3>📒 말로 기록 일지</h3>
      <p class="muted" style="margin:0 0 6px">라운드 뒤 「왜 기록이 안 됐지?」를 확인합니다. 빨간 줄 = 기록 안 됨(이유), 초록 줄 = 기록됨, 파란 줄 = 홀 이동(이유: 버튼·쓸기·자동·말). 아무 줄도 없는 시간 = 앱이 말을 듣지 못한 때입니다.</p>
      <div style="max-height:55vh;overflow:auto">${rows || '<p class="muted">아직 기록이 없습니다</p>'}</div>
      <div class="list">${L.length ? '<button data-act="voiceLogClear">🗑️ 일지 지우기</button>' : ''}<button data-act="menu">← 메뉴</button></div>`);
  }
  function onAct(a, id) {
    if (a === 'voiceHelp') helpSheet();
    else if (a === 'voiceLog') logSheet();
    else if (a === 'voiceLogClear') { if (confirm('말로 기록 일지를 모두 지울까요?')) { store.voiceLog = []; save(); } logSheet(); }
    else if (a === 'voiceWakeSheet') wakeSheet();
    else if (a === 'voiceWakePick') { pickWake(id); wakeSheet(); }
    else if (a === 'voiceTry') { closeSheet(); listen(false); }
    else if (a === 'voiceAuto') { store.voiceAuto = !autoOn(); save(); openMenu(); }
    else if (a === 'voiceSpeak') { store.voiceSpeak = !speakOn(); save(); openMenu(); }
    else if (a === 'voiceKnockSheet') knockSheet();
    else if (a === 'voiceKnock') { setKnock(!knockOn()); knockSheet(); }
    else if (a === 'voiceKnockLv') { store.voiceKnockLv = +id; save(); knockFeed = knockDetector(KNOCK_TH[knockLv()]); knockSheet(); }
    else if (a === 'voiceKnockTest') {
      closeSheet(); knockTest = Date.now(); knockMax = 0; knockFeed = knockDetector(KNOCK_TH[knockLv()]);
      card('listen', '<span class="vbig">🧪 휴대폰 뒷면을 톡톡 두 번 해 보세요</span><small>10초 동안 · 위치는 기록하지 않음</small>', 10000);
      setTimeout(() => { if (!knockTest) return; knockTest = 0; knockFeed = knockDetector(KNOCK_TH[knockLv()]);
        if (cardState === 'listen') card('fail', `<span class="vbig">🧪 시험 끝</span>가장 센 흔들림 ${knockMax.toFixed(1)} · 기준 ${KNOCK_TH[knockLv()]} — 인식이 안 됐으면 「민감」으로`, 6000); }, 10000);
    }
    else if (a === 'voiceWake') { store.voiceWake = !wakeOn(); save(); openMenu(); toast(wakeOn() ? `🙋 호출어 켜짐 — 「${wakeName()}, 여기야」처럼 말하세요` : '호출어 꺼짐 — 짧은 명령은 바로 기록 (잡담 오인식 주의)', 3500); }
    else if (a === 'voiceWakeWord') {
      const v = prompt(`호출어를 입력하세요 (한글 2~5자, 평소 잘 안 쓰는 말 — 예: 앱·어플·부엉이·코끼리·펭귄)\n지금: ${wakeName()}`, wakeName());
      if (v == null) return true;
      const w = norm(v);
      if (!/^[가-힣]{2,5}$/.test(w) && w !== '앱') toast('한글 2~5자로 입력하세요 (띄어쓰기 없이)', 3000);
      else if (parseVoice(w) || /^골프/.test(w)) toast(`「${w}」는 명령어·골프 용어와 겹쳐 쓸 수 없습니다`, 3500);
      else pickWake(w);
      wakeSheet();
    }
    else if (a === 'voiceCont') { setCont(!contOn()); openMenu(); }
    else if (a === 'voiceContOn') { closeSheet(); store.voiceOk = 1; setCont(true); }   // 라운드 시작 안내에서 「켜고 시작」
    else if (a === 'voiceContNo') { closeSheet(); toast('🎤 버튼을 누르고 말하면 됩니다 · 계속 듣기는 🎤 위 버튼으로 언제든 켜기', 3500); }
    else if (a === 'voiceAskOff') { store.voiceAskOff = true; save(); closeSheet(); toast('다음부터 묻지 않습니다 · 계속 듣기는 🎤 위 버튼으로 켜기', 3500); }
    else return false;
    return true;
  }
  // 계속 듣기 켜기/끄기 — ☰ 메뉴·지도 위 「🎙️ 계속 듣기」 버튼·라운드 시작 안내 공통
  function setCont(on) {
    {
      store.voiceCont = !!on; loopPaused = false; autoBlocked = false; save();
      if (contOn()) {
        toast((round() ? '🎙️ 계속 듣기 켜짐' : '🎙️ 계속 듣기 켜짐 — 라운드를 시작하면 듣기 시작') + (wakeOn() ? ` · 「${wakeName()}, 여기야」처럼 호출어 먼저 (🎤 누르면 멈춤)` : ' · 🎤 누르면 멈춤'), 5000);
        if (loopWanted() && !listening) { scheduleLoop(300); }
      } else { clearTimeout(loopTimer); loopTimer = 0; if (listening && loopSession) try { rec.abort(); } catch (e) { /* 무시 */ } toast('계속 듣기 꺼짐 — 🎤를 눌러 말하세요', 2500); }
      paint();
    }
  }
  // 라운드 시작 때 한 번: 계속 듣기를 켤지 바로 물어봄(메뉴 속에 있으면 모르고 지나감 — 사용자 제안). 누르는 동작이 마이크 허용도 겸함
  function onRoundStart() {
    if (!SR || contOn() || store.voiceAskOff || (typeof setup !== 'undefined' && setup)) return;
    openSheet(`<h3>🎙️ 오늘 말로 기록할까요?</h3>
      <p style="margin:0 0 8px">「<b>계속 듣기</b>」를 켜면 화면이 켜져 있는 동안 버튼 없이 말로 기록합니다.</p>
      <p class="muted" style="margin:0 0 10px">· 「${esc(wakeName())} 티샷」 「${esc(wakeName())} 여기야」처럼 호출어 먼저, 또는 「<b>마이크</b>」 → 띵 → 「티샷」<br>· 화면이 꺼지면 쉬고, 켜면 「띵」과 함께 다시 듣습니다 · 배터리·데이터를 조금 더 씁니다<br>· 지도 오른쪽 아래 🎤 위 「🎙️」 버튼으로 언제든 켜고 끕니다</p>
      <div class="list"><button data-act="voiceContOn" class="primary">🎙️ 계속 듣기 켜고 시작 (추천)</button><button data-act="voiceContNo">이번엔 🎤 버튼으로만</button><button data-act="voiceAskOff">다시 묻지 않기</button></div>`);
  }
  if (btn) btn.addEventListener('click', () => listen(false));
  if (fab) fab.addEventListener('click', () => listen(false));
  if (chip) chip.addEventListener('click', () => { store.voiceOk = 1; setCont(!contOn()); });
  // 화면이 바뀔 때마다(라운드 시작·끝) 지도 위 🎤 버튼 표시도 갱신
  const baseRender = root.render;
  if (typeof baseRender === 'function') root.render = function () {
    const r = baseRender.apply(this, arguments);
    try { paint(); if (loopWanted() && !listening && !loopTimer) scheduleLoop(800); } catch (e) { /* 무시 */ }
    return r;
  };
  document.addEventListener('visibilitychange', () => {   // 화면 꺼지면 계속 듣기 쉼 (켜지면 onResume이 다시 시작)
    if (document.visibilityState === 'hidden') { clearTimeout(loopTimer); loopTimer = 0; if (listening) dropRec(); }
  });
  paint();
  // ---------- 📳 톡톡 두 번 = 「여기야」 ----------
  // 화면이 켜져 있고 라운드 중일 때만 (화면이 꺼지면 브라우저가 센서를 주지 않음). ☰에서 켜기·세기 고르기·시험
  const knockOn = () => store.voiceKnock === true, knockLv = () => store.voiceKnockLv || 2;
  let knockFeed = knockDetector(KNOCK_TH[knockLv()]), knockTest = 0, knockMax = 0, gEst = null;
  function onMotion(e) {
    if (!knockOn() && !knockTest) return;
    let m;
    const a = e.acceleration;
    if (a && a.x != null) m = Math.hypot(a.x, a.y, a.z);
    else {   // 중력 뺀 값이 없는 기기: 중력을 천천히 따라가는 평균을 빼서 충격만
      const g = e.accelerationIncludingGravity; if (!g || g.x == null) return;
      gEst = gEst ? gEst.map((v, i) => v * 0.9 + [g.x, g.y, g.z][i] * 0.1) : [g.x, g.y, g.z];
      m = Math.hypot(g.x - gEst[0], g.y - gEst[1], g.z - gEst[2]);
    }
    const t = e.timeStamp || Date.now();
    if (knockTest) {
      knockMax = Math.max(knockMax, m);
      if (knockFeed(t, m)) { if (navigator.vibrate) navigator.vibrate([60, 40, 60]); card('ok', `<span class="vbig">📳 톡톡 인식!</span>세기 ${knockMax.toFixed(1)} — 이 세기로 쓰면 됩니다`, 4000); knockMax = 0; }
      return;
    }
    if (!knockFeed(t, m)) return;
    if (document.visibilityState !== 'visible' || !round() || busy || measuring || (typeof setup !== 'undefined' && setup)) return;
    if (sheet.classList.contains('show')) return;   // 메뉴·창이 열려 있으면 (손가락으로 누르는 중) 무시
    handle(['톡톡 여기야'], false);   // 말로 「여기야」와 똑같이: 진동·대답·위치 측정·일지
  }
  function setKnock(on) {
    const go = () => { store.voiceKnock = on; save(); knockFeed = knockDetector(KNOCK_TH[knockLv()]); openMenu();
      toast(on ? '📳 톡톡 두 번 = 「여기야」 켜짐 — 화면이 켜진 채로 휴대폰 뒷면을 두 번 톡톡 (☰ → 📳 시험으로 세기 확인)' : '📳 톡톡 꺼짐', 5000); };
    // 아이폰은 센서 허락을 화면 터치 순간에 받아야 함
    if (on && typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function')
      DeviceMotionEvent.requestPermission().then(r => { if (r === 'granted') go(); else toast('📳 동작 센서 허용이 필요합니다', 4000); }).catch(() => toast('📳 동작 센서를 켜지 못했습니다', 4000));
    else go();
  }
  function knockSheet() {
    const lv = knockLv();
    openSheet(`<h3>📳 톡톡 두 번 = 「여기야」</h3>
      <p class="muted" style="margin:0 0 8px">공 옆에서 화면이 켜진 휴대폰 <b>뒷면을 손가락으로 톡톡 두 번</b> → 「여기야」라고 말한 것과 같이 위치를 기록합니다(진동 2번 + 대답).<br>
      · 화면이 꺼져 있으면 안 됩니다(브라우저가 센서를 주지 않음) · 걷는 중·카트 진동·주머니에 넣을 때는 무시하도록 앞뒤가 조용한 톡톡만 인정 · 잘못 기록되면 「취소」</p>
      <div class="list">
        <button data-act="voiceKnock" class="${knockOn() ? '' : 'primary'}">📳 톡톡 기록: <b>${knockOn() ? '켜짐' : '꺼짐'}</b></button>
        ${[1, 2, 3].map(n => `<button data-act="voiceKnockLv" data-id="${n}" class="${n === lv ? 'primary' : ''}">${n === lv ? '✅ ' : ''}${['', '민감 (살짝 톡톡)', '보통', '둔감 (세게 톡톡 · 잘못 기록이 잦으면)'][n]}</button>`).join('')}
        <button data-act="voiceKnockTest">🧪 시험 — 10초 동안 톡톡 해 보기 (기록 안 함)</button>
        <button data-act="menu">← 메뉴</button></div>`);
  }
  if (typeof root.addEventListener === 'function') root.addEventListener('devicemotion', onMotion);
  root.GolfVoice = { listen, onResume, onRoundStart, setCont, menuHtml, onAct, run, say, spoken, vlog, isListening: () => listening, isLooping: () => loopWanted(), isBusy: () => busy };
})(typeof window !== 'undefined' ? window : globalThis);
