// Firebase 인증 + Firestore 저장 (두 사이트 공용)
// 문서 경로: plans/{trainerId}_{YYYY-MM}   (YYYY-MM = 계획 대상 월)
import { initializeApp, deleteApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, updatePassword,
  createUserWithEmailAndPassword, setPersistence, browserLocalPersistence,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, doc, getDoc, setDoc, onSnapshot,
  collection, query, where, getDocs, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { firebaseConfig, emailOf, pinToPassword, ADMIN_ID } from './config.js?v=20261201b';
import { addMonths } from './calc.js?v=20261201b';

export const configured = !String(firebaseConfig.apiKey).includes('PASTE');

let app, auth, db;
if (configured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  setPersistence(auth, browserLocalPersistence);
  db = initializeFirestore(app, { localCache: persistentLocalCache() });
}

export const planId = (trainerId, month) => `${trainerId}_${month}`;

// ── 데모 모드 (Firebase 설정 전): 이 브라우저 localStorage 에만 저장. PIN 은 아무 4자리, 관리자 비번은 아무거나 ──
const DEMO_KEY = 'arplan-demo';
const demoStore = () => { try { return JSON.parse(localStorage.getItem(DEMO_KEY) || '{}'); } catch { return {}; } };
const demoWrite = (o) => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(o)); } catch {} };
let demoUser = null; const demoAuthCbs = []; const demoWatchers = [];
try { demoUser = sessionStorage.getItem('arplan-demo-user'); } catch {}
const demoSetUser = (id) => { demoUser = id; try { id ? sessionStorage.setItem('arplan-demo-user', id) : sessionStorage.removeItem('arplan-demo-user'); } catch {} demoAuthCbs.forEach((cb) => cb(id ? { email: emailOf(id) } : null)); };
const demoNotify = () => demoWatchers.forEach((w) => w());

// ── 인증 ──
export const loginTrainerReal = (id, pin) => signInWithEmailAndPassword(auth, emailOf(id), pinToPassword(pin));
export const loginAdminReal = (password) => signInWithEmailAndPassword(auth, emailOf(ADMIN_ID), password);
export const loginTrainer = (id, pin) => (configured ? loginTrainerReal(id, pin) : Promise.resolve(demoSetUser(id)));
export const loginAdmin = (password) => (configured ? loginAdminReal(password) : Promise.resolve(demoSetUser(ADMIN_ID)));
export const logout = () => (configured ? signOut(auth) : Promise.resolve(demoSetUser(null)));
export const onAuth = (cb) => {
  if (configured) return onAuthStateChanged(auth, cb);
  demoAuthCbs.push(cb); cb(demoUser ? { email: emailOf(demoUser) } : null);
  return () => {};
};
export const currentId = () => (configured ? (auth && auth.currentUser ? auth.currentUser.email.split('@')[0] : null) : demoUser);
export const changeMyPin = (newPin) => (configured ? updatePassword(auth.currentUser, pinToPassword(newPin)) : Promise.resolve());

// 관리자용: 트레이너 계정 생성 (보조 앱 인스턴스로 만들어 관리자 로그인이 풀리지 않게)
export async function createTrainerAccount(id, pin) {
  if (!configured) return;
  const tmp = initializeApp(firebaseConfig, 'tmp-' + Date.now());
  try {
    await createUserWithEmailAndPassword(getAuth(tmp), emailOf(id), pinToPassword(pin));
  } finally {
    await deleteApp(tmp);
  }
}

// ── 계획서 ──
export async function loadPlan(trainerId, month) {
  if (!configured) { const p = demoStore()[planId(trainerId, month)]; return p ? JSON.parse(JSON.stringify(p)) : null; }
  const s = await getDoc(doc(db, 'plans', planId(trainerId, month)));
  return s.exists() ? s.data() : null;
}
export function watchPlan(trainerId, month, cb) {
  if (!configured) { const f = () => loadPlan(trainerId, month).then(cb); demoWatchers.push(f); f(); return () => demoWatchers.splice(demoWatchers.indexOf(f), 1); }
  return onSnapshot(doc(db, 'plans', planId(trainerId, month)), (s) => cb(s.exists() ? s.data() : null));
}
export async function savePlan(plan) {
  const data = JSON.parse(JSON.stringify(plan)); // undefined 제거
  data.updatedAtMs = Date.now();
  if (!configured) { const st = demoStore(); st[planId(plan.trainerId, plan.month)] = data; demoWrite(st); demoNotify(); return; }
  data.updatedAt = serverTimestamp();
  await setDoc(doc(db, 'plans', planId(plan.trainerId, plan.month)), data);
}
// 자동연결용: 지난 3개월 계획서 { prev1, prev2, prev3 }
export async function loadPrevPlans(trainerId, month) {
  const [prev1, prev2, prev3] = await Promise.all([1, 2, 3].map((n) => loadPlan(trainerId, addMonths(month, -n))));
  return { prev1, prev2, prev3 };
}
// 관리자용: 특정 월의 모든 트레이너 계획서 { trainerId: plan }
export async function loadMonthPlans(month) {
  if (!configured) { const out = {}; Object.values(demoStore()).forEach((p) => { if (p.month === month) out[p.trainerId] = p; }); return out; }
  const snap = await getDocs(query(collection(db, 'plans'), where('month', '==', month)));
  const out = {};
  snap.forEach((d) => { const p = d.data(); out[p.trainerId] = p; });
  return out;
}
export function watchMonthPlans(month, cb) {
  if (!configured) {
    const f = () => loadMonthPlans(month).then(cb); demoWatchers.push(f); f();
    const onStorage = (e) => { if (e.key === DEMO_KEY) f(); };   // 다른 탭(트레이너 사이트)에서 저장하면 바로 반영
    window.addEventListener('storage', onStorage);
    return () => { demoWatchers.splice(demoWatchers.indexOf(f), 1); window.removeEventListener('storage', onStorage); };
  }
  return onSnapshot(query(collection(db, 'plans'), where('month', '==', month)), (snap) => {
    const out = {};
    snap.forEach((d) => { const p = d.data(); out[p.trainerId] = p; });
    cb(out);
  });
}
