'use client';

import { useEffect, useId, useState, type CSSProperties } from 'react';
import { Icon, TbPanel, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { storeShort } from '@/design/brand';
import { igHandle, openStores, type Store } from '../common';
import { ExtIcon, MktDialog, MktEmpty, MktSeg } from './mkt-ui';
import './links-n.css';

/**
 * 마케팅 > 매장 링크 (2차).
 * 먼저 답하는 것: 어느 매장에 어떤 링크가 비었나 · 하나를 바로 고치기.
 * 순서: 채널별 채움(회색 덩어리, 누르면 그 채널이 빈 매장만) → 매장별 링크(시안 A 매장 줄 · B 채널 칸 · C 매장 카드) → 본사 채널 → 설명
 * 저장은 기존 화면(links.tsx LinksTab)과 같다: 매장 링크는 PATCH stores/:id (links), 본사 카카오톡 채널은 mkt/accounts (kakao_channel)
 */

interface SAcc {
  id: string;
  platform: string;
  handle: string;
  name: string;
  storeIds: string[];
}
type Key = 'place' | 'insta' | 'threads' | 'kakao' | 'blog';
interface Ch {
  k: Key;
  name: string;
  short: string;
  ph: string;
  hint: string;
}
const CH: readonly Ch[] = [
  { k: 'place', name: '네이버 플레이스', short: '플레이스', ph: 'https://m.place.naver.com/restaurant/…', hint: '네이버 지도에서 매장을 열고 공유 주소를 넣어 주세요.' },
  { k: 'insta', name: '인스타그램', short: '인스타', ph: 'https://www.instagram.com/아이디', hint: '매장 인스타 계정 주소예요.' },
  { k: 'threads', name: '스레드', short: '스레드', ph: '@아이디 또는 https://', hint: '@아이디만 넣어도 주소로 바꿔 저장해요. 보통 인스타와 같은 아이디예요.' },
  { k: 'kakao', name: '카카오톡 채널', short: '카카오톡', ph: 'https://pf.kakao.com/_xxxx', hint: '채널 주소(pf.kakao.com/_…)만 받아요. 넣으면 다음 수집부터 친구 수가 쌓여요.' },
  { k: 'blog', name: '블로그', short: '블로그', ph: 'https://blog.naver.com/아이디', hint: '매장 블로그 주소예요.' },
];
const HQ_HANDLE = 'ggagdugi.official';
const HOME = 'https://htmlhoster.com/p/28DHZK37/';
const HQ_LINKS: readonly (readonly [string, string])[] = [
  ['홈페이지', HOME],
  ['인스타 · ggagdugi.official', `https://www.instagram.com/${HQ_HANDLE}`],
  ['스레드 · ggagdugi.official', `https://www.threads.com/@${HQ_HANDLE}`],
  ['리틀리', 'https://litt.ly/anseong_kkakdugi'],
];

const kakaoId = (u: string) => (u.match(/pf\.kakao\.com\/(_[A-Za-z0-9]+)/) || [])[1] || '';
/** 스레드 칸: '@아이디'나 아이디만 넣어도 주소로 (기존과 같다) */
const threadsUrl = (v: string) => (/^@?[A-Za-z0-9._]+$/.test(v) ? `https://www.threads.com/@${v.replace(/^@/, '')}` : v);
const threadsId = (u: string) => ((u.match(/threads\.(?:net|com)\/@?([A-Za-z0-9._]+)/) || [])[1] || '').toLowerCase();
const bare = (u: string) => u.replace(/^https?:\/\/(www\.|m\.)?/, '').replace(/\/+$/, '');

/** 버튼에 보일 짧은 값: 아이디 · 번호 */
function shortOf(k: Key, v: string) {
  if (k === 'place') return (v.match(/place\.naver\.com\/(?:[a-z]+\/)?(\d+)/) || [])[1] || bare(v);
  if (k === 'insta') return igHandle(v) ? `@${igHandle(v)}` : bare(v);
  if (k === 'threads') return threadsId(v) ? `@${threadsId(v)}` : bare(v);
  if (k === 'kakao') return kakaoId(v) || bare(v);
  return (v.match(/blog\.naver\.com\/([A-Za-z0-9._-]+)/) || [])[1] || bare(v);
}
/** 본사 계정을 같이 쓰는 매장 (인스타 · 스레드) */
const isHq = (k: Key, v: string) => (k === 'insta' && igHandle(v) === HQ_HANDLE) || (k === 'threads' && threadsId(v) === HQ_HANDLE);

const linkOf = (s: Store, k: Key) => (s.links as Record<string, string> | null | undefined)?.[k] || '';
const gapsOf = (s: Store) => CH.filter((c) => !linkOf(s, c.k));
const kindOf = (s: Store) => (s.status === 'PREPARING' ? '준비 중' : s.type === 'DIRECT' ? '직영' : '가맹');

type Edit = { s: Store; c: Ch } | { hq: true } | null;

export function LinksN({ rows }: { rows: Store[] | null }) {
  const look = useOption('mkt_ln_list');
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const S = openStores(rows).map((s) => (edits[s.id] ? { ...s, links: edits[s.id] } : s));
  const [hqKakao, setHqKakao] = useState<SAcc | null>(null);
  const [only, setOnly] = useState<'all' | 'gap'>('all');
  const [ch, setCh] = useState<Key | null>(null);
  const [ed, setEd] = useState<Edit>(null);
  useEffect(() => {
    api<SAcc[]>('mkt/accounts')
      .then((L) => setHqKakao(L.find((a) => a.platform === 'kakao_channel' && !a.storeIds.length) ?? null))
      .catch(() => {});
  }, []);

  /** 저장되면 true (창을 닫는다) */
  const saveLink = async (s: Store, k: Key, v: string) => {
    // 카카오 칸은 채널 주소만: 다른 주소면 친구 수 수집에서 조용히 빠진다
    if (k === 'kakao' && v && !kakaoId(v)) {
      toast('카카오는 채널 주소(https://pf.kakao.com/_xxxx)를 넣어 주세요');
      return false;
    }
    if (k === 'threads' && v) v = threadsUrl(v);
    const links: Record<string, string> = { ...(s.links ?? {}) } as Record<string, string>;
    if (v) links[k] = v;
    else delete links[k];
    try {
      await api(`stores/${s.id}`, { method: 'PATCH', body: { links } });
      setEdits((x) => ({ ...x, [s.id]: links }));
      toast(`${s.name} 링크를 저장했어요`);
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    }
  };
  const saveKakao = async (u: string) => {
    const id = kakaoId(u);
    if (!id) {
      toast('pf.kakao.com/_xxxx 형태의 주소를 넣어 주세요');
      return false;
    }
    try {
      const a = await api<SAcc>(hqKakao ? `mkt/accounts/${hqKakao.id}` : 'mkt/accounts', {
        method: hqKakao ? 'PATCH' : 'POST',
        body: { platform: 'kakao_channel', handle: id, name: '본사 카카오톡 채널', storeIds: [] },
      });
      setHqKakao(a);
      toast('본사 카카오톡 채널을 저장했어요');
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    }
  };

  const gapStores = S.filter((s) => gapsOf(s).length);
  const full = S.length - gapStores.length;
  const shown = ch ? S.filter((s) => !linkOf(s, ch)) : only === 'gap' ? gapStores : S;
  const chName = CH.find((c) => c.k === ch)?.name;
  const edit = (s: Store, c: Ch) => setEd({ s, c });
  const hqUrl = hqKakao ? `https://pf.kakao.com/${hqKakao.handle}` : '';

  return (
    <div className="tb-stack tb-mkt-ln">
      {/* 채널별 채움: 한 칸을 누르면 그 채널이 빈 매장만 */}
      <TbPanel className="tb-hero tb-mkt-ln-sum" title="채널별로 채운 매장" note={`매장 ${S.length}곳 · 다섯 칸이 다 찬 곳 ${full}곳`}>
        <div className="tb-mkt-ln-sg" role="group" aria-label="채널별 채운 매장 수">
          {CH.map((c) => {
            const miss = S.filter((s) => !linkOf(s, c.k));
            const n = S.length - miss.length;
            return (
              <button
                key={c.k}
                type="button"
                className={`tb-mkt-ln-sc ${miss.length ? 'is-gap' : ''}`}
                aria-pressed={ch === c.k}
                disabled={!miss.length}
                title={miss.length ? `${c.name} 빈 매장만 보기` : undefined}
                onClick={() => setCh(ch === c.k ? null : c.k)}
              >
                <span className="l">{c.name}</span>
                <span className="v">
                  {n}
                  <small> / {S.length}곳</small>
                </span>
                <span className="b" aria-hidden="true">
                  <i style={{ width: `${S.length ? ((n / S.length) * 100).toFixed(1) : 0}%` }} />
                </span>
                <span className="s">
                  {miss.length ? (
                    <>
                      빈 곳 {miss.length} · {miss.slice(0, 2).map((s) => storeShort(s.name)).join(', ')}
                      {miss.length > 2 ? ` 외 ${miss.length - 2}` : ''}
                    </>
                  ) : (
                    '모두 채웠어요'
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </TbPanel>

      <section className="tb-mkt-ln-sec">
        <header className="tb-sec-h">
          <h2>매장별 링크</h2>
          <p>버튼을 눌러 넣거나 고쳐요 · 저장하면 바로 반영</p>
          <div className="tb-sec-a">
            {ch ? (
              <span className="tb-mkt-ln-f">
                {chName} 빈 매장만
                <button type="button" className="tb-btn" onClick={() => setCh(null)}>
                  전체 보기
                </button>
              </span>
            ) : (
              <MktSeg
                label="보기"
                items={[
                  ['all', `전체 ${S.length}`],
                  ['gap', `빈 칸 있는 곳 ${gapStores.length}`],
                ]}
                value={only}
                onChange={setOnly}
              />
            )}
          </div>
        </header>

        {!shown.length ? (
          <MktEmpty head={S.length ? '빈 칸이 없어요' : '매장이 없어요'}>
            {S.length ? '모든 매장에 링크가 다 들어 있어요.' : '매장을 등록하면 여기서 링크를 넣을 수 있어요.'}
          </MktEmpty>
        ) : look === 'b' ? (
          <ByChannel stores={shown} chs={ch ? CH.filter((c) => c.k === ch) : CH} onEdit={edit} />
        ) : look === 'c' ? (
          <Cards stores={shown} onEdit={edit} />
        ) : (
          <Rows stores={shown} onEdit={edit} />
        )}
      </section>

      <section className="tb-mkt-ln-sec">
        <header className="tb-sec-h">
          <h2>본사 채널</h2>
          <p>카카오톡 채널 주소를 넣으면 카카오톡 분석에 친구 수가 쌓여요</p>
        </header>
        <div className="tb-mkt-ln-hq">
          <Chip label="카카오톡 채널" v={hqUrl} short={hqKakao?.handle ?? ''} onEdit={() => setEd({ hq: true })} wide />
          {HQ_LINKS.map(([n, u]) => (
            <a key={n} className="tb-btn tb-mkt-ln-sns" href={u} target="_blank" rel="noreferrer">
              {n}
              <ExtIcon size={16} />
            </a>
          ))}
        </div>
      </section>

      <p className="tb-foot">
        채널 계정 아이디 · 비밀번호는 계정 · 로그인에서 암호화해 저장해요. 공도점처럼 본사 계정을 같이 쓰는 매장은 ‘본사 계정’으로 보여요.
      </p>

      {ed && 'hq' in ed ? (
        <EditDlg title="본사 카카오톡 채널" c={CH[3]} v={hqUrl} onClose={() => setEd(null)} onSave={saveKakao} noClear />
      ) : ed ? (
        <EditDlg
          title={`${storeShort(ed.s.name)} · ${ed.c.name}`}
          c={ed.c}
          v={linkOf(S.find((x) => x.id === ed.s.id) ?? ed.s, ed.c.k)}
          ig={ed.c.k === 'threads' ? igHandle(linkOf(ed.s, 'insta')) : ''}
          onClose={() => setEd(null)}
          onSave={(v) => saveLink(S.find((x) => x.id === ed.s.id) ?? ed.s, ed.c.k, v)}
        />
      ) : null}
    </div>
  );
}

/* ---------- 채널 버튼 하나: 찬 칸은 아이디 + 열기, 빈 칸은 넣기 ---------- */
function Chip({ label, v, short, hq, onEdit, wide }: { label: string; v: string; short: string; hq?: boolean; onEdit: () => void; wide?: boolean }) {
  return (
    <span className={`tb-mkt-ln-chip ${v ? '' : 'is-empty'} ${wide ? 'is-wide' : ''}`}>
      <button type="button" className="e" onClick={onEdit} title={v ? `${label} 고치기 · ${v}` : `${label} 넣기`}>
        <span className="l">{label}</span>
        {v ? (
          <span className="v">{hq ? '본사 계정' : short}</span>
        ) : (
          <span className="v">
            <Icon name="pen" size={16} />
            넣기
          </span>
        )}
      </button>
      {v ? (
        <a className="o" href={v} target="_blank" rel="noreferrer" aria-label={`${label} 열기`} title={`${label} 열기`}>
          <ExtIcon size={16} />
        </a>
      ) : null}
    </span>
  );
}

function StoreHead({ s }: { s: Store }) {
  const g = gapsOf(s).length;
  return (
    <div className="tb-mkt-ln-who">
      <b>{storeShort(s.name)}</b>
      <span>
        {kindOf(s)} · {g ? <em>{g}칸 비었어요</em> : '다 채움'}
      </span>
    </div>
  );
}

/* ---------- A 매장 줄 ---------- */
function Rows({ stores, onEdit }: { stores: Store[]; onEdit: (s: Store, c: Ch) => void }) {
  return (
    <ul className="tb-mkt-ln-rows" aria-label="매장별 링크">
      {stores.map((s) => (
        <li key={s.id}>
          <StoreHead s={s} />
          <div className="tb-mkt-ln-chips">
            {CH.map((c) => {
              const v = linkOf(s, c.k);
              return <Chip key={c.k} label={c.short} v={v} short={v ? shortOf(c.k, v) : ''} hq={isHq(c.k, v)} onEdit={() => onEdit(s, c)} />;
            })}
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ---------- B 채널 칸: 빈 매장이 칸 맨 위 ---------- */
function ByChannel({ stores, chs, onEdit }: { stores: Store[]; chs: readonly Ch[]; onEdit: (s: Store, c: Ch) => void }) {
  return (
    <div className="tb-mkt-ln-cols" style={{ '--n': chs.length } as CSSProperties}>
      {chs.map((c) => {
        const L = [...stores].sort((a, b) => Number(!!linkOf(a, c.k)) - Number(!!linkOf(b, c.k)));
        const n = stores.filter((s) => linkOf(s, c.k)).length;
        return (
          <section key={c.k} className="tb-mkt-ln-col" aria-label={c.name}>
            <h3>
              {c.name}
              <span className={n < stores.length ? 'is-gap' : undefined}>
                {n} / {stores.length}
              </span>
            </h3>
            <ul>
              {L.map((s) => {
                const v = linkOf(s, c.k);
                return (
                  <li key={s.id} className={v ? '' : 'is-empty'}>
                    <button type="button" className="e" onClick={() => onEdit(s, c)} title={v ? `${c.name} 고치기 · ${v}` : `${c.name} 넣기`}>
                      <b>{storeShort(s.name)}</b>
                      {v ? (
                        <span>{isHq(c.k, v) ? '본사 계정' : shortOf(c.k, v)}</span>
                      ) : (
                        <span className="tb-mkt-ln-add">
                          <Icon name="pen" size={16} />
                          넣기
                        </span>
                      )}
                    </button>
                    {v ? (
                      <a className="o" href={v} target="_blank" rel="noreferrer" aria-label={`${storeShort(s.name)} ${c.name} 열기`} title="열기">
                        <ExtIcon size={16} />
                      </a>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/* ---------- C 매장 카드 ---------- */
function Cards({ stores, onEdit }: { stores: Store[]; onEdit: (s: Store, c: Ch) => void }) {
  return (
    <ul className="tb-mkt-ln-cards" aria-label="매장별 링크">
      {stores.map((s) => (
        <li key={s.id}>
          <StoreHead s={s} />
          <ul>
            {CH.map((c) => {
              const v = linkOf(s, c.k);
              return (
                <li key={c.k} className={v ? '' : 'is-empty'}>
                  <button type="button" className="e" onClick={() => onEdit(s, c)} title={v ? `${c.name} 고치기 · ${v}` : `${c.name} 넣기`}>
                    <span className="l">{c.name}</span>
                    {v ? (
                      <span className="v">{isHq(c.k, v) ? '본사 계정' : shortOf(c.k, v)}</span>
                    ) : (
                      <span className="tb-mkt-ln-add">
                        <Icon name="pen" size={16} />
                        넣기
                      </span>
                    )}
                  </button>
                  {v ? (
                    <a className="o" href={v} target="_blank" rel="noreferrer" aria-label={`${c.name} 열기`} title="열기">
                      <ExtIcon size={16} />
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/* ---------- 주소 하나 고치는 창 ---------- */
function EditDlg({
  title,
  c,
  v: v0,
  ig,
  onSave,
  onClose,
  noClear,
}: {
  title: string;
  c: Ch;
  v: string;
  ig?: string;
  onSave: (v: string) => Promise<boolean>;
  onClose: () => void;
  noClear?: boolean;
}) {
  const id = useId();
  const [v, setV] = useState(v0);
  const [busy, setBusy] = useState(false);
  const run = async (x: string) => {
    if (busy) return;
    if (x === v0) return onClose();
    setBusy(true);
    const ok = await onSave(x);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <MktDialog
      title={title}
      onClose={onClose}
      foot={
        <>
          {v0 && !noClear ? (
            <button type="button" className="tb-btn tb-mkt-ln-clr" disabled={busy} onClick={() => void run('')}>
              비우기
            </button>
          ) : null}
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void run(v.trim())}>
            저장
          </button>
        </>
      }
    >
      <form
        className="tb-mkt-fd"
        onSubmit={(e) => {
          e.preventDefault();
          void run(v.trim());
        }}
      >
        <label className="tb-mkt-fl" htmlFor={id}>
          {c.name} 주소
        </label>
        <input id={id} className="tb-in tb-mkt-ln-in" value={v} data-first onChange={(e) => setV(e.target.value)} placeholder={c.ph} spellCheck={false} autoComplete="off" />
        <p className="tb-mkt-ln-hint">{c.hint}</p>
        {ig && !v.trim() ? (
          <button type="button" className="tb-btn tb-mkt-ln-sug" onClick={() => setV(`@${ig}`)}>
            인스타와 같은 @{ig} 넣기
          </button>
        ) : null}
        {v0 ? (
          <a className="tb-mkt-ln-now" href={v0} target="_blank" rel="noreferrer">
            지금 주소 열기
            <ExtIcon size={16} />
          </a>
        ) : null}
      </form>
    </MktDialog>
  );
}
