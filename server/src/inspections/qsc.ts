/** 기존 본사앱 매장 점검표(SV_ITEMS) 그대로: 맛 · 품질 / 서비스 / 청결 · 위생 / 브랜드 · 운영 */
export const QSC = [
  {
    cat: 'Q',
    name: '맛 · 품질',
    items: [
      ['q1', '쭈꾸미 해동 · 손질 상태'],
      ['q2', '양념 레시피 계량 준수'],
      ['q3', '1인분 정량 (쭈꾸미 · 사리)'],
      ['q4', '철판 조리 · 불 세기 안내'],
      ['q5', '깍두기볶음밥 마무리 품질'],
      ['q6', '반찬 · 깍두기 신선도'],
    ],
  },
  {
    cat: 'S',
    name: '서비스',
    items: [
      ['s1', '인사 · 첫 응대'],
      ['s2', '주문 후 조리 시작까지 시간'],
      ['s3', '철판 조리 도움 · 메뉴 설명'],
      ['s4', '리뷰 이벤트 · 재방문 안내'],
      ['s5', '계산 · 포장 응대'],
    ],
  },
  {
    cat: 'C',
    name: '청결 · 위생',
    items: [
      ['c1', '홀 테이블 · 의자'],
      ['c2', '철판 · 후드 · 덕트'],
      ['c3', '주방 바닥 · 배수구'],
      ['c4', '냉장 · 냉동 온도 · 유통기한 라벨'],
      ['c5', '화장실'],
      ['c6', '직원 복장 · 위생모 · 보건증'],
    ],
  },
  {
    cat: 'B',
    name: '브랜드 · 운영',
    items: [
      ['b1', '간판 · 외관 조명'],
      ['b2', '메뉴판 · POP 최신'],
      ['b3', '본사 필수 재료 사용 (외부 구입 없음)'],
      ['b4', '네이버 · 배달앱 정보 최신'],
      ['b5', '소화기 · 안전 설비'],
    ],
  },
] as const;

export type Score = 0 | 1 | 2;
export const QSC_ITEMS = new Map<string, { cat: string; label: string }>(
  QSC.flatMap((g) =>
    g.items.map(([k, label]) => [k, { cat: g.cat, label }] as const),
  ),
);

/** 점수 = 합계 ÷ (매긴 항목 수 × 2) × 100. 매긴 항목이 없으면 null */
export function qscScore(scores: Record<string, Score>, cat?: string) {
  const v = Object.entries(scores)
    .filter(([k]) => !cat || QSC_ITEMS.get(k)?.cat === cat)
    .map(([, x]) => x);
  return v.length
    ? Math.round((v.reduce<number>((a, x) => a + x, 0) / (v.length * 2)) * 100)
    : null;
}

/** 모르는 항목 · 0~2 밖 값은 버린다 */
export function cleanScores(raw: Record<string, unknown>) {
  const out: Record<string, Score> = {};
  for (const [k, v] of Object.entries(raw ?? {}))
    if (QSC_ITEMS.has(k) && (v === 0 || v === 1 || v === 2)) out[k] = v;
  return out;
}

/** 사진: 화면에서 줄인 JPEG · PNG data URL 만 받는다 */
export const MAX_PHOTO_BYTES = 1_500_000;
export function parsePhoto(dataUrl: string) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(
    dataUrl,
  );
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  return buf.length <= MAX_PHOTO_BYTES ? { mime: m[1], buf } : null;
}
