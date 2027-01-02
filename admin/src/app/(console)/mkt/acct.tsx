'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { CONN_STATUS_LABEL, type ConnStatus } from '@the-besir/shared';
import { Icon, Modal, SkTable, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { SyncBar, igHandle, openStores, type Store } from './common';
import { MacChallengeBox, useMacLogin, type MacKind } from '@/components/mac-login';

/* 계정 · 로그인 (기존 mktAcct + acAllCard + acctBulk). 아이디 · 비밀번호와 공식 API 토큰은 api/v1/connections 에 암호화해 저장한다.
 * 점주 외부 계정 사용은 2026-12-15 에 모두 동의 완료로 정했다(동의서 서명 요청 버튼은 뺐다). */

export type Kind = 'naver_place' | 'instagram' | 'threads' | 'kakao_channel' | 'jette';
export interface Conn {
  id: string;
  kind: string;
  scope: string;
  username: string | null;
  hasPassword: boolean;
  hasToken: boolean;
  /** 토큰을 어떻게 받았는지: 로그인(OAuth) · 붙여 넣기 */
  via?: 'oauth' | 'token';
  status: ConnStatus;
  message: string | null;
  checkedAt: string | null;
  config?: Record<string, string>;
  /** 토큰 확인 때 서버가 비어 있던 매장 링크를 채운 결과 */
  linked?: Linked[];
}
export type Linked = { storeId: string; store: string; key: string; url: string };
export const HQ_IG = 'ggagdugi.official';
export const shared = (s?: Store) => !!s && igHandle(s.links?.insta) === HQ_IG;
const k$ = (scope: string, kind: Kind) => `${scope}:${kind}`;
const ST_CLS: Record<string, string> = { connected: 'grn', login_failed: 'red', expired: 'red', revoked: 'red', unchecked: '' };

/** 저장된 계정 목록 + 칸 입력값 + 저장 */
export function useConns(onLinked: (l: Linked[]) => void) {
  const [list, setList] = useState<Conn[]>([]);
  const [ready, setReady] = useState(false); // 첫 불러오기가 끝났는지 (실패해도 끝)
  const [inp, setInp] = useState<Record<string, { u?: string; p?: string; t?: string }>>({});
  const load = useCallback(
    () =>
      api<Conn[]>('connections')
        .then(setList)
        .catch((e: Error) => toast(e.message))
        .finally(() => setReady(true)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const get = (scope: string, kind: Kind) => list.find((c) => c.scope === scope && c.kind === kind);
  const val = (scope: string, kind: Kind) => inp[k$(scope, kind)] ?? {};
  const set = (scope: string, kind: Kind, v: { u?: string; p?: string; t?: string }) =>
    setInp((x) => ({ ...x, [k$(scope, kind)]: { ...x[k$(scope, kind)], ...v } }));
  /** 바뀐 칸만 저장. 돌려주는 값: 저장한 수 (실패는 알림으로) */
  const save = async (pairs: [string, Kind][]) => {
    let n = 0;
    for (const [scope, kind] of pairs) {
      const v = val(scope, kind);
      const c = get(scope, kind);
      const u = (v.u ?? c?.username ?? '').trim();
      if (!u || (v.u === undefined && !v.p)) continue;
      if (!v.p && !c?.hasPassword) {
        toast(`${kind === 'naver_place' ? '네이버' : kind === 'instagram' ? '인스타' : kind === 'jette' ? '제때' : '계정'} 비밀번호를 넣어 주세요`);
        continue;
      }
      try {
        await api('connections', { method: 'PUT', body: { kind, scope, username: u, password: v.p || undefined } });
        n++;
        setInp((x) => ({ ...x, [k$(scope, kind)]: {} }));
      } catch (e) {
        toast((e as Error).message);
      }
    }
    load();
    return n;
  };
  const saveToken = async (scope: string, kind: 'instagram' | 'threads') => {
    const t = (val(scope, kind).t ?? '').trim();
    if (!t) return toast('토큰을 붙여 넣어 주세요');
    try {
      const r = await api<Conn>('connections/token', { method: 'PUT', body: { kind, scope, accessToken: t } });
      toast(r.status === 'connected' ? (r.message ?? '연결했어요') : (r.message ?? '토큰 확인에 실패했어요'));
      if (r.linked?.length) onLinked(r.linked);
      set(scope, kind, { t: '' });
      load();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return { list, ready, get, val, set, save, saveToken, load, onLinked };
}
export type Conns = ReturnType<typeof useConns>;

function St({ c, empty = '아직 안 넣었어요' }: { c?: Conn; empty?: string }) {
  if (!c) return <span className="m">{empty}</span>;
  return (
    <>
      <span className={`tag ${ST_CLS[c.status] ?? ''}`}>{c.status === 'unchecked' ? '저장됨 · 확인 전' : (CONN_STATUS_LABEL[c.status] ?? c.status)}</span>
      {c.message && <span className="m">{c.message}</span>}
    </>
  );
}

/* 가맹점 한번에 로그인: 본사 + 매장 × 네이버 플레이스 · 인스타 · 스레드 · 카카오톡 채널.
 * '전체 현황'에서 매장 · 채널별 상태를 한눈에 보고, 채널 탭에서 아이디 · 비밀번호 · 공식 토큰 · 맥미니 로그인 · 위치 태그를 한 줄씩 다룬다. */
export type Ch = 'naver_place' | 'instagram' | 'threads' | 'kakao_channel';
/** 인스타그램 글리프 (둥근 사각 카메라) */
const IgGlyph = () => <Icon name="insta" style={{ width: '62%', height: '62%' }} />;
export const CH: { k: Ch; name: string; lg: ReactNode; cls: string; use: string }[] = [
  { k: 'naver_place', name: '네이버 플레이스', lg: 'N', cls: 'nv', use: '개발사 네이버 계정 하나로 모든 매장 스마트플레이스 리뷰 답글을 달아요. 매장은 플레이스 주소(아이디)로 구분하고, 매장마다 개발사 계정을 주인 · 관리자로 초대받아야 해요' },
  { k: 'instagram', name: '인스타그램', lg: <IgGlyph />, cls: 'ig', use: '게시물 올리기 · 댓글 수집 · 답글 · 팔로워 (공식 API 토큰)' },
  { k: 'threads', name: '스레드', lg: '@', cls: 'th', use: '스레드 올리기 · 답글 · 팔로워 (계정마다 공식 토큰)' },
  { k: 'kakao_channel', name: '카카오톡 채널', lg: 'K', cls: 'kk', use: '채널 친구 수 (맥미니가 카카오 관리자센터에 로그인)' },
];
export type Row = { id: string; name: string; s?: Store };
export type Cell = { cls: string; label: string; ok: boolean; na?: boolean };
const thHandle = (u?: string | null) => ((String(u || '').match(/threads\.(?:net|com)\/@?([A-Za-z0-9._]+)/) || [])[1] || '').toLowerCase();
const kkId = (u?: string | null) => (String(u || '').match(/pf\.kakao\.com\/(_[A-Za-z0-9]+)/) || [])[1] || '';
export const handlesOf = (c?: Conn) => (c?.config?.handles ?? '').split(',').filter(Boolean);
export const bad = (c?: Conn) => c?.status === 'login_failed' || c?.status === 'expired' || c?.status === 'revoked';
const connCell = (c?: Conn): Cell =>
  c?.status === 'connected'
    ? { cls: 'grn', label: '연결됨', ok: true }
    : bad(c)
      ? { cls: 'red', label: CONN_STATUS_LABEL[c!.status] ?? '오류', ok: false }
      : { cls: 'yel', label: '저장됨 · 확인 전', ok: false };

/** 토큰 칸: 로그인(OAuth)으로 받은 토큰이면 '로그인 연결됨' */
const tokCell = (c: Conn): Cell => {
  const x = connCell(c);
  return c.via === 'oauth' && x.ok ? { ...x, label: '로그인 연결됨' } : x;
};

/** 개발사 네이버 계정이 관리하는 업체 (서버 GET collector/naver/bizes) */
export type NvBiz = {
  at: string | null;
  bizes: { placeId: string; bizId: string; name: string }[];
  last: { id: string; status: string; error: string | null; finishedAt: string | null } | null;
  stores: { storeId: string; placeId: string | null; managed: boolean | null }[];
};

export function useNvBiz(reload: number) {
  const [v, setV] = useState<NvBiz | null>(null);
  useEffect(() => {
    api<NvBiz>('collector/naver/bizes')
      .then(setV)
      .catch(() => setV(null));
  }, [reload]);
  return v;
}

export function useAcctModel(S: Store[], C: Conns, nv?: NvBiz | null) {
  const rows: Row[] = [{ id: 'hq', name: '개발사' } as Row].concat(S.map((s) => ({ id: s.id, name: s.name, s })));
  const hqIg = C.get('hq', 'instagram');
  /** 본사 페이스북 토큰(EAA)이 다루는 인스타 계정 */
  const hqCovers = hqIg?.hasToken && hqIg.status === 'connected' ? handlesOf(hqIg) : [];
  const igOf = (r: Row) => (r.id === 'hq' ? HQ_IG : igHandle(r.s?.links?.insta));
  const handle = (r: Row, k: Ch) =>
    k === 'instagram'
      ? igOf(r)
      : k === 'threads'
        ? // 스레드 아이디는 인스타 아이디와 같다: 매장 링크에 스레드 주소가 없으면 인스타 아이디로
          thHandle(r.s?.links?.threads) || (r.id === 'hq' ? C.get('hq', 'threads')?.username || HQ_IG : igOf(r))
        : k === 'kakao_channel'
          ? kkId(r.s?.links?.kakao)
          : '';
  const cell = (r: Row, k: Ch): Cell => {
    const c = C.get(r.id, k);
    if (k === 'instagram') {
      if (shared(r.s)) return { cls: 'blu', label: '개발사 인스타로', ok: true, na: true };
      const h = igOf(r);
      if (c?.hasToken) return tokCell(c);
      if (h && hqCovers.includes(h)) return { cls: 'grn', label: '개발사 토큰으로', ok: true };
      if (!h && !c) return { cls: '', label: '인스타 없음', ok: false, na: true };
      if (c?.hasPassword) return { ...connCell(c), label: c.status === 'connected' ? '맥미니 로그인' : '토큰 없음 · 맥미니', ok: false };
      return { cls: 'red', label: '토큰 없음', ok: false };
    }
    if (k === 'threads') {
      if (c?.hasToken) return tokCell(c);
      // 본사 인스타를 같이 쓰는 매장은 스레드도 본사 계정
      if (shared(r.s) && !thHandle(r.s?.links?.threads)) return { cls: 'blu', label: '개발사 스레드로', ok: true, na: true };
      // 매장 스레드 링크가 다른 칸(개발사 칸 등)에 연결된 계정이면 서버는 그 토큰으로 올린다 (아이디로 찾는다)
      const th = handle(r, k)?.toLowerCase();
      const other = th && r.id !== 'hq' ? C.list.find((x) => x.kind === 'threads' && x.scope !== r.id && x.hasToken && x.username?.toLowerCase() === th) : undefined;
      if (other) return other.status === 'connected' ? { cls: 'blu', label: other.scope === 'hq' ? '개발사 스레드로' : '다른 칸 토큰으로', ok: true } : { ...connCell(other), label: other.scope === 'hq' ? '개발사 칸 확인 필요' : '다른 칸 확인 필요' };
      if (!th) return { cls: '', label: '스레드 없음', ok: false, na: true };
      return { cls: 'red', label: '토큰 없음', ok: false };
    }
    if (k === 'naver_place' && r.id !== 'hq') {
      // 매장 칸: 매장 계정은 쓰지 않고, 개발사 계정이 이 플레이스를 관리하는지만 본다
      const x = nv?.stores.find((y) => y.storeId === r.id);
      if (!(x?.placeId ?? r.s?.links?.place)) return { cls: '', label: '플레이스 주소 없음', ok: false, na: true };
      if (x?.managed === true) return { cls: 'grn', label: '연동됨', ok: true };
      if (x?.managed === false) return { cls: 'red', label: '연동 안 됨', ok: false };
      return { cls: 'yel', label: '확인 전', ok: false };
    }
    if (c) return connCell(c);
    if (k === 'kakao_channel' && r.s && !r.s.links?.kakao) return { cls: '', label: '채널 없음', ok: false, na: true };
    return { cls: 'red', label: '안 넣음', ok: false };
  };
  const count = (k: Ch) => {
    const cs = rows.map((r) => cell(r, k)).filter((x) => !x.na || x.ok);
    return { ok: cs.filter((x) => x.ok).length, all: cs.length, bad: cs.filter((x) => x.cls === 'red').length };
  };
  return { rows, hqIg, hqCovers, igOf, handle, cell, count };
}

function AllCard({
  S,
  C,
  mac,
  onMac,
  onLink,
}: {
  S: Store[];
  C: Conns;
  mac: { alive: boolean; profiles: string[] } | null;
  onMac: () => void;
  onLink: SetLink;
}) {
  const [open, setOpen] = useState<{ id: string; k: Ch } | null>(null);
  const M = useAcctModel(S, C);
  const row = open && M.rows.find((r) => r.id === open.id);

  return (
    <div className="card aa" id="acAll">
      <h3>
        가맹점 한번에 로그인{' '}
        <span className="xs mut" style={{ fontWeight: 500 }}>
          네이버 플레이스 · 인스타 · 스레드 · 카카오톡 채널
        </span>
      </h3>
      <div className="xs mut" style={{ margin: '-2px 0 12px' }}>
        칸을 누르면 상세 창에서 아이디 · 비밀번호 · 토큰을 넣고 고쳐요. <b className="grn">초록</b> 연결 · <b className="yel">노랑</b> 확인 전 · <b className="red">빨강</b> 넣어야
        하거나 오류 · 회색 해당 없음
      </div>
      <div className="aa-ovw">
        <div className="aa-ov aa-ovh">
          <span>매장</span>
          {CH.map((x) => {
            const n = M.count(x.k);
            return (
              <span key={x.k}>
                <span className={`aa-lg ${x.cls}`}>{x.lg}</span>
                {x.name}
                <span className="aa-n2">
                  {n.ok}/{n.all}
                </span>
              </span>
            );
          })}
        </div>
        {M.rows.map((r) => (
          <div key={r.id} className={`aa-ov${r.id === 'hq' ? ' hq' : ''}`}>
            <b className="sm">{r.name}</b>
            {CH.map((x) => {
              const v = M.cell(r, x.k);
              return (
                <button key={x.k} className={`aa-pill ${v.cls}`} onClick={() => setOpen({ id: r.id, k: x.k })} title={`${r.name} · ${x.name} 상세`}>
                  {v.label}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="xs mut" style={{ marginTop: 12, lineHeight: 1.55 }}>
        🔒 비밀번호 · 토큰은 서버 키로 암호화해 저장하고 화면 · 기록에는 내보내지 않아요. 저장된 비밀번호는 바꿀 때만 넣어요. 인스타 · 스레드 60일 토큰은 매주 자동으로
        연장해요. 처음 로그인하면 점주님 휴대폰에 승인 알림이 갈 수 있어요.
      </div>
      {open && row && <ChModal r={row} k={open.k} M={M} S={S} C={C} mac={mac} onMac={onMac} onLink={onLink} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** 칸을 눌렀을 때: 그 매장 · 채널의 상세 (입력 · 상태 · 맥미니 로그인 · 토큰 · 위치 태그) */
export type LinkKey = 'place' | 'insta' | 'threads' | 'kakao';
export const LINK_OF: Record<Ch, LinkKey> = { naver_place: 'place', instagram: 'insta', threads: 'threads', kakao_channel: 'kakao' };
export const LINK_PH: Record<LinkKey, string> = {
  place: 'https://m.place.naver.com/restaurant/…',
  insta: 'https://www.instagram.com/아이디/ 또는 @아이디',
  threads: 'https://www.threads.net/@아이디 또는 @아이디',
  kakao: 'https://pf.kakao.com/_xxxx',
};
/** '@아이디' · '아이디'만 넣어도 주소로 바꾼다 (인스타 · 스레드) */
export function normLink(k: LinkKey, v: string) {
  const t = v.trim();
  if (!t || /^https?:\/\//i.test(t)) return t;
  const h = t.replace(/^@/, '').replace(/\/+$/, '');
  if (k === 'insta' && /^[A-Za-z0-9._]+$/.test(h)) return `https://www.instagram.com/${h}/`;
  if (k === 'threads' && /^[A-Za-z0-9._]+$/.test(h)) return `https://www.threads.net/@${h}`;
  return t;
}
export type SetLink = (s: Store, k: LinkKey, v: string) => Promise<boolean>;

/** 매장 링크 (매장 정보의 links). 인스타 · 스레드는 이 아이디로 토큰이 다루는 계정과 짝지어진다 */
function LinkEdit({ s, k, onSave }: { s: Store; k: Ch; onSave: SetLink }) {
  const lk = LINK_OF[k];
  const cur = s.links?.[lk] ?? '';
  const [v, setV] = useState(cur);
  const [busy, setBusy] = useState(false);
  useEffect(() => setV(cur), [cur]);
  const next = normLink(lk, v);
  const save = async () => {
    setBusy(true);
    if (await onSave(s, lk, next)) toast(next ? '링크를 저장했어요' : '링크를 지웠어요');
    setBusy(false);
  };
  return (
    <div className="aa-link">
      <label className="xs b">매장 {k === 'instagram' ? '인스타' : k === 'threads' ? '스레드' : k === 'kakao_channel' ? '카카오톡 채널' : '플레이스'} 링크</label>
      <div className="aa-tk">
        <input value={v} placeholder={LINK_PH[lk]} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && next !== cur && save()} />
        <button className="btn sm" disabled={busy || next === cur} onClick={save}>
          {busy ? '저장 중…' : '링크 저장'}
        </button>
      </div>
      <div className="xs mut">
        {cur ? (
          <>
            지금:{' '}
            <a href={cur} target="_blank" rel="noreferrer">
              {cur}
            </a>
          </>
        ) : (
          '아직 링크가 없어요'
        )}
        {k === 'instagram' && ` · 개발사 인스타를 같이 쓰면 @${HQ_IG}`}
      </div>
    </div>
  );
}

function ChModal({
  r,
  k,
  M,
  S,
  C,
  mac,
  onMac,
  onLink,
  onClose,
}: {
  r: Row;
  k: Ch;
  M: AcctModel;
  S: Store[];
  C: Conns;
  mac: { alive: boolean; profiles: string[] } | null;
  onMac: () => void;
  onLink: SetLink;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const meta = CH.find((x) => x.k === k)!;
  const v = C.val(r.id, k);
  const hasIdPw = k !== 'threads' && !(k === 'instagram' && shared(r.s));
  const dirty = v.u !== undefined || !!v.p;
  const save = async () => {
    setBusy(true);
    const n = await C.save([[r.id, k]]);
    setBusy(false);
    if (n) toast('저장했어요');
  };
  return (
    <Modal
      title={
        <span className="row" style={{ gap: 8, alignItems: 'center' }}>
          <span className={`aa-lg ${meta.cls}`}>{meta.lg}</span>
          {r.name} · {meta.name}
        </span>
      }
      onClose={onClose}
      footer={
        <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end', width: '100%' }}>
          <button className="btn" onClick={onClose}>
            닫기
          </button>
          {hasIdPw && (
            <button className="btn acc" onClick={save} disabled={busy || !dirty}>
              {busy ? '저장 중…' : '아이디 · 비밀번호 저장'}
            </button>
          )}
        </div>
      }
    >
      <div className="xs mut" style={{ marginBottom: 12 }}>
        {meta.use}
      </div>
      {r.s && <LinkEdit s={r.s} k={k} onSave={onLink} />}
      {k === 'instagram' && <IgCoverage M={M} S={S} onLink={onLink} />}
      <div className="aa-modal">
        <ChRow r={r} k={k} M={M} C={C} mac={mac} onMac={onMac} />
      </div>
    </Modal>
  );
}
export type AcctModel = ReturnType<typeof useAcctModel>;

/** 인스타: 본사 페이스북 토큰이 어떤 계정을 다루는지, 매장 링크와 맞는지 */
function IgCoverage({ M, S, onLink }: { M: AcctModel; S: Store[]; onLink: SetLink }) {
  const c = M.hqIg;
  if (!c?.hasToken)
    return (
      <div className="note" style={{ marginBottom: 12 }}>
        개발사 줄에 <b>페이스북 토큰(EAA…)</b>을 넣으면 페이스북 페이지에 연결된 매장 인스타를 한 번에 다뤄요. 매장 인스타 토큰(IGAA…)은 그 매장 줄에 넣어요.
      </div>
    );
  const own = new Map(S.map((s) => [igHandle(s.links?.insta), s.name]));
  own.set(HQ_IG, '개발사');
  const covers = handlesOf(c);
  const stray = covers.filter((h) => !own.has(h));
  const missing = S.filter((s) => {
    const h = igHandle(s.links?.insta);
    return h && !shared(s) && !covers.includes(h) && !M.cell({ id: s.id, name: s.name, s }, 'instagram').ok;
  });
  return (
    <div className="note" style={{ marginBottom: 12 }}>
      <div>
        <b>개발사 페이스북 토큰</b>{' '}
        {c.status === 'connected' ? <span className="tag grn">연결됨</span> : <span className="tag red">{CONN_STATUS_LABEL[c.status] ?? c.status}</span>} 이 토큰으로 잡힌
        인스타 {covers.length}개
      </div>
      <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
        {covers.map((h) => (
          <span key={h} className={`tag ${own.has(h) ? 'grn' : 'yel'}`}>
            @{h} {own.has(h) ? `· ${own.get(h)}` : '· 매장 링크에 없음'}
          </span>
        ))}
      </div>
      {stray.length > 0 && (
        <div className="xs" style={{ marginTop: 6 }}>
          ⚠️ 노란 계정은 어느 매장 링크와도 맞지 않아 매장에 붙지 않아요. <b>다시 확인</b>을 누르면 페이지 이름에 매장 이름이 있는 계정은 인스타 링크가 빈 매장에 자동으로
          붙어요. 남은 계정은 아래에서 매장을 골라 붙여 주세요(그 매장 인스타 링크가 이 계정으로 바뀌어요).
          <div className="grid" style={{ gap: 6, marginTop: 6 }}>
            {stray.map((h) => (
              <label key={h} className="row" style={{ gap: 8 }}>
                <span style={{ minWidth: 160 }}>@{h}</span>
                <select
                  style={{ flex: 1 }}
                  defaultValue=""
                  onChange={async (e) => {
                    const s = S.find((x) => x.id === e.target.value);
                    e.target.value = '';
                    if (!s) return;
                    const cur = igHandle(s.links?.insta);
                    if (cur && !confirm(`${s.name} 인스타 링크가 @${cur} 에서 @${h} 로 바뀌어요. 바꿀까요?`)) return;
                    if (await onLink(s, 'insta', `https://www.instagram.com/${h}/`)) toast(`${s.name}에 @${h} 를 붙였어요`);
                  }}
                >
                  <option value="">매장에 연결…</option>
                  {S.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {igHandle(s.links?.insta) ? ` (지금 @${igHandle(s.links?.insta)})` : ' (링크 없음)'}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>
      )}
      {missing.length > 0 && (
        <div className="xs" style={{ marginTop: 6 }}>
          토큰이 없는 매장: {missing.map((s) => s.name).join(', ')} · 그 매장 인스타를 이 토큰 계정이 관리하는 페이스북 페이지에 연결한 뒤 <b>다시 확인</b>을 누르거나, 매장 줄에
          인스타 토큰을 넣어 주세요.
        </div>
      )}
    </div>
  );
}

/** 채널 탭의 한 줄: 매장 · 입력 · 상태와 할 일 */
function ChRow({
  r,
  k,
  M,
  C,
  mac,
  onMac,
}: {
  r: Row;
  k: Ch;
  M: AcctModel;
  C: Conns;
  mac: { alive: boolean; profiles: string[] } | null;
  onMac: () => void;
}) {
  const c = C.get(r.id, k);
  const v = C.val(r.id, k);
  const h = M.handle(r, k);
  const cell = M.cell(r, k);
  const tokenable = k === 'instagram' || k === 'threads';
  const sharedIg = k === 'instagram' && shared(r.s);
  const def = k === 'instagram' ? (h && h !== HQ_IG) || r.id === 'hq' ? h : '' : '';
  const [busy, setBusy] = useState(false);
  const recheck = async () => {
    setBusy(true);
    try {
      const x = await api<Conn>('connections/token/recheck', { method: 'PUT', body: { kind: k, scope: r.id } });
      toast(x.message ?? '다시 확인했어요');
      if (x.linked?.length) C.onLinked(x.linked);
      C.load();
    } catch (e) {
      toast((e as Error).message);
    }
    setBusy(false);
  };
  const idpw = (ph: string) => (
    <div className="aa-in">
      <input
        value={v.u ?? c?.username ?? def}
        onChange={(e) => C.set(r.id, k, { u: e.target.value })}
        placeholder={ph}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <input
        type="password"
        value={v.p ?? ''}
        onChange={(e) => C.set(r.id, k, { u: v.u ?? c?.username ?? def, p: e.target.value })}
        placeholder={c?.hasPassword ? '저장됨 · 바꿀 때만' : '비밀번호'}
        autoComplete="new-password"
      />
    </div>
  );
  const token = (
    <div className="aa-tk">
      <input
        type="password"
        autoComplete="off"
        placeholder={
          k === 'threads'
            ? c?.hasToken
              ? '토큰 저장됨 · 바꿀 때만'
              : '스레드 장기 토큰'
            : c?.hasToken
              ? '토큰 저장됨 · 바꿀 때만'
              : r.id === 'hq'
                ? '페이스북 토큰 (EAA…) 또는 인스타 토큰 (IGAA…)'
                : '인스타 토큰 (IGAA…)'
        }
        value={v.t ?? ''}
        onChange={(e) => C.set(r.id, k, { t: e.target.value })}
      />
      <button className="btn sm" disabled={!v.t?.trim()} onClick={() => C.saveToken(r.id, k as 'instagram' | 'threads')}>
        확인 · 저장
      </button>
    </div>
  );

  let input: ReactNode;
  if (sharedIg) input = <div className="xs mut aa-pad">@{HQ_IG} 로 개발사와 같이 관리해요</div>;
  else if (k === 'threads') input = token;
  else if (k === 'instagram')
    input = (
      <>
        {token}
        {!c?.hasToken && cell.label === '개발사 토큰으로' ? null : (
          <details className="aa-more">
            <summary>맥미니 로그인용 아이디 · 비밀번호 {c?.hasPassword ? '(저장됨)' : '(토큰이 없을 때만)'}</summary>
            {idpw('인스타 아이디 (@ 없이)')}
          </details>
        )}
      </>
    );
  else if (k === 'naver_place') input = idpw(r.id === 'hq' ? '개발사 네이버 아이디' : '매장 네이버 아이디 (없으면 비워 둠)');
  else input = idpw('카카오 아이디 (이메일 · 전화)');

  const macKind = k === 'naver_place' || (k === 'instagram' && !c?.hasToken && !sharedIg && cell.label !== '개발사 토큰으로') ? (k as 'naver_place' | 'instagram') : null;

  return (
    <div id={`aa-${k}-${r.id}`} className={`aa-r aa-g3${r.id === 'hq' ? ' hq' : ''}`}>
      <div className="aa-n">
        <b>{r.name}</b>
        <div className="xs mut">
          {h ? (k === 'kakao_channel' ? `채널 ${h}` : `@${h}`) : k === 'naver_place' ? (r.s?.links?.place ? '플레이스 있음' : r.id === 'hq' ? '개발사 통합 계정' : '') : ''}
        </div>
      </div>
      <div>{input}</div>
      <div className="aa-st2">
        <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
          <span className={`tag ${cell.cls}`}>{cell.label}</span>
          {c?.hasToken && <span className="tag blu">토큰 있음</span>}
          {macKind && <MacLogin scope={r.id} kind={macKind} own={!!c?.username} bad={bad(c)} mac={mac} />}
          {tokenable && c?.hasToken && (
            <button className="btn sm ghost" disabled={busy} onClick={recheck} title="저장된 토큰을 Meta 에 다시 물어봐요 (페이지에 매장을 새로 연결했을 때)">
              {busy ? '확인 중…' : '다시 확인'}
            </button>
          )}
        </div>
        {c?.message && <div className="xs mut aa-msg">{c.message}</div>}
        {c?.checkedAt && <div className="xs mut">확인 {new Date(c.checkedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>}
        {macKind && c?.hasPassword && mac?.alive && (
          <MacLoginButton
            scope={r.id}
            kind={macKind}
            onDone={() => {
              C.load();
              onMac();
            }}
          />
        )}
        {k === 'instagram' && !sharedIg && h && <IgLocation handle={h} scope={r.id} />}
      </div>
    </div>
  );
}

/** 매장 계정 로그인 창 (기존 acctBulk): 매장마다 네이버 · 인스타 · 제때 */
function BulkModal({ S, C, onClose }: { S: Store[]; C: Conns; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const box = (scope: string, kind: Kind, title: string, ph: string, off?: string) => {
    const c = C.get(scope, kind);
    const v = C.val(scope, kind);
    return (
      <div className="bk-f">
        <div className="xs b" style={{ marginBottom: 4 }}>
          {title}
        </div>
        {off ? (
          <div className="xs mut" style={{ padding: '10px 0' }}>
            {off}
          </div>
        ) : (
          <>
            <input autoComplete="off" autoCapitalize="off" placeholder={ph} value={v.u ?? c?.username ?? ''} onChange={(e) => C.set(scope, kind, { u: e.target.value })} />
            <input
              type="password"
              autoComplete="new-password"
              placeholder={c?.hasPassword ? '저장됨 · 바꿀 때만' : '비밀번호'}
              value={v.p ?? ''}
              onChange={(e) => C.set(scope, kind, { u: v.u ?? c?.username ?? '', p: e.target.value })}
            />
            <div className="xs" style={{ marginTop: 4 }}>
              <St c={c} empty="계정 없음" />
            </div>
          </>
        )}
      </div>
    );
  };
  const kindsOf = (sid: string): Kind[] => (sid === 'hq' ? ['naver_place', 'instagram'] : ['naver_place', 'instagram', 'jette']);
  const saveCard = async (sid: string) => {
    setBusy(true);
    const n = await C.save(kindsOf(sid).map((k) => [sid, k] as [string, Kind]));
    setBusy(false);
    toast(n ? `${n}개 계정을 저장했어요` : '바뀐 계정이 없어요');
  };
  const saveAll = async () => {
    setBusy(true);
    const n = await C.save(['hq', ...S.map((s) => s.id)].flatMap((sid) => kindsOf(sid).map((k) => [sid, k] as [string, Kind])));
    setBusy(false);
    toast(n ? `${n}개 계정을 저장했어요` : '바뀐 계정이 없어요');
  };
  const card = (sid: string, name: string, sub: string, fields: ReactNode) => (
    <div key={sid} className={`card bk-c${sid === 'hq' ? ' bk-hq' : ''}`}>
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        <b style={{ fontSize: 15.5 }}>{name}</b>
        {sub && <span className="xs mut">{sub}</span>}
        <span className="grow" />
        {sid !== 'hq' && <span className="tag grn">계정 사용 동의 완료</span>}
        <button className="btn sm acc" onClick={() => saveCard(sid)} disabled={busy}>
          저장
        </button>
      </div>
      <div className="bk-g">{fields}</div>
    </div>
  );
  return (
    <Modal
      title="매장 계정 로그인"
      wide
      onClose={onClose}
      footer={
        <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose}>
            닫기
          </button>
          <button className="btn acc" onClick={saveAll} disabled={busy}>
            입력한 것 모두 저장
          </button>
        </div>
      }
    >
      <div className="note" style={{ margin: '6px 0 12px' }}>
        <b>점주와 통화하면서 한 곳씩:</b> 매장 카드에 아이디 · 비밀번호를 넣고 <b>저장</b>을 누르세요. 수집기가 로그인해 보면 결과가 카드에 떠요. <b>승인 대기</b>가 뜨면 점주에게
        휴대폰 로그인 알림을 승인해 달라고 하세요.
      </div>
      <div style={{ padding: 2 }}>
        {card(
          'hq',
          '개발사 (통합)',
          '매장 계정과 오갈 때 필요 · 먼저 넣어 주세요',
          <>
            {box('hq', 'naver_place', '네이버', '개발사 네이버 아이디')}
            {box('hq', 'instagram', '인스타', '개발사 인스타')}
            {box('hq', 'jette', '제때', '', '개발사 제때는 연동 메뉴에서 관리해요')}
          </>,
        )}
        {S.map((s) =>
          card(
            s.id,
            s.name,
            '',
            <>
              {box(s.id, 'naver_place', '네이버 스마트플레이스', '네이버 아이디')}
              {box(
                s.id,
                'instagram',
                `인스타${s.links?.insta ? ` @${igHandle(s.links.insta)}` : ''}`,
                '인스타 아이디',
                shared(s) ? '개발사 인스타로 같이 관리' : s.links?.insta ? '' : '매장 인스타 없음',
              )}
              {box(s.id, 'jette', '제때 (발주 자동 입력)', '제때 아이디')}
            </>,
          ),
        )}
      </div>
      <div className="xs mut" style={{ marginTop: 8 }}>
        비밀번호는 서버 키로 암호화돼요. 저장된 비밀번호는 다시 넣지 않아도 돼요. 네이버 = 리뷰 답글 · 인스타 = 댓글 · 제때 = 점주 앱 발주 자동 입력.
      </div>
    </Modal>
  );
}

/** 맥미니 수집기에 로그인돼 있는 프로필 (스마트플레이스 답글 등록에 쓴다) */
export function useMacProfiles(reload: number) {
  const [v, setV] = useState<{ alive: boolean; profiles: string[] } | null>(null);
  useEffect(() => {
    api<{ alive: boolean; profiles: string[] }>('collector/profiles')
      .then(setV)
      .catch(() => setV(null));
  }, [reload]);
  return v;
}

/** '맥미니에서 로그인': 저장된 네이버 계정으로 맥미니 브라우저에 로그인시키고 끝날 때까지 지켜본다 */
function MacLoginButton({ scope, kind, onDone }: { scope: string; kind: MacKind; onDone: () => void }) {
  const { run, msg, challenge, start, answer } = useMacLogin(scope, kind, onDone);
  return (
    <div style={{ marginTop: 10 }}>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn sm" style={{ flex: 1, justifyContent: 'center' }} disabled={run} onClick={() => start(false)}>
          {run ? '맥미니 로그인 중…' : '맥미니에서 로그인'}
        </button>
        <button
          className="btn sm ghost"
          style={{ flex: 1, justifyContent: 'center' }}
          disabled={run}
          title="자동 로그인이 막힐 때: 맥미니에 로그인 창만 열고, 화면 공유로 직접 입력해요"
          onClick={() => start(true)}
        >
          직접 로그인 (창만 열기)
        </button>
      </div>
      {challenge && <MacChallengeBox c={challenge} onAnswer={answer} />}
      {msg && (
        <div className="xs mut" style={{ marginTop: 6 }}>
          {msg}
        </div>
      )}
    </div>
  );
}

/** 네이버 카드: 답글 등록에 어느 계정을 쓰는지, 맥미니에 로그인돼 있는지 */
function MacLogin({ scope, kind, own, bad, mac }: { scope: string; kind: 'naver_place' | 'instagram'; own: boolean; bad: boolean; mac: { alive: boolean; profiles: string[] } | null }) {
  if (!mac) return null;
  if (kind === 'naver_place' && scope !== 'hq' && !own) return <span className="tag">답글은 개발사 네이버 계정으로 등록</span>;
  if (kind === 'instagram' && !own) return null;
  const prof = `${kind === 'instagram' ? 'instagram' : 'naver'}/${scope}`;
  if (!mac.alive) return <span className="tag red">맥미니 수집기 꺼짐</span>;
  return mac.profiles.includes(prof) && !bad ? (
    <span className="tag grn">맥미니 로그인됨</span>
  ) : (
    <span className="tag yel" title={`'맥미니에서 로그인' 버튼을 누르거나, 맥미니에서: npm run login -- <브랜드>/${prof} ${kind === 'instagram' ? 'https://www.instagram.com/accounts/login/' : 'https://new.smartplace.naver.com'}`}>
      맥미니 로그인 필요
    </span>
  );
}

/** 인스타 위치 태그: 게시물을 올릴 때 붙일 장소 (주소가 있는 페이스북 페이지) */
export interface IgPlace {
  id: string;
  name: string | null;
}
export interface IgLoc {
  handle: string;
  setting: { place?: IgPlace | null; off?: boolean } | null;
  auto: IgPlace | null;
  hasToken: boolean;
}
function IgLocation({ handle, scope }: { handle: string; scope: string }) {
  const [d, setD] = useState<IgLoc | null>(null);
  const [inp, setInp] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setD(null);
    api<IgLoc>(`mkt/ig-location?handle=${encodeURIComponent(handle)}`)
      .then(setD)
      .catch(() => setD(null));
  }, [handle]);
  const save = async (body: { place?: string; off?: boolean }) => {
    setBusy(true);
    try {
      const r = await api<IgLoc>('mkt/ig-location', { method: 'PUT', body: { handle, storeId: scope, ...body } });
      setD(r);
      setInp('');
      toast(r.setting?.off ? '위치를 붙이지 않아요' : r.setting?.place ? '위치를 저장했어요' : '자동으로 바꿨어요');
    } catch (e) {
      toast((e as Error).message);
    }
    setBusy(false);
  };
  const s = d?.setting;
  const nm = (p: IgPlace) => p.name ?? `페이지 ${p.id}`;
  const now = !d
    ? '불러오는 중…'
    : s?.off
      ? '안 붙임'
      : s?.place
        ? `📍 ${nm(s.place)} (직접 고름)`
        : d.auto
          ? `📍 ${nm(d.auto)} (연결된 페이지 주소 · 자동)`
          : '아직 없음 · 연결된 페이스북 페이지에 주소가 없어요';
  return (
    <details style={{ marginTop: 10 }}>
      <summary className="xs mut" style={{ cursor: 'pointer' }}>
        게시물 위치 태그 · {now}
      </summary>
      <div className="xs mut" style={{ margin: '6px 0 2px', lineHeight: 1.5 }}>
        @{handle} 로 올리는 피드 · 릴스에 매장 위치를 붙여요(스토리 제외). 인스타 위치는 주소가 등록된 페이스북 페이지예요. 페이스북 토큰으로 연결된 계정은 그 페이지 주소를 자동으로 써요.
        다른 장소를 쓰려면 페이스북 페이지 주소(facebook.com/…)나 숫자 ID 를 넣어 주세요.
      </div>
      <input
        placeholder="facebook.com/매장페이지 또는 숫자 ID"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        style={{ width: '100%', margin: '6px 0' }}
        value={inp}
        onChange={(e) => setInp(e.target.value)}
      />
      <div className="row wrap" style={{ gap: 6 }}>
        <button className="btn sm" disabled={busy || !inp.trim()} onClick={() => save({ place: inp })}>
          확인 · 저장
        </button>
        {(s?.place || s?.off) && (
          <button className="btn sm" disabled={busy} onClick={() => save({})}>
            자동으로
          </button>
        )}
        {!s?.off && (
          <button className="btn sm" disabled={busy} onClick={() => save({ off: true })}>
            안 붙이기
          </button>
        )}
      </div>
    </details>
  );
}

export function AcctTab({ rows, bulk, onBulk }: { rows: Store[] | null; bulk: boolean; onBulk: (on: boolean) => void }) {
  // 상세 창에서 고친 매장 링크는 바로 표에 반영 (매장 목록을 다시 받지 않음)
  const [ed, setEd] = useState<Record<string, Store['links']>>({});
  const S = openStores(rows).map((s) => (s.id in ed ? { ...s, links: ed[s.id] } : s));
  const C = useConns((l) => {
    // 서버가 채운 매장 링크를 표에 바로 반영
    setEd((x) => {
      const n = { ...x };
      for (const it of l) {
        const s = S.find((y) => y.id === it.storeId);
        n[it.storeId] = { ...((n[it.storeId] ?? s?.links ?? {}) as Record<string, string>), [it.key]: it.url };
      }
      return n;
    });
    setTimeout(() => toast(`매장 링크 ${l.length}개를 채웠어요: ${l.map((x) => x.store).join(', ')}`), 1500);
  });
  const setLink: SetLink = async (s, k, v) => {
    const links = { ...(s.links ?? {}) } as Record<string, string>;
    if (v) links[k] = v;
    else delete links[k];
    try {
      await api(`stores/${s.id}`, { method: 'PATCH', body: { links } });
      setEd((x) => ({ ...x, [s.id]: links }));
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    }
  };
  const [macKey, setMacKey] = useState(0);
  const mac = useMacProfiles(macKey);

  // 저장된 계정을 받기 전에는 계정 표 모양 뼈대 (빈 칸을 '연결 안 됨'으로 잘못 보이지 않게)
  if (!C.ready) return <SkTable rows={8} cols={5} />;
  return (
    <>
      <SyncBar onReload={C.load} />
      <AllCard S={S} C={C} mac={mac} onMac={() => setMacKey((x) => x + 1)} onLink={setLink} />
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
        <button className="btn sm" onClick={() => onBulk(true)}>
          매장 카드로 넣기 (네이버 · 인스타 · 제때)
        </button>
      </div>
      {bulk && <BulkModal S={S} C={C} onClose={() => onBulk(false)} />}
    </>
  );
}
