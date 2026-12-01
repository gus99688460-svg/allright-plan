// 올라잇짐 매출계획서 — 센터 전체(7명) 합계 로직
// 규칙
//   1) 합산은 각 트레이너 compute() summary 의 '합산 가능한 원값'(금액·인원·건수)만 더한다.
//   2) 센터 비율(달성률·전환율·객단가·세션단가)은 그 합계로 다시 나눈다. 분모 0 또는 없음 → '' (엑셀과 동일)
//   3) 아무도 값을 안 적은 항목은 0 이 아니라 '' (빈칸)
//   4) 달성률은 '목표를 적은 트레이너'만 짝지어 계산 (목표 없는 사람의 매출이 분자에만 들어가 부풀려지는 것 방지)
// 이 파일 밖(대시보드)에서는 나눗셈·비율 계산을 하지 않는다.

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// 숫자만 더한다. 숫자가 하나도 없으면 ''
export function sumOf(values) {
  let s = 0, n = 0;
  for (const v of values) if (isNum(v)) { s += v; n++; }
  return n ? s : '';
}
// a / b. 둘 중 하나라도 숫자가 아니거나 b=0 이면 ''
export function ratio(a, b) {
  if (!isNum(a) || !isNum(b) || b === 0) return '';
  return a / b;
}
// 분모가 있는(숫자이고 0이 아닌) 쌍만 모아 Σ분자/Σ분모. 분자 빈칸은 0(엑셀 빈 칸 참조 규칙)
export function matchedRatio(pairs) {
  let a = 0, b = 0, n = 0;
  for (const [x, y] of pairs) {
    if (!isNum(y) || y === 0) continue;
    a += isNum(x) ? x : 0; b += y; n++;
  }
  return { value: n ? a / b : '', num: n ? a : '', den: n ? b : '', n };
}

// entries: [{ id, plan, c }]  c = compute() 결과 (계획서 없으면 null)
export function centerSummary(entries) {
  const L = entries.filter((e) => e && e.c);
  const pick = (fn) => L.map((e) => { try { return fn(e.c); } catch { return ''; } });
  const S = (fn) => sumOf(pick(fn));

  // ── 전월 실적 (04) ──
  const total = S((c) => c.s04.summary.total);
  const newSales = S((c) => c.s04.summary.newSales);
  const renewSales = S((c) => c.s04.summary.renewSales);
  const etcSales = S((c) => c.s04.summary.etcSales);
  const newCount = S((c) => c.s04.summary.newCount);
  const renewCount = S((c) => c.s04.summary.renewCount);
  const regCount = S((c) => c.s04.summary.regCount);
  const sessions = S((c) => c.s01.summary.sessions + c.s02.summary.sessions);
  const nrSales = S((c) => c.s04.summary.newSales + c.s04.summary.renewSales);
  const ach = matchedRatio(pick((c) => [c.s04.summary.total, c.s04.summary.prevTarget]));
  const prevTarget = S((c) => c.s04.summary.prevTarget);
  const otCount = S((c) => c.s03.ot.otCount);
  const otConv = S((c) => c.s03.ot.otConv);
  const refund = S((c) => c.s03.loss.refundSum);
  const broken = S((c) => c.s03.loss.brokenSum);
  const lossTotal = S((c) => c.s03.loss.lossTotal);
  const prev = {
    total, prevTarget, newSales, renewSales, etcSales, newCount, renewCount, regCount, sessions,
    achieve: ach.value, achieveNum: ach.num, achieveDen: ach.den, targetN: ach.n,
    ticket: ratio(total, regCount),               // 엑셀 04!D22 = 총매출 / 총 등록인원
    newTicket: ratio(newSales, newCount),
    renewTicket: ratio(renewSales, renewCount),
    unitPrice: ratio(nrSales, sessions),         // 04!D23 = (신규+재등록) / 등록 세션 합
    otCount, otConv, convRate: ratio(otConv, otCount),
    refund, broken, lossTotal,
    memberCount: S((c) => c.s04.summary.memberCount),
    exp30: S((c) => c.s04.summary.exp30),
  };

  // ── 이번 달 계획 (07·08) ──
  const cur = {
    target: S((c) => c.s07.summary.total),
    newT: S((c) => c.s07.summary.newT),
    renewT: S((c) => c.s07.summary.renewT),
    etcT: S((c) => c.s07.summary.etcT),
    gap: S((c) => c.s07.summary.gap),
    needMembers: S((c) => c.s07.summary.needMembers),
    needOT: S((c) => c.s07.summary.needOT),
    renewExpected: S((c) => c.s08.summary.expectedSum),
    renewWeighted: S((c) => c.s08.summary.weighted),
    highRisk: S((c) => c.s08.summary.highRisk),
    expiredCount: S((c) => c.s05.summary.count),
    targetN: pick((c) => c.s07.summary.total).filter(isNum).length,
  };

  // ── 최근 3개월 추이 (06) : 열 c=3개월 전, d=2개월 전, e=전월 ──
  const rowVal = (c, key, col) => { const r = c.s06.rows.find((x) => x.key === key); const v = r ? r[col] : ''; return isNum(v) ? v : ''; };
  const months = ['c', 'd', 'e'].map((col) => {
    const t = pick((c) => rowVal(c, 'total', col));
    const g = pick((c) => rowVal(c, 'target', col));
    const a = matchedRatio(L.map((_, i) => [t[i], g[i]]));
    return {
      total: sumOf(t),
      target: sumOf(g.map((v) => (v === 0 ? '' : v))),  // 목표 0(미입력) 은 합계에서 제외
      achieve: a.value, targetN: a.n,
      newSales: sumOf(pick((c) => rowVal(c, 'newSales', col))),
      renewSales: sumOf(pick((c) => rowVal(c, 'renewSales', col))),
      n: t.filter(isNum).length,
    };
  });
  const labels = L.length ? L[0].c.s06.labels : ['', '', ''];

  const errors = sumOf(pick((c) => c.warnings.filter((w) => w.level === 'error').length));
  return {
    planCount: L.length,
    submittedCount: L.filter((e) => e.plan && e.plan.submitted).length,
    prev, cur, trend: { labels, months }, errors,
  };
}
