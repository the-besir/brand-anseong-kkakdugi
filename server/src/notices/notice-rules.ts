/**
 * 광고 · 판촉 동의 기준 (가맹사업법 시행령): 점주가 비용을 나눠 내는 행사는
 * 전체 가맹점 중 광고 50% · 판촉 70% 이상이 미리 동의해야 한다. 분모는 전체 가맹점 수.
 */
export const CONSENT_NEED: Record<string, number> = { AD: 0.5, PROMO: 0.7 };

export function consentStat(
  kind: string | null,
  franchiseCount: number,
  agreed: number,
) {
  const need = kind && kind in CONSENT_NEED ? CONSENT_NEED[kind] : null;
  const pct = franchiseCount ? agreed / franchiseCount : 0;
  return {
    need,
    pct,
    ok: need == null ? null : pct >= need,
    /** 기준까지 더 필요한 매장 수 */
    short:
      need == null ? 0 : Math.max(0, Math.ceil(need * franchiseCount) - agreed),
  };
}

/** 생년월일 'YYYY-MM-DD' 형식과 실제 날짜인지 */
export function validBirth(s: string) {
  if (!/^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s))
    return false;
  const d = new Date(`${s}T00:00:00Z`);
  return d.toISOString().slice(0, 10) === s;
}

/** 서명 이미지: 캔버스에서 만든 PNG data URL 만 받는다 */
export const MAX_SIGNATURE = 400_000;
export function validSignature(s: string) {
  return (
    s.length <= MAX_SIGNATURE &&
    /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(s)
  );
}
