import {
  km,
  pickFestivals,
  pickNews,
  serviceKeyParam,
  stripTags,
} from './news-rules';

const NOW = Date.parse('2026-12-16T03:00:00Z');

describe('뉴스 고르기', () => {
  it('정확도순으로 와도 날짜 최신순으로 고른다', () => {
    const r = pickNews(
      '외식 트렌드',
      [
        {
          title: '사흘 전',
          link: 'a',
          pubDate: 'Sun, 13 Dec 2026 09:00:00 +0900',
        },
        {
          title: '어제',
          link: 'b',
          pubDate: 'Tue, 15 Dec 2026 09:00:00 +0900',
        },
        {
          title: '이틀 전',
          link: 'c',
          pubDate: 'Mon, 14 Dec 2026 09:00:00 +0900',
        },
      ],
      NOW,
      7,
      2,
    );
    expect(r.map((n) => n.title)).toEqual(['어제', '이틀 전']);
  });

  it('태그 · 엔티티를 지우고 최근 7일 · 같은 제목은 하나만', () => {
    const r = pickNews(
      '쭈꾸미 소식',
      [
        {
          title: '<b>쭈꾸미</b> 철 &quot;제철&quot;',
          link: 'n1',
          originallink: 'o1',
          description: '설명 <b>A</b>',
          pubDate: 'Tue, 15 Dec 2026 10:00:00 +0900',
        },
        {
          title: '쭈꾸미 철 "제철"',
          link: 'n2',
          pubDate: 'Tue, 15 Dec 2026 09:00:00 +0900',
        },
        {
          title: '오래된 기사',
          link: 'n3',
          pubDate: 'Tue, 01 Dec 2026 09:00:00 +0900',
        },
      ],
      NOW,
    );
    expect(r).toEqual([
      {
        topic: '쭈꾸미 소식',
        title: '쭈꾸미 철 "제철"',
        link: 'o1',
        summary: '설명 A',
        date: '2026-12-15',
      },
    ]);
  });
});

describe('축제 고르기', () => {
  const stores = [{ name: '안성본점', lat: 37.0078, lng: 127.2797 }];
  const f = (
    title: string,
    s: string,
    e: string,
    lat = 37.01,
    lng = 127.27,
  ) => ({
    title,
    eventstartdate: s,
    eventenddate: e,
    mapx: String(lng),
    mapy: String(lat),
  });
  it('진행 중 · 30일 안에 시작 · 15km 안만, 시작일 순', () => {
    const r = pickFestivals(
      [
        f('곧 하는 축제', '20261225', '20261227'),
        f('진행 중 축제', '20261201', '20261220'),
        f('끝난 축제', '20261101', '20261110'),
        f('먼 축제', '20261220', '20261221', 35.1, 129.0),
        f('한참 뒤 축제', '20270301', '20270302'),
      ],
      stores,
      '2026-12-16',
    );
    expect(r.map((x) => x.title)).toEqual(['진행 중 축제', '곧 하는 축제']);
    expect(r[0]).toMatchObject({
      store: '안성본점',
      start: '2026-12-01',
      end: '2026-12-20',
    });
    expect(r[0].km).toBeLessThan(2);
  });
});

describe('기타', () => {
  it('거리 · 키 · 태그', () => {
    expect(Math.round(km(37.5665, 126.978, 37.0078, 127.2797))).toBe(68);
    expect(serviceKeyParam('a+b/c=')).toBe('a%2Bb%2Fc%3D');
    expect(serviceKeyParam('a%2Bb')).toBe('a%2Bb');
    expect(stripTags('<b>a</b> &amp; b')).toBe('a & b');
  });
});
