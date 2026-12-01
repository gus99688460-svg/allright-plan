// 올라잇짐 매출계획서 — 관리자 사이트
import { TRAINERS, CENTER_NAME, ADMIN_ID } from '../shared/config.js?v=20261201b';
import * as DB from '../shared/db.js?v=20261201b';
import { compute, fmt, addMonths, todayStr } from '../shared/calc.js?v=20261201b';
import { TAB_ORDER } from '../shared/schema.js?v=20261201b';
import { centerSummary } from './center.js?v=20261201b';
import { renderDetail, bindRowToggle, kpi } from './detail.js?v=20261201b';
import { chartSales, chartTargets, chartTrend, legend } from './charts.js?v=20261201b';
import { downloadPlanXlsx, loadExcelJS, saveBlob, XLSX_MIME } from '../shared/excel.js?v=20261201b';
import { esc, isNum, F, W, MAN, DASH, rateTone, toMs, fmtTime, statusOf, monthNum, debounceRaf } from './util.js?v=20261201b';

const $app = document.getElementById('app');
const TAB_LABEL = Object.fromEntries(TAB_ORDER.map((t) => [t.id, t.label]));

const S = {
  authed: false,
  month: todayStr().slice(0, 7),
  view: 'dash', tid: null,
  plans: {}, entries: [], center: null, loaded: false, error: '',
  sort: { key: null, dir: -1 },
  today: todayStr(),
};
const prevCache = new Map();   // `${id}|${month}` → Promise<{prev1,prev2,prev3}>
let unwatch = null, seq = 0;

const monthInfo = (m) => ({ label: `${monthNum(addMonths(m, -1))}월 실적 · ${monthNum(m)}월 계획`, prev: monthNum(addMonths(m, -1)), cur: monthNum(m) });

// ───────── 라우팅: #/2026-12 · #/2026-12/t/cho · #/accounts ─────────
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  if (h === 'accounts') return { view: 'accounts' };
  const m = /^(\d{4}-\d{2})(?:\/t\/([\w-]+))?$/.exec(h);
  if (m) return { view: m[2] ? 'detail' : 'dash', month: m[1], tid: m[2] || null };
  return { view: 'dash' };
}
function go(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
function route() {
  const r = parseHash();
  S.view = r.view; S.tid = r.tid || null;
  if (r.month && r.month !== S.month) { S.month = r.month; subscribe(); }
  render();
  if (r.view !== 'detail') return;
  window.scrollTo(0, 0);
}

// ───────── 데이터 ─────────
function subscribe() {
  if (unwatch) { try { unwatch(); } catch {} }
  S.loaded = false; S.plans = {}; S.entries = []; S.center = null; S.error = '';
  const month = S.month;
  try {
    unwatch = DB.watchMonthPlans(month, (plans) => onPlans(month, plans));
  } catch (e) { S.error = '불러오기 실패: ' + e.message; render(); }
}
function prevOf(id, month) {
  const k = `${id}|${month}`;
  if (!prevCache.has(k)) prevCache.set(k, DB.loadPrevPlans(id, month).catch((e) => { prevCache.delete(k); throw e; }));
  return prevCache.get(k);
}
async function onPlans(month, plans) {
  const my = ++seq;
  try {
    const ids = TRAINERS.map((t) => t.id).filter((id) => plans[id]);
    const prevs = await Promise.all(ids.map((id) => prevOf(id, month)));
    if (my !== seq || month !== S.month) return;
    const pm = Object.fromEntries(ids.map((id, i) => [id, prevs[i]]));
    S.today = todayStr();
    // 계산은 월 데이터가 바뀔 때만, 트레이너별 1회
    S.plans = plans;
    S.entries = TRAINERS.map((t) => {
      const plan = plans[t.id] || null;
      const c = plan ? compute(plan, { today: S.today, ...pm[t.id] }) : null;
      return { id: t.id, name: t.name, plan, c, status: statusOf(plan) };
    });
    S.center = centerSummary(S.entries);
    S.loaded = true; S.error = '';
  } catch (e) {
    console.error(e);
    S.error = '계획서를 불러오지 못했습니다: ' + (e.message || e);
  }
  renderSoon();
}

// ───────── 공통 틀 ─────────
const renderSoon = debounceRaf(() => render());
function shell(inner) {
  const months = [];
  for (let i = -12; i <= 2; i++) months.push(addMonths(todayStr().slice(0, 7), i));
  if (!months.includes(S.month)) months.push(S.month);
  months.sort();
  return `
  ${DB.configured ? '' : '<div class="demo">데모 모드 — Firebase 설정 전이라 이 브라우저에 저장된 샘플 데이터만 보입니다.</div>'}
  <header class="top">
    <div class="brand"><img class="logo-word" src="../shared/logo-word.svg" alt="ALLRIGHTGYM"><span>${esc(CENTER_NAME)} · 매출계획서 관리자</span></div>
    <nav class="tabs">
      <a href="#/${S.month}" class="${S.view !== 'accounts' ? 'on' : ''}">대시보드</a>
      <a href="#/accounts" class="${S.view === 'accounts' ? 'on' : ''}">계정 관리</a>
      <button class="btn ghost sm" data-act="logout">로그아웃</button>
    </nav>
  </header>
  ${S.view === 'accounts' ? '' : `<div class="monthbar">
    <button class="btn ghost" data-act="mprev" aria-label="이전 달">‹</button>
    <select id="msel" aria-label="계획 월">${months.map((m) => `<option value="${m}" ${m === S.month ? 'selected' : ''}>${monthInfo(m).label} (${m.slice(0, 4)})</option>`).join('')}</select>
    <button class="btn ghost" data-act="mnext" aria-label="다음 달">›</button>
    <span class="live" title="트레이너가 저장하면 바로 반영됩니다">● 실시간</span>
  </div>`}
  <main>${S.error ? `<div class="warnbox">${esc(S.error)}</div>` : ''}${inner}</main>`;
}

function render() {
  if (!S.authed) return;
  if (S.view === 'accounts') { $app.innerHTML = shell(renderAccounts()); return; }
  if (!S.loaded) { $app.innerHTML = shell('<div class="loading">불러오는 중…</div>'); return; }
  if (S.view === 'detail') {
    const i = S.entries.findIndex((e) => e.id === S.tid);
    const e = S.entries[i];
    if (!e) { $app.innerHTML = shell('<p class="empty">없는 트레이너입니다.</p>'); return; }
    if (!e.plan) { $app.innerHTML = shell(`<div class="dhead"><button class="btn ghost" data-act="back">← 대시보드</button></div><p class="empty big">${esc(e.name)} 트레이너는 ${esc(monthInfo(S.month).label)} 계획서를 아직 작성하지 않았습니다.</p>`); return; }
    const withPlan = S.entries.filter((x) => x.plan);
    const k = withPlan.indexOf(e);
    S.navPrev = withPlan[k - 1] || null; S.navNext = withPlan[k + 1] || null;
    $app.innerHTML = shell(`<div class="detail">${renderDetail({
      trainer: { id: e.id, name: e.name }, plan: e.plan, c: e.c, status: e.status, month: monthInfo(S.month),
      prevName: S.navPrev && S.navPrev.name, nextName: S.navNext && S.navNext.name, saved: fmtTime(toMs(e.plan.updatedAtMs)),
    })}</div>`);
    return;
  }
  $app.innerHTML = shell(renderDash());
}

// ───────── 대시보드 ─────────
// 비교표 열: get(e) = 엔진 결과 원값, kind = 표시 서식, center(C) = 센터 합계행 값
const COLS = [
  { key: 'total', label: '전월 매출', grp: 'p', kind: 'won', get: (c) => c.s04.summary.total, center: (C) => C.prev.total },
  { key: 'prevTarget', label: '전월 목표', grp: 'p', kind: 'won', get: (c) => c.s04.summary.prevTarget, center: (C) => C.prev.prevTarget },
  { key: 'achieve', label: '달성률', grp: 'p', kind: 'pct1', bar: true, get: (c) => c.s04.summary.achieve, center: (C) => C.prev.achieve },
  { key: 'newSales', label: '신규', grp: 'p', kind: 'won', get: (c) => c.s04.summary.newSales, center: (C) => C.prev.newSales },
  { key: 'renewSales', label: '재등록', grp: 'p', kind: 'won', get: (c) => c.s04.summary.renewSales, center: (C) => C.prev.renewSales },
  { key: 'ticket', label: '객단가', grp: 'p', kind: 'won', get: (c) => c.s04.summary.ticket, center: (C) => C.prev.ticket },
  { key: 'unitPrice', label: '세션단가', grp: 'p', kind: 'won', get: (c) => c.s04.summary.unitPrice, center: (C) => C.prev.unitPrice },
  { key: 'otCount', label: 'OT 진행', grp: 'p', kind: 'people', get: (c) => c.s03.ot.otCount, center: (C) => C.prev.otCount },
  { key: 'otConv', label: 'OT 전환', grp: 'p', kind: 'people', get: (c) => c.s03.ot.otConv, center: (C) => C.prev.otConv },
  { key: 'convRate', label: '전환율', grp: 'p', kind: 'pct1', get: (c) => c.s03.ot.convRate, center: (C) => C.prev.convRate },
  { key: 'loss', label: '환불·부러짐', grp: 'p', kind: 'won', neg: true, get: (c) => c.s03.loss.lossTotal, center: (C) => C.prev.lossTotal },
  { key: 'members', label: '보유회원', grp: 'p', kind: 'people', get: (c) => c.s04.summary.memberCount, center: (C) => C.prev.memberCount },
  { key: 'target', label: '이번 달 목표', grp: 'c', kind: 'won', get: (c) => c.s07.summary.total, center: (C) => C.cur.target },
  { key: 'gap', label: '부족매출', grp: 'c', kind: 'won', get: (c) => c.s07.summary.gap, center: (C) => C.cur.gap },
  { key: 'needOT', label: '필요 OT', grp: 'c', kind: 'count', get: (c) => c.s07.summary.needOT, center: (C) => C.cur.needOT },
  { key: 'renew08', label: '리뉴 예상', grp: 'c', kind: 'won', get: (c) => c.s08.summary.expectedSum, center: (C) => C.cur.renewExpected },
  { key: 'errors', label: '경고', grp: 'c', kind: 'count', get: (c) => c.warnings.filter((w) => w.level === 'error').length, center: (C) => C.errors },
];
const cell = (col, v) => {
  const kind = col.kind === 'won' ? 'int' : col.kind;
  if (col.bar) {
    const t = rateTone(v), w = isNum(v) ? Math.max(0, Math.min(1, v)) * 100 : 0;
    return `<span class="rbar ${t}"><span class="rtrack"><i style="width:${w}%"></i></span><b>${F(v, 'pct1')}</b></span>`;
  }
  if (col.key === 'errors') return isNum(v) && v > 0 ? `<span class="badge bad">${v}</span>` : (isNum(v) ? '<span class="muted">0</span>' : DASH);
  return F(v, kind);
};

function renderDash() {
  const C = S.center, P = C.prev, U = C.cur, mi = monthInfo(S.month);
  const done = S.entries.filter((e) => e.status.key === 'done' || e.status.key === 'edited').length;
  let h = `<h1 class="pagetitle">${esc(mi.label)} <small>${S.month.slice(0, 4)}년 · 계획서 ${C.planCount}/${TRAINERS.length}명 작성 · 제출 ${done}명</small></h1>`;

  // a. KPI
  const tone = rateTone(P.achieve);
  h += `<section class="block"><h2>센터 한눈에 <small>${mi.prev}월 실적 → ${mi.cur}월 계획 · 작성된 계획서 ${C.planCount}명 합계</small></h2><div class="kgrid">
    ${kpi(`${mi.prev}월 총매출`, MAN(P.total), `${F(P.total, 'won')}`)}
    ${kpi(`${mi.prev}월 목표 달성률`, F(P.achieve, 'pct1'), P.targetN ? `목표 ${F(P.achieveDen, 'won')} 대비 ${F(P.achieveNum, 'won')} · 목표 적은 ${P.targetN}명 기준` : '전월 목표를 적은 사람이 없습니다', tone)}
    ${kpi('신규 · 재등록 매출', `<span class="two"><span><em class="sw new"></em>${MAN(P.newSales)}</span><span><em class="sw renew"></em>${MAN(P.renewSales)}</span></span>`, `신규 ${F(P.newCount, 'people')} ${F(P.newSales, 'won')} · 재등록 ${F(P.renewCount, 'people')} ${F(P.renewSales, 'won')}`)}
    ${kpi('전체 객단가', F(P.ticket, 'won'), `총매출 ÷ 등록 ${F(P.regCount, 'people')}`)}
    ${kpi('평균 세션단가', F(P.unitPrice, 'won'), `회당 · 등록 세션 ${F(P.sessions, 'times')}`)}
    ${kpi('OT 전환율', F(P.convRate, 'pct1'), `OT ${F(P.otCount, 'people')} 중 ${F(P.otConv, 'people')} 등록`)}
    ${kpi('환불·부러짐 손실', MAN(P.lossTotal), `환불 ${F(P.refund, 'won')} · 부러짐 ${F(P.broken, 'won')}`, '', 'neg')}
    ${kpi(`${mi.cur}월 총 목표`, MAN(U.target), `${F(U.target, 'won')} · 목표 입력 ${U.targetN}/${TRAINERS.length}명`)}
    ${kpi(`${mi.cur}월 부족매출 합계`, MAN(U.gap), `아직 이름 없는 금액 · 필요 OT ${F(U.needOT, 'count')}`)}
    ${kpi('08 리뉴 예상 합계', MAN(U.renewExpected), `${F(U.renewExpected, 'won')} · 가능성 가중 ${MAN(U.renewWeighted)}`)}
  </div></section>`;

  // b. 제출 현황
  h += `<section class="block"><h2>제출 현황</h2><div class="chips">${S.entries.map((e) => {
    const err = e.c ? e.c.warnings.filter((w) => w.level === 'error').length : 0;
    const t = e.plan ? fmtTime(toMs(e.plan.updatedAtMs)) : '';
    return `<button class="pchip s-${e.status.key}" data-open="${e.id}" ${e.plan ? '' : 'disabled'}>
      <b>${esc(e.name)}</b><span class="st">${esc(e.status.label)}</span>
      <span class="meta">${t ? '저장 ' + esc(t) : '—'}${err ? ` · <em class="badtxt">⚠ ${err}</em>` : ''}</span></button>`;
  }).join('')}</div></section>`;

  // c. 비교표
  h += `<section class="block"><div class="bhead"><h2>트레이너 비교표 <small>머리글을 누르면 정렬 · 행을 누르면 상세 · 금액 단위 원</small></h2>
    <span class="sp"></span><button class="btn ghost sm" data-act="csv">CSV</button><button class="btn gold sm" data-act="cmpxlsx">비교표 엑셀</button></div>
    ${renderTable()}</section>`;

  // d. 차트
  const salesRows = S.entries.map((e) => ({
    name: e.name,
    newSales: e.c ? e.c.s04.summary.newSales : '', renewSales: e.c ? e.c.s04.summary.renewSales : '', etcSales: e.c ? e.c.s04.summary.etcSales : '',
    total: e.c ? e.c.s04.summary.total : '', target: e.c ? e.c.s04.summary.prevTarget : '',
  }));
  const tgtRows = [{ name: '센터', newT: U.newT, renewT: U.renewT, etcT: U.etcT, total: U.target, isCenter: true }]
    .concat(S.entries.map((e) => ({ name: e.name, newT: e.c ? e.c.s07.summary.newT : '', renewT: e.c ? e.c.s07.summary.renewT : '', etcT: e.c ? e.c.s07.summary.etcT : '', total: e.c ? e.c.s07.summary.total : '' })));
  const tr = C.trend.months.map((m, i) => ({ ...m, label: C.trend.labels[i] }));
  h += `<section class="block charts">
    <div class="card"><h3>${mi.prev}월 트레이너별 매출</h3>${legend(['new', 'renew', 'etc'], '<span><i class="tline"></i>전월 목표</span>')}${chartSales(salesRows)}</div>
    <div class="card"><h3>${mi.cur}월 목표 구성 <small>센터는 별도 축</small></h3><div class="legend"><span><i style="background:var(--c-new)"></i>신규</span><span><i style="background:var(--c-renew)"></i>리뉴</span><span><i style="background:var(--c-etc)"></i>기타</span></div>${chartTargets(tgtRows)}</div>
    <div class="card"><h3>최근 3개월 센터 추이 <small>06 시트 기준 · 자료 있는 사람 합계</small></h3><div class="legend"><span><i style="background:var(--c-total)"></i>총매출</span><span><i class="tline"></i>목표</span></div>${chartTrend(tr)}
      <p class="muted small">${tr.map((m) => `${esc(m.label)}: ${m.n}명 자료`).join(' · ')}</p></div>
  </section>`;

  // e. 놓치면 안 되는 것
  h += `<section class="block"><h2>놓치면 안 되는 것</h2>${renderAlerts()}</section>`;
  return h;
}

function sortedEntries() {
  const { key, dir } = S.sort;
  const list = S.entries.slice();
  if (!key) return list;
  const col = COLS.find((c) => c.key === key);
  const val = (e) => {
    if (key === 'name') return e.name;
    if (key === 'status') return ['none', 'draft', 'edited', 'done'].indexOf(e.status.key);
    return e.c ? col.get(e.c) : '';
  };
  return list.sort((a, b) => {
    const x = val(a), y = val(b);
    const bx = x === '' || x === null || x === undefined, by = y === '' || y === null || y === undefined;
    if (bx && by) return 0; if (bx) return 1; if (by) return -1;   // 빈칸은 항상 아래
    if (typeof x === 'string') return x.localeCompare(y, 'ko') * dir;
    return (x - y) * dir;
  });
}
function renderTable() {
  const C = S.center;
  const arrow = (k) => (S.sort.key === k ? (S.sort.dir > 0 ? ' ▲' : ' ▼') : '');
  let h = `<div class="tscroll cmp"><table class="ctable"><thead>
    <tr class="grp"><th class="stick"></th><th></th><th colspan="${COLS.filter((c) => c.grp === 'p').length}" class="gp">${monthInfo(S.month).prev}월 실적</th><th colspan="${COLS.filter((c) => c.grp === 'c').length}" class="gc">${monthInfo(S.month).cur}월 계획</th></tr>
    <tr><th class="stick sortable" data-sort="name">트레이너${arrow('name')}</th><th class="sortable" data-sort="status">상태${arrow('status')}</th>
    ${COLS.map((c) => `<th class="r sortable${c.grp === 'c' && c === COLS.find((x) => x.grp === 'c') ? ' gsep' : ''}" data-sort="${c.key}">${esc(c.label)}${arrow(c.key)}</th>`).join('')}</tr></thead><tbody>`;
  for (const e of sortedEntries()) {
    h += `<tr class="${e.plan ? 'click' : 'none'}" ${e.plan ? `data-open="${e.id}" tabindex="0"` : ''}><td class="stick nm">${esc(e.name)}</td><td><span class="chip s-${e.status.key}">${esc(e.status.label)}</span></td>
      ${COLS.map((c) => `<td class="r num${c.grp === 'c' && c === COLS.find((x) => x.grp === 'c') ? ' gsep' : ''}${c.neg && e.c && c.get(e.c) > 0 ? ' negv' : ''}">${e.c ? cell(c, c.get(e.c)) : DASH}</td>`).join('')}</tr>`;
  }
  h += `</tbody><tfoot><tr><td class="stick nm">센터 합계</td><td class="muted small">${C.planCount}명</td>
    ${COLS.map((c) => `<td class="r num${c.grp === 'c' && c === COLS.find((x) => x.grp === 'c') ? ' gsep' : ''}">${C.planCount ? cell(c, c.center(C)) : DASH}</td>`).join('')}</tr></tfoot></table></div>
    <p class="muted small">센터 달성률 = 전월 목표를 적은 ${C.prev.targetN}명의 매출 합 ÷ 목표 합. 객단가·세션단가·전환율은 센터 합계로 다시 나눈 값(단순 평균 아님). 빈칸 '—' = 입력 없음 또는 분모 0.</p>`;
  return h;
}

function renderAlerts() {
  const items = [];
  const none = S.entries.filter((e) => !e.plan).map((e) => e.name);
  if (none.length) items.push(`<li class="a-none"><b>미작성</b> ${none.map(esc).join(', ')}</li>`);
  for (const e of S.entries) {
    if (!e.c) continue;
    const errs = e.c.warnings.filter((w) => w.level === 'error');
    const soft = e.c.warnings.filter((w) => w.level === 'soft');
    const risk = (Array.isArray(e.plan.s08) ? e.plan.s08 : []).filter((r) => r && r.risk === '상' && String(r.name || '').trim());
    const exp30 = e.c.s04.summary.exp30;
    const emptyCore = soft.filter((w) => w.msg.includes('비어 있음')).length;
    const shortCore = soft.length - emptyCore;
    const parts = [];
    if (errs.length) {
      const byTab = {};
      errs.forEach((w) => { (byTab[w.tab] = byTab[w.tab] || []).push(w.msg); });
      parts.push(`<div class="arow bad"><span class="ak">⚠ 검증 경고 ${errs.length}</span><ul>${Object.entries(byTab).map(([t, ms]) => ms.map((m) => `<li><em>${esc(TAB_LABEL[t] || t)}</em> ${esc(m)}</li>`).join('')).join('')}</ul></div>`);
    }
    if (risk.length) parts.push(`<div class="arow warn"><span class="ak">부러질 리스크 상 ${risk.length}명</span><span>${risk.map((r) => `${esc(r.name)}${r.expectedAmount !== undefined && r.expectedAmount !== '' ? ` (${esc(F(Number(r.expectedAmount), 'won'))})` : ''}`).join(', ')}</span></div>`);
    if (isNum(exp30) && exp30 > 0) parts.push(`<div class="arow"><span class="ak">30일 내 만료 ${F(exp30, 'people')}</span><span class="muted">04 보유회원 기준 (오늘 ${esc(S.today)})</span></div>`);
    if (emptyCore || shortCore) parts.push(`<div class="arow"><span class="ak">분홍칸 미작성 ${emptyCore}건 · 짧음 ${shortCore}건</span><span class="muted">핵심 서술 ${e.c.quality.coreTotal}칸 중</span></div>`);
    if (parts.length) items.push(`<li><button class="alink" data-open="${e.id}">${esc(e.name)} ›</button>${parts.join('')}</li>`);
  }
  return items.length ? `<ul class="alerts">${items.join('')}</ul>` : '<p class="empty">특이사항 없음</p>';
}

// ───────── 계정 관리 ─────────
function renderAccounts() {
  const base = new URL('../trainer/', location.href);
  return `<section class="block"><h2>계정 관리</h2>
    ${DB.configured ? '' : '<div class="infobox">데모 모드에서는 계정이 만들어지지 않습니다 (트레이너 사이트는 아무 PIN 4자리로 들어가짐). Firebase 설정 후 사용하세요.</div>'}
    <div class="infobox">PIN 초기화는 <b>Firebase 콘솔 › Authentication</b> 에서 해당 계정(예: <code>cho@…</code>)을 삭제한 뒤 여기서 다시 생성하세요.</div>
    <div class="acc">${TRAINERS.map((t) => {
      const url = new URL(`?t=${encodeURIComponent(t.id)}`, base).href;
      return `<div class="accrow" data-id="${t.id}">
        <div class="an"><b>${esc(t.name)}</b><code>${esc(t.id)}</code></div>
        <div class="au"><input class="url" readonly value="${esc(url)}" aria-label="${esc(t.name)} 접속 주소"><button class="btn ghost sm" data-copy="${esc(url)}">주소 복사</button></div>
        <form class="ap" data-create="${t.id}"><input name="pin" inputmode="numeric" pattern="\\d{4}" maxlength="4" placeholder="PIN 4자리" aria-label="${esc(t.name)} PIN" required autocomplete="off"><button class="btn gold sm">계정 생성</button><span class="msg" aria-live="polite"></span></form>
      </div>`;
    }).join('')}</div></section>`;
}

// ───────── 다운로드 ─────────
function tableRows() {
  return S.entries.map((e) => [e.name, e.status.label, ...COLS.map((c) => (e.c ? c.get(e.c) : ''))])
    .concat([['센터 합계', `${S.center.planCount}명`, ...COLS.map((c) => c.center(S.center))]]);
}
function downloadCSV() {
  const head = ['트레이너', '상태', ...COLS.map((c) => c.label)];
  const q = (v) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = tableRows().map((r) => r.map((v, i) => {
    const col = COLS[i - 2];
    if (!col || !isNum(v)) return v === '' ? '' : v;
    return col.kind === 'pct1' ? fmt(v, 'pct1') : v;   // 금액·인원은 원값 숫자
  }));
  const csv = '﻿' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n');
  saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `올라잇짐_비교표_${S.month}.csv`);
}
async function downloadCmpXlsx() {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`${S.month} 비교표`, { views: [{ state: 'frozen', xSplit: 1, ySplit: 2 }] });
  ws.addRow([`${CENTER_NAME} · ${monthInfo(S.month).label} (${S.month})`]).font = { bold: true, size: 13 };
  const head = ws.addRow(['트레이너', '상태', ...COLS.map((c) => c.label)]);
  head.font = { bold: true }; head.alignment = { horizontal: 'center', wrapText: true };
  for (const r of tableRows()) {
    const row = ws.addRow(r.map((v) => (v === '' || v === null || v === undefined ? null : v)));
    COLS.forEach((c, i) => {
      const cl = row.getCell(i + 3);
      cl.numFmt = c.kind === 'pct1' ? '0.0%' : c.kind === 'won' ? '#,##0' : '#,##0';
    });
  }
  ws.lastRow.font = { bold: true };
  ws.columns.forEach((col, i) => { col.width = i < 2 ? 12 : 14; });
  const buf = await wb.xlsx.writeBuffer();
  saveBlob(new Blob([buf], { type: XLSX_MIME }), `올라잇짐_비교표_${S.month}.xlsx`);
}

// ───────── 이벤트 (위임) ─────────
const openTrainer = (id) => go(`#/${S.month}/t/${id}`);
$app.addEventListener('click', async (ev) => {
  const t = ev.target;
  const sortTh = t.closest('[data-sort]');
  if (sortTh) {
    const k = sortTh.dataset.sort;
    S.sort = S.sort.key === k ? { key: k, dir: -S.sort.dir } : { key: k, dir: k === 'name' || k === 'status' ? 1 : -1 };
    render(); return;
  }
  const open = t.closest('[data-open]');
  if (open && !open.disabled) { openTrainer(open.dataset.open); return; }
  const copy = t.closest('[data-copy]');
  if (copy) { copyText(copy.dataset.copy, copy); return; }
  const jump = t.closest('[data-jump]');
  if (jump) { ev.preventDefault(); const el = document.getElementById(jump.dataset.jump); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const btn = t.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'logout') { await DB.logout(); return; }
  if (act === 'mprev') return go(`#/${addMonths(S.month, -1)}`);
  if (act === 'mnext') return go(`#/${addMonths(S.month, 1)}`);
  if (act === 'back') return go(`#/${S.month}`);
  if (act === 'prevT' && S.navPrev) return openTrainer(S.navPrev.id);
  if (act === 'nextT' && S.navNext) return openTrainer(S.navNext.id);
  if (act === 'csv') return downloadCSV();
  if (act === 'cmpxlsx' || act === 'xlsx') {
    btn.disabled = true; const old = btn.textContent; btn.textContent = '만드는 중…';
    try {
      if (act === 'cmpxlsx') await downloadCmpXlsx();
      else { const e = S.entries.find((x) => x.id === S.tid); await downloadPlanXlsx(e.plan, e.c, e.name); }
    } catch (e) { console.error(e); alert('엑셀 만들기 실패: ' + (e.message || e)); }
    btn.disabled = false; btn.textContent = old;
  }
});
$app.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.matches('tr[data-open]')) openTrainer(ev.target.dataset.open);
});
$app.addEventListener('change', (ev) => { if (ev.target.id === 'msel') go(`#/${ev.target.value}`); });
$app.addEventListener('submit', async (ev) => {
  const f = ev.target.closest('form[data-create]');
  if (!f) return;
  ev.preventDefault();
  const pin = f.pin.value.trim(), msg = f.querySelector('.msg'), id = f.dataset.create;
  if (!/^\d{4}$/.test(pin)) { msg.textContent = 'PIN은 숫자 4자리'; msg.className = 'msg bad'; return; }
  const name = (TRAINERS.find((x) => x.id === id) || {}).name;
  if (!confirm(`${name} 트레이너 계정을 PIN ${pin} 으로 만들까요?`)) return;
  msg.textContent = '만드는 중…'; msg.className = 'msg';
  try {
    await DB.createTrainerAccount(id, pin);
    msg.textContent = DB.configured ? '생성 완료' : '데모 모드: 저장 안 됨'; msg.className = 'msg ok'; f.pin.value = '';
  } catch (e) {
    const code = e && e.code;
    msg.textContent = code === 'auth/email-already-in-use' ? '이미 계정이 있습니다 (초기화는 콘솔에서 삭제 후)' : '실패: ' + (e.message || e);
    msg.className = 'msg bad';
  }
});
bindRowToggle($app);

async function copyText(text, el) {
  try { await navigator.clipboard.writeText(text); }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove(); }
  const old = el.textContent; el.textContent = '복사됨'; setTimeout(() => { el.textContent = old; }, 1200);
}

// ───────── 로그인 ─────────
function renderLogin(msg = '') {
  $app.innerHTML = `${DB.configured ? '' : '<div class="demo">데모 모드 — Firebase 설정 전입니다. 아무 비밀번호나 입력하면 들어가집니다.</div>'}
  <div class="login"><form id="loginf"><div class="brand big"><img class="logo-mark" src="../shared/logo-mark.svg" alt=""><img class="logo-word" src="../shared/logo-word.svg" alt="ALLRIGHTGYM"><span>${esc(CENTER_NAME)}</span></div>
    <h1>매출계획서 관리자</h1>
    <label>관리자 비밀번호<input type="password" name="pw" autocomplete="current-password" ${DB.configured ? 'required' : ''} autofocus></label>
    <button class="btn gold wide">로그인</button><p class="msg bad" aria-live="polite">${esc(msg)}</p></form></div>`;
  document.getElementById('loginf').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = ev.target.querySelector('button'); b.disabled = true;
    try { await DB.loginAdmin(ev.target.pw.value); }
    catch (e) { renderLogin('비밀번호가 맞지 않습니다'); }
  });
}

let started = false;
DB.onAuth((user) => {
  const id = user ? DB.currentId() || (user.email || '').split('@')[0] : null;
  if (!user) { S.authed = false; if (unwatch) { try { unwatch(); } catch {} unwatch = null; } renderLogin(); return; }
  if (DB.configured && id !== ADMIN_ID) { S.authed = false; renderLogin('관리자 계정이 아닙니다. 로그아웃 후 다시 로그인하세요.'); DB.logout(); return; }
  S.authed = true;
  const r = parseHash();
  if (r.month) S.month = r.month;
  S.view = r.view; S.tid = r.tid || null;
  if (!started) { started = true; window.addEventListener('hashchange', route); }
  subscribe();
  render();
});
