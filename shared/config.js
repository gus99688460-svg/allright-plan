// ★ 설정 파일 — Firebase 프로젝트를 만든 뒤 아래 firebaseConfig 를 붙여넣으세요 (_설정_안내.md 참고)
export const firebaseConfig = {
  apiKey: 'AIzaSyDJq-1oLgKsHkdvWDSHUDTiDwIB2nUD27k',
  authDomain: 'allright-plan.firebaseapp.com',
  projectId: 'allright-plan',
  storageBucket: 'allright-plan.firebasestorage.app',
  messagingSenderId: '761836230137',
  appId: '1:761836230137:web:92e23028558a0e651bd928',
};

export const CENTER_NAME = '올라잇짐 수원 망포점';

// 트레이너 명단 — id 는 영문 소문자(주소에 쓰임: trainer/?t=cho), 순서 = 관리자 화면 표시 순서
export const TRAINERS = [
  { id: 'kimsj', name: '김선준' },
  { id: 'son', name: '손서빈' },
  { id: 'chomj', name: '조민서' },
  { id: 'choi', name: '최상빈' },
  { id: 'han', name: '한우진' },
  { id: 'cho', name: '조태현' },
  { id: 'gayoung', name: '김가영' },
];

// 로그인 계정 규칙 (Firebase 인증). 트레이너는 PIN 4자리만 입력하면 아래 규칙으로 변환된다.
export const EMAIL_DOMAIN = 'allright-plan.app';
export const ADMIN_ID = 'admin';
export const emailOf = (id) => `${id}@${EMAIL_DOMAIN}`;
export const pinToPassword = (pin) => `ar-${pin}-plan`;   // Firebase 는 비밀번호 6자 이상 필요
