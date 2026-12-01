// 트레이너 입력 사이트 — 로그인 · 월 선택 · 탭 · 자동저장 · 제출
import * as db from '../shared/db.js?v=20261201b';
import { TRAINERS, CENTER_NAME } from '../shared/config.js?v=20261201b';
import { compute, todayStr, addMonths } from '../shared/calc.js?v=20261201b';
import { TAB_ORDER, TABLES, SUBMIT_CHECKLIST, emptyPlan } from '../shared/schema.js?v=20261201b';
import { S } from './state.js?v=20261201b';
import { h, bind, refreshBinders } from './fields.js?v=20261201b';
import { renderTab } from './tabs.js?v=20261201b';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const trainer = TRAINERS.find((t) => t.id === params.get('t'));
const monthLabel = (ym) => `${Number(ym.split('-')[1])}월`;
const hhmm = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// ───────── 작은 UI 도구 ─────────
let toastTimer;
function toast(msg, ms = 3200) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = h('div', { class: 'toast', role: 'status', text: msg });
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), ms);
}
S.toast = toast;
function modal(build) {
  const bg = h('div', { class: 'modal-bg' });
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  build(box, close);
  bg.append(box);
  document.body.append(bg);
  return close;
}

// ───────── 트레이너 선택 (주소에 ?t= 가 없거나 잘못됨) ─────────
function showTrainerList() {
  app.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'login-card' },
    h('div', { class: 'logo' }, h('img', { class: 'logo-mark', src: '../shared/logo-mark.svg', alt: '' }), h('img', { class: 'logo-word', src: '../shared/logo-word.svg', alt: 'ALLRIGHTGYM' })),
    h('h1', { text: '월 매출계획서' }),
    h('div', { class: 'monthsub', text: CENTER_NAME }),
    params.get('t') ? h('div', { class: 'pin-msg', style: 'margin-top:10px', text: '주소의 트레이너 이름을 찾을 수 없습니다. 아래에서 고르세요.' }) : null,
    h('div', { class: 'tlist' }, TRAINERS.map((t) => h('a', { href: `?t=${encodeURIComponent(t.id)}` }, `${t.name} 트레이너`))))));
}

// ───────── PIN 로그인 ─────────
let pinNotice = '';
function showPin() {
  let pin = '';
  let busy = false;
  const dots = h('div', { class: 'pin-dots' }, [0, 1, 2, 3].map(() => h('i')));
  const msg = h('div', { class: 'pin-msg', text: pinNotice });
  pinNotice = '';
  const paint = () => [...dots.children].forEach((d, i) => d.classList.toggle('on', i < pin.length));
  const tryLogin = async () => {
    busy = true; msg.textContent = '확인 중…'; msg.style.color = 'var(--muted)';
    try {
      await db.loginTrainer(trainer.id, pin);
    } catch (e) {
      const code = e && e.code || '';
      msg.style.color = '';
      msg.textContent = code.includes('too-many') ? '여러 번 틀렸습니다. 잠시 후 다시 시도하세요'
        : code.includes('network') ? '인터넷 연결을 확인하세요'
        : 'PIN이 맞지 않습니다';
      pin = ''; paint();
    } finally { busy = false; }
  };
  const press = (k) => {
    if (busy) return;
    if (k === 'del') pin = pin.slice(0, -1);
    else if (k === 'clr') pin = '';
    else if (pin.length < 4) pin += k;
    paint();
    if (pin.length === 4) tryLogin();
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clr', '0', 'del'];
  const pad = h('div', { class: 'keypad' }, keys.map((k) => h('button', {
    type: 'button', class: k.length > 1 ? 'fn' : null, 'aria-label': k === 'del' ? '지우기' : k === 'clr' ? '전체 지우기' : k,
    onclick: () => press(k),
  }, k === 'del' ? '⌫' : k === 'clr' ? '전체삭제' : k)));
  const onKey = (e) => {
    if (!document.body.contains(pad)) { document.removeEventListener('keydown', onKey); return; }
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') press('del');
  };
  document.addEventListener('keydown', onKey);
  app.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'login-card' },
    h('div', { class: 'logo' }, h('img', { class: 'logo-mark', src: '../shared/logo-mark.svg', alt: '' }), h('img', { class: 'logo-word', src: '../shared/logo-word.svg', alt: 'ALLRIGHTGYM' })),
    h('h1', { text: '월 매출계획서' }),
    h('div', { class: 'monthsub', text: CENTER_NAME }),
    h('div', { class: 'who' }, h('b', { text: trainer.name }), ' 트레이너님'),
    h('div', { class: 'monthsub', text: db.configured ? 'PIN 4자리를 입력하세요' : '데모 모드 — 아무 숫자 4자리로 들어갑니다' }),
    dots, msg, pad,
    h('div', { style: 'margin-top:18px' }, h('a', { href: './', class: 'linkbtn' }, '내가 아니에요 · 다른 트레이너 선택')))));
}

// ───────── 계획서 불러오기 · 정리 ─────────
function normalize(p, id, m) {
  const base = emptyPlan(id, m);
  if (!p || typeof p !== 'object') return base;
  for (const k of Object.keys(TABLES)) if (!Array.isArray(p[k])) p[k] = [];
  p.s04 = p.s04 && typeof p.s04 === 'object' ? p.s04 : {};
  p.s06 = p.s06 && typeof p.s06 === 'object' ? p.s06 : {};
  for (const k of ['m3', 'm2', 'prev', 'q']) if (!p.s06[k] || typeof p.s06[k] !== 'object') p.s06[k] = {};
  p.s07 = p.s07 && typeof p.s07 === 'object' ? p.s07 : {};
  p.s10 = p.s10 && typeof p.s10 === 'object' ? p.s10 : {};
  if (!Array.isArray(p.s10.weeks)) p.s10.weeks = [];
  for (let i = 0; i < 5; i++) if (!p.s10.weeks[i] || typeof p.s10.weeks[i] !== 'object') p.s10.weeks[i] = {};
  p.s11 = p.s11 && typeof p.s11 === 'object' ? p.s11 : {};
  if (p.s11.weeks === undefined || p.s11.weeks === null) p.s11.weeks = 5;
  p.s11.goals = p.s11.goals || {};
  p.s11.actuals = p.s11.actuals || {};
  p.trainerId = id; p.month = m;
  if (!p.version) p.version = base.version;
  if (p.submitted === undefined) p.submitted = false;
  return p;
}
// 저장 전 정리: 글 값은 앞뒤 공백 제거, 공백뿐이면 null (이름이 공백뿐이면 엑셀에선 1명으로 세어짐)
function sanitize(o) {
  if (Array.isArray(o)) return o.map(sanitize);
  if (o && typeof o === 'object') { const r = {}; for (const [k, v] of Object.entries(o)) r[k] = sanitize(v); return r; }
  if (typeof o === 'string') { const t = o.trim(); return t === '' ? null : t; }
  return o === undefined ? null : o;
}

// ───────── 임시 백업 (저장 실패·창 닫힘 대비) ─────────
const bkKey = (id, m) => `arplan-backup:${id}_${m}`;
function writeBackup(plan) {
  try { localStorage.setItem(bkKey(plan.trainerId, plan.month), JSON.stringify({ at: Date.now(), plan })); } catch {}
}
function readBackup(id, m) {
  try { const s = localStorage.getItem(bkKey(id, m)); return s ? JSON.parse(s) : null; } catch { return null; }
}
function clearBackup(id, m) { try { localStorage.removeItem(bkKey(id, m)); } catch {} }

// ───────── 자동 저장 ─────────
let editSeq = 0;
let savedSeq = 0;
let saveTimer = null;
let retryTimer = null;
let retryDelay = 5000;
let saving = null;
let lastSavedAt = null;
const stEl = h('span', { class: 'save-st', 'aria-live': 'polite' });
function setStatus(st) {
  stEl.dataset.state = st;
  stEl.textContent = st === 'dirty' ? '입력 중…' : st === 'saving' ? '저장 중…' : st === 'error' ? '⚠ 저장 실패 (재시도)' : st === 'saved' ? `✓ 저장됨 ${lastSavedAt}` : '';
  stEl.title = st === 'error' ? '눌러서 지금 다시 저장. 입력 내용은 이 기기에 임시 보관돼 있습니다.' : '';
}
stEl.addEventListener('click', () => { if (stEl.dataset.state === 'error') doSave(); });
const isDirty = () => editSeq !== savedSeq;
function scheduleSave() {
  setStatus('dirty');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(doSave, 1200);
}
function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}
async function doSave() {
  clearTimeout(saveTimer); clearTimeout(retryTimer);
  if (saving) { await saving.catch(() => {}); if (!isDirty()) return; }
  if (!isDirty() || !S.plan) return;
  const seq = editSeq;
  const snap = sanitize(JSON.parse(JSON.stringify(S.plan)));
  writeBackup(snap);
  setStatus('saving');
  saving = withTimeout(db.savePlan(snap), 15000);
  try {
    await saving;
    savedSeq = Math.max(savedSeq, seq);
    lastSavedAt = hhmm();
    retryDelay = 5000;
    if (!isDirty()) { clearBackup(snap.trainerId, snap.month); setStatus('saved'); }
    else scheduleSave();
  } catch (e) {
    console.warn('저장 실패', e);
    setStatus('error');
    retryTimer = setTimeout(doSave, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 60000);
  } finally { saving = null; }
}
window.addEventListener('beforeunload', (e) => {
  if (S.plan && isDirty()) { writeBackup(sanitize(S.plan)); e.preventDefault(); e.returnValue = ''; }
});
window.addEventListener('pagehide', () => { if (S.plan && isDirty()) writeBackup(sanitize(S.plan)); });

// ───────── 재계산 (부분 갱신) ─────────
let rafId = 0;
function recalcNow() {
  cancelAnimationFrame(rafId); rafId = 0;
  S.res = compute(S.plan, S.ctx);
  refreshBinders();
}
S.changed = (structural) => {
  if (!S.plan) return;
  if (S.plan.submitted && !S.plan.editedAfterSubmit) S.plan.editedAfterSubmit = true;
  editSeq++;
  scheduleSave();
  if (structural) recalcNow();
  else if (!rafId) rafId = requestAnimationFrame(recalcNow);
};

// ───────── 앱 화면 ─────────
const body = h('main', { id: 'tabbody' });
const tabsEl = h('nav', { class: 'tabs', role: 'tablist', 'aria-label': '시트' });
const monthCur = h('span', { class: 'cur num' });
const monthSub = h('span', { class: 'monthsub' });
const thisMonthBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', text: '이번 달' });

function buildShell() {
  const menuBtn = h('button', { type: 'button', class: 'btn btn-icon btn-ghost', 'aria-label': '메뉴', text: '☰' });
  const submitBtn = h('button', { type: 'button', class: 'btn btn-gold btn-sm', text: '제출하기', onclick: openSubmit });
  let menu = null;
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menu) { menu.remove(); menu = null; return; }
    menu = h('div', { class: 'menu' },
      h('button', { type: 'button', onclick: () => { menu.remove(); menu = null; openPinChange(); } }, 'PIN 변경'),
      h('button', { type: 'button', onclick: async () => { menu.remove(); menu = null; await doLogout(); } }, '로그아웃'));
    topIn.append(menu);
  });
  document.addEventListener('click', () => { if (menu) { menu.remove(); menu = null; } });

  const tabBtns = TAB_ORDER.map((t) => {
    const badge = h('span', { class: 'badge' });
    const dot = h('span', { class: 'dot', title: '분홍칸 점검' });
    bind(badge, (res) => { const n = res.warnings.filter((w) => w.tab === t.id && w.level === 'error').length; return n ? String(n) : ''; });
    bind(dot, (res) => { dot.dataset.on = res.warnings.some((w) => w.tab === t.id && w.level === 'soft') ? '1' : '0'; return ''; });
    return h('button', { type: 'button', class: 'tab', role: 'tab', dataset: { id: t.id }, 'aria-selected': 'false', onclick: () => goTab(t.id) }, t.label, badge, dot);
  });
  tabsEl.replaceChildren(...tabBtns);

  const subSt = h('span', { class: 'submit-st' });
  bind(subSt, () => {
    const p = S.plan;
    if (!p || !p.submitted) return { text: '미제출', state: '' };
    const d = p.submittedAt ? new Date(p.submittedAt) : null;
    const when = d && !isNaN(d) ? ` ${d.getMonth() + 1}/${d.getDate()} ${hhmm(d)}` : '';
    return p.editedAfterSubmit ? { text: `제출 후 수정됨 — 다시 제출하세요`, state: 'edited' } : { text: `✓ 제출됨${when}`, state: 'submitted' };
  });

  const topIn = h('div', { class: 'topbar-in' },
    h('div', { class: 'topbar-row' },
      h('div', { class: 'brand' }, h('img', { class: 'logo-word', src: '../shared/logo-word.svg', alt: 'ALLRIGHTGYM' }), h('span', { text: `${trainer.name} 트레이너 · 월 매출계획서` })),
      h('div', { class: 'spacer' }), stEl, submitBtn, menuBtn),
    tabsEl);
  thisMonthBtn.addEventListener('click', () => loadMonth(todayStr().slice(0, 7)));
  app.replaceChildren(
    db.configured ? '' : h('div', { class: 'demo-banner', text: '데모 모드 — 이 브라우저에만 저장됩니다 (Firebase 설정 전)' }),
    h('header', { class: 'topbar' }, topIn),
    h('div', { class: 'wrap' },
      h('div', { class: 'monthbar' },
        h('div', { class: 'monthnav' },
          h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': '이전 달', onclick: () => loadMonth(addMonths(S.month, -1)) }, '◀'),
          monthCur,
          h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': '다음 달', onclick: () => loadMonth(addMonths(S.month, 1)) }, '▶')),
        monthSub, thisMonthBtn, subSt),
      h('div', { class: 'legend' },
        h('span', null, h('i', { class: 'lg-input' }), '직접 입력'),
        h('span', null, h('i', { class: 'lg-select' }), '목록 선택'),
        h('span', null, h('i', { class: 'lg-auto' }), '자동계산(잠김)'),
        h('span', null, h('i', { class: 'lg-core' }), '분홍칸 · 핵심 서술')),
      body));
}

function goTab(id, scroll = true) {
  if (!TAB_ORDER.some((t) => t.id === id)) id = 'guide';
  S.tab = id;
  [...tabsEl.children].forEach((b) => b.setAttribute('aria-selected', String(b.dataset.id === id)));
  const cur = [...tabsEl.children].find((b) => b.dataset.id === id);
  if (cur) cur.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  if (location.hash !== '#' + id) history.replaceState(null, '', `${location.pathname}${location.search}#${id}`);
  if (!S.res) return;
  renderTab(id, body);
  refreshBinders();
  if (scroll) window.scrollTo({ top: 0 });
}
S.goTab = goTab;
S.rerender = () => { const y = window.scrollY; renderTab(S.tab, body); refreshBinders(); window.scrollTo({ top: y }); };

let loadToken = 0;
async function loadMonth(m) {
  if (S.plan && isDirty()) await doSave();
  const my = ++loadToken;
  S.month = m;
  const p = new URLSearchParams(location.search);
  p.set('m', m);
  history.replaceState(null, '', `${location.pathname}?${p}${location.hash}`);
  monthCur.textContent = m;
  monthSub.replaceChildren(h('b', { text: `${monthLabel(addMonths(m, -1))} 실적` }), ' · ', h('b', { text: `${monthLabel(m)} 계획` }));
  thisMonthBtn.classList.toggle('hidden', m === todayStr().slice(0, 7));
  S.plan = null; S.res = null;
  body.replaceChildren(h('div', { class: 'loading', text: `${m} 계획서를 불러오는 중…` }));
  try {
    const [loaded, prev] = await Promise.all([db.loadPlan(trainer.id, m), db.loadPrevPlans(trainer.id, m)]);
    if (my !== loadToken) return;
    let plan = normalize(loaded, trainer.id, m);
    const bk = readBackup(trainer.id, m);
    let restored = false;
    if (bk && bk.plan && bk.at > ((loaded && loaded.updatedAtMs) || 0)) { plan = normalize(bk.plan, trainer.id, m); restored = true; }
    else if (bk) clearBackup(trainer.id, m);
    S.plan = plan;
    S.ctx = { today: todayStr(), prev1: prev.prev1, prev2: prev.prev2, prev3: prev.prev3 };
    editSeq = savedSeq = 0;
    lastSavedAt = loaded && loaded.updatedAtMs ? hhmm(new Date(loaded.updatedAtMs)) : null;
    setStatus(lastSavedAt ? 'saved' : '');
    S.res = compute(S.plan, S.ctx);
    goTab(S.tab, false);
    if (restored) { editSeq = 1; scheduleSave(); toast('저장되지 않았던 입력을 이 기기에서 복구했습니다. 곧 다시 저장합니다.', 5000); }
  } catch (e) {
    console.error(e);
    if (my !== loadToken) return;
    body.replaceChildren(h('div', { class: 'loading' }, '계획서를 불러오지 못했습니다. 인터넷 연결을 확인하세요. ',
      h('button', { type: 'button', class: 'btn btn-sm', onclick: () => loadMonth(m) }, '다시 시도')));
  }
}

async function doLogout() {
  if (isDirty()) await doSave();
  if (isDirty() && !confirm('아직 저장되지 않은 입력이 있습니다 (이 기기에 임시 보관됨). 그래도 로그아웃할까요?')) return;
  await db.logout();
}

// ───────── 제출 ─────────
function openSubmit() {
  if (!S.res) return;
  modal((box, close) => {
    const errs = S.res.warnings.filter((w) => w.level === 'error');
    const soft = S.res.warnings.filter((w) => w.level === 'soft');
    const tabLabel = (id) => (TAB_ORDER.find((t) => t.id === id) || {}).label || id;
    const checks = SUBMIT_CHECKLIST.map((c) => h('input', { type: 'checkbox' }));
    const go = h('button', { type: 'button', class: 'btn btn-gold', disabled: true, text: errs.length ? '경고가 남았지만 제출' : '제출하기' });
    const upd = () => { go.disabled = !checks.every((c) => c.checked); };
    checks.forEach((c) => c.addEventListener('change', upd));
    box.append(...[
      h('h2', { text: `${monthLabel(S.month)} 계획서 제출` }),
      S.plan.submitted ? h('p', { class: 'monthsub', text: S.plan.editedAfterSubmit ? '이미 제출했지만 그 뒤 수정했습니다. 다시 제출하면 최신 내용으로 제출됩니다.' : '이미 제출한 계획서입니다. 다시 제출할 수 있습니다.' }) : null,
      h('div', { class: 'monthsub', style: 'margin-bottom:6px', text: '제출 전 반드시 확인하세요 (모두 체크해야 제출됩니다)' }),
      ...SUBMIT_CHECKLIST.map((c, i) => h('label', { class: 'chk' }, checks[i], h('span', { text: c }))),
      errs.length ? h('div', { style: 'margin-top:14px' },
        h('b', { style: 'color:var(--err)', text: `빨간 경고 ${errs.length}건이 남아 있습니다 — 누르면 그 탭으로 이동` }),
        errs.map((w) => h('button', { type: 'button', class: 'errlink', onclick: () => { close(); goTab(w.tab); } }, h('b', { text: tabLabel(w.tab) }), w.msg.replace(/^⚠\s*/, '')))) :
        h('div', { class: 'check', dataset: { state: 'ok' }, style: 'margin-top:14px', text: 'OK · 빨간 경고 없음' }),
      soft.length ? h('div', { class: 'monthsub', style: 'margin-top:8px', text: `분홍칸이 비었거나 40자 미만인 곳 ${soft.length}건 (탭의 회색 점)` }) : null,
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn', text: '취소', onclick: close }), go)].filter(Boolean));
    go.addEventListener('click', async () => {
      S.plan.submitted = true;
      S.plan.submittedAt = new Date().toISOString();
      S.plan.editedAfterSubmit = false;
      editSeq++;
      recalcNow();
      close();
      await doSave();
      toast(isDirty() ? '제출 표시는 했지만 저장이 실패했습니다. 상단 저장 상태를 확인하세요.' : '✓ 제출했습니다. 제출 후에도 수정할 수 있습니다.');
    });
  });
}

// ───────── PIN 변경 ─────────
function openPinChange() {
  modal((box, close) => {
    const a = h('input', { class: 'in', type: 'password', inputmode: 'numeric', maxlength: '4', autocomplete: 'new-password', placeholder: '새 PIN 4자리' });
    const b = h('input', { class: 'in', type: 'password', inputmode: 'numeric', maxlength: '4', autocomplete: 'new-password', placeholder: '한 번 더' });
    const msg = h('div', { class: 'pin-msg', style: 'text-align:left' });
    const ok = h('button', { type: 'button', class: 'btn btn-gold', text: '변경' });
    ok.addEventListener('click', async () => {
      if (!/^\d{4}$/.test(a.value)) { msg.textContent = '숫자 4자리를 입력하세요'; return; }
      if (a.value !== b.value) { msg.textContent = '두 번 입력한 PIN이 다릅니다'; return; }
      ok.disabled = true; msg.textContent = '';
      try {
        await db.changeMyPin(a.value);
        close(); toast(db.configured ? '✓ PIN을 바꿨습니다' : '데모 모드에서는 PIN이 저장되지 않습니다');
      } catch (e) {
        ok.disabled = false;
        msg.textContent = (e && e.code || '').includes('recent-login') ? '보안을 위해 로그아웃 후 다시 로그인한 뒤 바꿔주세요' : 'PIN을 바꾸지 못했습니다. 잠시 후 다시 시도하세요';
      }
    });
    box.append(h('h2', { text: 'PIN 변경' }), h('div', { style: 'display:grid;gap:10px' }, a, b), msg,
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn', text: '취소', onclick: close }), ok));
    setTimeout(() => a.focus(), 50);
  });
}

// ───────── 시작 ─────────
let started = false;
function startApp() {
  buildShell();
  const hash = location.hash.slice(1);
  S.tab = TAB_ORDER.some((t) => t.id === hash) ? hash : 'guide';
  S.trainerId = trainer.id;
  const m = params.get('m');
  loadMonth(/^\d{4}-\d{2}$/.test(m || '') ? m : todayStr().slice(0, 7));
}

if (!trainer) showTrainerList();
else {
  document.title = `${trainer.name} · 월 매출계획서`;
  db.onAuth((user) => {
    const id = user && user.email ? user.email.split('@')[0] : null;
    if (id === trainer.id) {
      if (!started) { started = true; startApp(); }
      return;
    }
    if (started) { location.reload(); return; }   // 로그아웃됨 → 처음 화면
    if (id) { pinNotice = '다른 계정으로 로그인돼 있어 로그아웃했습니다. 다시 입력하세요.'; db.logout(); return; }
    showPin();
  });
}
