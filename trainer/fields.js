// 입력칸 위젯 + 부분 갱신(바인더) 시스템
// 원칙: 화면의 자동계산 값은 전부 compute() 결과(S.res)에서만 읽는다. UI 에서 합계·나눗셈 계산 금지.
import { fmt, fmtMan } from '../shared/calc.js?v=20261201b';
import { S } from './state.js?v=20261201b';

// ───────── DOM 도우미 ─────────
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  for (const c of kids.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ───────── 바인더: 자동계산 칸·요약·배지만 골라서 갱신 ─────────
// fn(res) 이 돌려준 값이 지난번과 다를 때만 DOM 을 건드린다 → 입력 중 포커스·커서가 튀지 않음
const binders = [];
export function bind(el, fn, mode = 'text') {
  const b = { el, fn, mode, last: undefined };
  binders.push(b);
  if (S.res) runBinder(b);
  return el;
}
function runBinder(b) {
  let v;
  try { v = b.fn(S.res); } catch (e) { console.error('바인더 오류', e); v = ''; }
  if (b.mode === 'html') {
    if (v === b.last) return;
    b.last = v; b.el.innerHTML = v;
    return;
  }
  const obj = v !== null && typeof v === 'object';
  const text = obj ? v.text : v;
  const state = obj ? (v.state ?? '') : null;
  const key = `${text}\u0000${state}`;
  if (key === b.last) return;
  b.last = key;
  b.el.textContent = text ?? '';
  if (state !== null) b.el.dataset.state = state;
}
export function refreshBinders() {
  let j = 0;
  for (const b of binders) {
    if (!b.el.isConnected) continue;   // 화면에서 사라진 칸은 버린다
    binders[j++] = b;
    runBinder(b);
  }
  binders.length = j;
}

// 자동값 → 표시 문자열 (엑셀 빈 결과 '' 는 '—')
export const show = (v, kind) => {
  const s = fmt(v, kind);
  return s === '' ? { text: '—', state: 'empty' } : { text: s, state: '' };
};
// 금액 보조표기
export const manOf = (v) => (typeof v === 'number' && Number.isFinite(v) ? fmtMan(v) : '');
// 검증 문구 상태
export const checkState = (s) => (typeof s !== 'string' || s === '' ? '' : s.startsWith('⚠') ? 'warn' : s.startsWith('OK') ? 'ok' : '');

// ───────── 잠긴 자동계산 칸 ─────────
export function autoBox(fn, kind, opts = {}) {
  const v = h('span', { class: 'v num' });
  bind(v, (res) => show(fn(res), kind));
  return h('div', { class: 'auto-val' + (opts.right ? ' right' : ''), title: '자동계산 · 입력할 수 없습니다' },
    opts.lockText === '' ? null : h('span', { class: 'lock', text: opts.lockText || '자동' }), v);
}

// ───────── 입력칸 ─────────
let uid = 0;
const MSG_NUM = {
  money: '숫자만 입력하세요 — 1300000 ○ / 130만 × / 1.300.000 ×',
  int: '숫자(정수)만 입력하세요',
  dec: '숫자만 입력하세요 (소수점 아래 1자리까지)',
};
const SHORT = 40;
// 글 칸 저장값: 앞뒤 공백 제거, 공백뿐이면 null (공백만 있는 이름이 1명으로 세어지는 것 방지). 화면의 글자는 그대로 둔다.
export const clean = (v) => { if (typeof v !== 'string') return v ?? null; const t = v.trim(); return t === '' ? null : t; };
const SHORT_HINT = '한 줄로 쓰지 마세요 — 누가·언제·어디서·무엇을·어떻게·왜';

// def: { key, label, type, unit, options, core, help }
// get(): 현재 값, set(v): 값 저장(null = 빈칸)
// opts: { example, noLabel, disabled, placeholder, auto(res), cls, structural, onSet }
export function field(def, get, set, opts = {}) {
  const type = def.type;
  const id = 'f' + (++uid);
  const kindCls = type === 'auto' ? 'auto' : type === 'select' ? 'select' : type === 'long' ? 'long' : `input-${type}`;
  const wrap = h('div', { class: `fld fld--${kindCls}` + (type === 'long' ? ' span-all' : '') + (opts.cls ? ' ' + opts.cls : '') });

  let exBox = null;
  const example = opts.example;
  const hasExample = example !== undefined && example !== null && example !== '' && (type === 'long' || type === 'text' && String(example).length > 25);
  if (!opts.noLabel) {
    const lab = h('label', { class: 'fld-label', for: type === 'auto' ? null : id },
      h('span', { class: 'lt', text: def.label }),
      type === 'long' ? h('span', { class: 'tag tag-core', text: def.core ? '핵심 · 필수' : '서술' }) : null,
      type === 'auto' ? h('span', { class: 'tag tag-auto', text: '자동' }) : null);
    if (hasExample) {
      const btn = h('button', { type: 'button', class: 'ex-btn', 'aria-expanded': 'false', text: '예시 보기' });
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const open = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', String(open));
        btn.textContent = open ? '예시 닫기' : '예시 보기';
        if (open) { exBox = h('div', { class: 'ex', text: String(example) }); wrap.append(exBox); }
        else if (exBox) { exBox.remove(); exBox = null; }
      });
      lab.append(btn);
    }
    wrap.append(lab);
  }

  const commit = (v) => { set(v); if (opts.onSet) opts.onSet(v); S.changed(!!opts.structural); };

  if (type === 'auto') {
    wrap.append(autoBox(opts.auto, def.fmt || 'text', { right: true }));
  } else if (type === 'money' || type === 'int' || type === 'dec') {
    wrap.append(numInput(def, id, get, commit, opts, example));
  } else if (type === 'select') {
    wrap.append(selectInput(def, id, get, commit, opts));
  } else if (type === 'date') {
    const el = h('input', { id, class: 'in in-date', type: 'date', disabled: opts.disabled, 'aria-label': opts.noLabel ? def.label : null });
    el.value = get() || '';
    const on = () => commit(el.value === '' ? null : el.value);
    el.addEventListener('change', on);
    el.addEventListener('input', on);
    wrap.append(el);
  } else if (type === 'long') {
    wrap.append(...longInput(def, id, get, commit, opts));
  } else { // text
    const el = h('input', { id, class: 'in', type: 'text', autocomplete: 'off', disabled: opts.disabled,
      placeholder: opts.placeholder ?? (example !== undefined && example !== null && String(example).length <= 25 ? `예: ${example}` : null),
      'aria-label': opts.noLabel ? def.label : null });
    el.value = get() ?? '';
    el.addEventListener('input', () => commit(clean(el.value)));
    wrap.append(el);
  }
  if (def.help && !opts.noHelp) wrap.append(h('div', { class: 'fld-help', text: def.help }));
  return wrap;
}

function numInput(def, id, get, commit, opts, example) {
  const isMoney = def.type === 'money';
  const isDec = def.type === 'dec';
  const unit = isMoney ? '원' : def.unit || '';
  const toDisp = (v) => (v === null || v === undefined || v === '' ? '' : isMoney ? Number(v).toLocaleString('en-US') : String(v));
  let ph = opts.placeholder;
  if (ph === undefined && typeof example === 'number') ph = `예: ${example}`;
  const el = h('input', {
    id, class: 'in in-num', type: 'text', inputmode: isDec ? 'decimal' : 'numeric', autocomplete: 'off',
    disabled: opts.disabled, placeholder: ph, 'aria-label': opts.noLabel ? def.label : null,
  });
  el.value = toDisp(get());
  const box = h('div', { class: 'inbox' + (unit ? ' has-sfx' : '') }, el, unit ? h('span', { class: 'sfx', text: unit }) : null);
  const msg = h('div', { class: 'fld-msg' });
  let lastGood = el.value;
  let lastCaret = 0;
  let errTimer = null;
  const setMan = (v) => {
    if (!isMoney || opts.noMan) return;
    if (v === null) { msg.textContent = ''; msg.dataset.state = ''; return; }
    if (v >= 100000000) { msg.textContent = `${fmtMan(v)} — 1억 이상입니다. 0을 더 쳤는지 확인하세요`; msg.dataset.state = 'warn'; return; }
    msg.textContent = `= ${fmtMan(v)}`; msg.dataset.state = '';
  };
  setMan(get() ?? null);
  const showErr = () => {
    msg.textContent = MSG_NUM[def.type]; msg.dataset.state = 'err';
    clearTimeout(errTimer);
    errTimer = setTimeout(() => { if (msg.dataset.state === 'err') { msg.textContent = ''; msg.dataset.state = ''; setMan(get() ?? null); } }, 3500);
  };
  el.addEventListener('beforeinput', () => { lastCaret = el.selectionStart ?? el.value.length; });
  const onInput = (e) => {
    if (e && e.isComposing) return;            // 한글 조합 중 → 조합 끝날 때 검사
    const raw0 = el.value;
    const caret = el.selectionStart ?? raw0.length;
    const raw = raw0.replace(/[,\s]/g, '');    // 붙여넣은 "1,300,000" 허용
    let ok; let val = null; let disp = raw;
    if (raw === '') { ok = true; val = null; disp = ''; }
    else if (isDec) {
      ok = /^\d{0,5}(\.\d?)?$/.test(raw);
      if (ok && raw !== '.') val = Number(raw);
      if (ok && /^0\d/.test(raw)) disp = raw.replace(/^0+(?=\d)/, '');
    } else {
      ok = /^\d+$/.test(raw) && raw.length <= (isMoney ? 11 : 6);
      if (ok) { val = Number(raw); disp = isMoney ? val.toLocaleString('en-US') : String(val); }
    }
    if (!ok) {
      el.value = lastGood;
      const p = Math.min(lastCaret, el.value.length);
      try { el.setSelectionRange(p, p); } catch {}
      showErr();
      return;
    }
    if (disp !== raw0) {
      // 쉼표를 넣은 뒤에도 커서가 같은 숫자 뒤에 오도록
      const digitsBefore = raw0.slice(0, caret).replace(/[^\d.]/g, '').length;
      el.value = disp;
      let pos = 0; let d = 0;
      while (pos < disp.length && d < digitsBefore) { if (/[\d.]/.test(disp[pos])) d++; pos++; }
      try { el.setSelectionRange(pos, pos); } catch {}
    }
    lastGood = el.value;
    if (msg.dataset.state === 'err') { msg.textContent = ''; msg.dataset.state = ''; }
    setMan(val);
    if (val !== (get() ?? null)) commit(val);
  };
  el.addEventListener('input', onInput);
  el.addEventListener('compositionend', () => onInput());
  el.addEventListener('blur', () => { if (isDec && /\.$/.test(el.value)) { el.value = el.value.slice(0, -1); lastGood = el.value; } });
  return h('div', null, box, msg);
}

function selectInput(def, id, get, commit, opts) {
  const isNum = typeof def.options[0] === 'number';
  const cur = get();
  const sel = h('select', { id, class: 'in in-sel', disabled: opts.disabled, 'aria-label': opts.noLabel ? def.label : null },
    h('option', { value: '' }, opts.emptyText || '— 선택 —'),
    def.options.map((o) => h('option', { value: String(o) }, String(o))));
  // 목록에 없는 옛 값이 있으면 지우지 않고 표시(데이터 보존)
  if (cur !== null && cur !== undefined && cur !== '' && !def.options.map(String).includes(String(cur))) {
    sel.append(h('option', { value: String(cur) }, `${cur} (목록에 없음)`));
  }
  sel.value = cur === null || cur === undefined ? '' : String(cur);
  sel.addEventListener('change', () => {
    const v = sel.value === '' ? null : isNum ? Number(sel.value) : sel.value;
    commit(v);
  });
  return sel;
}

export function autosize(ta) {
  ta.style.height = 'auto';
  ta.style.height = Math.max(64, ta.scrollHeight + 2) + 'px';
}

function longInput(def, id, get, commit, opts) {
  const ta = h('textarea', { id, class: 'in', rows: '2', disabled: opts.disabled, 'aria-label': opts.noLabel ? def.label : null,
    placeholder: opts.placeholder || '누가 · 언제 · 어디서 · 무엇을 · 어떻게 · 왜' });
  ta.value = get() ?? '';
  const cnt = h('span', { class: 'cnt' });
  const hint = h('span', { class: 'hint' });
  const upd = () => {
    const n = ta.value.trim().length;
    cnt.textContent = `${n}자`;
    hint.textContent = n < SHORT ? SHORT_HINT : '';
  };
  upd();
  ta.addEventListener('input', () => {
    autosize(ta); upd();
    commit(clean(ta.value));
  });
  return [ta, h('div', { class: 'fld-foot' }, hint, cnt)];
}
