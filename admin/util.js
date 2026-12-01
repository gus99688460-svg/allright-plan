// 관리자 화면 공용 도우미 (표시 전용 — 계산 없음)
import { fmt, fmtMan } from '../shared/calc.js?v=20261201b';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const DASH = '—';

// 엔진 fmt 로 표시, 빈 값은 '—'
export const F = (v, kind) => { const s = fmt(v, kind); return s === '' ? DASH : s; };
// 표 안 금액: 원 기호 없이 콤마 (머리글에 '원' 표기)
export const W = (v) => F(v, 'int');
export const MAN = (v) => (isNum(v) ? fmtMan(v) : DASH);

// 달성률 색 등급
export const rateTone = (v) => (!isNum(v) ? '' : v >= 1 ? 'good' : v >= 0.8 ? 'warn' : 'bad');
export const rateToneLabel = (v) => (!isNum(v) ? '' : v >= 1 ? '달성' : v >= 0.8 ? '근접' : '미달');

// 시각 → ms (숫자 ms / ISO 문자열 / Firestore Timestamp 모두)
export function toMs(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return null;
}
export function fmtTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// 제출 상태: 미작성 / 작성중 / 제출완료 / 제출 후 수정
// 제출 버튼을 누르면 제출 시각 직후 저장 시각이 찍히므로 1분 이내 차이는 '제출완료'로 본다.
export const EDIT_GRACE_MS = 60 * 1000;
export function statusOf(plan) {
  if (!plan) return { key: 'none', label: '미작성' };
  if (!plan.submitted) return { key: 'draft', label: '작성중' };
  // 트레이너 사이트가 제출 뒤 수정 시 editedAfterSubmit 을 직접 기록한다 (있으면 그것이 정답)
  if (typeof plan.editedAfterSubmit === 'boolean') return plan.editedAfterSubmit ? { key: 'edited', label: '제출 후 수정' } : { key: 'done', label: '제출완료' };
  const sub = toMs(plan.submittedAt), up = toMs(plan.updatedAtMs);
  if (sub && up && up - sub > EDIT_GRACE_MS) return { key: 'edited', label: '제출 후 수정' };
  return { key: 'done', label: '제출완료' };
}

export const monthNum = (ym) => Number(String(ym).split('-')[1]);
export const debounceRaf = (fn) => { let id = 0; return (...a) => { cancelAnimationFrame(id); id = requestAnimationFrame(() => fn(...a)); }; };
