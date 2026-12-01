// 가벼운 SVG 차트 (외부 라이브러리 없음). 표시 숫자는 전부 엔진/센터 결과를 fmt 로만 찍는다.
// 막대 길이(픽셀) 환산만 여기서 한다.
import { fmt } from '../shared/calc.js?v=20261201b';
import { esc, isNum, MAN, F } from './util.js?v=20261201b';

export const SERIES = {
  new: { label: '신규', color: 'var(--c-new)' },
  renew: { label: '재등록', color: 'var(--c-renew)' },
  etc: { label: '기타', color: 'var(--c-etc)' },
};
const n0 = (v) => (isNum(v) ? v : 0);

function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
export function legend(keys, extra = '') {
  return `<div class="legend">${keys.map((k) => `<span><i style="background:${SERIES[k].color}"></i>${SERIES[k].label}</span>`).join('')}${extra}</div>`;
}

// 1) 트레이너별 전월 매출 (신규/재등록/기타 누적 세로막대) + 전월 목표 표시선
//    rows: [{ name, newSales, renewSales, etcSales, total, target }]
export function chartSales(rows) {
  const W = 540, H = 270, L = 46, R = 8, T = 22, B = 34;
  const max = niceMax(Math.max(1, ...rows.map((r) => Math.max(n0(r.total), n0(r.target)))));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const slot = (W - L - R) / Math.max(1, rows.length);
  const bw = Math.min(46, slot * 0.56);
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i, yy = y(v);
    g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="grid"/><text x="${L - 6}" y="${yy + 4}" class="ax" text-anchor="end">${esc(MAN(v).replace('만원', '만'))}</text>`;
  }
  rows.forEach((r, i) => {
    const cx = L + slot * i + slot / 2, x = cx - bw / 2;
    let acc = 0;
    const segs = [['new', r.newSales], ['renew', r.renewSales], ['etc', r.etcSales]].filter(([, v]) => n0(v) > 0);
    segs.forEach(([k, v], j) => {
      const y1 = y(acc + v), y0 = y(acc);
      const h = Math.max(0, y0 - y1 - (j < segs.length - 1 ? 2 : 0));
      const top = j === segs.length - 1;
      g += `<path d="${barPath(x, y1, bw, h + (j < segs.length - 1 ? 0 : 0), top)}" fill="${SERIES[k].color}"><title>${esc(r.name)} · ${SERIES[k].label} ${esc(F(v, 'won'))}</title></path>`;
      acc += v;
    });
    if (isNum(r.total)) g += `<text x="${cx}" y="${y(Math.max(n0(r.total), n0(r.target))) - 7}" class="val" text-anchor="middle">${esc(MAN(r.total).replace('만원', '만'))}</text>`;
    if (isNum(r.target) && r.target > 0) {
      const ty = y(r.target);
      g += `<line x1="${x - 5}" x2="${x + bw + 5}" y1="${ty}" y2="${ty}" class="target"><title>${esc(r.name)} · 전월 목표 ${esc(F(r.target, 'won'))}</title></line>`;
    }
    g += `<text x="${cx}" y="${H - B + 18}" class="lbl" text-anchor="middle">${esc(r.name)}</text>`;
    g += `<rect x="${cx - slot / 2}" y="${T}" width="${slot}" height="${H - T - B}" fill="transparent"><title>${esc(r.name)}\n총매출 ${esc(F(r.total, 'won'))}\n신규 ${esc(F(r.newSales, 'won'))}\n재등록 ${esc(F(r.renewSales, 'won'))}\n기타 ${esc(F(r.etcSales, 'won'))}\n전월 목표 ${esc(F(r.target, 'won'))}</title></rect>`;
  });
  g += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="base"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="트레이너별 전월 매출">${g}</svg>`;
}
// 위쪽만 4px 둥근 막대
function barPath(x, y, w, h, roundTop) {
  if (h <= 0) return '';
  const r = roundTop ? Math.min(4, h, w / 2) : 0;
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

// 2) 이번 달 목표 구성 (트레이너별 가로 누적막대: 신규/리뉴/기타). 맨 위 = 센터 합계
//    rows: [{ name, newT, renewT, etcT, total, isCenter }]
export function chartTargets(rows) {
  const W = 460, rowH = 30, L = 56, R = 80, T = 6;
  const H = T + rows.length * rowH + 4;
  const max = niceMax(Math.max(1, ...rows.filter((r) => !r.isCenter).map((r) => Math.max(n0(r.total), n0(r.newT) + n0(r.renewT) + n0(r.etcT)))));
  const centerMax = rows.find((r) => r.isCenter);
  const cmax = centerMax ? Math.max(1, n0(centerMax.total), n0(centerMax.newT) + n0(centerMax.renewT) + n0(centerMax.etcT)) : 1;
  let g = '';
  rows.forEach((r, i) => {
    const yy = T + i * rowH, bh = 16, by = yy + (rowH - bh) / 2;
    const scale = (W - L - R) / (r.isCenter ? cmax : max);
    let x = L;
    const segs = [['new', r.newT], ['renew', r.renewT], ['etc', r.etcT]].filter(([, v]) => n0(v) > 0);
    segs.forEach(([k, v], j) => {
      const w = Math.max(0, v * scale - (j < segs.length - 1 ? 2 : 0));
      const label = k === 'renew' ? '리뉴' : SERIES[k].label;
      g += `<rect x="${x}" y="${by}" width="${w}" height="${bh}" rx="${j === segs.length - 1 ? 3 : 0}" fill="${SERIES[k].color}"><title>${esc(r.name)} · ${label} ${esc(F(v, 'won'))}</title></rect>`;
      x += v * scale;
    });
    g += `<text x="${L - 8}" y="${by + 12}" class="lbl${r.isCenter ? ' strong' : ''}" text-anchor="end">${esc(r.name)}</text>`;
    g += `<text x="${W - R + 8}" y="${by + 12}" class="val">${isNum(r.total) ? esc(MAN(r.total)) : '미입력'}</text>`;
    if (r.isCenter && rows.length > 1) g += `<line x1="0" x2="${W}" y1="${yy + rowH}" y2="${yy + rowH}" class="grid"/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="이번 달 목표 구성">${g}</svg>`;
}

// 3) 최근 3개월 센터 추이 (06 기반): 총매출 막대 + 목표 표시선 + 달성률
//    months: [{ label, total, target, achieve }]
export function chartTrend(months) {
  const W = 420, H = 260, L = 46, R = 8, T = 24, B = 46;
  const max = niceMax(Math.max(1, ...months.map((m) => Math.max(n0(m.total), n0(m.target)))));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const slot = (W - L - R) / months.length, bw = Math.min(90, slot * 0.45);
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i, yy = y(v);
    g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="grid"/><text x="${L - 6}" y="${yy + 4}" class="ax" text-anchor="end">${esc(MAN(v).replace('만원', '만'))}</text>`;
  }
  months.forEach((m, i) => {
    const cx = L + slot * i + slot / 2, x = cx - bw / 2;
    if (isNum(m.total) && m.total > 0) {
      g += `<path d="${barPath(x, y(m.total), bw, y(0) - y(m.total), true)}" fill="var(--c-total)"><title>${esc(m.label)} 총매출 ${esc(F(m.total, 'won'))}</title></path>`;
    }
    if (isNum(m.total)) g += `<text x="${cx}" y="${y(Math.max(n0(m.total), n0(m.target))) - 7}" class="val" text-anchor="middle">${esc(MAN(m.total))}</text>`;
    if (isNum(m.target) && m.target > 0) g += `<line x1="${x - 8}" x2="${x + bw + 8}" y1="${y(m.target)}" y2="${y(m.target)}" class="target"><title>${esc(m.label)} 목표 ${esc(F(m.target, 'won'))}</title></line>`;
    g += `<text x="${cx}" y="${H - B + 18}" class="lbl" text-anchor="middle">${esc(m.label || '')}${isNum(m.total) ? '' : ' (자료 없음)'}</text>`;
    g += `<text x="${cx}" y="${H - B + 36}" class="ax" text-anchor="middle">달성률 ${esc(isNum(m.achieve) ? fmt(m.achieve, 'pct1') : '—')}</text>`;
  });
  g += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="base"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="최근 3개월 센터 추이">${g}</svg>`;
}
