// 계획서 ↔ 엑셀(v22 양식) 변환
//   planToWorkbook : 원본 양식(template_v22.xlsx)을 열어 '입력 칸'에만 값을 채운다. 수식 칸은 손대지 않음
//                    → 엑셀에서 열면 원본 수식이 그대로 다시 계산된다.
//   workbookToPlan : 트레이너가 이미 써 둔 엑셀에서 입력 칸만 읽어 plan 을 만든다 (수식 셀 무시)
// ExcelJS 는 인자로 받는다 (브라우저: CDN 전역 window.ExcelJS / node: import('exceljs'))
import { TABLES, FORMS, emptyPlan } from './schema.js?v=20261201b';
import { addMonths, isBlank } from './calc.js?v=20261201b';

export const EXCELJS_CDN = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
const NUM_TYPES = new Set(['money', 'int', 'dec']);

// ───────── 값 변환 ─────────
function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/[,\s원]/g, '');
  if (s === '' || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}
// 'YYYY-MM-DD' → Date(UTC 자정). ExcelJS 는 Date 를 UTC 기준 일련번호로 저장 → 엑셀에서 그 날짜 그대로
function toDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
}
// 글자는 앞뒤 공백을 잘라서 쓰고, 공백뿐이면 셀을 비운다
// (이름 칸이 공백뿐이면 엑셀 COUNTA 가 1명으로 세어 객단가가 틀어지므로)
function cellOut(type, v) {
  if (isBlank(v)) return null;
  if (typeof v === 'string') { v = v.trim(); if (v === '') return null; }
  if (NUM_TYPES.has(type)) { const n = toNumber(v); return n === null ? String(v) : n; }
  if (type === 'date') return toDate(v) || String(v);
  return typeof v === 'number' ? v : String(v);
}
const ymd = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

// 엑셀 셀 → 입력값 (수식·빈칸·공백뿐이면 undefined = 값 없음). 글자는 trim
function cellIn(cell, type) {
  let v = cell.value;
  if (v === null || v === undefined) return undefined;
  if (typeof v === 'object' && !(v instanceof Date)) {
    if ('formula' in v || 'sharedFormula' in v) return undefined;
    if (v.richText) v = v.richText.map((r) => r.text).join('');
    else if ('text' in v) v = v.text;                 // 하이퍼링크
    else if ('error' in v) return undefined;
    else return undefined;
  }
  if (v instanceof Date) {
    if (type === 'date') return ymd(v);
    return type && NUM_TYPES.has(type) ? undefined : ymd(v);
  }
  if (typeof v === 'string') { v = v.trim(); if (v === '') return undefined; }   // 공백뿐 → 빈칸
  if (type && NUM_TYPES.has(type)) { const n = toNumber(v); return n === null ? String(v) : n; }
  if (type === 'date') {
    if (typeof v === 'number') { // 엑셀 일련번호로 들어온 경우
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return ymd(d);
    }
    const s = String(v).trim().replace(/[./]/g, '-');
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : String(v);
  }
  if (type === 'select') return String(v);
  return typeof v === 'number' ? String(v) : String(v);
}

const sheetOf = (wb, name) => {
  const ws = wb.getWorksheet(name);
  if (!ws) throw new Error(`엑셀 양식에 '${name}' 시트가 없습니다`);
  return ws;
};
const setCell = (ws, addr, type, v) => {
  const out = cellOut(type, v);
  if (out === null) return;
  ws.getCell(addr).value = out;
};
const s06RowOf = (computed, key) => computed && computed.s06 ? computed.s06.rows.find((r) => r.key === key) : null;

// ═════════ plan → 워크북 ═════════
export async function planToWorkbook(plan, computed, ExcelJSLib, templateArrayBuffer) {
  const wb = new ExcelJSLib.Workbook();
  await wb.xlsx.load(templateArrayBuffer);
  const src = (computed && computed.sources) || {};

  // 행 단위 표
  for (const [key, T] of Object.entries(TABLES)) {
    const ws = sheetOf(wb, T.excel.sheet);
    const rows = (Array.isArray(plan[key]) ? plan[key] : []).slice(0, T.excel.maxRows);
    rows.forEach((row, i) => {
      if (!row) return;
      const r = T.excel.startRow + i;
      for (const c of T.cols) if (c.type !== 'auto') setCell(ws, `${c.col}${r}`, c.type, row[c.key]);
    });
  }

  // 04 전월실적
  {
    const ws = sheetOf(wb, FORMS.s04.sheet);
    const f = plan.s04 || {};
    if (plan.month) ws.getCell('C6').value = toDate(`${addMonths(plan.month, -1)}-01`);  // 실적 기준월 = 계획월-1 의 1일
    for (const fd of FORMS.s04.fields) {
      let v = f[fd.key];
      if (fd.key === 'prevTarget' && src.prevTarget === 'auto') v = computed.s04.summary.prevTarget;
      setCell(ws, fd.cell, fd.type, v);
    }
  }

  // 06 최근 3개월: C(3개월 전)·D(2개월 전) 입력 칸 + E11·E14(전월 신규/재등록 목표)
  {
    const ws = sheetOf(wb, FORMS.s06.sheet);
    const s06 = plan.s06 || {};
    const s6src = src.s06 || {};
    for (const fd of FORMS.s06.monthFields) {
      const row = s06RowOf(computed, fd.key);
      for (const [colKey, col, rowCol] of [['m3', 'C', 'c'], ['m2', 'D', 'd']]) {
        const auto = s6src[colKey] && s6src[colKey][fd.key] === 'auto';
        const v = auto && row ? row[rowCol] : (s06[colKey] || {})[fd.key];
        setCell(ws, `${col}${fd.row}`, 'money', v);
      }
      if (fd.key === 'newTarget' || fd.key === 'renewTarget') {
        const auto = s6src.prev && s6src.prev[fd.key] === 'auto';
        const v = auto && row ? row.e : (s06.prev || {})[fd.key];
        setCell(ws, `E${fd.row}`, 'money', v);
      }
    }
    for (const q of FORMS.s06.questions) setCell(ws, q.cell, 'long', (s06.q || {})[q.key]);
  }

  // 07 목표매출 구성
  {
    const ws = sheetOf(wb, FORMS.s07.sheet);
    const f = plan.s07 || {};
    for (const fd of FORMS.s07.fields) {
      setCell(ws, fd.cell, fd.type, f[fd.key]);
      if (fd.reasonKey) setCell(ws, fd.reasonCell, 'long', f[fd.reasonKey]);
    }
  }

  // 10 주차별 계획
  {
    const ws = sheetOf(wb, FORMS.s10.sheet);
    const weeks = (plan.s10 && Array.isArray(plan.s10.weeks) ? plan.s10.weeks : []).slice(0, 5);
    weeks.forEach((w, i) => { if (w) for (const c of FORMS.s10.cols) setCell(ws, `${c.col}${FORMS.s10.weekRows[i]}`, c.type, w[c.key]); });
  }

  // 11 주간 행동 목표
  {
    const ws = sheetOf(wb, FORMS.s11.sheet);
    const s11 = plan.s11 || {};
    setCell(ws, FORMS.s11.weeksCell, 'int', s11.weeks);
    for (const it of FORMS.s11.items) {
      setCell(ws, `${FORMS.s11.goalCol}${it.row}`, 'dec', (s11.goals || {})[it.key]);
      const acts = (s11.actuals || {})[it.key] || [];
      FORMS.s11.actualCols.forEach((col, i) => setCell(ws, `${col}${it.row}`, 'dec', acts[i]));
    }
  }

  // 엑셀에서 열 때 모든 수식을 다시 계산하도록
  wb.calcProperties = { ...(wb.calcProperties || {}), fullCalcOnLoad: true };
  return wb;
}

// ═════════ 엑셀 → plan ═════════
export async function workbookToPlan(ExcelJSLib, arrayBuffer, trainerId, month) {
  const wb = new ExcelJSLib.Workbook();
  await wb.xlsx.load(arrayBuffer);
  const plan = emptyPlan(trainerId, month);
  const get = (ws, addr, type) => cellIn(ws.getCell(addr), type);

  for (const [key, T] of Object.entries(TABLES)) {
    const ws = wb.getWorksheet(T.excel.sheet);
    if (!ws) continue;
    const rows = [];
    for (let i = 0; i < T.excel.maxRows; i++) {
      const r = T.excel.startRow + i;
      const row = {};
      for (const c of T.cols) {
        if (c.type === 'auto') continue;
        const v = get(ws, `${c.col}${r}`, c.type);
        if (v !== undefined) row[c.key] = v;
      }
      rows.push(row);
    }
    while (rows.length && Object.keys(rows[rows.length - 1]).length === 0) rows.pop();  // 뒤쪽 빈 줄 제거 (중간 빈 줄은 위치 유지)
    plan[key] = rows;
  }

  { const ws = wb.getWorksheet(FORMS.s04.sheet);
    if (ws) for (const fd of FORMS.s04.fields) { const v = get(ws, fd.cell, fd.type); if (v !== undefined) plan.s04[fd.key] = v; } }

  { const ws = wb.getWorksheet(FORMS.s06.sheet);
    if (ws) {
      for (const fd of FORMS.s06.monthFields) {
        const c = get(ws, `C${fd.row}`, 'money'); if (c !== undefined) plan.s06.m3[fd.key] = c;
        const d = get(ws, `D${fd.row}`, 'money'); if (d !== undefined) plan.s06.m2[fd.key] = d;
        if (fd.key === 'newTarget' || fd.key === 'renewTarget') { const e = get(ws, `E${fd.row}`, 'money'); if (e !== undefined) plan.s06.prev[fd.key] = e; }
      }
      for (const q of FORMS.s06.questions) { const v = get(ws, q.cell, 'long'); if (v !== undefined) plan.s06.q[q.key] = v; }
    } }

  { const ws = wb.getWorksheet(FORMS.s07.sheet);
    if (ws) for (const fd of FORMS.s07.fields) {
      const v = get(ws, fd.cell, fd.type); if (v !== undefined) plan.s07[fd.key] = v;
      if (fd.reasonKey) { const r = get(ws, fd.reasonCell, 'long'); if (r !== undefined) plan.s07[fd.reasonKey] = r; }
    } }

  { const ws = wb.getWorksheet(FORMS.s10.sheet);
    if (ws) plan.s10.weeks = FORMS.s10.weekRows.map((r) => {
      const w = {};
      for (const c of FORMS.s10.cols) { const v = get(ws, `${c.col}${r}`, c.type); if (v !== undefined) w[c.key] = v; }
      return w;
    }); }

  { const ws = wb.getWorksheet(FORMS.s11.sheet);
    if (ws) {
      const wk = get(ws, FORMS.s11.weeksCell, 'int'); if (wk !== undefined) plan.s11.weeks = wk;
      for (const it of FORMS.s11.items) {
        const g = get(ws, `${FORMS.s11.goalCol}${it.row}`, 'dec'); if (g !== undefined) plan.s11.goals[it.key] = g;
        const acts = FORMS.s11.actualCols.map((col) => get(ws, `${col}${it.row}`, 'dec'));
        let last = acts.length; while (last > 0 && acts[last - 1] === undefined) last--;
        if (last) plan.s11.actuals[it.key] = acts.slice(0, last).map((v) => (v === undefined ? '' : v));
      }
    } }
  return plan;
}

// ═════════ 브라우저 도우미 ═════════
let excelJsPromise = null;
export function loadExcelJS() {
  if (typeof window !== 'undefined' && window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (!excelJsPromise) {
    excelJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = EXCELJS_CDN; s.async = true;
      s.onload = () => (window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error('ExcelJS 로드 실패')));
      s.onerror = () => { excelJsPromise = null; reject(new Error('ExcelJS 를 불러오지 못했습니다 (인터넷 연결 확인)')); };
      document.head.appendChild(s);
    });
  }
  return excelJsPromise;
}
export const TEMPLATE_URL = new URL('./template_v22.xlsx', import.meta.url).href;

export function saveBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function downloadPlanXlsx(plan, computed, trainerName) {
  const [ExcelJS, ab] = await Promise.all([
    loadExcelJS(),
    fetch(TEMPLATE_URL).then((r) => { if (!r.ok) throw new Error('엑셀 양식(template_v22.xlsx)을 불러오지 못했습니다'); return r.arrayBuffer(); }),
  ]);
  const wb = await planToWorkbook(plan, computed, ExcelJS, ab);
  const buf = await wb.xlsx.writeBuffer();
  saveBlob(new Blob([buf], { type: XLSX_MIME }), `올라잇짐_매출계획서_${trainerName}_${plan.month}.xlsx`);
}
