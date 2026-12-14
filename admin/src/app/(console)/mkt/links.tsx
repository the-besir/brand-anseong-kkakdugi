'use client';

import { openStores, soon, type Store } from './common';

/* 매장 링크 (기존 mktLinks). 매장 목록 · 링크는 stores API 에서 읽고, 고치기(저장)는 아직 준비 중. */

const KEYS = ['place', 'insta', 'kakao', 'blog'] as const;

export function LinksTab({ rows }: { rows: Store[] | null }) {
  const S = openStores(rows);
  const homepage = 'https://htmlhoster.com/p/28DHZK37/';
  return (
    <>
      <div className="card">
        <h3>
          가맹점 링크 등록 <span className="r mut sm">칸을 고치면 바로 저장</span>
        </h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>매장</th>
                <th>구분</th>
                <th>네이버 플레이스</th>
                <th>인스타그램</th>
                <th>카카오톡 채널</th>
                <th>블로그</th>
              </tr>
              {S.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{s.type === 'DIRECT' ? <span className="tag blu">직영</span> : <span className="tag">가맹</span>}</td>
                  {KEYS.map((k) => {
                    const v = s.links?.[k] || '';
                    return (
                      <td key={k} style={{ minWidth: 220 }}>
                        <div className="row">
                          <input defaultValue={v} placeholder="https://" onBlur={(e) => e.target.value.trim() !== v && soon()} />
                          {v && (
                            <a className="btn sm ghost" href={v} target="_blank" rel="noreferrer">
                              열기
                            </a>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>본사 카카오톡 채널</h3>
        <div className="row">
          <input defaultValue="" placeholder="https://pf.kakao.com/_xxxx" onBlur={(e) => e.target.value.trim() && soon()} />
        </div>
        <div className="xs mut" style={{ marginTop: 6 }}>
          카카오톡 채널 주소(pf.kakao.com/…)를 넣으면 카카오톡 친구 분석에서 친구 수를 쌓아 보여줍니다. 매장별 채널은 위 표에 넣어 주세요.
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>본사 채널</h3>
        <div className="row wrap">
          {[
            ['홈페이지', homepage],
            ['인스타 (ggagdugi.official)', 'https://www.instagram.com/ggagdugi.official'],
            ['리틀리', 'https://litt.ly/anseong_kkakdugi'],
          ].map(([n, u]) => (
            <a key={n} className="btn sm" href={u} target="_blank" rel="noreferrer">
              {n}
            </a>
          ))}
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          채널 계정 비밀번호는 이 앱에 불러오지 않습니다 (시트에만 보관).
        </div>
      </div>
    </>
  );
}
