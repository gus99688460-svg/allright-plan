// 올라잇짐 월 매출계획서 v22 — 웹 데이터 구조 정의
// 모든 필드는 원본 엑셀의 열(col)·행 위치를 그대로 갖고 있다.
// → 엑셀 내보내기/불러오기, 검수(엑셀 수식값과 대조)에 그대로 쓰인다.
//
// type
//   text      한 줄 글
//   long      길게 서술하는 핵심 칸(엑셀 분홍칸)
//   money     원 단위 정수
//   int       정수(회·명·개·세)
//   dec       소수 허용 숫자(주간 평균 소진 등)
//   date      'YYYY-MM-DD' 문자열
//   select    options 중 하나
//   auto      계산 결과(입력 불가) — 값은 calc.js가 채움

export const TEMPLATE_VERSION = 'v22';

export const OPT = {
  wealth: ['여유 있음', '보통', '빠듯함', '매우 빠듯함', '파악 안 됨'],
  payMethod: ['카드', '이체'],
  installment: ['일시불', '2개월', '3개월'],
  salesChannel: ['OT', '소개', '플러팅', 'PT체험', 'PT상담', '워크인'],
  otRound: ['1차', '2차', '3차', '4차 이상', '해당없음'],
  renewRound: ['재등록 1차', '재등록 2차', '재등록 3차', '재등록 4차', '재등록 5차'],
  hml: ['상', '중', '하'],
  newOrRenew: ['신규', '재등록'],
  lossType: ['환불 (결제 후 취소·중도해지)', '부러짐 (결제 예정이었으나 무산)'],
  lossReason: ['금전 사정 악화', '이사·거리 문제', '건강·부상', '수업·트레이너 불만족', '시간·스케줄 문제', '의사 번복', '타 센터 이동', '연락 두절', '개인 사정', '기타'],
  otResult: ['등록', '거절', '보류 (재접촉 예정)', '연락 두절'],
  otFailCat: ['금전 사정', '시간·스케줄', '혼자 하겠다고 함', '타 센터와 비교', '신뢰 형성 부족', '니즈 파악 실패', '가격 저항', '의사결정 지연', '연락 두절', '해당없음(등록)', '기타'],
  ageBand: ['10대', '20대', '30대', '40대', '50대', '60대 이상'],
  gender: ['남', '여'],
  expiryState: ['0회 소진완료', '남기고 중단', '회원권만 만료'],
  renewChance: ['90%', '70%', '50%', '30%', '10%'],
  floatType: ['신규 OT', '기존 OT', '플로팅', 'PT체험', 'PT상담'],
  otProgress: ['1차', '2차', '3차', '4차 이상', '아직 없음'],
  weeks: [4, 5],
};

// ───────────────────────── 행(회원) 단위 표 ─────────────────────────
// key: plan 데이터 안의 배열 이름
// excel: { sheet, startRow, maxRows }  — 엑셀 입력 행 범위
// cols: 열 정의. auto 열은 calc 결과의 rows[i][key]에 들어간다.
export const TABLES = {
  s01: {
    title: '01. 신규매출', short: '신규매출',
    desc: '지난달 신규 결제자 전원. 한 명당 한 줄. ★ 여기부터 쓰세요',
    guide: '매출액은 반드시 이름과 연결합니다. 건수만 쓴 계획서는 반려합니다. [결제 사유 및 판단] ▶ 왜 이 회원이 결제했는가 · 어떤 말이 통했는가 · 결정적 순간은 언제였는가. 한 줄로 쓰지 마세요 — 누가·언제·어디서·무엇을·어떻게·왜.',
    excel: { sheet: '01.신규매출', startRow: 11, maxRows: 50, exampleRow: 62 },
    nameKey: 'name',
    cols: [
      { key: 'name', label: '회원명', col: 'B', type: 'text', required: true },
      { key: 'age', label: '나이', col: 'C', type: 'int', unit: '세' },
      { key: 'job', label: '직업', col: 'D', type: 'text' },
      { key: 'wealth', label: '경제력 상태', col: 'E', type: 'select', options: OPT.wealth },
      { key: 'sessions', label: '등록 횟수', col: 'F', type: 'int', unit: '회' },
      { key: 'amount', label: '매출액', col: 'G', type: 'money' },
      { key: 'unitPrice', label: '세션단가', col: 'H', type: 'auto', fmt: 'won' },
      { key: 'payMethod', label: '결제수단', col: 'I', type: 'select', options: OPT.payMethod },
      { key: 'installment', label: '할부', col: 'J', type: 'select', options: OPT.installment },
      { key: 'unpaid', label: '미수 잔액', col: 'K', type: 'money' },
      { key: 'channel', label: '매출수단', col: 'L', type: 'select', options: OPT.salesChannel },
      { key: 'otRound', label: 'OT 차수', col: 'M', type: 'select', options: OPT.otRound },
      { key: 'payDate', label: '결제일', col: 'N', type: 'date' },
      { key: 'wealthBasis', label: '경제력 근거', col: 'O', type: 'long' },
      { key: 'reason', label: '결제 사유 및 판단', col: 'P', type: 'long', core: true },
      { key: 'nextPoint', label: '다음 달 관리 포인트', col: 'Q', type: 'long' },
    ],
  },
  s02: {
    title: '02. 재등록매출', short: '재등록매출',
    desc: '지난달 재등록(리뉴) 결제자 전원. 신규보다 아는 정보가 많으니 전부 적습니다.',
    guide: '[최초 결제 사유] [재등록 사유 및 판단] [회원 특이사항] 세 칸이 핵심입니다. 한 줄로 쓰지 마세요. [누적 결제 횟수·금액]은 이번 건 포함해서 적으세요.',
    excel: { sheet: '02.재등록매출', startRow: 11, maxRows: 50, exampleRow: 62 },
    nameKey: 'name',
    cols: [
      { key: 'name', label: '회원명', col: 'B', type: 'text', required: true },
      { key: 'age', label: '나이', col: 'C', type: 'int', unit: '세' },
      { key: 'job', label: '직업', col: 'D', type: 'text' },
      { key: 'wealth', label: '경제력 상태', col: 'E', type: 'select', options: OPT.wealth },
      { key: 'round', label: '등록 차수', col: 'F', type: 'select', options: OPT.renewRound },
      { key: 'cumulative', label: '누적 결제 횟수·금액', col: 'G', type: 'text' },
      { key: 'sessions', label: '등록 횟수', col: 'H', type: 'int', unit: '회' },
      { key: 'amount', label: '매출액', col: 'I', type: 'money' },
      { key: 'unitPrice', label: '세션단가', col: 'J', type: 'auto', fmt: 'won' },
      { key: 'payMethod', label: '결제수단', col: 'K', type: 'select', options: OPT.payMethod },
      { key: 'installment', label: '할부', col: 'L', type: 'select', options: OPT.installment },
      { key: 'unpaid', label: '미수 잔액', col: 'M', type: 'money' },
      { key: 'remainAtPay', label: '결제 시 남은 세션', col: 'N', type: 'int', unit: '회' },
      { key: 'bond', label: '유대관계', col: 'O', type: 'select', options: OPT.hml },
      { key: 'payDate', label: '결제일', col: 'P', type: 'date' },
      { key: 'wealthBasis', label: '경제력 근거', col: 'Q', type: 'long' },
      { key: 'firstReason', label: '최초 결제 사유', col: 'R', type: 'long', core: true },
      { key: 'renewReason', label: '재등록 사유 및 판단', col: 'S', type: 'long', core: true },
      { key: 'note', label: '회원 특이사항', col: 'T', type: 'long', core: true },
    ],
  },
  s03r: {
    title: '03-A. 환불·부러짐', short: '환불·부러짐',
    desc: '지난달 환불된 건(결제 후 취소)·부러진 건(결제 예정 무산).',
    guide: '[무슨 일이 있었는지] 칸은 반드시 길게. 재등록 회원이면 [누적 결제 횟수·금액]을 반드시 적으세요. [추후 계획]은 이 회원을 언제 어떻게 다시 잡을지, 같은 일을 막으려면 무엇을 바꿀지.',
    excel: { sheet: '03.환불부러짐·OT', startRow: 11, maxRows: 30, exampleRow: 42 },
    nameKey: 'name',
    cols: [
      { key: 'name', label: '회원명', col: 'B', type: 'text', required: true },
      { key: 'kind', label: '신규 · 재등록', col: 'C', type: 'select', options: OPT.newOrRenew },
      { key: 'cumulative', label: '누적 결제 횟수·금액', col: 'D', type: 'text' },
      { key: 'lossType', label: '구분', col: 'E', type: 'select', options: OPT.lossType },
      { key: 'lossReason', label: '세부 사유', col: 'F', type: 'select', options: OPT.lossReason },
      { key: 'amount', label: '금액', col: 'G', type: 'money' },
      { key: 'story', label: '무슨 일이 있었는지', col: 'H', type: 'long', core: true },
      { key: 'date', label: '발생일', col: 'I', type: 'date' },
      { key: 'plan', label: '추후 계획', col: 'J', type: 'long', core: true },
    ],
  },
  s03o: {
    title: '03-B. 전월 OT 진행 리스트', short: 'OT 리스트',
    desc: '지난달 진행한 OT 전원. 거절·보류·연락두절 회원까지 전부.',
    guide: '[그 차수까지만 한 이유]를 꼭 — 1차에서 끊긴 것과 3차까지 가고 거절당한 것은 완전히 다른 문제입니다. [다음 접촉 예정일]은 반드시 날짜로. [각 회차 진행 날짜]는 1차·2차·3차를 날짜와 시간까지. 등록은 무엇이 통했는지, 거절·보류·연락두절은 어느 단계에서 어떤 말로 막혔는지.',
    excel: { sheet: '03.환불부러짐·OT', startRow: 50, maxRows: 40, exampleRow: 91 },
    nameKey: 'name',
    cols: [
      { key: 'name', label: '회원명', col: 'B', type: 'text', required: true },
      { key: 'age', label: '나이', col: 'C', type: 'int', unit: '세' },
      { key: 'job', label: '직업', col: 'D', type: 'text' },
      { key: 'wealth', label: '경제력 상태', col: 'E', type: 'select', options: OPT.wealth },
      { key: 'round', label: 'OT 진행 차수', col: 'F', type: 'select', options: OPT.otRound },
      { key: 'result', label: '결과', col: 'G', type: 'select', options: OPT.otResult },
      { key: 'why', label: '성공 이유 / 실패 이유 / 보류·연락두절 이유', col: 'H', type: 'long', core: true },
      { key: 'next', label: '다음 행동 (접촉 명분·할 말)', col: 'J', type: 'long', core: true },
      { key: 'dates', label: '각 회차 진행 날짜', col: 'K', type: 'text' },
      { key: 'amount', label: '등록 금액', col: 'L', type: 'money' },
      { key: 'sessions', label: '등록 횟수', col: 'M', type: 'int', unit: '회' },
      { key: 'failCat', label: '실패 카테고리', col: 'N', type: 'select', options: OPT.otFailCat },
      { key: 'nextDate', label: '다음 접촉 예정일', col: 'O', type: 'date' },
    ],
  },
  s04m: {
    title: '04-B. 보유회원 명단', short: '보유회원',
    desc: '담당 회원 전원.',
    guide: '담당 회원 전원을 적으세요. 나이대·성별·잔여세션이 빠지면 분포 검증에서 경고가 뜹니다.',
    excel: { sheet: '04.전월실적', startRow: 7, maxRows: 60 },
    nameKey: 'name',
    cols: [
      { key: 'name', label: '회원명', col: 'N', type: 'text', required: true },
      { key: 'ageBand', label: '나이대', col: 'O', type: 'select', options: OPT.ageBand },
      { key: 'gender', label: '성별', col: 'P', type: 'select', options: OPT.gender },
      { key: 'remain', label: '잔여 세션', col: 'Q', type: 'int', unit: '회' },
      { key: 'band', label: '잔여 구간', col: 'R', type: 'auto', fmt: 'text' },
      { key: 'expiry', label: '회원권 만료일', col: 'S', type: 'date' },
      { key: 'memo', label: '비고', col: 'T', type: 'text' },
    ],
  },
  s05: {
    title: '05. PT 만료회원', short: 'PT만료회원',
    desc: 'PT가 끝났는데 재등록하지 않은 회원. 다음 달 재접촉 대상 명단.',
    guide: '이 시트는 다음 달 매출을 만드는 명단입니다. 한 줄로 쓰지 마세요. [최초 결제일 · 최초 결제 사유]를 먼저 — 처음에 왜 결제했는지를 알아야 다시 팔 수 있습니다.',
    excel: { sheet: '05.PT만료회원', startRow: 9, maxRows: 40, exampleRow: 50 },
    nameKey: 'name',
    cols: [
      { key: 'name', label: '회원명', col: 'B', type: 'text', required: true },
      { key: 'expiry', label: 'PT 만료일', col: 'C', type: 'date' },
      { key: 'firstPay', label: '최초 결제일', col: 'D', type: 'date' },
      { key: 'daysSinceExpiry', label: '만료 후 경과일', col: 'E', type: 'auto', fmt: 'days' },
      { key: 'state', label: '만료 시점 상태', col: 'F', type: 'select', options: OPT.expiryState },
      { key: 'bond', label: '유대관계', col: 'G', type: 'select', options: OPT.hml },
      { key: 'lastContact', label: '마지막 컨택 날짜', col: 'H', type: 'date' },
      { key: 'daysSinceContact', label: '컨택 후 경과일', col: 'I', type: 'auto', fmt: 'days' },
      { key: 'contactWay', label: '컨택 방식 · 시간', col: 'J', type: 'text' },
      { key: 'priority', label: '재접촉 우선순위', col: 'K', type: 'select', options: OPT.hml },
      { key: 'proposeSessions', label: '제안 횟수', col: 'L', type: 'int', unit: '회' },
      { key: 'proposePrice', label: '제안 가격', col: 'M', type: 'money' },
      { key: 'firstReason', label: '최초 결제 사유', col: 'N', type: 'long', core: true },
      { key: 'whyNot', label: '재등록 안 한 사유', col: 'O', type: 'long', core: true },
      { key: 'bondBasis', label: '유대관계 근거·본인 생각', col: 'P', type: 'long', core: true },
      { key: 'needs', label: '제안할 니즈', col: 'Q', type: 'long', core: true },
      { key: 'consultPlan', label: '상담 계획', col: 'R', type: 'long', core: true },
      { key: 'programDesign', label: '운동방향 설계 + 설계 이유', col: 'S', type: 'long', core: true },
    ],
  },
  s08: {
    title: '08. 리뉴 예상 리스트', short: '리뉴예상',
    desc: '담당 회원 중 재등록 가능성이 있는 사람 전원. 가능성이 낮아도 적습니다.',
    guide: '[망설일 이유] [해소 방법] 두 칸이 핵심입니다. [최초 결제 사유]는 02·05에 이미 쓴 회원이면 "02시트 참조"라고만 적으세요. 나이·직업·경제력은 04 보유회원 명단에 있으니 여기선 안 씁니다.',
    excel: { sheet: '08.리뉴예상리스트', startRow: 11, maxRows: 50, exampleRow: 62 },
    nameKey: 'name',
    cols: [
      { key: 'name', label: '회원명', col: 'B', type: 'text', required: true },
      { key: 'remain', label: '현재 잔여세션', col: 'C', type: 'int', unit: '회' },
      { key: 'weeklyUse', label: '주간 평균 소진', col: 'D', type: 'dec', unit: '회' },
      { key: 'expectedEnd', label: '예상 소진일', col: 'E', type: 'date' },
      { key: 'expiry', label: 'PT 만료일', col: 'F', type: 'date' },
      { key: 'attendance', label: '최근 출석상태', col: 'G', type: 'text' },
      { key: 'satisfaction', label: '만족도', col: 'H', type: 'select', options: OPT.hml },
      { key: 'chance', label: '재결제 가능성', col: 'I', type: 'select', options: OPT.renewChance },
      { key: 'proposeSessions', label: '제안할 PT 횟수', col: 'J', type: 'int', unit: '회' },
      { key: 'expectedAmount', label: '예상 결제금액', col: 'K', type: 'money' },
      { key: 'proposeDate', label: '제안 예정일', col: 'L', type: 'date' },
      { key: 'payWhen', label: '결제 가능 시기', col: 'M', type: 'text' },
      { key: 'risk', label: '부러질 리스크', col: 'N', type: 'select', options: OPT.hml },
      { key: 'firstReason', label: '최초 결제 사유', col: 'O', type: 'long' },
      { key: 'progress', label: '운동 목표·현재 진행상황', col: 'P', type: 'long' },
      { key: 'hesitation', label: '망설일 이유', col: 'Q', type: 'long', core: true },
      { key: 'resolve', label: '해소 방법', col: 'R', type: 'long', core: true },
    ],
  },
  s09: {
    title: '09. 신규 · OT · 플로팅', short: '신규OT플로팅',
    desc: '이번 달 잡을 신규 OT·기존 OT·플로팅 대상. 회원 한 명당 한 줄.',
    guide: '[주간 출석 빈도]는 "주 2회(화·목 저녁)"처럼 요일까지 — 언제 마주칠 수 있는지가 플로팅의 전부입니다. [특이사항 · 상황] ▶ 언제 만났는가 · 무슨 대화를 했는가 · 무엇을 원하는가 · 왜 망설이는가.',
    excel: { sheet: '09.신규OT플로팅', startRow: 11, maxRows: 40, exampleRow: 52 },
    nameKey: 'name',
    cols: [
      { key: 'type', label: '구분', col: 'B', type: 'select', options: OPT.floatType },
      { key: 'name', label: '대상 회원명', col: 'C', type: 'text', required: true },
      { key: 'age', label: '나이', col: 'D', type: 'int', unit: '세' },
      { key: 'job', label: '직업', col: 'E', type: 'text' },
      { key: 'wealth', label: '경제력 상태', col: 'F', type: 'select', options: OPT.wealth },
      { key: 'attendance', label: '주간 출석 빈도', col: 'G', type: 'text' },
      { key: 'otProgress', label: 'OT 진행 회차', col: 'H', type: 'select', options: OPT.otProgress },
      { key: 'plannedDate', label: '진행 예정일', col: 'I', type: 'date' },
      { key: 'chance', label: '전환 가능성', col: 'J', type: 'select', options: OPT.hml },
      { key: 'expectedAmount', label: '예상 금액', col: 'K', type: 'money' },
      { key: 'situation', label: '특이사항 · 상황', col: 'L', type: 'long', core: true },
      { key: 'nextAction', label: '다음 행동', col: 'M', type: 'long', core: true },
    ],
  },
};

// ───────────────────────── 단일 칸(폼) 영역 ─────────────────────────
// cell: 엑셀 셀 주소
export const FORMS = {
  // 04 전월실적 — 직접 입력 칸. (실적 기준월은 계획 월에서 자동 결정)
  s04: {
    title: '04-A. 전월 실적 요약', short: '전월실적',
    sheet: '04.전월실적',
    fields: [
      { key: 'prevTarget', label: '전월 목표매출', cell: 'C7', type: 'money', autoFromPrev: true,
        help: '지난달 계획서에 적었던 목표 금액. 지난달 계획서가 이 사이트에 있으면 자동으로 채워집니다.' },
      { key: 'etcSales', label: '기타매출', cell: 'C11', type: 'money', help: '01·02에 없는 매출만. 없으면 비워두세요' },
      { key: 'receivable', label: '미수금 (계약금만 받은 금액)', cell: 'C15', type: 'money', help: '계약금만 받은 건의 미수 잔액 합계. 없으면 비워두세요' },
      { key: 'weeklyClasses', label: '주간 총 수업 시수', cell: 'C24', type: 'int', unit: '개', help: '지난달 주당 평균 수업 개수. 숫자만 (예: 45)' },
    ],
  },
  s06: {
    title: '06. 최근 3개월', short: '최근3개월',
    sheet: '06.최근3개월',
    // 3개월 전(C)·2개월 전(D) 직접 입력 칸 + 전월(E) 신규/재등록 목표 — 이전 계획서가 있으면 자동
    monthFields: [
      { key: 'total', label: '총매출', row: 7 },
      { key: 'target', label: '총 목표매출', row: 8 },
      { key: 'newSales', label: '신규매출', row: 10 },
      { key: 'newTarget', label: '신규 목표매출', row: 11 },
      { key: 'renewSales', label: '재등록매출', row: 13 },
      { key: 'renewTarget', label: '재등록 목표매출', row: 14 },
      { key: 'refund', label: '환불 금액', row: 16 },
      { key: 'newCount', label: '신규 등록인원', row: 17 },
      { key: 'renewCount', label: '재등록 인원', row: 18 },
      { key: 'otCount', label: 'OT 진행 인원', row: 22 },
      { key: 'otConv', label: 'OT 등록 전환 인원', row: 23 },
      { key: 'members', label: '월말 보유 회원수', row: 25 },
    ],
    questions: [
      { key: 'q1', label: '1. 가장 높았던 달과 가장 낮았던 달의 차이는 무엇이었나', cell: 'B31', exampleCell: 'B32' },
      { key: 'q2', label: '2. 신규 : 재등록 비율과 그 이유', cell: 'B35', exampleCell: 'B36' },
      { key: 'q3', label: '3. OT 전환율이 가장 높았던 달은 언제이고, 왜 높았나', cell: 'B39', exampleCell: 'B40' },
      { key: 'q4', label: '4. OT 전환율이 가장 낮았던 달은 언제이고, 왜 낮았나 · 어떻게 해결할 것인가', cell: 'B43', exampleCell: 'B44' },
      { key: 'q5', label: "5. 지난달 목표 대비 결과의 원인 중 '내가 만든 문제점'은 무엇이고, 그것을 고치기 위해 이번 달 무엇을 할 것인가? (자책 금지 · 문제점 + 행동으로 답할 것)", cell: 'B47', exampleCell: 'B48' },
      { key: 'q6', label: '6. 이번 달 핵심 과제 및 행동 — 이 달에 반드시 바꿀 한 가지와 그 실행 계획은? (이미 하던 것은 제외, 새로 시작하거나 방식을 바꾸는 것만)', cell: 'B51', exampleCell: 'B52' },
    ],
  },
  s07: {
    title: '07. 목표매출 구성', short: '목표매출',
    sheet: '07.목표매출구성',
    fields: [
      { key: 'total', label: '월 총 목표매출', cell: 'C8', type: 'money', reasonKey: 'totalWhy', reasonCell: 'F8', exampleCell: 'G8', step: 1 },
      { key: 'newT', label: '├ 신규 목표매출', cell: 'C9', type: 'money', reasonKey: 'newWhy', reasonCell: 'F9', exampleCell: 'G9', step: 1 },
      { key: 'renewT', label: '├ 리뉴 목표매출', cell: 'C10', type: 'money', reasonKey: 'renewWhy', reasonCell: 'F10', exampleCell: 'G10', step: 1,
        help: '기존회원 재결제로 만들 금액. 명단은 08에 있으니 여기엔 08 합계에서 몇 %로 잡았는지만.' },
      { key: 'etcT', label: '└ 기타 목표매출', cell: 'C11', type: 'money', reasonKey: 'etcWhy', reasonCell: 'F11', exampleCell: 'G11', step: 1,
        help: '어느 카테고리에서 얼마인지 쪼갤 것' },
      { key: 'newCount', label: '목표 신규 등록인원', cell: 'C13', type: 'int', unit: '명', step: 2 },
      { key: 'otAssigned', label: '지난달 배정받은 신규 OT 개수', cell: 'C16', type: 'int', unit: '개', step: 2 },
      { key: 'otHeld', label: '└ 그중 실제 수업으로 이어진 개수', cell: 'C17', type: 'int', unit: '개', step: 2 },
      { key: 'otFailWhy', label: 'OT가 안 잡히면 — 이유 / 해결방안', cell: 'C38', type: 'long', exampleCell: 'C39', step: 6 },
    ],
  },
  s10: {
    title: '10. 주차별 계획', short: '주차별계획',
    sheet: '10.주차별계획',
    guide: '[핵심 실행업무]는 항목마다 완료 날짜를 붙이세요. "셋팅중" "추진 진행"은 반려 — "25일(목) 18시 업로드 완료"처럼. [리스크 대응방안] ▶ 이 주차 목표를 못 했을 때 누구를 대체로·며칠에·어떻게 접촉해서·얼마를 메울지. "더 열심히 한다"는 대응방안이 아닙니다.',
    weekRows: [7, 8, 9, 10, 11], exampleRow: 5,
    cols: [
      { key: 'target', label: '목표매출', col: 'B', type: 'money' },
      { key: 'newT', label: '신규', col: 'C', type: 'money' },
      { key: 'renewT', label: '리뉴', col: 'D', type: 'money' },
      { key: 'payers', label: '예상 결제회원 (이름 + 금액만)', col: 'E', type: 'long' },
      { key: 'tasks', label: '핵심 실행업무 + 완료 데드라인 (항목마다 월/일 필수)', col: 'F', type: 'long', core: true },
      { key: 'risk', label: '리스크 대응방안 — 매출을 못 했을 때 무엇을 할 것인가', col: 'G', type: 'long', core: true },
    ],
  },
  s11: {
    title: '11. 주간 행동 목표', short: '주간행동',
    sheet: '11.주간행동목표',
    weeksCell: 'B4',
    items: [
      { key: 'ot', label: 'OT 진행', row: 7 },
      { key: 'otConv', label: 'OT 결제 전환', row: 8 },
      { key: 'renew', label: '리뉴 결제', row: 9 },
      { key: 'referral', label: '소개 요청', row: 10 },
      { key: 'recontact', label: '미결제 고객 재접촉', row: 11 },
      { key: 'floating', label: '회원 운동 피드백 (플로팅)', row: 12 },
      { key: 'record', label: '회원 변화기록 · 전후 사진 확보', row: 13 },
      { key: 'expired', label: '만료회원 컨택', row: 14 },
    ],
    goalCol: 'B', actualCols: ['C', 'D', 'E', 'F', 'G'],
  },
};

// 입력 화면 탭 순서 (엑셀 시트 순서와 동일)
export const TAB_ORDER = [
  { id: 'guide', label: '00 작성안내' },
  { id: 's01', label: '01 신규매출' },
  { id: 's02', label: '02 재등록' },
  { id: 's03', label: '03 환불·OT', parts: ['s03r', 's03o'] },
  { id: 's04', label: '04 전월실적', parts: ['s04', 's04m'] },
  { id: 's05', label: '05 PT만료' },
  { id: 's06', label: '06 최근3개월' },
  { id: 's07', label: '07 목표구성' },
  { id: 's08', label: '08 리뉴예상' },
  { id: 's09', label: '09 신규OT' },
  { id: 's10', label: '10 주차계획' },
  { id: 's11', label: '11 행동목표' },
];

export const SUBMIT_CHECKLIST = [
  '빨간 경고 문구가 뜬 칸이 하나도 없는가 (합계 불일치·미입력 경고)',
  '금액을 원 단위 숫자로만 적었는가',
  '분홍칸을 한 줄로 끝내지 않았는가 (누가·언제·어디서·무엇을·어떻게·왜)',
  '01·02에 결제자를 한 명도 빠뜨리지 않았는가',
  '04 보유회원 명단에 담당 회원 전원을 적었는가',
  '03 OT 리스트에 거절·보류·연락두절 회원까지 전부 적었는가',
];

// 빈 계획서
export function emptyPlan(trainerId, month) {
  const p = { trainerId, month, version: TEMPLATE_VERSION, submitted: false };
  for (const k of Object.keys(TABLES)) p[k] = [];
  p.s04 = {};
  p.s06 = { m3: {}, m2: {}, prev: {}, q: {} };   // m3=3개월 전, m2=2개월 전, prev=전월(신규/재등록 목표만)
  p.s07 = {};
  p.s10 = { weeks: [{}, {}, {}, {}, {}] };
  p.s11 = { weeks: 5, goals: {}, actuals: {} };   // actuals[key] = [w1..w5]
  return p;
}
