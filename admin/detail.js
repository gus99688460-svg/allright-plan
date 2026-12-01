// 트레이너 상세 리포트 (읽기 전용). 숫자는 전부 compute() 결과 또는 입력값을 그대로 표시.
import { TABLES, FORMS, TAB_ORDER } from '../shared/schema.js?v=20261201b';
import { fmt } from '../shared/calc.js?v=20261201b';
import { esc, isNum, F, MAN, DASH, rateTone } from './util.js?v=20261201b';

const filled = (v) => v !== null && v !== undefined && String(v).trim() !== '';

// 입력값 표시 (변환만, 계산 없음)
function showInput(col, v) {
  if (!filled(v)) return DASH;
  const n = typeof v === 'number' ? v : (/^-?\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) : null);
  if (col.type === 'money') return n === null ? esc(v) : esc(fmt(n, 'won'));
  if (col.type === 'int') return n === null ? esc(v) : esc(fmt(n, 'int') + (col.unit || ''));
  if (col.type === 'dec') return n === null ? esc(v) : esc(String(n) + (col.unit || ''));
  return esc(v);
}
const tabOf = (key) => (key === 's03r' || key === 's03o' ? 's03' : key === 's04m' ? 's04' : key);

function warnBox(c, tab) {
  const errs = c.warnings.filter((w) => w.tab === tab && w.level === 'error');
  const soft = c.warnings.filter((w) => w.tab === tab && w.level === 'soft');
  let h = '';
  if (errs.length) h += `<div class="warnbox"><b>⚠ 검증 경고 ${errs.length}건</b><ul>${errs.map((w) => `<li>${esc(w.msg)}</li>`).join('')}</ul></div>`;
  if (soft.length) h += `<details class="softbox"><summary>분홍칸(핵심 서술) 부족 ${soft.length}건</summary><ul>${soft.map((w) => `<li>${esc(w.msg)}</li>`).join('')}</ul></details>`;
  return h;
}

// 요약 수치 줄
const stats = (list) => `<div class="stats">${list.map(([l, v, cls = '']) => `<div class="stat ${cls}"><span>${esc(l)}</span><b>${v}</b></div>`).join('')}</div>`;

// 회원 행 표: 짧은 칸은 표로, 긴 서술(분홍칸)은 행 클릭 시 펼침
function rowTable(key, plan, autoRows) {
  const T = TABLES[key];
  const rows = (Array.isArray(plan[key]) ? plan[key] : []).slice(0, T.excel.maxRows);
  const used = rows.map((r, i) => [r || {}, i]).filter(([r]) => T.cols.some((c) => c.type !== 'auto' && filled(r[c.key])));
  if (!used.length) return `<p class="empty">작성된 줄이 없습니다.</p>`;
  const shortCols = T.cols.filter((c) => c.type !== 'long');
  const longCols = T.cols.filter((c) => c.type === 'long');
  const autoVal = (c, i) => { const a = autoRows && autoRows[i]; const v = a ? a[c.key] : ''; return v === '' || v === undefined ? DASH : esc(c.fmt && c.fmt !== 'text' ? fmt(v, c.fmt) : v); };
  const num = (c) => ['money', 'int', 'dec'].includes(c.type) || (c.type === 'auto' && c.fmt !== 'text');
  let h = `<div class="tscroll"><table class="mtable"><thead><tr><th class="no">#</th>${shortCols.map((c) => `<th class="${num(c) ? 'r' : ''}">${esc(c.label)}</th>`).join('')}${longCols.length ? '<th class="r">서술</th>' : ''}</tr></thead><tbody>`;
  for (const [r, i] of used) {
    const noName = !filled(r.name);
    const coreN = longCols.filter((c) => c.core).length;
    const coreShort = longCols.filter((c) => c.core && String(r[c.key] || '').trim().length < 40).length;
    h += `<tr class="mrow${noName ? ' bad' : ''}" data-x="${key}-${i}" tabindex="0">`;
    h += `<td class="no">${i + 1}</td>`;
    for (const c of shortCols) {
      const v = c.type === 'auto' ? autoVal(c, i) : showInput(c, r[c.key]);
      const hl = (c.key === 'risk' || c.key === 'priority') && r[c.key] === '상' ? ' hot' : '';
      h += `<td class="${num(c) ? 'r num' : ''}${c.key === 'name' ? ' nm' : ''}${hl}">${c.key === 'name' && noName ? '<span class="tag bad">이름 없음</span>' : v}</td>`;
    }
    if (longCols.length) h += `<td class="r"><span class="more ${coreShort ? 'warn' : ''}">${coreN ? (coreShort ? `부족 ${coreShort}/${coreN}` : '보기') : '보기'} ▾</span></td>`;
    h += `</tr>`;
    if (longCols.length) {
      h += `<tr class="xrow" id="x-${key}-${i}" hidden><td colspan="${shortCols.length + 2}"><div class="longs">${longCols.map((c) => {
        const v = r[c.key];
        const short = c.core && String(v || '').trim().length < 40;
        return `<div class="long${c.core ? ' core' : ''}${short ? ' short' : ''}"><h5>${esc(c.label)}${c.core ? ' <em>핵심</em>' : ''}</h5><p>${filled(v) ? esc(v) : '<span class="muted">(비어 있음)</span>'}</p></div>`;
      }).join('')}</div></td></tr>`;
    }
  }
  return h + `</tbody></table></div>`;
}

const rateBar = (v) => {
  const tone = rateTone(v);
  const w = isNum(v) ? Math.max(0, Math.min(1, v)) * 100 : 0;
  return `<span class="rbar ${tone}"><span class="rtrack"><i style="width:${w}%"></i></span><b>${isNum(v) ? esc(fmt(v, 'pct1')) : DASH}</b></span>`;
};

const S06_KIND = { targetRate: 'pct1', newRate: 'pct1', renewRate: 'pct1', otRate: 'pct1', newCount: 'people', renewCount: 'people', otCount: 'people', otConv: 'people', members: 'people' };

function section(id, title, body, c) {
  return `<section class="dsec" id="sec-${id}"><h3>${esc(title)}</h3>${warnBox(c, id)}${body}</section>`;
}

export function renderDetail({ trainer, plan, c, status, prevName, nextName, month, saved }) {
  const s04 = c.s04.summary, s07 = c.s07.summary, ot = c.s03.ot, loss = c.s03.loss;
  const errN = c.warnings.filter((w) => w.level === 'error').length;
  let h = `<div class="dhead">
    <div class="dnav"><button class="btn ghost" data-act="back">← 대시보드</button>
      <span class="sp"></span>
      <button class="btn ghost" data-act="prevT" ${prevName ? '' : 'disabled'}>‹ ${esc(prevName || '')}</button>
      <button class="btn ghost" data-act="nextT" ${nextName ? '' : 'disabled'}>${esc(nextName || '')} ›</button></div>
    <div class="dtitle"><h2>${esc(trainer.name)} <small>${esc(month.label)}</small></h2>
      <span class="chip s-${status.key}">${esc(status.label)}</span>${saved ? `<span class="muted small">마지막 저장 ${esc(saved)}</span>` : ''}
      <span class="sp"></span><button class="btn gold" data-act="xlsx">엑셀 다운로드</button></div>
    <p class="ro">읽기 전용 — 관리자는 수정할 수 없습니다. 수정은 트레이너 본인 사이트에서.</p>
  </div>`;

  // 요약 KPI
  h += `<div class="kgrid small">
    ${kpi('전월 총매출', MAN(s04.total), F(s04.total, 'won'))}
    ${kpi('전월 목표 달성률', isNum(s04.achieve) ? F(s04.achieve, 'pct1') : DASH, `목표 ${F(s04.prevTarget, 'won')}${c.sources.prevTarget === 'auto' ? ' (지난달 계획서 자동)' : ''}`, rateTone(s04.achieve))}
    ${kpi('전체 객단가', F(s04.ticket, 'won'), `등록 ${F(s04.regCount, 'people')}`)}
    ${kpi('평균 세션단가', F(s04.unitPrice, 'won'), '회당')}
    ${kpi('OT 전환율', F(ot.convRate, 'pct1'), `OT ${F(ot.otCount, 'people')} 중 ${F(ot.otConv, 'people')} 등록`)}
    ${kpi('환불·부러짐', MAN(loss.lossTotal), `환불 ${F(loss.refundSum, 'won')} · 부러짐 ${F(loss.brokenSum, 'won')}`)}
    ${kpi('이번 달 목표', MAN(s07.total), F(s07.total, 'won'))}
    ${kpi('부족매출', MAN(s07.gap), `이름 없는 금액 · 비중 ${F(s07.gapRatio, 'pct1')}`)}
    ${kpi('필요 OT', F(s07.needOT, 'count'), `회원 ${F(s07.needMembers, 'people')} 더 등록 필요`)}
    ${kpi('08 리뉴 예상', MAN(c.s08.summary.expectedSum), `${F(c.s08.summary.count, 'people')} · 부러질 리스크 상 ${F(c.s08.summary.highRisk, 'people')}`)}
  </div>`;
  h += `<div class="oneline"><span>07 한 줄 요약</span><p>${esc(s07.oneLine)}</p></div>`;
  if (errN) h += `<p class="errsum">⚠ 검증 경고 ${errN}건 — 각 섹션 위 빨간 박스를 확인하세요.</p>`;

  // 섹션 바로가기
  h += `<nav class="secnav">${TAB_ORDER.filter((t) => t.id !== 'guide').map((t) => {
    const n = c.warnings.filter((w) => w.tab === t.id && w.level === 'error').length;
    return `<a href="#sec-${t.id}" data-jump="sec-${t.id}">${esc(t.label)}${n ? ` <em>${n}</em>` : ''}</a>`;
  }).join('')}</nav>`;

  // 01
  const s1 = c.s01.summary;
  h += section('s01', TABLES.s01.title, stats([['명수', F(s1.count, 'people')], ['총 신규매출', F(s1.total, 'won')], ['총 등록횟수', F(s1.sessions, 'times')], ['객단가', F(s1.avgTicket, 'won')], ['평균 세션단가', F(s1.avgUnit, 'won')], ['미수 잔액', F(s1.unpaid, 'won')]]) + rowTable('s01', plan, c.s01.rows), c);
  // 02
  const s2 = c.s02.summary;
  h += section('s02', TABLES.s02.title, stats([['명수', F(s2.count, 'people')], ['총 재등록매출', F(s2.total, 'won')], ['총 등록횟수', F(s2.sessions, 'times')], ['객단가', F(s2.avgTicket, 'won')], ['평균 세션단가', F(s2.avgUnit, 'won')], ['결제 시 평균 잔여', F(s2.avgRemain, 'times1')], ['미수 잔액', F(s2.unpaid, 'won')]]) + rowTable('s02', plan, c.s02.rows), c);
  // 03
  h += section('s03', '03. 환불·부러짐 · OT',
    `<h4>${esc(TABLES.s03r.title)}</h4>` + stats([['환불', `${F(loss.refundCount, 'count')} · ${F(loss.refundSum, 'won')}`], ['부러짐', `${F(loss.brokenCount, 'count')} · ${F(loss.brokenSum, 'won')}`], ['손실 합계', F(loss.lossTotal, 'won'), 'em']]) + rowTable('s03r', plan) +
    `<h4>${esc(TABLES.s03o.title)}</h4>` + stats([['OT 진행', F(ot.otCount, 'people')], ['등록 전환', F(ot.otConv, 'people')], ['전환율', F(ot.convRate, 'pct1'), 'em'], ['등록 금액 합계', F(ot.regSum, 'won')]]) + rowTable('s03o', plan), c);
  // 04
  {
    const rows = [
      ['실적 기준월', `${esc(s04.baseMonth)}`], ['전월 목표매출', `${F(s04.prevTarget, 'won')}${c.sources.prevTarget === 'auto' ? ' <span class="tag auto">자동</span>' : ''}`],
      ['전월 총매출', F(s04.total, 'won')], ['├ 신규매출', F(s04.newSales, 'won')], ['├ 재등록매출', F(s04.renewSales, 'won')], ['└ 기타매출', F(s04.etcSales, 'won')],
      ['목표 달성률', rateBar(s04.achieve)], ['환불 금액', F(s04.refund, 'won')], ['부러진 금액', F(s04.broken, 'won')], ['미수금', F(s04.receivable, 'won')], ['순매출 (총매출 - 환불)', F(s04.net, 'won')],
      ['신규 등록인원', F(s04.newCount, 'people')], ['재등록 인원', F(s04.renewCount, 'people')], ['총 등록인원', F(s04.regCount, 'people')],
      ['신규 객단가', F(s04.newTicket, 'won')], ['재등록 객단가', F(s04.renewTicket, 'won')], ['전체 객단가', F(s04.ticket, 'won')], ['평균 세션단가 (회당)', F(s04.unitPrice, 'won')],
      ['주간 총 수업 시수', F(s04.weeklyClasses, 'ea')], ['현재 보유 회원수', F(s04.memberCount, 'people')], ['30일 내 회원권 만료', F(s04.exp30, 'people')],
    ];
    const d = s04.dist;
    const distT = (title, list, tot, totR) => `<table class="dist"><thead><tr><th>${esc(title)}</th><th class="r">인원</th><th class="r">비율</th></tr></thead><tbody>${list.map((x) => `<tr><td>${esc(x.label)}</td><td class="r num">${F(x.n, 'people')}</td><td class="r num">${F(x.ratio, 'pct1')}</td></tr>`).join('')}<tr class="tot"><td>합계</td><td class="r num">${F(tot, 'people')}</td><td class="r num">${F(totR, 'pct1')}</td></tr></tbody></table>`;
    h += section('s04', '04. 전월 실적 · 보유회원',
      `<div class="kv">${rows.map(([k, v]) => `<div><span>${esc(k)}</span><b class="num">${v}</b></div>`).join('')}</div>` +
      `<h4>보유회원 분포</h4><div class="dists">${distT('나이대', d.age, d.ageTotal, d.ageTotalRatio)}${distT('성별', d.gender, d.genderTotal, d.genderTotalRatio)}${distT('잔여 세션', d.band, d.bandTotal, d.bandTotalRatio)}</div>` +
      stats([['평균 나이', F(d.avgAge, 'age1')], ['최다 나이대', d.topAge ? esc(d.topAge) : DASH], ['평균 잔여', F(d.avgRemain, 'times1')], ['검증', esc(d.check), String(d.check).startsWith('⚠') ? 'bad' : '']]) +
      `<h4>${esc(TABLES.s04m.title)}</h4>` + rowTable('s04m', plan, c.s04.memRows), c);
  }
  // 05
  const s5 = c.s05.summary;
  h += section('s05', TABLES.s05.title, stats([['만료회원', F(s5.count, 'people')], ['재접촉 우선순위 상', F(s5.highPriority, 'people')], ['제안 가격 합계', F(s5.proposeSum, 'won')]]) + rowTable('s05', plan, c.s05.rows), c);
  // 06
  {
    const L = c.s06.labels, src = c.sources.s06 || {};
    const auto = (col, key) => (src[col] && src[col][key] === 'auto' ? ' <i class="dot" title="지난 계획서에서 자동">•</i>' : '');
    let t = `<div class="tscroll"><table class="mtable s06"><thead><tr><th>항목</th><th class="r">${esc(L[0])}</th><th class="r">${esc(L[1])}</th><th class="r">${esc(L[2])} (전월)</th><th class="r">증감</th><th class="r">증감률</th><th>추이</th><th class="r">3개월 평균</th></tr></thead><tbody>`;
    for (const r of c.s06.rows) {
      const k = S06_KIND[r.key] || 'won';
      const isRate = k === 'pct1';
      t += `<tr class="${isRate ? 'rate' : ''}"><td>${esc(r.label)}</td><td class="r num">${F(r.c, k)}${auto('m3', r.key)}</td><td class="r num">${F(r.d, k)}${auto('m2', r.key)}</td><td class="r num">${F(r.e, k)}${auto('prev', r.key)}</td>
        <td class="r num">${r.delta === undefined ? '' : F(r.delta, k)}</td><td class="r num">${r.rate === undefined ? '' : F(r.rate, 'pct1')}</td>
        <td class="${String(r.trend).startsWith('▲') ? 'up' : String(r.trend).startsWith('▼') ? 'down' : ''}">${r.trend === undefined ? '' : esc(r.trend || DASH)}</td><td class="r num">${F(r.avg, k)}</td></tr>`;
    }
    t += `</tbody></table></div><p class="muted small"><i class="dot">•</i> = 지난 계획서에서 자동으로 가져온 값</p>`;
    const q = (plan.s06 && plan.s06.q) || {};
    t += `<div class="qa">${FORMS.s06.questions.map((x) => `<div class="long core${String(q[x.key] || '').trim().length < 40 ? ' short' : ''}"><h5>${esc(x.label)}</h5><p>${filled(q[x.key]) ? esc(q[x.key]) : '<span class="muted">(비어 있음)</span>'}</p></div>`).join('')}</div>`;
    h += section('s06', FORMS.s06.title, t, c);
  }
  // 07
  {
    const f = plan.s07 || {};
    const line = (l, v, why) => `<tr><td>${esc(l)}</td><td class="r num">${v}</td><td class="why">${filled(why) ? esc(why) : '<span class="muted">(이유 미작성)</span>'}</td></tr>`;
    let t = `<div class="oneline big"><span>한 줄 요약</span><p>${esc(s07.oneLine)}</p></div>`;
    t += `<h4>1단계 · 목표 금액과 이유</h4><div class="tscroll"><table class="mtable"><tbody>
      ${line('월 총 목표매출', F(s07.total, 'won'), f.totalWhy)}${line('├ 신규 목표매출', F(s07.newT, 'won'), f.newWhy)}${line('├ 리뉴 목표매출', F(s07.renewT, 'won'), f.renewWhy)}${line('└ 기타 목표매출', F(s07.etcT, 'won'), f.etcWhy)}
    </tbody></table></div>`;
    t += `<h4>2단계 · 인원과 OT</h4>` + stats([['목표 신규 등록', F(nn(f.newCount), 'people')], ['지난달 OT 진행', F(s07.otCount, 'people')], ['└ 그중 등록', F(s07.otConv, 'people')], ['배정 신규 OT', F(nn(f.otAssigned), 'ea')], ['└ 실제 수업', F(nn(f.otHeld), 'ea')]]);
    t += `<h4>자동 계산</h4>` + stats([['목표 합계 검증', esc(s07.sumCheck || DASH), String(s07.sumCheck).startsWith('⚠') ? 'bad' : ''], ['목표 리뉴 인원(08 50%↑)', F(s07.renewCount, 'people')], ['목표 객단가', F(s07.targetTicket, 'won')], ['OT 전환율', F(s07.otRate, 'pct1')], ['OT 수업 성사율', F(s07.otHoldRate, 'pct1')]]);
    t += `<h4>역산 — 부족매출 → 필요 OT</h4><div class="calc">
      <div><span>가. 월 총 목표매출</span><b class="num">${F(s07.gapA, 'won')}</b></div>
      <div><span>나. (−) 08 리뉴 예상 합계</span><b class="num">${F(s07.gapB, 'won')}</b></div>
      <div class="em"><span>다. (=) 아직 이름이 없는 금액 = 부족매출</span><b class="num">${F(s07.gap, 'won')}</b></div>
      <div><span>라. 부족매출 비중</span><b class="num">${F(s07.gapRatio, 'pct1')}</b></div>
      <div><span>마. 신규 + 기타 목표 합계</span><b class="num">${F(s07.coverPlan, 'won')}</b></div>
      <div class="${String(s07.coverCheck).startsWith('⚠') ? 'bad' : ''}"><span>바. 검증</span><b>${esc(s07.coverCheck || DASH)}</b></div>
      <div><span>회원 1명당 평균 등록금액 (전월 객단가)</span><b class="num">${F(s07.avgTicket, 'won')}</b></div>
      <div class="em"><span>1. 몇 명을 더 등록시켜야 하나</span><b class="num">${F(s07.needMembers, 'people')}</b></div>
      <div class="em"><span>2. OT를 몇 건 진행해야 하나</span><b class="num">${F(s07.needOT, 'count')}</b></div>
    </div>`;
    t += `<div class="long core${String(f.otFailWhy || '').trim().length < 40 ? ' short' : ''}"><h5>OT가 안 잡히면 — 이유 / 해결방안</h5><p>${filled(f.otFailWhy) ? esc(f.otFailWhy) : '<span class="muted">(비어 있음)</span>'}</p></div>`;
    h += section('s07', FORMS.s07.title, t, c);
  }
  // 08
  const s8 = c.s08.summary;
  h += section('s08', TABLES.s08.title, stats([['대상', F(s8.count, 'people')], ['예상 결제 합계', F(s8.expectedSum, 'won'), 'em'], ['가능성 50%↑', F(s8.over50, 'people')], ['가능성 가중 합계', F(s8.weighted, 'won')], ['부러질 리스크 상', F(s8.highRisk, 'people'), s8.highRisk ? 'bad' : '']]) + rowTable('s08', plan), c);
  // 09
  const s9 = c.s09.summary;
  h += section('s09', TABLES.s09.title, stats([['신규 OT', F(s9.newOT, 'people')], ['기존 OT', F(s9.oldOT, 'people')], ['플로팅', F(s9.floating, 'people')], ['PT체험', F(s9.trial, 'people')], ['PT상담', F(s9.consult, 'people')], ['예상 금액 합계', F(s9.expectedSum, 'won')]]) + rowTable('s09', plan), c);
  // 10
  {
    const weeks = (plan.s10 && plan.s10.weeks) || [];
    const s10 = c.s10.summary;
    let t = `<div class="tscroll"><table class="mtable s10"><thead><tr><th>주차</th><th class="r">목표매출</th><th class="r">신규</th><th class="r">리뉴</th><th>예상 결제회원</th><th>핵심 실행업무 + 데드라인</th><th>리스크 대응방안</th></tr></thead><tbody>`;
    for (let i = 0; i < 5; i++) {
      const w = weeks[i] || {};
      const cols = FORMS.s10.cols;
      t += `<tr><td>${i + 1}주차</td>${cols.slice(0, 3).map((col) => `<td class="r num">${showInput(col, w[col.key])}</td>`).join('')}${cols.slice(3).map((col) => `<td class="wrap${col.core && String(w[col.key] || '').trim().length < 40 && filled(w.target) ? ' shortcell' : ''}">${filled(w[col.key]) ? esc(w[col.key]) : DASH}</td>`).join('')}</tr>`;
    }
    t += `<tr class="tot"><td>합계</td><td class="r num">${F(s10.target, 'won')}</td><td class="r num">${F(s10.newT, 'won')}</td><td class="r num">${F(s10.renewT, 'won')}</td><td colspan="3" class="${String(s10.check).startsWith('⚠') ? 'badtxt' : ''}">${esc(s10.check)}${s10.splitCheck ? ' · ' + esc(s10.splitCheck) : ''}</td></tr>`;
    t += `</tbody></table></div>`;
    h += section('s10', FORMS.s10.title, t, c);
  }
  // 11
  {
    const s11 = plan.s11 || {};
    const wk = filled(s11.weeks) ? Number(s11.weeks) : 0;
    let t = `<p class="muted small">주차 수 ${filled(s11.weeks) ? esc(s11.weeks) : DASH}주 · 월 목표 = 주간 목표 × 주차 수</p><div class="tscroll"><table class="mtable s11"><thead><tr><th>행동 항목</th><th class="r">주간 목표</th>${[1, 2, 3, 4, 5].map((n) => `<th class="r">${n}주</th>`).join('')}<th class="r">월 실제</th><th class="r">월 목표</th><th>달성률</th></tr></thead><tbody>`;
    for (const it of c.s11.items) {
      const goal = (s11.goals || {})[it.key];
      const acts = (s11.actuals || {})[it.key] || [];
      t += `<tr><td>${esc(it.label)}</td><td class="r num">${filled(goal) ? esc(goal) : DASH}</td>${[0, 1, 2, 3, 4].map((i) => `<td class="r num${i >= wk ? ' dim' : ''}">${filled(acts[i]) ? esc(acts[i]) : DASH}</td>`).join('')}
        <td class="r num">${F(it.actual, 'int')}</td><td class="r num">${F(it.monthGoal, 'int')}</td><td>${rateBar(it.rate)}</td></tr>`;
    }
    t += `</tbody></table></div>`;
    h += section('s11', FORMS.s11.title, t, c);
  }
  return h;
}
const nn = (v) => (filled(v) && Number.isFinite(Number(v)) ? Number(v) : '');

const TONE = { good: '▲ 100% 이상', warn: '■ 80~100%', bad: '▼ 80% 미만' };
export function kpi(label, main, sub, tone = '') {
  return `<div class="kpi ${tone ? 't-' + tone : ''}"><span class="kl">${esc(label)}</span><b class="kval num">${main}</b>${TONE[tone] ? `<span class="ktone">${TONE[tone]}</span>` : ''}<span class="ks">${sub}</span></div>`;
}

// 펼침/접기 (이벤트 위임)
export function bindRowToggle(root) {
  root.addEventListener('click', (e) => {
    const tr = e.target.closest('tr.mrow');
    if (!tr) return;
    const x = root.querySelector(`#x-${CSS.escape(tr.dataset.x)}`);
    if (x) { x.hidden = !x.hidden; tr.classList.toggle('open', !x.hidden); }
  });
  root.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr.mrow')) { e.preventDefault(); e.target.click(); }
  });
}
