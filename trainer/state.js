// 트레이너 입력 화면 공용 상태 (모듈 사이 공유)
//   plan : 지금 편집 중인 계획서 (이 객체를 직접 고친다)
//   ctx  : compute() 에 넘기는 { today, prev1, prev2, prev3 }
//   res  : 마지막 compute() 결과 — 화면의 모든 자동계산 값은 여기서만 읽는다
//   changed(structural) : 입력이 바뀌면 필드가 부른다 (trainer.js 가 채움)
//   goTab(id) : 탭 이동 (trainer.js 가 채움)
export const S = {
  trainerId: null,
  month: null,
  plan: null,
  ctx: {},
  res: null,
  tab: 'guide',
  changed: () => {},
  goTab: () => {},
};
