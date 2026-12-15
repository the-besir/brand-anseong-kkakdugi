/**
 * 매장의 네이버 플레이스 id · 카카오톡 채널 id. 매장 링크(links.place · links.kakao)를 먼저 보고,
 * 링크가 없는 기존 매장은 기존 본사앱에 있던 id 를 쓴다.
 */
const PLACE_IDS: Record<string, string> = {
  본점: '36648763',
  경기광주점: '38467138',
  구리갈매점: '1240432288',
  박달점: '1218493853',
  오창점: '1300815086',
  청주지웰시티점: '1140650777',
  광혜원점: '1882285938',
};

export function placeIdOf(s: { name: string; links?: Record<string, string | undefined> | null }) {
  const p = s.links?.place || '';
  const m = p.match(/(?:place|restaurant)\/(\d{5,})/) || p.match(/(\d{6,})/);
  return m ? m[1] : PLACE_IDS[s.name] || '';
}

/** pf.kakao.com/_xxxx → _xxxx */
export function kakaoChannelIdOf(url?: string | null) {
  return (String(url || '').match(/pf\.kakao\.com\/(_[A-Za-z0-9]+)/) || [])[1] || '';
}
