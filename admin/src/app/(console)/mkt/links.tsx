'use client';

import { useEffect, useState } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { openStores, type Store } from './common';

/* 매장 링크 (기존 mktLinks). 매장 링크는 stores API(links), 본사 카카오톡 채널은 mkt/accounts(kakao_channel) */

interface SAcc {
  id: string;
  platform: string;
  handle: string;
  name: string;
  storeIds: string[];
}
const kakaoId = (u: string) => (u.match(/pf\.kakao\.com\/(_[A-Za-z0-9]+)/) || [])[1] || '';

const KEYS = ['place', 'insta', 'threads', 'kakao', 'blog'] as const;
const igId = (u: string) => ((u.match(/instagram\.com\/([A-Za-z0-9._]+)/) || [])[1] || '').toLowerCase();
/** 스레드 칸: '@아이디'나 아이디만 넣어도 주소로 */
const threadsUrl = (v: string) => (/^@?[A-Za-z0-9._]+$/.test(v) ? `https://www.threads.com/@${v.replace(/^@/, '')}` : v);

export function LinksTab({ rows }: { rows: Store[] | null }) {
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const S = openStores(rows).map((s) => (edits[s.id] ? { ...s, links: edits[s.id] } : s));
  const [hqKakao, setHqKakao] = useState<SAcc | null>(null);
  useEffect(() => {
    api<SAcc[]>('mkt/accounts')
      .then((L) => setHqKakao(L.find((a) => a.platform === 'kakao_channel' && !a.storeIds.length) ?? null))
      .catch(() => {});
  }, []);
  const saveLink = async (s: Store, k: string, v: string) => {
    // 카카오 칸은 채널 주소만: 다른 주소면 친구 수 수집에서 조용히 빠진다
    if (k === 'kakao' && v && !kakaoId(v)) return toast('카카오는 채널 주소(https://pf.kakao.com/_xxxx)를 넣어 주세요');
    if (k === 'threads' && v) v = threadsUrl(v);
    const links: Record<string, string> = { ...(s.links ?? {}) } as Record<string, string>;
    if (v) links[k] = v;
    else delete links[k];
    try {
      await api(`stores/${s.id}`, { method: 'PATCH', body: { links } });
      setEdits((x) => ({ ...x, [s.id]: links }));
      toast(`${s.name} 링크를 저장했어요`);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const saveKakao = async (u: string) => {
    const id = kakaoId(u);
    if (!id) return toast('pf.kakao.com/_xxxx 형태의 주소를 넣어 주세요');
    try {
      const a = await api<SAcc>(hqKakao ? `mkt/accounts/${hqKakao.id}` : 'mkt/accounts', {
        method: hqKakao ? 'PATCH' : 'POST',
        body: { platform: 'kakao_channel', handle: id, name: '본사 카카오톡 채널', storeIds: [] },
      });
      setHqKakao(a);
      toast('본사 카카오톡 채널을 저장했어요');
    } catch (e) {
      toast((e as Error).message);
    }
  };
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
                <th>스레드</th>
                <th>카카오톡 채널</th>
                <th>블로그</th>
              </tr>
              {S.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{s.type === 'DIRECT' ? <span className="tag blu">직영</span> : <span className="tag">가맹</span>}</td>
                  {KEYS.map((k) => {
                    const v = (s.links as Record<string, string> | undefined)?.[k] || '';
                    // 스레드가 비어 있으면 인스타와 같은 아이디를 흐리게 보여 준다 (스레드 아이디 = 인스타 아이디)
                    const ig = k === 'threads' && !v ? igId(s.links?.insta || '') : '';
                    return (
                      <td key={k} style={{ minWidth: 220 }}>
                        <div className="row">
                          <input
                            defaultValue={v}
                            placeholder={ig ? `@${ig} (인스타와 같은 아이디)` : k === 'threads' ? '@아이디 또는 https://' : 'https://'}
                            onBlur={(e) => e.target.value.trim() !== v && saveLink(s, k, e.target.value.trim())}
                          />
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
          <input
            key={hqKakao?.id ?? 'new'}
            defaultValue={hqKakao ? `https://pf.kakao.com/${hqKakao.handle}` : ''}
            placeholder="https://pf.kakao.com/_xxxx"
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v && v !== (hqKakao ? `https://pf.kakao.com/${hqKakao.handle}` : '')) void saveKakao(v);
            }}
          />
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
            ['스레드 (ggagdugi.official)', 'https://www.threads.com/@ggagdugi.official'],
            ['리틀리', 'https://litt.ly/anseong_kkakdugi'],
          ].map(([n, u]) => (
            <a key={n} className="btn sm" href={u} target="_blank" rel="noreferrer">
              {n}
            </a>
          ))}
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          채널 계정 아이디 · 비밀번호는 계정 · 로그인 탭에서 암호화해 저장해요.
        </div>
      </div>
    </>
  );
}
