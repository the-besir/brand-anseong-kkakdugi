'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { CONN_STATUS_LABEL, type ConnStatus } from '@the-besir/shared';
import { Modal, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { SyncBar, igHandle, openStores, type Store } from './common';

/* 계정 · 로그인 (기존 mktAcct + acAllCard + acctBulk). 아이디 · 비밀번호와 공식 API 토큰은 api/v1/connections 에 암호화해 저장한다.
 * 점주 외부 계정 사용은 2026-12-15 에 모두 동의 완료로 정했다(동의서 서명 요청 버튼은 뺐다). */

type Kind = 'naver_place' | 'instagram' | 'threads' | 'kakao_channel' | 'jette';
interface Conn {
  id: string;
  kind: string;
  scope: string;
  username: string | null;
  hasPassword: boolean;
  hasToken: boolean;
  status: ConnStatus;
  message: string | null;
  checkedAt: string | null;
}
const HQ_IG = 'ggagdugi.official';
const shared = (s?: Store) => !!s && igHandle(s.links?.insta) === HQ_IG;
const k$ = (scope: string, kind: Kind) => `${scope}:${kind}`;
const ST_CLS: Record<string, string> = { connected: 'grn', login_failed: 'red', expired: 'red', revoked: 'red', unchecked: '' };

/** 저장된 계정 목록 + 칸 입력값 + 저장 */
function useConns() {
  const [list, setList] = useState<Conn[]>([]);
  const [inp, setInp] = useState<Record<string, { u?: string; p?: string; t?: string }>>({});
  const load = useCallback(() => {
    api<Conn[]>('connections')
      .then(setList)
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(load, [load]);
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
      set(scope, kind, { t: '' });
      load();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return { list, get, val, set, save, saveToken, load };
}
type Conns = ReturnType<typeof useConns>;

function St({ c, empty = '아직 안 넣었어요' }: { c?: Conn; empty?: string }) {
  if (!c) return <span className="m">{empty}</span>;
  return (
    <>
      <span className={`tag ${ST_CLS[c.status] ?? ''}`}>{c.status === 'unchecked' ? '저장됨 · 확인 전' : (CONN_STATUS_LABEL[c.status] ?? c.status)}</span>
      {c.message && <span className="m">{c.message}</span>}
    </>
  );
}

/** 가맹점 한번에 로그인 (네이버 플레이스 · 인스타) */
function AllCard({ S, C }: { S: Store[]; C: Conns }) {
  const [busy, setBusy] = useState(false);
  type Row = { id: string; name: string; sub?: string; s?: Store };
  const rows: Row[] = [{ id: 'hq', name: '본사', sub: '본사 통합 계정' } as Row].concat(S.map((s) => ({ id: s.id, name: s.name, s })));
  const cell = (kind: 'naver_place' | 'instagram', r: Row) => {
    const c = C.get(r.id, kind);
    const v = C.val(r.id, kind);
    const hd = r.s ? igHandle(r.s.links?.insta) : '';
    const def = kind === 'instagram' ? (r.id === 'hq' ? HQ_IG : hd && hd !== HQ_IG ? hd : '') : '';
    const sharedIg = kind === 'instagram' && shared(r.s);
    const ph = kind === 'naver_place' ? (r.id === 'hq' ? '본사 네이버 아이디' : '네이버 아이디') : '인스타 아이디 (@ 없이)';
    return (
      <div>
        <div className="aa-lb">
          <span className={`aa-lg ${kind === 'naver_place' ? 'nv' : 'ig'}`}>{kind === 'naver_place' ? 'N' : 'IG'}</span>
          {kind === 'naver_place' ? '네이버 플레이스' : '인스타그램'}
        </div>
        {sharedIg ? (
          <div className="aa-st">
            <span className="tag">본사 인스타</span>
            <span className="m">@{HQ_IG}로 같이 관리</span>
          </div>
        ) : (
          <>
            <div className="aa-in">
              <input
                value={v.u ?? c?.username ?? def}
                onChange={(e) => C.set(r.id, kind, { u: e.target.value })}
                placeholder={ph}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
              />
              <input
                type="password"
                value={v.p ?? ''}
                onChange={(e) => C.set(r.id, kind, { u: v.u ?? c?.username ?? def, p: e.target.value })}
                placeholder={c?.hasPassword ? '저장됨 · 바꿀 때만' : '비밀번호'}
                autoComplete="new-password"
              />
            </div>
            <div className="aa-st">
              <St c={c} empty={kind === 'instagram' && r.s && !r.s.links?.insta ? '매장 인스타 없음 · 새로 만들면 넣어 주세요' : undefined} />
            </div>
          </>
        )}
      </div>
    );
  };
  const nNv = rows.filter((r) => C.get(r.id, 'naver_place')).length;
  const igRows = rows.filter((r) => !shared(r.s) && (r.id === 'hq' || r.s?.links?.insta));
  const nIg = igRows.filter((r) => C.get(r.id, 'instagram')).length;
  const saveAll = async () => {
    setBusy(true);
    const n = await C.save(rows.flatMap((r) => [[r.id, 'naver_place'] as [string, Kind], [r.id, 'instagram'] as [string, Kind]]));
    setBusy(false);
    toast(n ? `${n}개 계정을 저장했어요` : '바뀐 계정이 없어요');
  };
  return (
    <div className="card aa" id="acAll">
      <h3>
        가맹점 한번에 로그인{' '}
        <span className="xs mut" style={{ fontWeight: 500 }}>
          네이버 플레이스 · 인스타
        </span>
      </h3>
      <div className="xs mut" style={{ margin: '-2px 0 12px' }}>
        매장마다 아이디 · 비밀번호를 넣고 맨 아래 <b>모두 저장</b>을 한 번만 누르세요. 저장된 비밀번호는 다시 안 넣어도 돼요.
      </div>
      <div className="aa-h">
        <span>매장</span>
        <span>
          <span className="aa-lg nv">N</span>네이버 플레이스
        </span>
        <span>
          <span className="aa-lg ig">IG</span>인스타그램
        </span>
      </div>
      {rows.map((r) => (
        <div key={r.id} className={`aa-r${r.id === 'hq' ? ' hq' : ''}`}>
          <div className="aa-n">
            <b>{r.name}</b>
            {r.sub && <div className="xs mut">{r.sub}</div>}
          </div>
          {cell('naver_place', r)}
          {cell('instagram', r)}
        </div>
      ))}
      <div className="aa-f">
        <button className="btn acc" onClick={saveAll} disabled={busy}>
          {busy ? '저장 중…' : '모두 저장'}
        </button>
        <span className="aa-cnt">
          네이버 <b>{nNv}</b>/{rows.length} · 인스타 <b>{nIg}</b>/{igRows.length} 저장
        </span>
      </div>
      <div className="xs mut" style={{ marginTop: 10, lineHeight: 1.5 }}>
        🔒 비밀번호는 서버 키로 암호화해 저장하고 화면 · 기록에는 내보내지 않아요. 로그인 확인 결과는 네이버 · 인스타 수집기가 로그인할 때 여기에 떠요. 처음엔 점주님
        휴대폰에 로그인 승인 알림이 갈 수 있어요.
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
          '본사 (통합)',
          '매장 계정과 오갈 때 필요 · 먼저 넣어 주세요',
          <>
            {box('hq', 'naver_place', '네이버', '본사 네이버 아이디')}
            {box('hq', 'instagram', '인스타', '본사 인스타')}
            {box('hq', 'jette', '제때', '', '본사 제때는 연동 메뉴에서 관리해요')}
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
                shared(s) ? '본사 인스타로 같이 관리' : s.links?.insta ? '' : '매장 인스타 없음',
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
function useMacProfiles(reload: number) {
  const [v, setV] = useState<{ alive: boolean; profiles: string[] } | null>(null);
  useEffect(() => {
    api<{ alive: boolean; profiles: string[] }>('collector/profiles')
      .then(setV)
      .catch(() => setV(null));
  }, [reload]);
  return v;
}

/** '맥미니에서 로그인': 저장된 네이버 계정으로 맥미니 브라우저에 로그인시키고 끝날 때까지 지켜본다 */
function MacLoginButton({ scope, kind, onDone }: { scope: string; kind: 'naver_place' | 'instagram'; onDone: () => void }) {
  const [msg, setMsg] = useState('');
  const [run, setRun] = useState(false);
  const start = async (manual = false) => {
    setRun(true);
    setMsg(manual ? '맥미니에 로그인 창을 열어요. 20초 안에 떠요. 화면 공유로 맥미니에 들어가 직접 로그인해 주세요 (로그인 상태 유지 체크)' : '맥미니에 요청했어요. 20초 안에 시작해요…');
    try {
      const { jobId } = await api<{ jobId: string }>('collector/login', { method: 'POST', body: { scope, kind, manual } });
      for (let i = 0; i < 100; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const j = await api<{ status: string; error: string | null; result: { already?: boolean } | null }>(`collector/login/${jobId}`);
        if (j.status === 'DONE') {
          toast(j.result?.already ? '이미 로그인돼 있어요' : '맥미니 로그인 완료');
          setMsg('');
          break;
        }
        if (j.status === 'FAILED' || j.status === 'CANCELED') {
          setMsg(j.error ?? '로그인하지 못했어요');
          break;
        }
        if (j.status !== 'QUEUED' && !manual) setMsg(kind === 'instagram' ? '로그인 중이에요 (4분 안에). 인스타가 보안 코드(문자 · 이메일)나 본인 확인을 요구하면, 맥미니 화면을 화면 공유로 열어 코드를 넣어 주세요' : '로그인 중이에요 (4분 안에). 계정 주인 휴대폰에 네이버 승인 요청이 오면 승인하고, 맥미니 화면에 자동입력 방지 문자가 뜨면 화면 공유로 문자만 넣고 로그인을 눌러 주세요');
      }
    } catch (e) {
      setMsg((e as Error).message);
    }
    setRun(false);
    onDone();
  };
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
  if (kind === 'naver_place' && scope !== 'hq' && !own) return <span className="tag">답글은 본사 네이버 계정으로 등록</span>;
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

const KINDS = [
  ['naver_place', '네이버', 'nv', 'N', '네이버 아이디', '스마트플레이스 리뷰 답글'],
  ['instagram', '인스타그램', 'ig', 'IG', '인스타 아이디', '댓글 · 답글 · 팔로워'],
  ['threads', '스레드', 'th', '@', '인스타 아이디', '인스타 계정으로 로그인돼요'],
  ['kakao_channel', '카카오톡 채널', 'kk', 'K', '카카오 아이디 (이메일/전화)', '채널 친구 수 · 관리자센터'],
] as const;

/** 인스타 위치 태그: 게시물을 올릴 때 붙일 장소 (주소가 있는 페이스북 페이지) */
interface IgPlace {
  id: string;
  name: string | null;
}
interface IgLoc {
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
  const S = openStores(rows);
  const C = useConns();
  const [macKey, setMacKey] = useState(0);
  const mac = useMacProfiles(macKey);
  const [sc, setSc] = useState('hq');
  const st = sc === 'hq' ? undefined : S.find((s) => s.id === sc);
  const [busy, setBusy] = useState(false);

  return (
    <>
      <SyncBar onReload={C.load} />
      <AllCard S={S} C={C} />
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
        <button className="btn sm" onClick={() => onBulk(true)}>
          매장 카드로 넣기 (네이버 · 인스타 · 제때)
        </button>
      </div>
      <div className="dxh" style={{ marginTop: 22 }}>
        계정 하나씩 · 스레드 · 카카오톡
      </div>
      <div className="acs">
        <span className="xs mut" style={{ marginRight: 4 }}>
          누구 계정?
        </span>
        {([['hq', '본사']] as [string, string][]).concat(S.map((s) => [s.id, s.name.length > 2 ? s.name.replace(/점$/, '') : s.name])).map(([v, n]) => (
          <button key={v} className={sc === v ? 'on' : ''} onClick={() => setSc(v)}>
            {n}
          </button>
        ))}
      </div>
      <div className="acg acg4">
        {KINDS.map(([kind, title, cls, lg, ph, desc]) => {
          const c = C.get(sc, kind);
          const v = C.val(sc, kind);
          const nw =
            st && ((kind !== 'naver_place' && kind !== 'kakao_channel' && !st.links?.insta) || kind === 'kakao_channel')
              ? kind === 'kakao_channel'
                ? '매장 카카오 채널을 새로 만들었다면 그 계정을 넣어 주세요'
                : '아직 매장 인스타가 없어요 · 새로 만든 계정을 넣으면 연결돼요'
              : '';
          // 공식 API 토큰: 인스타 · 스레드 모두 본사 · 매장마다 넣을 수 있다
          const tokenable = kind === 'threads' || kind === 'instagram';
          return (
            <div key={`${sc}-${kind}`} className={`card acc-card ${cls}C`}>
              <div className="pf">
                <div className={`lg ${cls}`}>{lg}</div>
                <div className="grow">
                  <b style={{ fontSize: 16 }}>{title}</b>
                  <div className="xs mut">{desc}</div>
                </div>
              </div>
              {nw && (
                <div className="xs" style={{ margin: '-4px 0 10px', padding: '8px 10px', borderRadius: 10, background: 'rgba(255,138,61,.12)', color: '#c2410c' }}>
                  ✨ {nw}
                </div>
              )}
              <div className="row wrap" style={{ gap: 8, marginBottom: 12, alignItems: 'flex-start' }}>
                <St c={c} empty="아직 저장된 계정이 없어요" />
                {c?.hasToken && <span className="tag blu">API 토큰 있음</span>}
                {/* 인스타는 공식 토큰이 있으면 맥미니 로그인이 필요 없다 */}
                {(kind === 'naver_place' || (kind === 'instagram' && !c?.hasToken)) && (
                  <MacLogin scope={sc} kind={kind} own={!!c?.username} bad={c?.status === 'expired' || c?.status === 'login_failed'} mac={mac} />
                )}
              </div>
              <label className="xs mut">아이디</label>
              <input
                placeholder={ph}
                autoComplete="off"
                autoCapitalize="off"
                style={{ width: '100%', margin: '4px 0 10px' }}
                value={v.u ?? c?.username ?? ''}
                onChange={(e) => C.set(sc, kind, { u: e.target.value })}
              />
              <label className="xs mut">비밀번호</label>
              <input
                type="password"
                placeholder={c?.hasPassword ? '저장됨 · 바꿀 때만' : '비밀번호'}
                autoComplete="new-password"
                style={{ width: '100%', margin: '4px 0 12px' }}
                value={v.p ?? ''}
                onChange={(e) => C.set(sc, kind, { u: v.u ?? c?.username ?? '', p: e.target.value })}
              />
              <button
                className="btn acc"
                style={{ width: '100%', justifyContent: 'center', padding: 12 }}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const n = await C.save([[sc, kind]]);
                  setBusy(false);
                  if (n) toast('저장했어요');
                }}
              >
                저장
              </button>
              {(kind === 'naver_place' || (kind === 'instagram' && !c?.hasToken)) && c?.hasPassword && mac?.alive && (
                <MacLoginButton
                  scope={sc}
                  kind={kind}
                  onDone={() => {
                    C.load();
                    setMacKey((x) => x + 1);
                  }}
                />
              )}
              {tokenable && (
                <details style={{ marginTop: 10 }}>
                  <summary className="xs mut" style={{ cursor: 'pointer' }}>
                    공식 API 토큰 {c?.hasToken ? '바꾸기' : '넣기'} ({kind === 'instagram' ? '게시물 올리기 · 댓글 수집 · 답글' : '스레드 올리기 · 답글'})
                  </summary>
                  {kind === 'instagram' && (
                    <div className="xs mut" style={{ margin: '6px 0 2px', lineHeight: 1.5 }}>
                      이 {sc === 'hq' ? '본사' : '매장'} 인스타 계정의 토큰(IGAA…)을 넣어요. 본사 페이스북 토큰(EAA…)을 본사에 넣으면 페이지에 연결된 매장 계정을 한 번에 다뤄요. 둘 다
                      있으면 매장 토큰을 먼저 써요. 토큰이 있으면 맥미니 로그인 없이 공식 API 로 답글을 달아요.
                    </div>
                  )}
                  <input
                    type="password"
                    placeholder={kind === 'instagram' ? '인스타 토큰 (IGAA…) 또는 페이스북 토큰 (EAA…)' : '스레드 장기 토큰'}
                    autoComplete="off"
                    style={{ width: '100%', margin: '6px 0' }}
                    value={v.t ?? ''}
                    onChange={(e) => C.set(sc, kind, { t: e.target.value })}
                  />
                  <button className="btn sm" onClick={() => C.saveToken(sc, kind)}>
                    토큰 확인 · 저장
                  </button>
                </details>
              )}
              {kind === 'instagram' && !shared(st) && (c?.username || (sc === 'hq' ? HQ_IG : igHandle(st?.links?.insta))) && (
                <IgLocation handle={(c?.username || (sc === 'hq' ? HQ_IG : igHandle(st?.links?.insta))).replace(/^@/, '')} scope={sc} />
              )}
            </div>
          );
        })}
      </div>
      <div className="note" style={{ marginTop: 14 }}>
        <span className="lock">🔒</span> 아이디 · 비밀번호는 네이버 리뷰 답글 · 수집처럼 공식 API 가 없는 곳에 쓰고, 인스타 · 스레드 올리기는 <b>공식 API 토큰</b>으로 해요. 인스타 ·
        스레드 토큰은 본사 · 매장마다 넣을 수 있어요(매장 탭을 골라 그 매장 카드에). 인스타는 본사 페이스북 페이지에 매장 계정을 연결해 두면 본사 토큰 하나로도 돼요. 인스타 · 스레드 60일 토큰은
        매주 자동으로 연장해요.
      </div>
      {bulk && <BulkModal S={S} C={C} onClose={() => onBulk(false)} />}
    </>
  );
}
