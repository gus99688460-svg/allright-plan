// 탭(엑셀 시트) 본문 렌더러. 탭 전환·행 추가/삭제/이동 때만 DOM 을 새로 만든다.
// 자동계산 값은 전부 bind(...) 로 S.res(compute 결과)에서 읽어 부분 갱신.
import { TABLES, FORMS, OPT, SUBMIT_CHECKLIST } from '../shared/schema.js?v=20261201b';
import { fmt, fmtMan } from '../shared/calc.js?v=20261201b';
import { EXAMPLES } from '../shared/examples.js?v=20261201b';
import { S } from './state.js?v=20261201b';
import { h, bind, field, autoBox, show, manOf, checkState, esc, autosize } from './fields.js?v=20261201b';

const expanded = new WeakSet();          // 펼친 회원 카드(행 객체 기준 — 순서를 바꿔도 유지)
const filled = (v) => v !== null && v !== undefined && String(v).trim() !== '';

export function renderTab(id, body) {
  body.replaceChildren();
  const R = RENDER[id];
  if (R) R(body);
  requestAnimationFrame(() => body.querySelectorAll('textarea').forEach(autosize));
}

// ───────── 공통 조각 ─────────
function head(title, lead) {
  return h('div', { class: 'tabhead' }, h('h1', { text: title }), lead ? h('div', { class: 'lead', text: lead }) : null);
}
// 이 탭의 경고(엑셀 ⚠ 문구 + 웹 점검)
function warnBox(tab) {
  const el = h('div', { class: 'warns', role: 'status' });
  bind(el, (res) => {
    const ws = res.warnings.filter((w) => w.tab === tab);
    const errs = ws.filter((w) => w.level === 'error');
    const soft = ws.filter((w) => w.level === 'soft');
    let s = errs.map((w) => `<div class="warn-err">⚠ ${esc(w.msg.replace(/^⚠\s*/, ''))}</div>`).join('');
    if (soft.length) s += `<details class="warn-soft"><summary>분홍칸 점검 ${soft.length}건 — 비었거나 40자 미만</summary><ul>${soft.map((w) => `<li>${esc(w.msg)}</li>`).join('')}</ul></details>`;
    return s;
  }, 'html');
  return el;
}
// 요약 박스: items = [label, fn(res), kind, {web}]
function summary(items) {
  return h('div', { class: 'summary' }, items.map(([label, fn, kind, o = {}]) => {
    const v = h('div', { class: 'v' });
    bind(v, (res) => show(fn(res), kind));
    const s = h('div', { class: 's' });
    if (kind === 'won') bind(s, (res) => manOf(fn(res)));
    return h('div', { class: 'tile' + (o.web ? ' web' : '') }, h('div', { class: 'k', text: label }), v, kind === 'won' ? s : null);
  }));
}
function kvRow(cat, label, desc, val, cls) {
  return h('div', { class: 'kv-row' + (cls ? ' ' + cls : '') },
    h('div', { class: 'kv-cat', text: cat }),
    h('div', { class: 'kv-label' }, label, desc ? h('small', { text: desc }) : null),
    h('div', { class: 'kv-val' }, val));
}
function checkEl(fn) {
  const el = h('div', { class: 'check' });
  bind(el, (res) => { const t = fn(res); return { text: t || '', state: checkState(t) }; });
  return el;
}
const autoRow = (res, key, i) => (key === 's04m' ? res.s04.memRows[i] : res[key] && res[key].rows ? res[key].rows[i] : undefined);
const toast = (m) => (S.toast ? S.toast(m) : alert(m));

// ───────── 회원 표(카드 목록) ─────────
// 접힌 카드 한 줄 요약에 보일 열
const SUMMARY_COLS = {
  s01: ['amount', 'sessions', 'unitPrice', 'channel', 'payDate'],
  s02: ['amount', 'sessions', 'round', 'bond'],
  s03r: ['lossType', 'amount', 'lossReason'],
  s03o: ['result', 'round', 'amount', 'nextDate'],
  s04m: ['ageBand', 'gender', 'remain', 'band', 'expiry'],
  s05: ['priority', 'expiry', 'daysSinceExpiry', 'proposePrice'],
  s08: ['chance', 'expectedAmount', 'risk', 'proposeDate'],
  s09: ['type', 'chance', 'expectedAmount', 'plannedDate'],
};
function metaText(key, row, i, res) {
  const T = TABLES[key];
  const parts = [];
  for (const k of SUMMARY_COLS[key] || []) {
    const c = T.cols.find((x) => x.key === k);
    if (!c) continue;
    if (c.type === 'auto') {
      const a = autoRow(res, key, i);
      const v = a ? a[k] : '';
      const s = fmt(v, c.fmt);
      if (s !== '') parts.push(`${c.label} ${s}`);
      continue;
    }
    const v = row[k];
    if (!filled(v)) continue;
    if (c.type === 'money') parts.push(fmtMan(Number(v)));
    else if (c.type === 'int' || c.type === 'dec') parts.push(`${v}${c.unit || ''}`);
    else if (k === 'lossType') parts.push(String(v).split(' ')[0]);
    else parts.push(String(v));
  }
  return parts.join(' · ') || '펼쳐서 입력';
}
function rowHasData(key, row) {
  return TABLES[key].cols.some((c) => c.type !== 'auto' && c.key !== 'name' && filled(row[c.key]));
}

function tableSection(key, summaryItems, opts = {}) {
  const T = TABLES[key];
  const max = T.excel.maxRows;
  const sec = h('section', { class: 'sec', id: 'sec-' + key });
  sec.append(h('h2', null, T.title, h('span', { class: 'sub', text: `최대 ${max}명` })));
  if (T.desc) sec.append(h('p', { class: 'desc', text: T.desc }));
  if (T.guide && !opts.noGuide) sec.append(h('div', { class: 'guidebox', text: T.guide }));
  if (summaryItems) sec.append(summary(summaryItems));
  const list = h('div', { class: 'cards' });
  const addBtn = h('button', { type: 'button', class: 'btn btn-gold', text: '+ 회원 추가' });
  const lim = h('span', { class: 'lim' });
  sec.append(list, h('div', { class: 'addrow' }, addBtn, lim));

  const rows = () => S.plan[key];
  const draw = () => {
    list.replaceChildren();
    const rs = rows();
    if (!rs.length) list.append(h('div', { class: 'empty-list', text: '아직 입력한 회원이 없습니다. 아래 [+ 회원 추가]를 누르세요.' }));
    rs.forEach((row, i) => list.append(card(key, row, i, rs.length, draw)));
    const full = rs.length >= max;
    addBtn.disabled = full;
    lim.textContent = full ? `엑셀 양식은 최대 ${max}줄까지입니다. 더 추가할 수 없습니다.` : `${rs.length} / ${max}줄`;
  };
  addBtn.addEventListener('click', () => {
    const rs = rows();
    if (rs.length >= max) { toast(`최대 ${max}줄까지 입력할 수 있습니다 (엑셀 양식과 동일)`); return; }
    const row = {};
    rs.forEach((r) => expanded.delete(r));   // 새 회원만 펼침 (화면이 길어지고 무거워지는 것 방지)
    rs.push(row);
    expanded.add(row);
    S.changed(true);
    draw();
    const last = list.lastElementChild;
    if (last) {
      last.scrollIntoView({ block: 'start', behavior: 'smooth' });
      const first = last.querySelector('.card-body input, .card-body select');
      if (first) setTimeout(() => { const a = document.activeElement; if (!a || a === document.body || a === addBtn) first.focus({ preventScroll: true }); }, 250);
    }
  });
  draw();
  return sec;
}

function card(key, row, i, n, redraw) {
  const T = TABLES[key];
  const el = h('div', { class: 'card' });
  const name = h('div', { class: 'card-name' });
  bind(name, () => {
    const v = row[T.nameKey];
    if (filled(v)) return { text: v, state: '' };
    return rowHasData(key, row) ? { text: '회원명 없음 — 인원수에서 빠지고 금액만 합산됩니다', state: 'noname' } : { text: '(새 회원 — 이름을 입력하세요)', state: 'blank' };
  });
  const meta = h('div', { class: 'card-meta' });
  bind(meta, (res) => metaText(key, row, i, res));
  const rs = S.plan[key];
  const move = (d) => (e) => {
    e.stopPropagation();
    const j = i + d;
    if (j < 0 || j >= rs.length) return;
    [rs[i], rs[j]] = [rs[j], rs[i]];
    S.changed(true);
    redraw();
  };
  const del = (e) => {
    e.stopPropagation();
    const nm = filled(row[T.nameKey]) ? `'${row[T.nameKey]}'` : `${i + 1}번째 줄`;
    if (!confirm(`${nm} 을(를) 삭제할까요?\n입력한 내용이 모두 지워집니다.`)) return;
    rs.splice(i, 1);
    S.changed(true);
    redraw();
  };
  const hd = h('div', { class: 'card-head', role: 'button', tabindex: '0', 'aria-expanded': 'false' },
    h('span', { class: 'card-no', text: String(i + 1) }),
    h('div', { class: 'card-sum' }, name, meta),
    h('div', { class: 'card-ctl' },
      h('button', { type: 'button', class: 'btn btn-ghost', title: '위로', 'aria-label': '위로 이동', disabled: i === 0, onclick: move(-1) }, '↑'),
      h('button', { type: 'button', class: 'btn btn-ghost', title: '아래로', 'aria-label': '아래로 이동', disabled: i === n - 1, onclick: move(1) }, '↓'),
      h('button', { type: 'button', class: 'btn btn-danger', title: '삭제', 'aria-label': '삭제', onclick: del }, '삭제')),
    h('span', { class: 'chev', text: '▾' }));
  el.append(hd);
  let body = null;
  const open = () => {
    body = h('div', { class: 'card-body' }, h('div', { class: 'grid' }, T.cols.map((c) =>
      field(c, () => row[c.key] ?? null, (v) => { row[c.key] = v; }, {
        example: EXAMPLES[key] ? EXAMPLES[key][c.key] : undefined,
        auto: (res) => { const a = autoRow(res, key, i); return a ? a[c.key] : ''; },
      }))));
    el.append(body);
    el.classList.add('open');
    hd.setAttribute('aria-expanded', 'true');
    expanded.add(row);
    requestAnimationFrame(() => body && body.querySelectorAll('textarea').forEach(autosize));
  };
  const close = () => { if (body) body.remove(); body = null; el.classList.remove('open'); hd.setAttribute('aria-expanded', 'false'); expanded.delete(row); };
  const toggle = () => (body ? close() : open());
  hd.addEventListener('click', toggle);
  hd.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === hd) { e.preventDefault(); toggle(); } });
  if (expanded.has(row)) open();
  return el;
}

// ───────── 탭별 ─────────
const sm = {
  s01: [
    ['명수', (r) => r.s01.summary.count, 'people'], ['총 신규매출', (r) => r.s01.summary.total, 'won'],
    ['총 등록횟수', (r) => r.s01.summary.sessions, 'times'], ['객단가', (r) => r.s01.summary.avgTicket, 'won'],
    ['평균 세션단가', (r) => r.s01.summary.avgUnit, 'won'], ['미수 잔액 합계', (r) => r.s01.summary.unpaid, 'won'],
  ],
  s02: [
    ['명수', (r) => r.s02.summary.count, 'people'], ['총 재등록매출', (r) => r.s02.summary.total, 'won'],
    ['총 등록횟수', (r) => r.s02.summary.sessions, 'times'], ['객단가', (r) => r.s02.summary.avgTicket, 'won'],
    ['평균 세션단가', (r) => r.s02.summary.avgUnit, 'won'], ['평균 남은세션', (r) => r.s02.summary.avgRemain, 'times1'],
    ['미수 잔액 합계', (r) => r.s02.summary.unpaid, 'won'],
  ],
  s03r: [
    ['환불 건수', (r) => r.s03.loss.refundCount, 'count'], ['환불 금액 합계', (r) => r.s03.loss.refundSum, 'won'],
    ['부러짐 건수', (r) => r.s03.loss.brokenCount, 'count'], ['부러짐 금액 합계', (r) => r.s03.loss.brokenSum, 'won'],
    ['합계 손실액', (r) => r.s03.loss.lossTotal, 'won'],
  ],
  s03o: [
    ['OT 진행 인원', (r) => r.s03.ot.otCount, 'people'], ['등록 인원', (r) => r.s03.ot.otConv, 'people'],
    ['전환율 (인원 기준)', (r) => r.s03.ot.convRate, 'pct1'], ['등록 금액 합계', (r) => r.s03.ot.regSum, 'won'],
  ],
  s04m: [
    ['현재 보유 회원수', (r) => r.s04.summary.memberCount, 'people'], ['30일 내 만료', (r) => r.s04.summary.exp30, 'people'],
    ['평균 잔여세션', (r) => r.s04.summary.dist.avgRemain, 'times1'],
  ],
  s05: [
    ['기준일 (오늘)', () => S.ctx.today, 'text'], ['만료회원 수', (r) => r.s05.summary.count, 'people'],
    ['재접촉 우선순위 상', (r) => r.s05.summary.highPriority, 'people', { web: true }], ['제안 가격 합계', (r) => r.s05.summary.proposeSum, 'won', { web: true }],
  ],
  s08: [
    ['대상 인원', (r) => r.s08.summary.count, 'people'], ['예상금액 합계', (r) => r.s08.summary.expectedSum, 'won'],
    ["부러질 리스크 '상'", (r) => r.s08.summary.highRisk, 'people'], ['가능성 50% 이상', (r) => r.s08.summary.over50, 'people'],
    ['가능성 반영 예상액', (r) => r.s08.summary.weighted, 'won', { web: true }],
  ],
  s09: [
    ['신규 OT', (r) => r.s09.summary.newOT, 'people'], ['기존 OT', (r) => r.s09.summary.oldOT, 'people'],
    ['플로팅', (r) => r.s09.summary.floating, 'people'], ['PT체험', (r) => r.s09.summary.trial, 'people'],
    ['PT상담', (r) => r.s09.summary.consult, 'people'], ['예상금액 합계', (r) => r.s09.summary.expectedSum, 'won'],
  ],
};

function simpleTable(id, title, lead) {
  return (body) => {
    body.append(head(title, lead), warnBox(id), tableSection(id, sm[id], {}));
  };
}

// 04 — 엑셀 A~E 열 구조
function tab04(body) {
  body.append(head('04. 전월 실적 요약 · 보유회원 명단', '01~03을 먼저 채우면 이 탭은 대부분 자동입니다. 노란 칸만 적으면 됩니다.'), warnBox('s04'));
  const F = Object.fromEntries(FORMS.s04.fields.map((f) => [f.key, f]));
  const s = (k) => (r) => r.s04.summary[k];
  const inp = (k) => field(F[k], () => S.plan.s04[k] ?? null, (v) => { S.plan.s04[k] = v; }, { noLabel: true, noHelp: true });
  const auto = (fn, kind) => autoBox(fn, kind, { right: true });
  let prevVal;
  if (S.res.sources.prevTarget === 'auto') {
    prevVal = h('div', null, autoBox(s('prevTarget'), 'won', { right: true, lockText: '지난달 계획서에서 자동' }));
  } else prevVal = inp('prevTarget');

  const kv = h('div', { class: 'kv' },
    h('div', { class: 'kv-row head' }, h('div', { text: '구분' }), h('div', { text: '항목 · 이 칸에 무엇을 쓰나' }), h('div', { text: '값' })),
    kvRow('기본', '실적 기준월 (지난달)', '계획 월에서 자동으로 정해집니다', auto(s('baseMonth'), 'text')),
    kvRow('매출', '전월 목표매출', S.res.sources.prevTarget === 'auto' ? '지난달 계획서(07 총 목표)에서 자동으로 가져왔습니다' : '지난달 계획서에 적었던 목표 금액. 숫자만 (예: 14230000)', prevVal),
    kvRow('매출', '전월 총매출', '자동 — 신규 + 재등록 + 기타', auto(s('total'), 'won'), 'strong'),
    kvRow('매출', '├ 신규매출', '자동 — 01에 회원별로 적으면 합산', auto(s('newSales'), 'won')),
    kvRow('매출', '├ 재등록매출', '자동 — 02에 회원별로 적으면 합산', auto(s('renewSales'), 'won')),
    kvRow('매출', '└ 기타매출', F.etcSales.help, inp('etcSales')),
    kvRow('매출', '목표 달성률', '자동 — 전월 총매출 ÷ 전월 목표', auto(s('achieve'), 'pct1')),
    kvRow('손실', '환불 금액', "자동 — 03에서 '환불'로 적은 건의 합계", auto(s('refund'), 'won')),
    kvRow('손실', '부러진 금액', "자동 — 03에서 '부러짐'으로 적은 건의 합계", auto(s('broken'), 'won')),
    kvRow('손실', '미수금 (계약금만 받은 금액)', F.receivable.help, inp('receivable')),
    kvRow('손실', '순매출 (총매출 - 환불)', '자동. 부러진 금액은 애초에 매출이 아니므로 차감하지 않습니다', auto(s('net'), 'won'), 'strong'),
    kvRow('인원', '신규 등록인원', '자동 — 01에 적은 사람 수', auto(s('newCount'), 'people')),
    kvRow('인원', '재등록 인원', '자동 — 02에 적은 사람 수', auto(s('renewCount'), 'people')),
    kvRow('인원', '총 등록인원', '자동', auto(s('regCount'), 'people')),
    kvRow('객단가', '신규 객단가', '자동 — 신규매출 ÷ 신규인원', auto(s('newTicket'), 'won')),
    kvRow('객단가', '재등록 객단가', '자동 — 재등록매출 ÷ 재등록인원', auto(s('renewTicket'), 'won')),
    kvRow('객단가', '전체 객단가', '자동 — 총매출 ÷ 총 등록인원', auto(s('ticket'), 'won')),
    kvRow('객단가', '평균 세션단가 (회당)', '자동 — 할인율 관리 지표. 객단가보다 중요합니다', auto(s('unitPrice'), 'won')),
    kvRow('수업', '주간 총 수업 시수', F.weeklyClasses.help, inp('weeklyClasses')),
    kvRow('수업', '현재 보유 회원수', '자동 — 아래 [보유회원 명단]에 적은 인원수', auto(s('memberCount'), 'people')),
    kvRow('수업', '30일 내 회원권 만료 인원', '자동 — 명단의 회원권 만료일 기준 (오늘부터 30일)', auto(s('exp30'), 'people')),
  );
  body.append(h('section', { class: 'sec' }, h('h2', { text: '04-A. 전월 실적 요약' }), kv));
  body.append(tableSection('s04m', sm.s04m));

  // 분포표
  const dist = h('div', { class: 'dist' });
  const tbl = (title, list, total, totalRatio) => `<div class="box"><table class="mini"><thead><tr><th>${title}</th><th>인원</th><th>비율</th></tr></thead><tbody>${
    list.map((x) => `<tr><td>${esc(x.label)}</td><td>${esc(fmt(x.n, 'people'))}</td><td>${esc(fmt(x.ratio, 'pct1') || '—')}</td></tr>`).join('')
  }<tr class="total"><td>합계</td><td>${esc(fmt(total, 'people'))}</td><td>${esc(fmt(totalRatio, 'pct1') || '—')}</td></tr></tbody></table></div>`;
  bind(dist, (res) => {
    const d = res.s04.summary.dist;
    return tbl('나이대', d.age, d.ageTotal, d.ageTotalRatio) + tbl('성별', d.gender, d.genderTotal, d.genderTotalRatio) + tbl('잔여세션 구간', d.band, d.bandTotal, d.bandTotalRatio);
  }, 'html');
  const d = (k, kind) => (r) => r.s04.summary.dist[k];
  body.append(h('section', { class: 'sec' },
    h('h2', null, '보유회원 분포', h('span', { class: 'sub', text: '위 명단에서 자동 집계' })),
    dist,
    summary([
      ['평균 연령(추정)', d('avgAge'), 'age1'], ['최다 나이대', d('topAge'), 'text'], ['평균 잔여세션', d('avgRemain'), 'times1'],
    ]),
    checkEl((r) => r.s04.summary.dist.check)));
}

// 06 — 최근 3개월
const MONEY6 = new Set(['total', 'target', 'newSales', 'newTarget', 'renewSales', 'renewTarget', 'refund', 'newTicket', 'renewTicket', 'ticket']);
const PEOPLE6 = new Set(['newCount', 'renewCount', 'otCount', 'otConv', 'members']);
const kind6 = (k) => (MONEY6.has(k) ? 'won' : PEOPLE6.has(k) ? 'people' : 'pct1');
const signed = (v, kind) => (typeof v !== 'number' ? '' : (v > 0 ? '+' : '') + fmt(v, kind));
function tab06(body) {
  body.append(head('06. 최근 3개월 월별 지표 · 본인 분석', '평균만 적지 말고 월별로 분리합니다. 전월 열과 OT 수치는 자동, 지난 계획서가 이 사이트에 있으면 3개월 전·2개월 전도 자동으로 채워집니다.'), warnBox('s06'));
  const res0 = S.res;
  const src = res0.sources.s06;
  const rowOf = (res, key) => res.s06.rows.find((r) => r.key === key);
  const lab = (i) => { const el = h('span'); bind(el, (r) => r.s06.labels[i]); return el; };
  const anyManual = ['m3', 'm2'].some((c) => Object.values(src[c]).includes('manual'));
  const t = h('div', { class: 's6' });
  t.append(h('div', { class: 's6-row head' },
    h('div', { class: 'hcell' }, '항목'),
    h('div', { class: 'hcell' }, '3개월 전 (', lab(0), ')'), h('div', { class: 'hcell' }, '2개월 전 (', lab(1), ')'), h('div', { class: 'hcell' }, '전월 (', lab(2), ')'),
    h('div', { class: 'hcell' }, '전월 증감'), h('div', { class: 'hcell' }, '증감률'), h('div', { class: 'hcell' }, '추이'), h('div', { class: 'hcell' }, '3개월 평균'),
    h('div', { class: 'mobile-only' }, '월: ', lab(0), ' · ', lab(1), ' · ', lab(2), ' (전월)')));
  const colSrc = { c: 'm3', d: 'm2', e: 'prev' };
  for (const o of res0.s06.rows) {
    const k = o.key; const kind = kind6(k);
    const cells = ['c', 'd', 'e'].map((col, ci) => {
      let manual = false;
      if (o.kind === 'input') {
        if (col !== 'e') manual = src[colSrc[col]][k] === 'manual';
        else manual = (k === 'newTarget' || k === 'renewTarget') && src.prev[k] === 'manual';
      }
      const mlab = h('span', { class: 'mlab' }, lab(ci));
      if (manual) {
        const bucket = colSrc[col];
        const def = { key: k, label: o.label, type: PEOPLE6.has(k) ? 'int' : 'money' };
        return h('div', { class: 's6-cell' }, mlab, field(def, () => S.plan.s06[bucket][k] ?? null, (v) => { S.plan.s06[bucket][k] = v; }, { noLabel: true }));
      }
      return h('div', { class: 's6-cell' }, mlab, autoBox((r) => rowOf(r, k)[col], kind, { lockText: o.kind === 'calc' ? '' : '자동' }));
    });
    const dl = h('span'); const rt = h('span'); const tr = h('span'); const av = h('span');
    if ('delta' in o) {
      const inv = k === 'refund';
      const st = (v) => (typeof v !== 'number' || v === 0 ? '' : (v > 0) !== inv ? 'up' : 'down');
      bind(dl, (r) => { const x = rowOf(r, k); return { text: signed(x.delta, kind) || '—', state: st(x.delta) }; });
      bind(rt, (r) => { const x = rowOf(r, k); return { text: signed(x.rate, 'pct1') || '—', state: st(x.rate) }; });
      bind(tr, (r) => { const x = rowOf(r, k); return { text: x.trend || '—', state: st(x.delta) }; });
    }
    bind(av, (r) => {
      const v = rowOf(r, k).avg;
      if (typeof v !== 'number') return '—';
      return kind === 'people' ? `${v.toFixed(1)}명` : fmt(v, kind);
    });
    t.append(h('div', { class: 's6-row' + (o.kind === 'calc' ? ' calc' : '') },
      h('div', { class: 's6-label', text: o.label }),
      h('div', { class: 's6-m' }, cells),
      h('div', { class: 's6-d' },
        h('span', null, h('span', { class: 'k', text: '증감' }), dl), h('span', null, h('span', { class: 'k', text: '증감률' }), rt),
        h('span', null, tr), h('span', null, h('span', { class: 'k', text: '3개월 평균' }), av))));
  }
  body.append(h('section', { class: 'sec' },
    anyManual ? h('div', { class: 'guidebox', text: '※ 노란 테두리 칸은 지난 계획서가 이 사이트에 없어 직접 적는 칸입니다. 목표매출은 지난 계획서를 보고 적으세요.' }) : null,
    t));

  const qs = h('section', { class: 'sec' }, h('h2', { text: '월별 추이 해석 + 본인 분석' }),
    h('div', { class: 'guidebox', text: "'잘 됐다 / 안 됐다'가 아니라, 어떤 행동이 어떤 결과를 만들었는지를 적습니다. 한 줄로 쓰지 마세요 — 누가 · 언제 · 어디서 · 무엇을 · 어떻게 · 왜 가 전부 들어가야 합니다." }));
  const g = h('div', { class: 'grid' });
  for (const q of FORMS.s06.questions) {
    g.append(field({ key: q.key, label: q.label, type: 'long', core: true }, () => S.plan.s06.q[q.key] ?? null, (v) => { S.plan.s06.q[q.key] = v; }, { example: EXAMPLES.s06q[q.key] }));
  }
  qs.append(g);
  body.append(qs);
}

// 07 — 목표매출 구성
const E07 = {
  total: '이번 달 최종 목표 금액',
  newT: '신규회원·OT 전환으로 만들 금액',
  renewT: '기존회원 재결제로 만들 금액. 명단은 08에 있으니 여기엔 08 합계에서 몇 %로 잡았는지만',
  etcT: '위 두 항목에 없는 매출. 어느 카테고리에서 얼마인지 쪼갤 것',
};
function tab07(body) {
  body.append(head('07. 이번 달 목표매출 구성 및 부족분 역산', '목표는 총액 한 줄이 아닙니다. 모든 숫자에 회원 이름과 날짜가 붙어야 합니다.'), warnBox('s07'),
    h('div', { class: 'guidebox', text: '노란칸 = 숫자 직접 입력 · 분홍칸 = 그 숫자를 그렇게 잡은 이유 · 회색칸 = 자동계산. 분홍칸은 [1단계] 4개만 쓰면 됩니다. 08·09에 이미 적은 회원 이름·사유는 여기에 다시 쓰지 마세요.' }));
  const P = S.plan.s07;
  const F = Object.fromEntries(FORMS.s07.fields.map((f) => [f.key, f]));
  const s = (k) => (r) => r.s07.summary[k];
  const auto = (fn, kind) => autoBox(fn, kind, { right: true });
  const inp = (k) => field(F[k], () => P[k] ?? null, (v) => { P[k] = v; }, { noLabel: true, noHelp: true });

  body.append(h('div', { class: 'step' }, '[1단계] 숫자와 근거를 둘 다 써야 하는 칸', h('small', { text: '아래 4칸은 노란칸(금액) + 분홍칸(이유) 전부 필수' })));
  for (const k of ['total', 'newT', 'renewT', 'etcT']) {
    const f = F[k];
    const box = h('div', { class: 'box' }, h('div', { class: 'box-title', text: f.label }));
    const g = h('div', { class: 'grid' });
    const money = field({ ...f, help: E07[k] }, () => P[k] ?? null, (v) => { P[k] = v; });
    if (k === 'renewT') {
      const x = h('div', { class: 'fld-help' });
      bind(x, (r) => {
        const pct = fmt(r.s07.summary.renewPctOf08, 'pct1');
        return `08 리뉴 예상 합계 ${fmt(r.s08.summary.expectedSum, 'won')}${pct ? ` 의 ${pct}` : ''}`;
      });
      money.append(x);
    }
    g.append(money);
    g.append(field({ key: f.reasonKey, label: '이 숫자를 그렇게 잡은 이유', type: 'long', core: true }, () => P[f.reasonKey] ?? null, (v) => { P[f.reasonKey] = v; }, { example: EXAMPLES.s07[f.reasonKey] }));
    box.append(g);
    body.append(box);
  }
  body.append(h('div', { style: 'margin-top:10px' }, checkEl((r) => r.s07.summary.sumCheck)));

  body.append(h('div', { class: 'step' }, '[2단계] 숫자만 적으면 되는 칸', h('small', { text: '이유는 안 써도 됩니다. OT 진행 인원·등록 인원은 03에서 자동으로 넘어옵니다' })));
  body.append(h('div', { class: 'kv' },
    kvRow('인원', '목표 신규 등록인원', '몇 명을 새로 등록시킬 것인가', inp('newCount')),
    kvRow('OT', '지난달 OT 진행 인원', '03 OT 리스트에서 자동 (플로팅 제외, 순수 OT)', auto(s('otCount'), 'people')),
    kvRow('OT', '└ 그중 신규 등록 인원', "03 OT 리스트에서 결과 '등록' 인원 자동", auto(s('otConv'), 'people')),
    kvRow('OT', '지난달 배정받은 신규 OT 개수', '센터에서 배정받은 신규 OT 총 개수', inp('otAssigned')),
    kvRow('OT', '└ 그중 실제 수업으로 이어진 개수', '배정 중 실제로 수업이 돌아간 개수', inp('otHeld'))));

  body.append(h('div', { class: 'step' }, '[3단계] 전부 자동계산', h('small', { text: '건드리지 마세요' })));
  body.append(h('div', { class: 'kv' },
    kvRow('검증', '목표 합계 검증', '신규+리뉴+기타 합계가 월 총 목표와 맞는지', checkEl(s('sumCheck'))),
    kvRow('인원', '목표 리뉴 등록인원', '08에서 재결제 가능성 50% 이상인 인원 수', auto(s('renewCount'), 'people')),
    kvRow('인원', '목표 객단가', '월 총 목표 ÷ (목표 신규인원 + 목표 리뉴인원)', auto(s('targetTicket'), 'won')),
    kvRow('OT', 'OT 전환율', '그중 신규 등록 인원 ÷ OT 진행 인원. 아래 역산에 쓰입니다', auto(s('otRate'), 'pct1')),
    kvRow('OT', 'OT 수업 성사율', '수업 성사 개수 ÷ 배정 개수. 역산에는 안 쓰입니다', auto(s('otHoldRate'), 'pct1'))));

  body.append(h('div', { class: 'step' }, '[4단계] 아직 이름이 없는 금액(부족매출) 계산', h('small', { text: '자동. 어떤 숫자를 빼서 나온 금액인지 한 줄씩 확인하세요' })));
  body.append(h('div', { class: 'kv' },
    kvRow('부족', '가. 월 총 목표매출', '[1단계]에 입력한 금액', auto(s('gapA'), 'won')),
    kvRow('부족', '나. (−) 08 리뉴 예상 결제금액 합계', '08에 회원 이름이 이미 붙어 있는 금액. 08이 비면 0원이 되고 부족매출이 그만큼 부풀어 역산이 망가집니다', auto(s('gapB'), 'won')),
    kvRow('부족', '다. (=) 아직 이름이 없는 금액 = 부족매출', '가 − 나. 아래 역산은 전부 이 금액 기준입니다', auto(s('gap'), 'won'), 'strong'),
    kvRow('부족', '라. 부족매출이 월 총 목표에서 차지하는 비중', "다 ÷ 가. 이 비중이 크면 그 달 매출은 아직 대부분 '계획'일 뿐입니다", auto(s('gapRatio'), 'pct1')),
    kvRow('부족', '마. 내가 잡은 신규 + 기타 목표 합계', '[1단계] 신규 + 기타', auto(s('coverPlan'), 'won')),
    kvRow('부족', '바. 검증 — 마가 다를 덮고 있는가', '마 ≥ 다 여야 함. 모자라면 그만큼은 아직 채울 계획이 없는 금액', checkEl(s('coverCheck')))));

  body.append(h('div', { class: 'step' }, '[5단계] 부족매출 역산', h('small', { text: "자동. '다'번 금액을 메우려면 회원 몇 명 · OT 몇 건이 필요한가" })));
  body.append(h('div', { class: 'kv' },
    kvRow('역산', '회원 1명당 평균 등록금액', '04 지난달 실적(전체 객단가) 기준', auto(s('avgTicket'), 'won')),
    kvRow('역산', '1. 몇 명을 더 등록시켜야 하나', '부족매출(다) ÷ 1명당 평균 등록금액 (올림)', auto(s('needMembers'), 'people'), 'strong'),
    kvRow('역산', '2. 그럼 OT를 몇 건 진행해야 하나', '1번 ÷ OT 전환율([3단계]) (올림)', auto(s('needOT'), 'count'), 'strong')));
  const one = h('div', { class: 'oneline' });
  const oneT = h('span');
  one.append(h('span', { class: 'k', text: '한 줄 요약' }), oneT);
  bind(oneT, (r) => r.s07.summary.oneLine);
  const stBind = h('span', { class: 'hidden' });
  bind(stBind, (r) => { one.dataset.state = String(r.s07.summary.oneLine).startsWith('↑') ? 'empty' : ''; return ''; });
  body.append(one, stBind);

  body.append(h('div', { class: 'notice', text: '★ 위 2번만큼 OT가 안 잡힐 것 같으면 — 안 잡히는 이유와 해결방안을 반드시 아래에 적으세요. 이 칸이 비면 역산은 숫자놀이로 끝납니다.' }));
  body.append(h('div', { class: 'grid' }, field({ ...F.otFailWhy, core: true }, () => P.otFailWhy ?? null, (v) => { P.otFailWhy = v; }, { example: EXAMPLES.s07.otFailWhy })));
}

// 10 — 주차별 계획
function tab10(body) {
  body.append(head('10. 주차별 매출계획', '월말에 몰아서 잡지 않도록, 주차별 목표와 예상 결제자를 이름으로 연결하세요.'), warnBox('s10'),
    h('div', { class: 'guidebox', text: FORMS.s10.guide }));
  const top = summary([
    ['07 월 총 목표', (r) => r.s07.summary.total, 'won'], ['주차 목표 합계', (r) => r.s10.summary.target, 'won'],
    ['신규 합계', (r) => r.s10.summary.newT, 'won'], ['리뉴 합계', (r) => r.s10.summary.renewT, 'won'],
  ]);
  body.append(top, checkEl((r) => r.s10.summary.check), h('div', { style: 'height:6px' }), checkEl((r) => r.s10.summary.splitCheck));
  const weeks = S.plan.s10.weeks;
  for (let w = 0; w < 5; w++) {
    const wk = weeks[w];
    const g = h('div', { class: 'grid' }, FORMS.s10.cols.map((c) =>
      field(c, () => wk[c.key] ?? null, (v) => { wk[c.key] = v; }, { example: EXAMPLES.s10[c.key] })));
    body.append(h('section', { class: 'sec' }, h('div', { class: 'box' }, h('div', { class: 'box-title', text: `${w + 1}주차` }), g)));
  }
  body.append(h('section', { class: 'sec' }, h('h2', { text: '합계 · 검증' }),
    summary([['목표매출 합계', (r) => r.s10.summary.target, 'won'], ['신규 합계', (r) => r.s10.summary.newT, 'won'], ['리뉴 합계', (r) => r.s10.summary.renewT, 'won']]),
    checkEl((r) => r.s10.summary.check), h('div', { style: 'height:6px' }), checkEl((r) => r.s10.summary.splitCheck)));
}

// 11 — 주간 행동 목표
function tab11(body) {
  body.append(head('11. 주간 행동 목표 및 실제 달성', '매출은 결과값입니다. 통제 가능한 것은 행동량입니다.'), warnBox('s11'));
  const P = S.plan.s11;
  const sel = h('select', { class: 'in in-sel', style: 'max-width:160px', 'aria-label': '주차 수' },
    OPT.weeks.map((n) => h('option', { value: String(n) }, `${n}주`)));
  sel.value = String(P.weeks ?? 5);
  sel.addEventListener('change', () => {
    const v = Number(sel.value);
    if (v === 4) {
      const has = FORMS.s11.items.some((it) => filled((P.actuals[it.key] || [])[4]));
      if (has) {
        if (!confirm('5주차 칸에 입력한 값이 있습니다.\n4주로 바꾸면 5주차 값을 지웁니다 (월 합계에서 빠짐). 계속할까요?')) { sel.value = String(P.weeks); return; }
        FORMS.s11.items.forEach((it) => { if (P.actuals[it.key]) P.actuals[it.key][4] = null; });
      }
    }
    P.weeks = v;
    S.changed(true);
    S.rerender();
  });
  body.append(h('div', { class: 'box' }, h('div', { class: 'box-title', text: '주차 수' }), sel,
    h('div', { class: 'fld-help', text: '※ 이번 달이 몇 주차까지 있는지 고르세요 (4 또는 5). 월 목표 = 주간 목표 × 주차 수' })));
  body.append(h('div', { class: 'guidebox', text: '목표는 반드시 숫자만 적으세요. "10건(5명)" "최소 1명" 같이 적으면 달성률이 계산되지 않습니다. 해당 주차가 없으면 그 칸은 비워두세요.' }));
  const W = Number(P.weeks ?? 5);
  const t = h('div', { class: 's11' });
  for (const it of FORMS.s11.items) {
    if (!Array.isArray(P.actuals[it.key])) P.actuals[it.key] = [null, null, null, null, null];
    const acts = P.actuals[it.key];
    const goal = h('div', { class: 'goal' }, h('span', { class: 'mlab', text: '주간 목표' }),
      field({ key: 'goal', label: `${it.label} 주간 목표`, type: 'int' }, () => P.goals[it.key] ?? null, (v) => { P.goals[it.key] = v; }, { noLabel: true }));
    const wk = [0, 1, 2, 3, 4].map((j) => h('div', null, h('span', { class: 'mlab', text: `${j + 1}주` }),
      field({ key: 'w' + j, label: `${it.label} ${j + 1}주차 실제`, type: 'int' }, () => acts[j] ?? null, (v) => { acts[j] = v; }, { noLabel: true, disabled: W === 4 && j === 4 })));
    const item = (r) => r.s11.items.find((x) => x.key === it.key);
    const a = h('b'); const g = h('b'); const rr = h('b');
    bind(a, (r) => show(item(r).actual, 'int'));
    bind(g, (r) => show(item(r).monthGoal, 'int'));
    bind(rr, (r) => show(item(r).rate, 'pct1'));
    t.append(h('div', { class: 's11-row' },
      h('div', { class: 's11-label', text: it.label }),
      h('div', { class: 's11-in' }, goal, wk),
      h('div', { class: 's11-out' },
        h('span', null, h('span', { class: 'k', text: '월 실제' }), a), h('span', null, h('span', { class: 'k', text: '월 목표' }), g), h('span', null, h('span', { class: 'k', text: '달성률' }), rr))));
  }
  body.append(h('section', { class: 'sec' }, t));
}

// 00 — 작성 안내 (엑셀 00 시트)
const GUIDE = [
  ['01 신규매출', '지난달 신규 결제자 전원. 한 명당 한 줄. 이름·나이·직업·경제력·금액·결제수단까지. ★ 여기부터 쓰세요', '결제 사유 및 판단 — 왜 결제했는가 · 어떤 말이 통했는가 · 결정적 순간은 언제였는가'],
  ['02 재등록매출', '지난달 재등록(리뉴) 결제자 전원. 신규보다 아는 정보가 많으니 전부 적습니다.', '최초 결제 사유 / 재등록 사유 및 판단 / 회원 특이사항 — 개인사·몸 상태·부상 이력·성향까지'],
  ['03 환불·OT', '지난달 환불된 건·무산된(부러진) 건 + 지난달 진행한 OT 전원. 위쪽이 환불·부러짐, 아래쪽이 OT 리스트입니다.', '무슨 일이 있었는지 / 성공 이유·실패 이유·보류 이유 + 다음 행동(일자·접촉 명분)'],
  ['04 전월실적', '지난달 실적 전체 요약. 01~03을 채우면 매출·객단가·인원이 전부 자동으로 넘어옵니다. 보유회원 명단도 이 탭에 있습니다.', '— (대부분 자동계산 · 보유회원 명단만 직접 입력)'],
  ['05 PT만료회원', 'PT가 끝났는데 재등록하지 않은 회원. 다음 달 재접촉 대상 명단입니다.', '재등록 안 한 사유 / 유대관계 근거 / 제안 설계(니즈·횟수·가격·상담계획·운동방향·설계 이유)'],
  ['06 최근3개월', '최근 3개월 월별 지표 + 본인 분석 6문항. 전월 열과 OT 수치는 자동. 지난 계획서가 이 사이트에 있으면 이전 달도 자동입니다.', '추이 해석 6문항 — 최고·최저 달 / 신규:재등록 비율 / OT 전환율 최고·최저 원인 / 내가 만든 문제점과 그 행동 / 이번 달 핵심 과제'],
  ['07 목표매출구성', '이번 달 목표와 그 근거. 리뉴 목표는 08 합계에서 몇 %로 잡았는지만 적습니다.', '정확한 근거와 사유 — 누가 · 언제 · 얼마를 · 어떻게 ([예시 보기] 참고)'],
  ['08 리뉴예상리스트', '담당 회원 중 재등록 가능성이 있는 사람 전원. 나이·직업·경제력은 04에 있으니 여기선 안 씁니다.', '최초 결제 사유 / 운동 목표·현재 진행상황 / 망설일 이유 / 해소 방법'],
  ['09 신규OT플로팅', '이번 달 잡을 신규 OT·기존 OT·플로팅 대상. 회원 한 명당 한 줄.', '특이사항 · 상황 — 언제 만났는가 · 무슨 대화를 했는가 · 무엇을 원하는가 · 왜 망설이는가'],
  ['10 주차별계획', '목표매출을 주차별로 쪼개고 예상 결제회원 이름을 붙입니다. 실행업무마다 완료 날짜 필수.', '리스크 대응방안 — 매출을 못 했을 때 누구를·며칠에·어떻게 대체할 것인가'],
  ['11 주간행동목표', '통제 가능한 행동량의 주간 목표와 실제 달성치. 맨 위 [주차 수]에 따라 월 목표가 자동 계산됩니다.', '— (전부 숫자 입력)'],
];
function tab00(body) {
  body.append(head('00. 작성 안내 — 어느 탭에 무엇을 쓰는가', '처음 쓰는 분은 이 탭부터 읽고 시작하세요.'));
  body.append(h('section', { class: 'sec' }, h('h2', { text: '칸 색 규칙' }),
    h('div', { class: 'box' },
      h('div', { class: 'legend', style: 'padding:0;gap:10px 18px;font-size:15px' },
        h('span', null, h('i', { class: 'lg-input' }), h('b', null, '노란 테두리'), ' = 직접 입력'),
        h('span', null, h('i', { class: 'lg-select' }), h('b', null, '파란 테두리'), ' = 목록에서 선택'),
        h('span', null, h('i', { class: 'lg-auto' }), h('b', null, '회색 점선'), ' = 자동계산 (잠김, 입력 불가)'),
        h('span', null, h('i', { class: 'lg-core' }), h('b', null, '분홍칸'), ' = 길게 서술하는 핵심 칸')),
      h('div', { class: 'fld-help', style: 'margin-top:8px', text: '금액은 원 단위 숫자만 (1300000 ○ / 130만 × / 1.300.000 ×). 쉼표는 자동으로 붙고, 칸 아래에 "130만원"처럼 한글로 다시 보여줍니다 — 0을 하나 더 쳤는지 바로 확인하세요.' }))));
  body.append(h('section', { class: 'sec' }, h('h2', { text: '탭별로 무엇을 쓰나' }),
    h('div', { class: 'gtable' }, GUIDE.map(([t, b, c]) => h('div', { class: 'gt-row' },
      h('div', { class: 't', text: t }), h('div', { class: 'c', text: b }), h('div', { class: 'c' }, h('b', null, '가장 중요한 칸 '), c))))));
  body.append(h('section', { class: 'sec' }, h('h2', { text: '제출 전 반드시 확인하세요' }),
    h('div', { class: 'box' }, SUBMIT_CHECKLIST.map((c) => h('div', { class: 'chk', style: 'cursor:default' }, '☐ ', c)))));
  body.append(h('section', { class: 'sec' }, h('h2', { text: '이 사이트 사용법' }),
    h('div', { class: 'box' }, h('ul', { style: 'margin:0;padding-left:20px' },
      h('li', null, '입력하면 1~2초 뒤 자동 저장됩니다. 오른쪽 위에 "✓ 저장됨"이 보이면 끝.'),
      h('li', null, '회원 카드는 눌러서 펼치고, 다 쓰면 다시 눌러 접으세요. ↑↓ 로 순서를 바꿀 수 있습니다.'),
      h('li', null, '탭 이름 옆 빨간 숫자 = 고쳐야 할 경고 개수, 회색 점 = 분홍칸이 짧거나 빈 곳이 있음.'),
      h('li', null, '다 쓰면 위의 [제출하기]. 제출한 뒤에도 고칠 수 있고, 고치면 "제출 후 수정됨"으로 표시됩니다.')))));
}

const RENDER = {
  guide: tab00,
  s01: simpleTable('s01', '01. 전월 신규매출 (결제자 전원)', '매출액은 반드시 이름과 연결합니다. 건수만 쓴 계획서는 반려합니다.'),
  s02: simpleTable('s02', '02. 전월 재등록(리뉴) 매출 (결제자 전원)', '재등록은 신규보다 정보가 많습니다. 아는 것을 전부 적으세요.'),
  s03: (body) => {
    body.append(head('03. 전월 환불·부러진 건 + 전월 OT 진행 리스트', '환불(결제 후 취소)과 부러짐(결제 예정 무산)을 구분해서 적습니다.'), warnBox('s03'),
      tableSection('s03r', sm.s03r), tableSection('s03o', sm.s03o));
  },
  s04: tab04,
  s05: simpleTable('s05', '05. PT 만료회원', '만료된 회원 한 명당, 왜 안 했는지와 어떻게 다시 잡을지를 끝까지 적습니다.'),
  s06: tab06,
  s07: tab07,
  s08: simpleTable('s08', '08. 기존회원 리뉴 예상 리스트', '담당 회원 전원을 빠짐없이. 가능성이 낮아도 적습니다.'),
  s09: simpleTable('s09', '09. 이번 달 신규 · OT · 플로팅 리스트', '회원 한 명당 한 줄씩. 건수만 적은 계획서는 반려합니다.'),
  s10: tab10,
  s11: tab11,
};
