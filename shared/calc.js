// 올라잇짐 월 매출계획서 v22 — 계산 엔진
// 원본 엑셀 수식을 1:1로 옮긴 것. 입력·관리자 두 사이트가 이 파일 하나만 쓴다.
//
// 엑셀 의미 규칙(그대로 재현):
//   - 빈 칸 참조는 산술에서 0  (예: '04'!C7 이 비면 06!E8 = 0)
//   - IFERROR(...,"") 는 0으로 나누기/문자 연산 오류 시 '' (빈칸)
//   - 수식이 돌려준 '' 는 산술에 쓰면 오류(#VALUE!) → 상위 IFERROR 에서 ''
//   - AVERAGE 는 범위 안의 빈칸·'' 를 무시, 남는 값이 없으면 오류
//
// 결과 값 표기: 숫자 | 문자열 | '' (엑셀의 빈 결과)
// compute() 가 돌려주는 cells 맵은 '시트명!셀주소' → 값. 엑셀 계산값과 칸 단위로 대조할 때 쓴다.

import { TABLES, FORMS } from './schema.js?v=20261201b';

// ───────── 기본 도우미 ─────────
export const isBlank = (v) => v === null || v === undefined || v === '';
const num = (v) => (isBlank(v) ? 0 : Number(v));          // 빈칸 참조 → 0
const isErr = (v) => v === ERR;
const ERR = Symbol('err');                                 // 엑셀 오류값(#DIV/0!, #VALUE!)

// 수식 결과('' 포함)를 산술에 넣을 때: '' 나 문자는 #VALUE!
function arith(v) {
  if (v === ERR) return ERR;
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return v;
  if (v === '') return ERR;
  const n = Number(v);
  return Number.isFinite(n) ? n : ERR;
}
function div(a, b) {
  const x = arith(a), y = arith(b);
  if (x === ERR || y === ERR || y === 0) return ERR;
  return x / y;
}
const iferr = (v) => (v === ERR || (typeof v === 'number' && !Number.isFinite(v)) ? '' : v);

// 엑셀 ROUNDUP(x,0) — 15자리 정밀도로 먼저 정리해 부동소수 꼬리(3.0000000000000004) 방지
function roundup0(x) {
  if (x === ERR) return ERR;
  const v = Number(Number(x).toPrecision(15));
  return v >= 0 ? Math.ceil(v) : -Math.ceil(-v);
}
// AVERAGE: 숫자만 평균, 없으면 오류
function average(list) {
  const ns = list.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!ns.length) return ERR;
  return ns.reduce((s, v) => s + v, 0) / ns.length;
}
const sum = (list) => list.reduce((s, v) => s + (typeof v === 'number' ? v : (isBlank(v) ? 0 : (Number.isFinite(Number(v)) ? Number(v) : 0))), 0);
const filled = (v) => !isBlank(v) && String(v).trim() !== '';

// 날짜: 'YYYY-MM-DD' ↔ 일련번호(UTC 일수). 경과일 계산은 차이만 쓰므로 기준점 무관.
export function dayNum(s) {
  if (isBlank(s)) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
  if (!m) return null;
  return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000);
}
export function todayStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
// 'YYYY-MM' 에 n개월 더하기
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
const monthLabel = (ym) => `${Number(ym.split('-')[1])}월`;

// 엑셀 TEXT(x,"#,##0") — 반올림은 0에서 먼 쪽
export function fmtInt(x) {
  const r = x < 0 ? -Math.round(-x) : Math.round(x);
  return r.toLocaleString('en-US');
}

// ───────── 행 표 공통 ─────────
const rowsOf = (plan, key) => (Array.isArray(plan[key]) ? plan[key] : []).slice(0, TABLES[key].excel.maxRows);
const colOf = (key, field) => TABLES[key].cols.find((c) => c.key === field).col;
const excelRow = (key, i) => TABLES[key].excel.startRow + i;

// ═════════════════════════════════════════════════════════
// 실적 핵심(01~04): 이전 달 계획서의 '전월 실적'을 뽑을 때도 쓰인다.
// ═════════════════════════════════════════════════════════
function computeCore(plan, cells, today) {
  const out = {};

  // ── 01 신규매출 ──
  {
    const rows = rowsOf(plan, 's01');
    const S = TABLES.s01.excel.sheet;
    const rowOut = rows.map((r, i) => {
      const unitPrice = iferr(div(r.amount, r.sessions));
      cells[`${S}!H${excelRow('s01', i)}`] = unitPrice;
      return { unitPrice };
    });
    const count = rows.filter((r) => filled(r.name)).length;
    const total = sum(rows.map((r) => r.amount));
    const sessions = sum(rows.map((r) => r.sessions));
    const s = {
      count, total, sessions,
      avgTicket: iferr(div(total, count)),
      avgUnit: iferr(div(total, sessions)),
      unpaid: sum(rows.map((r) => r.unpaid)),
    };
    Object.assign(cells, { [`${S}!B6`]: s.count, [`${S}!C6`]: s.total, [`${S}!E6`]: s.sessions, [`${S}!G6`]: s.avgTicket, [`${S}!I6`]: s.avgUnit, [`${S}!K6`]: s.unpaid });
    out.s01 = { summary: s, rows: rowOut };
  }

  // ── 02 재등록매출 ──
  {
    const rows = rowsOf(plan, 's02');
    const S = TABLES.s02.excel.sheet;
    const rowOut = rows.map((r, i) => {
      const unitPrice = iferr(div(r.amount, r.sessions));
      cells[`${S}!J${excelRow('s02', i)}`] = unitPrice;
      return { unitPrice };
    });
    const count = rows.filter((r) => filled(r.name)).length;
    const total = sum(rows.map((r) => r.amount));
    const sessions = sum(rows.map((r) => r.sessions));
    const s = {
      count, total, sessions,
      avgTicket: iferr(div(total, count)),
      avgUnit: iferr(div(total, sessions)),
      avgRemain: iferr(average(rows.map((r) => (isBlank(r.remainAtPay) ? null : Number(r.remainAtPay))))),
      unpaid: sum(rows.map((r) => r.unpaid)),
    };
    Object.assign(cells, { [`${S}!B6`]: s.count, [`${S}!C6`]: s.total, [`${S}!E6`]: s.sessions, [`${S}!G6`]: s.avgTicket, [`${S}!I6`]: s.avgUnit, [`${S}!K6`]: s.avgRemain, [`${S}!M6`]: s.unpaid });
    out.s02 = { summary: s, rows: rowOut };
  }

  // ── 03 환불·부러짐 + OT ──
  {
    const S = TABLES.s03r.excel.sheet;
    const lr = rowsOf(plan, 's03r');
    const isRefund = (r) => typeof r.lossType === 'string' && r.lossType.startsWith('환불');
    const isBroken = (r) => typeof r.lossType === 'string' && r.lossType.startsWith('부러짐');
    const refundCount = lr.filter(isRefund).length;
    const refundSum = sum(lr.filter(isRefund).map((r) => r.amount));
    const brokenCount = lr.filter(isBroken).length;
    const brokenSum = sum(lr.filter(isBroken).map((r) => r.amount));
    const loss = { refundCount, refundSum, brokenCount, brokenSum, lossTotal: refundSum + brokenSum };
    Object.assign(cells, { [`${S}!B6`]: refundCount, [`${S}!C6`]: refundSum, [`${S}!E6`]: brokenCount, [`${S}!F6`]: brokenSum, [`${S}!H6`]: loss.lossTotal });

    const ot = rowsOf(plan, 's03o');
    const otCount = ot.filter((r) => filled(r.name)).length;
    const otConv = ot.filter((r) => r.result === '등록').length;
    const o = { otCount, otConv, convRate: iferr(div(otConv, otCount)), regSum: sum(ot.map((r) => r.amount)) };
    Object.assign(cells, { [`${S}!B45`]: o.otCount, [`${S}!D45`]: o.otConv, [`${S}!F45`]: o.convRate, [`${S}!H45`]: o.regSum });
    out.s03 = { loss, ot: o };
  }

  // ── 04 전월실적 ──
  {
    const S = FORMS.s04.sheet;
    const f = plan.s04 || {};
    const prevTarget = isBlank(f._prevTargetEff) ? f.prevTarget : f._prevTargetEff; // 자동연결 값이 있으면 그것
    const newSales = out.s01.summary.total;
    const renewSales = out.s02.summary.total;
    const total = newSales + renewSales + num(f.etcSales);
    const achieve = iferr(div(total, isBlank(prevTarget) ? null : Number(prevTarget)));
    const refund = out.s03.loss.refundSum;
    const broken = out.s03.loss.brokenSum;
    const net = total - refund;
    const newCount = out.s01.summary.count;
    const renewCount = out.s02.summary.count;
    const regCount = newCount + renewCount;
    const sessionsSum = out.s01.summary.sessions + out.s02.summary.sessions;

    // 보유회원 명단
    const mem = rowsOf(plan, 's04m');
    const MS = TABLES.s04m.excel.sheet;
    const bandOf = (q) => {
      if (isBlank(q)) return '';
      const n = Number(q);
      return n <= 5 ? '0~5회' : n <= 10 ? '6~10회' : n <= 20 ? '11~20회' : '21회 이상';
    };
    const memRows = mem.map((r, i) => {
      const band = bandOf(r.remain);
      cells[`${MS}!R${excelRow('s04m', i)}`] = band;
      return { band };
    });
    const memberCount = mem.filter((r) => filled(r.name)).length; // N77
    const t = dayNum(today);
    const exp30 = mem.filter((r) => { const d = dayNum(r.expiry); return d !== null && d >= t && d <= t + 30; }).length;

    const ages = ['10대', '20대', '30대', '40대', '50대', '60대 이상'];
    const ageCnt = ages.map((a) => mem.filter((r) => r.ageBand === a).length);
    const genders = ['남', '여'];
    const gCnt = genders.map((g) => mem.filter((r) => r.gender === g).length);
    const bands = ['0~5회', '6~10회', '11~20회', '21회 이상'];
    const bCnt = bands.map((b) => memRows.filter((r) => r.band === b).length);
    const ratio = (n) => iferr(div(n, memberCount));
    const gSum = gCnt[0] + gCnt[1];
    const bSum = bCnt.reduce((a, b) => a + b, 0);
    const avgAge = iferr(div(ageCnt[0] * 15 + ageCnt[1] * 25 + ageCnt[2] * 35 + ageCnt[3] * 45 + ageCnt[4] * 55 + ageCnt[5] * 65, memberCount));
    // 엑셀 Q78 은 명단이 비어도 '10대'를 보여준다(MAX=0 매칭). 웹은 명단이 있을 때만 표시.
    let topAge = '';
    if (memberCount > 0) { const mx = Math.max(...ageCnt); topAge = ages[ageCnt.indexOf(mx)]; }
    const avgRemain = iferr(average(mem.map((r) => (isBlank(r.remain) ? null : Number(r.remain)))));
    const check = memberCount === 0 ? '위 명단을 입력하세요'
      : (memberCount === gSum && memberCount === bSum ? `OK · 총 ${memberCount}명 (미입력 항목 없음)` : '⚠ 명단에 나이대·성별·잔여세션이 빠진 줄이 있습니다');

    const s = {
      baseMonth: plan.month ? addMonths(plan.month, -1) : '',
      prevTarget: isBlank(prevTarget) ? '' : Number(prevTarget),
      total, newSales, renewSales, etcSales: isBlank(f.etcSales) ? '' : Number(f.etcSales),
      achieve, refund, broken, receivable: isBlank(f.receivable) ? '' : Number(f.receivable), net,
      newCount, renewCount, regCount,
      newTicket: iferr(div(newSales, newCount)),
      renewTicket: iferr(div(renewSales, renewCount)),
      ticket: iferr(div(total, regCount)),
      unitPrice: iferr(div(newSales + renewSales, sessionsSum)),
      weeklyClasses: isBlank(f.weeklyClasses) ? '' : Number(f.weeklyClasses),
      memberCount, exp30,
      dist: {
        age: ages.map((a, i) => ({ label: a, n: ageCnt[i], ratio: ratio(ageCnt[i]) })),
        gender: genders.map((g, i) => ({ label: g, n: gCnt[i], ratio: ratio(gCnt[i]) })),
        band: bands.map((b, i) => ({ label: b, n: bCnt[i], ratio: ratio(bCnt[i]) })),
        ageTotal: memberCount, ageTotalRatio: memberCount === 0 ? '' : 1,
        genderTotal: gSum, genderTotalRatio: ratio(gSum),
        bandTotal: bSum, bandTotalRatio: ratio(bSum),
        avgAge, topAge, avgRemain, check,
      },
    };
    Object.assign(cells, {
      [`${S}!D8`]: s.total, [`${S}!D9`]: s.newSales, [`${S}!D10`]: s.renewSales, [`${S}!D12`]: s.achieve,
      [`${S}!D13`]: s.refund, [`${S}!D14`]: s.broken, [`${S}!D16`]: s.net,
      [`${S}!D17`]: s.newCount, [`${S}!D18`]: s.renewCount, [`${S}!D19`]: s.regCount,
      [`${S}!D20`]: s.newTicket, [`${S}!D21`]: s.renewTicket, [`${S}!D22`]: s.ticket, [`${S}!D23`]: s.unitPrice,
      [`${S}!D25`]: s.memberCount, [`${S}!D26`]: s.exp30,
    });
    ages.forEach((a, i) => { cells[`${S}!N${71 + i}`] = ageCnt[i]; cells[`${S}!O${71 + i}`] = ratio(ageCnt[i]); });
    genders.forEach((g, i) => { cells[`${S}!Q${71 + i}`] = gCnt[i]; cells[`${S}!R${71 + i}`] = ratio(gCnt[i]); });
    bands.forEach((b, i) => { cells[`${S}!U${71 + i}`] = bCnt[i]; cells[`${S}!V${71 + i}`] = ratio(bCnt[i]); });
    Object.assign(cells, {
      [`${S}!N77`]: memberCount, [`${S}!O77`]: s.dist.ageTotalRatio, [`${S}!Q77`]: gSum, [`${S}!R77`]: ratio(gSum),
      [`${S}!U77`]: bSum, [`${S}!V77`]: ratio(bSum), [`${S}!N78`]: avgAge, [`${S}!Q78`]: topAge, [`${S}!U78`]: avgRemain, [`${S}!N79`]: check,
    });
    out.s04 = { summary: s, memRows };
  }
  return out;
}

// 이전 계획서에서 06시트용 '그 달 실적'을 뽑는다 (그 계획서의 04 = 그 계획서 기준 전월 실적)
function actualsOf(prevPlan, today) {
  if (!prevPlan) return null;
  const c = computeCore(prevPlan, {}, today);
  const s = c.s04.summary;
  return {
    total: s.total, newSales: s.newSales, renewSales: s.renewSales, refund: s.refund,
    newCount: s.newCount, renewCount: s.renewCount, otCount: c.s03.ot.otCount, otConv: c.s03.ot.otConv, members: s.memberCount,
  };
}
const targetsOf = (p) => (p && p.s07 ? { target: p.s07.total, newTarget: p.s07.newT, renewTarget: p.s07.renewT } : null);
const nb = (v) => (isBlank(v) ? null : Number(v));

// ═════════════════════════════════════════════════════════
// 전체 계산
//   plan : 이번 달 계획서 데이터 (plan.month = 'YYYY-MM' = 계획 대상 월)
//   ctx  : { today:'YYYY-MM-DD', prev1, prev2, prev3 }
//          prev1 = 지난달(M-1) 계획서, prev2 = M-2, prev3 = M-3 (없으면 null)
// ═════════════════════════════════════════════════════════
export function compute(plan, ctx = {}) {
  const today = ctx.today || todayStr();
  const cells = {};
  const { prev1 = null, prev2 = null, prev3 = null } = ctx;

  // ── 자동연결: 04 전월 목표 = 지난달 계획서의 07 총 목표 ──
  const p = JSON.parse(JSON.stringify(plan));
  p.s04 = p.s04 || {};
  const autoPrevTarget = prev1 && prev1.s07 && !isBlank(prev1.s07.total) ? Number(prev1.s07.total) : null;
  p.s04._prevTargetEff = autoPrevTarget;
  const sources = { prevTarget: autoPrevTarget !== null ? 'auto' : 'manual' };

  const core = computeCore(p, cells, today);
  const r = { ...core, sources, cells, warnings: [] };
  const s04 = core.s04.summary;

  // ── 05 PT 만료회원 ──
  {
    const S = TABLES.s05.excel.sheet;
    const t = dayNum(today);
    cells[`${S}!C5`] = today;
    const rows = rowsOf(p, 's05').map((row, i) => {
      const ex = dayNum(row.expiry), lc = dayNum(row.lastContact);
      const o = { daysSinceExpiry: ex === null ? '' : t - ex, daysSinceContact: lc === null ? '' : t - lc };
      cells[`${S}!E${excelRow('s05', i)}`] = o.daysSinceExpiry;
      cells[`${S}!I${excelRow('s05', i)}`] = o.daysSinceContact;
      return o;
    });
    const all = rowsOf(p, 's05');
    r.s05 = {
      rows,
      summary: {
        count: all.filter((x) => filled(x.name)).length,
        highPriority: all.filter((x) => x.priority === '상').length,
        proposeSum: sum(all.map((x) => x.proposePrice)),
      },
    };
  }

  // ── 06 최근 3개월 ──
  {
    const S = FORMS.s06.sheet;
    const s06 = p.s06 || {};
    const man = { m3: s06.m3 || {}, m2: s06.m2 || {}, prev: s06.prev || {} };
    const baseYM = addMonths(p.month, -1);         // 전월(실적 기준월)
    const labels = [monthLabel(addMonths(baseYM, -2)), monthLabel(addMonths(baseYM, -1)), monthLabel(baseYM)];
    cells[`${S}!C6`] = labels[0]; cells[`${S}!D6`] = labels[1]; cells[`${S}!E6`] = labels[2];

    // 열별 입력값: 자동(이전 계획서) 우선, 없으면 직접 입력
    const act2 = actualsOf(prev1, today);          // 2개월 전 실적 = 지난달 계획서의 04
    const act3 = actualsOf(prev2, today);          // 3개월 전 실적 = 2달 전 계획서의 04
    const tg2 = targetsOf(prev2);                  // 2개월 전 목표 = 2달 전 계획서의 07
    const tg3 = targetsOf(prev3);
    const tgE = targetsOf(prev1);                  // 전월 신규·재등록 목표 = 지난달 계획서의 07
    const src = { m3: {}, m2: {}, prev: {} };
    const pick = (col, key, autoVal) => {
      if (autoVal !== null && autoVal !== undefined && !isBlank(autoVal)) { src[col][key] = 'auto'; return Number(autoVal); }
      src[col][key] = 'manual';
      return nb(man[col][key]);
    };
    const C = {}, D = {};
    for (const f of FORMS.s06.monthFields) {
      const k = f.key;
      const isT = k === 'target' || k === 'newTarget' || k === 'renewTarget';
      C[k] = pick('m3', k, isT ? (tg3 && tg3[k]) : (act3 && act3[k]));
      D[k] = pick('m2', k, isT ? (tg2 && tg2[k]) : (act2 && act2[k]));
    }
    // 전월(E): 실적은 04 자동. E8 = '04'!C7 (빈칸이면 0). E11·E14 는 엑셀에서 직접 입력 칸.
    const E = {
      total: s04.total,
      target: isBlank(s04.prevTarget) ? 0 : s04.prevTarget,
      newSales: s04.newSales,
      newTarget: pick('prev', 'newTarget', tgE && tgE.newTarget),
      renewSales: s04.renewSales,
      renewTarget: pick('prev', 'renewTarget', tgE && tgE.renewTarget),
      refund: s04.refund,
      newCount: s04.newCount, renewCount: s04.renewCount,
      otCount: core.s03.ot.otCount, otConv: core.s03.ot.otConv,
      members: s04.memberCount,
    };
    r.sources.s06 = src;

    const rows = [];
    const put = (row, key, label, kind, c, d, e, withDelta = true) => {
      const o = { row, key, label, kind, c, d, e };
      if (withDelta) {
        o.delta = (isBlank(d) || isBlank(e)) ? '' : iferr(arith(e) === ERR || arith(d) === ERR ? ERR : arith(e) - arith(d));
        o.rate = (isBlank(d) || num(d) === 0) ? '' : iferr(div(arith(e) === ERR || arith(d) === ERR ? ERR : arith(e) - arith(d), d));
        o.trend = o.delta === '' ? '' : (o.delta > 0 ? '▲ 상승' : o.delta < 0 ? '▼ 하락' : '— 유지');
      }
      o.avg = iferr(average([c, d, e]));
      for (const [col, v] of [['C', c], ['D', d], ['E', e]]) if (!(col !== 'E' && kind === 'input')) cells[`${S}!${col}${row}`] = v === null ? '' : v;
      if (withDelta) { cells[`${S}!F${row}`] = o.delta; cells[`${S}!G${row}`] = o.rate; cells[`${S}!H${row}`] = o.trend; }
      cells[`${S}!I${row}`] = o.avg;
      rows.push(o);
      return o;
    };
    // 엑셀 수식 E7 등은 셀 참조라 빈칸이 0 — 위 E 값들은 이미 숫자.
    const ratioRow = (row, key, label, a, b) => {
      const c = iferr(div(a.c, b.c)), d = iferr(div(a.d, b.d)), e = iferr(div(a.e, b.e));
      return put(row, key, label, 'calc', c, d, e, false);
    };
    const r7 = put(7, 'total', '총매출', 'input', C.total, D.total, E.total);
    const r8 = put(8, 'target', '├ 총 목표매출', 'input', C.target, D.target, E.target);
    ratioRow(9, 'targetRate', '└ 총 목표 달성률', r7, r8);
    const r10 = put(10, 'newSales', '신규매출', 'input', C.newSales, D.newSales, E.newSales);
    const r11 = put(11, 'newTarget', '├ 신규 목표매출', 'input', C.newTarget, D.newTarget, E.newTarget);
    ratioRow(12, 'newRate', '└ 신규 목표 달성률', r10, r11);
    const r13 = put(13, 'renewSales', '재등록매출', 'input', C.renewSales, D.renewSales, E.renewSales);
    const r14 = put(14, 'renewTarget', '├ 재등록 목표매출', 'input', C.renewTarget, D.renewTarget, E.renewTarget);
    ratioRow(15, 'renewRate', '└ 재등록 목표 달성률', r13, r14);
    put(16, 'refund', '환불 금액', 'input', C.refund, D.refund, E.refund);
    const r17 = put(17, 'newCount', '신규 등록인원', 'input', C.newCount, D.newCount, E.newCount);
    const r18 = put(18, 'renewCount', '재등록 인원', 'input', C.renewCount, D.renewCount, E.renewCount);
    const calcRow = (row, key, label, fn) => put(row, key, label, 'calc', iferr(fn('c')), iferr(fn('d')), iferr(fn('e')));
    calcRow(19, 'newTicket', '신규 객단가', (k) => div(r10[k], r17[k]));
    calcRow(20, 'renewTicket', '재등록 객단가', (k) => div(r13[k], r18[k]));
    calcRow(21, 'ticket', '전체 객단가', (k) => {
      const a = arith(r17[k]), b = arith(r18[k]);
      return a === ERR || b === ERR ? ERR : div(r7[k], a + b);
    });
    const r22 = put(22, 'otCount', 'OT 진행 인원', 'input', C.otCount, D.otCount, E.otCount);
    const r23 = put(23, 'otConv', 'OT 등록 전환 인원', 'input', C.otConv, D.otConv, E.otConv);
    calcRow(24, 'otRate', 'OT 전환율 (인원 기준)', (k) => div(r23[k], r22[k]));
    put(25, 'members', '월말 보유 회원수', 'input', C.members, D.members, E.members);
    // 직접 입력 칸(C·D, E11·E14)은 cells 에 입력값으로도 남긴다 (엑셀 내보내기용)
    for (const o of rows) if (o.kind === 'input') { cells[`${S}!C${o.row}`] = o.c === null ? '' : o.c; cells[`${S}!D${o.row}`] = o.d === null ? '' : o.d; }
    r.s06 = { labels, rows };
  }

  // ── 08 리뉴 예상 (07 보다 먼저: 07이 참조) ──
  {
    const S = TABLES.s08.excel.sheet;
    const rows = rowsOf(p, 's08');
    const s = {
      count: rows.filter((x) => filled(x.name)).length,
      expectedSum: sum(rows.map((x) => x.expectedAmount)),
      highRisk: rows.filter((x) => x.risk === '상').length,
      over50: rows.filter((x) => ['90%', '70%', '50%'].includes(x.chance)).length,
      weighted: sum(rows.map((x) => num(x.expectedAmount) * (parseInt(x.chance, 10) || 0) / 100)), // 웹 추가 지표(가능성 가중)
    };
    Object.assign(cells, { [`${S}!B6`]: s.count, [`${S}!C6`]: s.expectedSum, [`${S}!E6`]: s.highRisk });
    r.s08 = { summary: s };
  }

  // ── 07 목표매출 구성 ──
  {
    const S = FORMS.s07.sheet;
    const f = p.s07 || {};
    const C8 = nb(f.total), C9 = nb(f.newT), C10 = nb(f.renewT), C11 = nb(f.etcT), C13 = nb(f.newCount);
    const C14 = core.s03.ot.otCount, C15 = core.s03.ot.otConv, C16 = nb(f.otAssigned), C17 = nb(f.otHeld);
    const D19 = num(C8) === 0 ? '' : (num(C9) + num(C10) + num(C11) === num(C8) ? 'OK · 합계 일치' : '⚠ 신규+리뉴+기타가 총 목표와 다릅니다');
    const D20 = r.s08.summary.over50;
    const D21 = iferr(div(num(C8), num(C13) + D20));
    const D22 = iferr(div(C15, C14));
    const D23 = iferr(div(num(C17), num(C16)));
    const D25 = C8 === null ? '' : C8;
    const D26 = r.s08.summary.expectedSum;
    const D27 = C8 === null ? '' : Math.max(D25 - D26, 0);
    const D28 = iferr(div(D27, D25));
    const D29 = C8 === null ? '' : num(C9) + num(C11);
    const D30 = C8 === null ? '' : (D29 >= D27 ? 'OK · 신규+기타 목표로 부족매출을 덮고 있음' : `⚠ 부족매출 중 ${fmtInt(D27 - D29)}원은 아직 채울 계획이 없습니다`);
    const D32 = s04.ticket;
    const D33 = iferr(roundup0(div(D27, D32)));
    const D34 = iferr(roundup0(div(D33, D22)));
    const D35 = (C8 === null || D27 === '' || D33 === '' || D34 === '')
      ? '↑ [1단계] 금액과 [2단계] OT 인원을 채우면 여기에 한 줄로 정리됩니다'
      : `부족한 ${fmtInt(D27)}원을 채우려면 → 회원 ${D33}명 더 등록 → OT ${D34}건을 진행해야 합니다`;
    const s = {
      total: C8 === null ? '' : C8, newT: C9 === null ? '' : C9, renewT: C10 === null ? '' : C10, etcT: C11 === null ? '' : C11,
      otCount: C14, otConv: C15,
      sumCheck: D19, renewCount: D20, targetTicket: D21, otRate: D22, otHoldRate: D23,
      gapA: D25, gapB: D26, gap: D27, gapRatio: D28, coverPlan: D29, coverCheck: D30,
      avgTicket: D32, needMembers: D33, needOT: D34, oneLine: D35,
      renewPctOf08: iferr(div(num(C10), D26)), // 웹 추가: 리뉴 목표가 08 합계의 몇 %인가
    };
    Object.assign(cells, {
      [`${S}!C14`]: C14, [`${S}!C15`]: C15, [`${S}!D19`]: D19, [`${S}!D20`]: D20, [`${S}!D21`]: D21, [`${S}!D22`]: D22, [`${S}!D23`]: D23,
      [`${S}!D25`]: D25, [`${S}!D26`]: D26, [`${S}!D27`]: D27, [`${S}!D28`]: D28, [`${S}!D29`]: D29, [`${S}!D30`]: D30,
      [`${S}!D32`]: D32, [`${S}!D33`]: D33, [`${S}!D34`]: D34, [`${S}!D35`]: D35,
    });
    r.s07 = { summary: s };
  }

  // ── 09 신규·OT·플로팅 ──
  {
    const S = TABLES.s09.excel.sheet;
    const rows = rowsOf(p, 's09');
    const by = (t) => rows.filter((x) => x.type === t).length;
    const s = {
      newOT: by('신규 OT'), oldOT: by('기존 OT'), floating: by('플로팅'), trial: by('PT체험'), consult: by('PT상담'),
      expectedSum: sum(rows.map((x) => x.expectedAmount)),
      count: rows.filter((x) => filled(x.name)).length,
    };
    Object.assign(cells, { [`${S}!B6`]: s.newOT, [`${S}!C6`]: s.oldOT, [`${S}!D6`]: s.floating, [`${S}!E6`]: s.trial, [`${S}!F6`]: s.consult, [`${S}!G6`]: s.expectedSum });
    r.s09 = { summary: s };
  }

  // ── 10 주차별 계획 ──
  {
    const S = FORMS.s10.sheet;
    const weeks = (p.s10 && Array.isArray(p.s10.weeks) ? p.s10.weeks : []).slice(0, 5);
    const B12 = sum(weeks.map((w) => w && w.target));
    const C12 = sum(weeks.map((w) => w && w.newT));
    const D12 = sum(weeks.map((w) => w && w.renewT));
    const goal = num(p.s07 && p.s07.total);
    const B13 = goal === 0 ? '07시트 목표를 먼저 입력하세요'
      : (B12 === goal ? 'OK · 07시트 목표와 일치' : `⚠ 주차 합계 ${fmtInt(B12)}원 ≠ 07시트 목표 ${fmtInt(goal)}원`);
    const B14 = B12 === 0 ? '' : (C12 + D12 === B12 ? '' : '⚠ 신규+리뉴 합계가 주차별 목표매출 합계와 다릅니다');
    Object.assign(cells, { [`${S}!B12`]: B12, [`${S}!C12`]: C12, [`${S}!D12`]: D12, [`${S}!B13`]: B13, [`${S}!B14`]: B14 });
    r.s10 = { summary: { target: B12, newT: C12, renewT: D12, check: B13, splitCheck: B14 } };
  }

  // ── 11 주간 행동 목표 ──
  {
    const S = FORMS.s11.sheet;
    const s11 = p.s11 || {};
    const W = isBlank(s11.weeks) ? 0 : Number(s11.weeks);
    const items = FORMS.s11.items.map((it) => {
      const goal = s11.goals ? s11.goals[it.key] : null;
      const acts = (s11.actuals && s11.actuals[it.key]) || [];
      const H = sum(acts.slice(0, 5));
      const I = (!isBlank(goal) && Number.isFinite(Number(goal))) ? Number(goal) * W : '';
      const J = iferr(div(H, I));
      cells[`${S}!H${it.row}`] = H; cells[`${S}!I${it.row}`] = I; cells[`${S}!J${it.row}`] = J;
      return { key: it.key, label: it.label, actual: H, monthGoal: I, rate: J };
    });
    r.s11 = { items };
  }

  // ── 경고(엑셀의 ⚠ 문구) + 웹 추가 점검 ──
  const W = r.warnings;
  const warn = (tab, msg, level = 'error') => W.push({ tab, msg, level });
  if (String(r.s07.summary.sumCheck).startsWith('⚠')) warn('s07', r.s07.summary.sumCheck);
  if (String(r.s07.summary.coverCheck).startsWith('⚠')) warn('s07', r.s07.summary.coverCheck);
  if (String(r.s10.summary.check).startsWith('⚠')) warn('s10', r.s10.summary.check);
  if (String(r.s10.summary.splitCheck).startsWith('⚠')) warn('s10', r.s10.summary.splitCheck);
  if (String(s04.dist.check).startsWith('⚠')) warn('s04', s04.dist.check);
  // 이름 없이 숫자만 적힌 줄 — 엑셀에선 인원수엔 빠지고 금액엔 합산되는 숨은 오류
  for (const key of Object.keys(TABLES)) {
    rowsOf(p, key).forEach((row, i) => {
      if (filled(row.name)) return;
      const hasData = TABLES[key].cols.some((c) => c.type !== 'auto' && c.key !== 'name' && filled(row[c.key]));
      if (hasData) warn(key === 's03r' || key === 's03o' ? 's03' : key === 's04m' ? 's04' : key, `${TABLES[key].short} ${i + 1}번째 줄: 회원명이 비어 있습니다 (인원수에서 빠지고 금액만 합산됨)`);
    });
  }
  // 분홍칸(핵심 서술) 너무 짧음 — 엑셀 '한 줄 답변 반려' 규칙의 웹 점검
  const SHORT = 40;
  r.quality = { shortCore: 0, coreTotal: 0 };
  for (const key of Object.keys(TABLES)) {
    rowsOf(p, key).forEach((row, i) => {
      if (!filled(row.name)) return;
      for (const c of TABLES[key].cols) {
        if (!c.core) continue;
        r.quality.coreTotal++;
        const len = String(row[c.key] || '').trim().length;
        if (len < SHORT) {
          r.quality.shortCore++;
          warn(key === 's03r' || key === 's03o' ? 's03' : key === 's04m' ? 's04' : key, `${TABLES[key].short} · ${row.name} · [${c.label}] ${len === 0 ? '비어 있음' : '너무 짧음(' + len + '자)'}`, 'soft');
        }
      }
    });
  }
  return r;
}

// ───────── 표시용 서식 (엑셀 셀 서식과 동일한 모양) ─────────
export function fmt(v, kind) {
  if (v === '' || v === null || v === undefined) return '';
  if (typeof v !== 'number') return String(v);
  switch (kind) {
    case 'won': return fmtInt(v) + '원';
    case 'man': return fmtMan(v);
    case 'pct1': return (Math.round(v * 1000) / 10).toFixed(1) + '%';
    case 'pct0': return fmtInt(v * 100) + '%';
    case 'people': return fmtInt(v) + '명';
    case 'count': return fmtInt(v) + '건';
    case 'times': return fmtInt(v) + '회';
    case 'times1': return v.toFixed(1) + '회';
    case 'age1': return v.toFixed(1) + '세';
    case 'days': return fmtInt(v) + '일';
    case 'ea': return fmtInt(v) + '개';
    case 'dec1': return v.toFixed(1);
    case 'int': return fmtInt(v);
    default: return String(v);
  }
}
// 금액 한글 보조표기: 1300000 → '130만원', 14230000 → '1,423만원'
export function fmtMan(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  const man = v / 10000;
  if (Math.abs(man) < 1) return fmtInt(v) + '원';
  const r = Math.round(man * 10) / 10;
  return (Number.isInteger(r) ? r.toLocaleString('en-US') : r.toLocaleString('en-US', { maximumFractionDigits: 1 })) + '만원';
}
