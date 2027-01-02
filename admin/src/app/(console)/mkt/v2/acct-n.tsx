'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CONN_STATUS_LABEL } from '@the-besir/shared';
import { Icon, TbSection, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { ChannelMark } from '@/components/channel-mark';
import { useOption } from '@/design/options';
import { storeShort } from '@/design/brand';
import { igHandle, openStores, type Store } from '../common';
import {
  CH,
  HQ_IG,
  LINK_OF,
  LINK_PH,
  bad,
  handlesOf,
  normLink,
  shared,
  useAcctModel,
  useConns,
  useMacProfiles,
  useNvBiz,
  type AcctModel,
  type Cell,
  type Ch,
  type Conn,
  type Conns,
  type IgLoc,
  type IgPlace,
  type Kind,
  type NvBiz,
  type Row,
  type SetLink,
} from '../acct';
import {
  MktAlert,
  MktDialog,
  MktEmpty,
  MktMore,
  MktSkN,
  MktSync,
  collectorAgo,
  collectorNote,
  useCollector,
  type Tone,
} from './mkt-ui';
import {
  MacChallengeBox,
  useMacLogin,
  type MacKind,
} from '@/components/mac-login';
import './acct-n.css';

/**
 * 마케팅 > 계정 관리 (/mkt/acct) 2차.
 * 먼저 답하는 것: 채널마다 몇 곳이 연결됐나 · 어디를 손봐야 하나(만료 · 해제 · 아직 안 넣음) · 한 번 눌러 고치기.
 * 순서: 맨 위 한 줄(채널별 연결 수 · 수집기 · 새로고침) → 목록(시안 A · B · C) → 설명. 빈 곳은 표에서 바로 보여 손볼 곳 요약 · 필터는 두지 않는다 (2026-12-30 컴팩트하게)
 * 데이터 · API 는 기존 화면(acct.tsx)과 같다: connections · connections/token · connections/token/recheck · stores/:id · collector/* · mkt/ig-location
 */

type Mac = { alive: boolean; profiles: string[] } | null;
type It = { r: Row; k: Ch; v: Cell; c?: Conn };
/** 칸 모양: 손볼 곳은 다시 넣기(빨간 글자)와 아직 안 넣음(빨간 점 · 보통 글자)으로 나눠 벽처럼 빨갛지 않게 */
type St = Tone | 'miss';
type KindOf = (r: Row, k: Ch) => St;

const MARK: Record<Ch, 'nv' | 'ig' | 'th' | 'kk'> = {
  naver_place: 'nv',
  instagram: 'ig',
  threads: 'th',
  kakao_channel: 'kk',
};
const SHORT: Record<Ch, string> = {
  naver_place: '네이버',
  instagram: '인스타',
  threads: '스레드',
  kakao_channel: '카카오톡',
};
/** 칸 상태 → 점 색: 빨강 손볼 곳 · 주황 확인 전 · 초록 연결 · 회색 해당 없음 */
const toneOf = (v: Cell): Tone =>
  v.cls === 'red'
    ? 'risk'
    : v.cls === 'yel'
      ? 'warn'
      : v.cls === 'grn' || v.cls === 'blu'
        ? 'ok'
        : 'off';
const nm = (r: Row) => (r.id === 'hq' ? '개발사' : storeShort(r.name));
const dt = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

function Mark({ k }: { k: Ch }) {
  return (
    <span className="tb-mka-mk">
      <ChannelMark ch={MARK[k]} size={20} />
    </span>
  );
}
function Dot({ t }: { t: St }) {
  return (
    <i
      className={`tb-mkt-dot is-${t === 'miss' ? 'risk' : t}`}
      aria-hidden="true"
    />
  );
}
function Stat({ t, children }: { t: St; children: ReactNode }) {
  return (
    <span className={`tb-mka-st is-${t}`}>
      <Dot t={t} />
      {children}
    </span>
  );
}

export function AcctN({
  rows,
  bulk,
  onBulk,
}: {
  rows: Store[] | null;
  bulk: boolean;
  onBulk: (on: boolean) => void;
}) {
  const view = useOption('mkt_ac_view');
  // 상세 창에서 고친 매장 링크는 바로 목록에 반영 (매장 목록을 다시 받지 않음)
  const [ed, setEd] = useState<Record<string, Store['links']>>({});
  const S = openStores(rows).map((s) =>
    s.id in ed ? { ...s, links: ed[s.id] } : s,
  );
  const C = useConns((l) => {
    setEd((x) => {
      const n = { ...x };
      for (const it of l) {
        const s = S.find((y) => y.id === it.storeId);
        n[it.storeId] = {
          ...((n[it.storeId] ?? s?.links ?? {}) as Record<string, string>),
          [it.key]: it.url,
        };
      }
      return n;
    });
    setTimeout(
      () =>
        toast(
          `매장 링크 ${l.length}개를 채웠어요: ${l.map((x) => x.store).join(', ')}`,
        ),
      1500,
    );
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
  const col = useCollector();
  const [nvKey, setNvKey] = useState(0);
  const nv = useNvBiz(nvKey);
  // 새로고침: 계정 · 맥미니 로그인 · 플레이스 연동을 다시 받는다. 너무 빨리 끝나도 누른 게 보이게 잠깐 돌린다
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    setMacKey((x) => x + 1);
    setNvKey((x) => x + 1);
    await Promise.all([C.load(), new Promise((r) => setTimeout(r, 600))]);
    setRefreshing(false);
  };
  const M = useAcctModel(S, C, nv);
  const [open, setOpen] = useState<{ id: string; k: Ch } | null>(null);
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  const bulkBtn = (
    <button
      type="button"
      className="tb-btn"
      onClick={() => onBulk(true)}
      title="매장마다 네이버 · 인스타 · 제때 아이디 · 비밀번호를 한 창에서"
    >
      <Icon name="users" size={16} />
      매장 카드로 한 번에 넣기
    </button>
  );
  const portal = acts ? createPortal(bulkBtn, acts) : null;

  // 저장된 계정을 받기 전에는 뼈대 (빈 칸을 '안 넣음'으로 잘못 보이지 않게)
  if (!C.ready)
    return (
      <>
        {portal}
        <MktSkN label="계정 연결 상태를 불러오는 중" rows={8} />
      </>
    );

  const items: It[] = M.rows.flatMap((r) =>
    CH.map((x) => ({ r, k: x.k, v: M.cell(r, x.k), c: C.get(r.id, x.k) })),
  );
  const risk = items.filter((x) => x.v.cls === 'red');
  const errs = risk.filter((x) => bad(x.c));
  const miss = risk.filter((x) => !bad(x.c));
  const warn = items.filter((x) => x.v.cls === 'yel');
  const fix = (r: Row, k: Ch) => setOpen({ id: r.id, k });
  const kindOf: KindOf = (r, k) => {
    const t = toneOf(M.cell(r, k));
    return t === 'risk' && !bad(C.get(r.id, k)) ? 'miss' : t;
  };
  const row = open && M.rows.find((r) => r.id === open.id);

  const m = collectorAgo(col);
  const sync = !col ? (
    <MktSync tone="off" label="수집기 확인 중" />
  ) : !col.configured ? (
    <MktSync tone="off" label="수집기 설정 전" title={collectorNote(col)} />
  ) : m == null || m > 60 ? (
    <MktSync
      tone="risk"
      label="맥미니 수집기 연락 없음"
      sub={
        m != null
          ? `${m >= 120 ? Math.round(m / 60) + '시간' : m + '분'} 전`
          : undefined
      }
      title={collectorNote(col)}
    />
  ) : (
    <MktSync
      tone="ok"
      label="맥미니 수집기 연결됨"
      sub={`${m < 1 ? '방금' : m + '분 전'} 연락`}
      title={collectorNote(col)}
    />
  );

  return (
    <div className="tb-stack tb-mka">
      {portal}
      {/* 맨 위 한 줄: 채널별 연결 수(해당 없음 빼고) · 수집기 · 새로고침. 어디가 비었는지는 아래 표에서 바로 보인다 */}
      <div className="tb-ctl tb-mka-top">
        <ul className="tb-mka-sum" aria-label="채널별 연결">
          {CH.map((x) => {
            const n = M.count(x.k);
            return (
              <li
                key={x.k}
                title={`${x.name}: 해당 매장 ${n.all}곳 중 ${n.ok}곳 연결${n.bad ? ` · 손볼 곳 ${n.bad}` : ''}`}
              >
                <Mark k={x.k} />
                <span className="n">{SHORT[x.k]}</span>
                <b>
                  {n.ok}
                  <small>/{n.all}</small>
                </b>
              </li>
            );
          })}
        </ul>
        <div className="tb-mkt-ctl-r">
          {sync}
          <button
            type="button"
            className={`tb-btn tb-mka-rf${refreshing ? ' is-busy' : ''}`}
            disabled={refreshing}
            aria-busy={refreshing}
            onClick={() => void refresh()}
          >
            <Icon name="refresh" size={16} />
            {refreshing ? '불러오는 중' : '새로고침'}
          </button>
        </div>
      </div>

      {view === 'b' ? (
        <TodoView
          errs={errs}
          miss={miss}
          warn={warn}
          rest={items.filter((x) => x.v.cls !== 'red' && x.v.cls !== 'yel')}
          fix={fix}
          kindOf={kindOf}
        />
      ) : view === 'c' ? (
        <ColView M={M} fix={fix} kindOf={kindOf} />
      ) : (
        <GridView rows={M.rows} M={M} C={C} fix={fix} kindOf={kindOf} />
      )}

      <p className="tb-foot">
        비밀번호 · 토큰은 서버 키로 암호화해 저장하고 화면 · 기록에는 내보내지
        않아요. 저장된 비밀번호는 바꿀 때만 넣어요. 인스타 · 스레드 60일 토큰은
        매주 자동으로 연장해요. 처음 로그인하면 점주님 휴대폰에 승인 알림이 갈
        수 있어요.
      </p>

      {open && row ? (
        <AcDialog
          r={row}
          k={open.k}
          M={M}
          S={S}
          C={C}
          mac={mac}
          nv={nv}
          onNv={() => setNvKey((x) => x + 1)}
          onMac={() => {
            setMacKey((x) => x + 1);
            setNvKey((x) => x + 1);
          }}
          onLink={setLink}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {bulk ? <BulkN S={S} C={C} onClose={() => onBulk(false)} /> : null}
    </div>
  );
}

/* ---------- 시안 A: 매장 × 채널, 칸마다 점 + 글자 ---------- */
function GridView({
  rows,
  M,
  C,
  fix,
  kindOf,
}: {
  rows: Row[];
  M: AcctModel;
  C: Conns;
  fix: (r: Row, k: Ch) => void;
  kindOf: KindOf;
}) {
  return (
    <TbSection
      title="매장별 연결"
      note="칸을 누르면 넣거나 고쳐요 · 네이버는 개발사 칸의 네이버 계정 하나로, 매장 칸은 그 계정이 플레이스를 관리하는지 보여 줘요 · ↻ 는 맥미니 로그인 확인"
    >
      {!rows.length ? (
        <MktEmpty head="매장이 없어요">
          매장을 등록하면 여기서 계정을 넣을 수 있어요.
        </MktEmpty>
      ) : (
        <div className="tb-mka-gr" role="table" aria-label="매장별 채널 연결">
          <div className="tb-mka-gr-h" role="row">
            <span role="columnheader">매장</span>
            {CH.map((x) => (
              <span key={x.k} role="columnheader">
                <Mark k={x.k} />
                {x.name}
              </span>
            ))}
          </div>
          {rows.map((r) => (
            <div key={r.id} className="tb-mka-gr-r" role="row">
              <span role="cell" className="tb-mka-nm">
                <b>{nm(r)}</b>
                {r.id === 'hq' ? <span>통합 계정</span> : null}
              </span>
              {CH.map((x) => {
                const v = M.cell(r, x.k);
                const t = kindOf(r, x.k);
                return (
                  <span key={x.k} role="cell" className="tb-mka-gr-c">
                    <button
                      type="button"
                      className={`tb-mka-cell is-${t}`}
                      onClick={() => fix(r, x.k)}
                      title={`${r.name} · ${x.name} 열기`}
                    >
                      {/* 좁은 화면에서만 보이는 채널 표시 (칸이 두 줄로 접혀 열 제목과 떨어질 때) */}
                      <Mark k={x.k} />
                      <Dot t={t} />
                      {v.label}
                    </button>
                    {x.k === 'naver_place' &&
                    r.id === 'hq' &&
                    C.get(r.id, 'naver_place')?.username ? (
                      <NvCheck scope={r.id} name={nm(r)} onDone={C.load} />
                    ) : null}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </TbSection>
  );
}

/** 네이버 로그인 확인: 맥미니가 그 계정 프로필로 스마트플레이스만 열어 본다 (아이디 · 비밀번호는 넣지 않아 자주 눌러도 된다) */
function NvCheck({
  scope,
  name,
  onDone,
}: {
  scope: string;
  name: string;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const { jobId } = await api<{ jobId: string }>('collector/login/check', {
        method: 'POST',
        body: { scope },
      });
      // 맥미니가 맡기까지 길면 1분 남짓: 2초 × 60
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const j = await api<{
          status: string;
          error: string | null;
          result: { loggedIn?: boolean; session?: string } | null;
        }>(`collector/login/${jobId}`).catch(() => null);
        if (!j || ['QUEUED', 'LEASED', 'RUNNING'].includes(j.status)) continue;
        if (j.status === 'DONE')
          toast(
            j.result?.loggedIn
              ? j.result.session === 'kept'
                ? `${name} 네이버: 맥미니 로그인 살아 있어요`
                : `${name} 네이버: 로그인돼 있지만 '로그인 상태 유지'가 꺼져 있어요`
              : `${name} 네이버: 로그인이 풀렸어요. 칸을 눌러 맥미니 로그인을 다시 해 주세요`,
            5000,
          );
        else
          toast(
            `${name} 네이버 확인 실패: ${j.error ?? '맥미니가 답하지 않았어요'}`,
            5000,
          );
        onDone();
        return;
      }
      toast(
        `${name} 네이버: 맥미니가 아직 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요`,
      );
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className={`tb-mka-chk${busy ? ' is-busy' : ''}`}
      disabled={busy}
      onClick={() => void go()}
      aria-label={`${name} 네이버 로그인 확인`}
      title={busy ? '확인 중' : '맥미니 네이버 로그인이 살아 있는지 확인'}
    >
      <Icon name="refresh" size={16} />
    </button>
  );
}

/* ---------- 시안 B: 손볼 곳 먼저 (채널 · 상태별로 묶고 매장 이름 버튼) ---------- */
function groupOf(L: It[], kindOf: KindOf) {
  const g = new Map<string, { k: Ch; label: string; t: St; L: It[] }>();
  for (const x of L) {
    const key = `${x.k}:${x.v.label}`;
    if (!g.has(key))
      g.set(key, { k: x.k, label: x.v.label, t: kindOf(x.r, x.k), L: [] });
    g.get(key)!.L.push(x);
  }
  // 채널 순서 그대로, 같은 채널은 많은 것부터
  const ord = (k: Ch) => CH.findIndex((c) => c.k === k);
  return [...g.values()].sort(
    (a, b) => ord(a.k) - ord(b.k) || b.L.length - a.L.length,
  );
}
function Groups({
  L,
  fix,
  kindOf,
  quiet,
}: {
  L: It[];
  fix: (r: Row, k: Ch) => void;
  kindOf: KindOf;
  quiet?: boolean;
}) {
  return (
    <div className={`tb-mka-tg ${quiet ? 'is-quiet' : ''}`}>
      {groupOf(L, kindOf).map((g) => (
        <div key={`${g.k}:${g.label}`} className="tb-mka-tg-r">
          <div className="tb-mka-tg-h">
            <Mark k={g.k} />
            <b>{CH.find((c) => c.k === g.k)!.name}</b>
            <Stat t={g.t}>{g.label}</Stat>
            <span className="tb-mka-tg-n">{g.L.length}곳</span>
          </div>
          <div className="tb-mka-tg-s">
            {g.L.map((x) => (
              <button
                key={x.r.id}
                type="button"
                className="tb-btn is-s"
                onClick={() => fix(x.r, x.k)}
                title={`${x.r.name} · ${SHORT[x.k]} 열기`}
              >
                {nm(x.r)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
function TodoView({
  errs,
  miss,
  warn,
  rest,
  fix,
  kindOf,
}: {
  errs: It[];
  miss: It[];
  warn: It[];
  rest: It[];
  fix: (r: Row, k: Ch) => void;
  kindOf: KindOf;
}) {
  const [more, setMore] = useState(false);
  return (
    <>
      {!errs.length && !miss.length && !warn.length ? (
        <TbSection title="손볼 곳">
          <MktEmpty head="손볼 곳이 없어요">
            모든 칸이 연결됐거나 해당 없음이에요.
          </MktEmpty>
        </TbSection>
      ) : null}
      {errs.length ? (
        <TbSection
          title={`다시 넣어야 해요 ${errs.length}`}
          note="토큰이 만료됐거나 연결이 풀렸어요 · 매장 이름을 누르면 바로 고쳐요"
        >
          <Groups L={errs} fix={fix} kindOf={kindOf} />
        </TbSection>
      ) : null}
      {miss.length ? (
        <TbSection
          title={`아직 안 넣었어요 ${miss.length}`}
          note="토큰이나 아이디 · 비밀번호가 없어요"
        >
          <Groups L={miss} fix={fix} kindOf={kindOf} />
        </TbSection>
      ) : null}
      {warn.length ? (
        <TbSection
          title={`확인 전 ${warn.length}`}
          note="저장했지만 아직 로그인해 보지 않았어요"
        >
          <Groups L={warn} fix={fix} kindOf={kindOf} />
        </TbSection>
      ) : null}
      <section className="tb-sec">
        <MktMore open={more} onToggle={() => setMore((x) => !x)}>
          {more
            ? '잘 된 곳 접기'
            : `잘 된 곳 · 해당 없음 ${rest.length}칸 보기`}
        </MktMore>
        {more ? <Groups L={rest} fix={fix} kindOf={kindOf} quiet /> : null}
      </section>
    </>
  );
}

/* ---------- 시안 C: 채널별 칸 ---------- */
function ColView({
  M,
  fix,
  kindOf,
}: {
  M: AcctModel;
  fix: (r: Row, k: Ch) => void;
  kindOf: KindOf;
}) {
  const [more, setMore] = useState(false);
  return (
    <TbSection
      title="채널별"
      note="칸마다 손볼 매장이 위에 · 이름을 누르면 바로 고쳐요"
      actions={
        <button
          type="button"
          className="tb-btn"
          onClick={() => setMore((x) => !x)}
          aria-expanded={more}
        >
          {more ? '연결된 곳 접기' : '연결된 곳도 보기'}
        </button>
      }
    >
      <div className="tb-mka-cols">
        {CH.map((x) => {
          const n = M.count(x.k);
          const RANK: Record<St, number> = {
            risk: 0,
            miss: 1,
            warn: 2,
            ok: 3,
            off: 4,
          };
          const L = M.rows
            .map((r) => ({ r, v: M.cell(r, x.k), t: kindOf(r, x.k) }))
            .sort((a, b) => RANK[a.t] - RANK[b.t]);
          const top = L.filter((y) => RANK[y.t] < 3);
          const low = L.filter((y) => RANK[y.t] >= 3);
          const shown = more ? L : top;
          return (
            <div key={x.k} className="tb-mka-col">
              <header>
                <Mark k={x.k} />
                <b>{x.name}</b>
                <span>
                  {n.ok} / {n.all}
                </span>
              </header>
              <ul>
                {shown.map(({ r, v, t }) => {
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        className={`tb-mka-li is-${t}`}
                        onClick={() => fix(r, x.k)}
                        title={`${r.name} · ${x.name} 열기`}
                      >
                        <span className="n">{nm(r)}</span>
                        <Stat t={t}>{v.label}</Stat>
                      </button>
                    </li>
                  );
                })}
                {!top.length && !more ? (
                  <li className="tb-mka-li-none">손볼 곳 없음</li>
                ) : null}
              </ul>
              {!more ? (
                <p className="tb-mka-col-f">
                  연결 · 해당 없음 {low.length}곳은 접어 뒀어요
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </TbSection>
  );
}

/* ---------- 칸을 눌렀을 때: 그 매장 · 채널 상세 (입력 · 상태 · 맥미니 로그인 · 토큰 · 링크 · 위치 태그) ---------- */
function AcDialog({
  r,
  k,
  M,
  S,
  C,
  mac,
  nv,
  onNv,
  onMac,
  onLink,
  onClose,
}: {
  r: Row;
  k: Ch;
  M: AcctModel;
  S: Store[];
  C: Conns;
  mac: Mac;
  nv: NvBiz | null;
  onNv: () => void;
  onMac: () => void;
  onLink: SetLink;
  onClose: () => void;
}) {
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [rbusy, setRbusy] = useState(false);
  const meta = CH.find((x) => x.k === k)!;
  const c = C.get(r.id, k);
  const v = C.val(r.id, k);
  const cell = M.cell(r, k);
  const h = M.handle(r, k);
  const tokenable = k === 'instagram' || k === 'threads';
  const sharedIg = k === 'instagram' && shared(r.s);
  // 네이버는 본사 칸(개발사 계정)에만 아이디 · 비밀번호를 넣는다
  const nvStore = k === 'naver_place' && r.id !== 'hq';
  const hasIdPw = k !== 'threads' && !sharedIg && !nvStore;
  const dirty = v.u !== undefined || !!v.p;
  const def =
    k === 'instagram' ? ((h && h !== HQ_IG) || r.id === 'hq' ? h : '') : '';
  const save = async () => {
    setBusy(true);
    const n = await C.save([[r.id, k]]);
    setBusy(false);
    if (n) toast('저장했어요');
  };
  // 연결 해제: 저장한 아이디 · 비밀번호 · 토큰을 지우고, 맥미니 브라우저에 남은 그 계정 로그인도 지운다
  const [askOff, setAskOff] = useState(false);
  const [offBusy, setOffBusy] = useState(false);
  const disconnect = async () => {
    if (!c) return;
    setOffBusy(true);
    try {
      await api(`connections/${c.id}`, { method: 'DELETE' });
      toast(
        k === 'naver_place' || k === 'instagram'
          ? `${r.name} ${meta.name} 연결을 해제했어요. 맥미니 로그인도 지워요`
          : `${r.name} ${meta.name} 연결을 해제했어요`,
      );
      C.load();
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setOffBusy(false);
      setAskOff(false);
    }
  };
  const recheck = async () => {
    setRbusy(true);
    try {
      const x = await api<Conn>('connections/token/recheck', {
        method: 'PUT',
        body: { kind: k, scope: r.id },
      });
      toast(x.message ?? '다시 확인했어요');
      if (x.linked?.length) C.onLinked(x.linked);
      C.load();
    } catch (e) {
      toast((e as Error).message);
    }
    setRbusy(false);
  };

  const idpw = (label: string, ph: string, hint?: string) => (
    <div className="tb-mkt-fd">
      <label className="tb-mkt-fl" htmlFor={`${uid}-u`}>
        {label}
        {hint ? <small>{hint}</small> : null}
      </label>
      <div className="tb-mka-2">
        <input
          id={`${uid}-u`}
          data-first
          className="tb-in"
          value={v.u ?? c?.username ?? def}
          onChange={(e) => C.set(r.id, k, { u: e.target.value })}
          placeholder={ph}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <input
          className="tb-in"
          type="password"
          aria-label="비밀번호"
          value={v.p ?? ''}
          onChange={(e) =>
            C.set(r.id, k, { u: v.u ?? c?.username ?? def, p: e.target.value })
          }
          placeholder={c?.hasPassword ? '저장됨 · 바꿀 때만' : '비밀번호'}
          autoComplete="new-password"
        />
      </div>
    </div>
  );
  const token = (
    <div className="tb-mkt-fd">
      <label className="tb-mkt-fl" htmlFor={`${uid}-t`}>
        {k === 'threads'
          ? '스레드 장기 토큰'
          : r.id === 'hq'
            ? '페이스북 토큰 (EAA…) 또는 인스타 토큰 (IGAA…)'
            : '인스타 토큰 (IGAA…)'}
        <small>
          {c?.hasToken ? '저장됨 · 바꿀 때만 넣어요' : '공식 API 토큰'}
        </small>
      </label>
      <div className="tb-mka-row">
        <input
          id={`${uid}-t`}
          data-first
          className="tb-in"
          type="password"
          autoComplete="off"
          placeholder={
            c?.hasToken ? '토큰 저장됨 · 바꿀 때만' : '토큰을 붙여 넣어 주세요'
          }
          value={v.t ?? ''}
          onChange={(e) => C.set(r.id, k, { t: e.target.value })}
        />
        <button
          type="button"
          className="tb-btn"
          disabled={!v.t?.trim()}
          onClick={() => C.saveToken(r.id, k as 'instagram' | 'threads')}
        >
          확인 · 저장
        </button>
        {tokenable && c?.hasToken ? (
          <button
            type="button"
            className="tb-btn"
            disabled={rbusy}
            onClick={recheck}
            title="저장된 토큰을 Meta 에 다시 물어봐요 (페이지에 매장을 새로 연결했을 때)"
          >
            {rbusy ? '확인 중…' : '다시 확인'}
          </button>
        ) : null}
      </div>
    </div>
  );

  let input: ReactNode;
  if (sharedIg)
    input = <p className="tb-mka-note">@{HQ_IG} 로 개발사와 같이 관리해요</p>;
  else if (k === 'threads') input = token;
  else if (k === 'instagram')
    input = (
      <>
        {token}
        {!c?.hasToken && cell.label === '개발사 토큰으로' ? null : (
          <details className="tb-mka-more">
            <summary>
              맥미니 로그인용 아이디 · 비밀번호{' '}
              <small>{c?.hasPassword ? '저장됨' : '토큰이 없을 때만'}</small>
            </summary>
            {idpw('인스타 아이디', '인스타 아이디 (@ 없이)')}
          </details>
        )}
      </>
    );
  else if (k === 'naver_place')
    input =
      r.id === 'hq' ? (
        <>
          {idpw(
            '개발사 네이버 아이디',
            '개발사 네이버 아이디',
            '모든 매장 스마트플레이스를 이 계정 하나로',
          )}
          <NvBizBox nv={nv} S={S} onDone={onNv} />
        </>
      ) : (
        <NvStoreBox r={r} nv={nv} hq={C.get('hq', 'naver_place')} />
      );
  else
    input = idpw(
      '카카오 아이디',
      '카카오 아이디 (이메일 · 전화)',
      h ? `채널 ${h}` : undefined,
    );

  const macKind =
    (k === 'naver_place' && !nvStore) ||
    (k === 'instagram' &&
      !c?.hasToken &&
      !sharedIg &&
      cell.label !== '개발사 토큰으로')
      ? (k as 'naver_place' | 'instagram')
      : null;
  const ms = macKind
    ? macState(r.id, macKind, !!c?.username, bad(c), mac)
    : null;
  const canMac = !!macKind && !!c?.hasPassword && !!mac?.alive;
  const t0 = toneOf(cell);
  const t: St = t0 === 'risk' && !bad(c) ? 'miss' : t0;

  return (
    <MktDialog
      title={`${r.name} · ${meta.name}`}
      onClose={onClose}
      foot={
        askOff ? (
          <>
            <p>
              {c?.username ? `${c.username} ` : ''}연결을 해제할까요? 저장한
              아이디 · 비밀번호 · 토큰과 맥미니 로그인이 지워져요
            </p>
            <button
              type="button"
              className="tb-btn"
              onClick={() => setAskOff(false)}
              disabled={offBusy}
            >
              아니요
            </button>
            <button
              type="button"
              className="tb-btn tb-btn-dan"
              onClick={() => void disconnect()}
              disabled={offBusy}
            >
              {offBusy ? '해제하는 중' : '연결 해제'}
            </button>
          </>
        ) : (
          <>
            {c && !nvStore ? (
              <button
                type="button"
                className="tb-btn tb-btn-text tb-mka-off"
                onClick={() => setAskOff(true)}
              >
                연결 해제
              </button>
            ) : null}
            <button type="button" className="tb-btn" onClick={onClose}>
              닫기
            </button>
            {hasIdPw ? (
              <button
                type="button"
                className="tb-btn tb-btn-pri"
                onClick={save}
                disabled={busy || !dirty}
              >
                {busy ? '저장하는 중' : '아이디 · 비밀번호 저장'}
              </button>
            ) : null}
          </>
        )
      }
    >
      <div className="tb-mka-dlg">
        <div className="tb-mka-dh">
          <p className="tb-mka-dh-s">
            <Stat t={t}>{cell.label}</Stat>
            {c?.hasToken ? <span>토큰 저장됨</span> : null}
            {h && k !== 'naver_place' ? (
              <span>{k === 'kakao_channel' ? `채널 ${h}` : `@${h}`}</span>
            ) : null}
            {c?.checkedAt ? <span>확인 {dt(c.checkedAt)}</span> : null}
          </p>
          {c?.message ? (
            <p className={`tb-mka-msg ${t === 'risk' ? 'is-risk' : ''}`}>
              {c.message}
            </p>
          ) : null}
          <p className="tb-mka-use">{meta.use}</p>
        </div>

        {k === 'instagram' ? (
          <IgOauthN
            kind="instagram"
            sid={r.id === 'hq' ? S.find((x) => shared(x))?.id : r.id}
            who={r.id === 'hq' || sharedIg ? HQ_IG : h}
            store={r.id !== 'hq' && !sharedIg}
            C={C}
          />
        ) : null}
        {k === 'threads' ? (
          <IgOauthN
            kind="threads"
            sid={r.id}
            who={h}
            store={r.id !== 'hq'}
            C={C}
          />
        ) : null}

        {input}

        {ms || canMac ? (
          <div className="tb-mkt-fd">
            <span className="tb-mkt-fl">맥미니 로그인</span>
            {ms}
            {canMac ? (
              <MacBtn
                scope={r.id}
                kind={macKind!}
                onDone={() => {
                  C.load();
                  onMac();
                }}
              />
            ) : null}
          </div>
        ) : null}

        {r.s ? <LinkField s={r.s} k={k} onSave={onLink} /> : null}
        {k === 'instagram' ? <IgCover M={M} S={S} onLink={onLink} /> : null}
        {k === 'instagram' && !sharedIg && h ? (
          <IgLocN handle={h} scope={r.id} />
        ) : null}
      </div>
    </MktDialog>
  );
}

/**
 * 인스타 · 스레드 로그인(OAuth). 본사 공식 계정(@ggagdugi.official)과 매장마다.
 * 본사 공식 인스타 토큰은 본사 인스타를 같이 쓰는 매장 칸에(본사 칸에는 페이스북 토큰), 그 밖에는 그 칸에 저장한다.
 * 매장이 로그인하면 그 매장은 본사 토큰 · 붙여 넣은 토큰 대신 로그인 토큰만 쓴다(서버 meta.client).
 * 로그인하지 않은 매장은 지금처럼 본사 토큰 · 붙여 넣은 토큰을 쓴다.
 */
function IgOauthN({
  kind,
  sid,
  who,
  store,
  C,
}: {
  kind: 'instagram' | 'threads';
  sid?: string;
  /** 로그인할 계정 아이디 */
  who?: string;
  /** 매장 칸 (본사 토큰 대신 쓰는 안내) */
  store?: boolean;
  C: Conns;
}) {
  const [busy, setBusy] = useState(false);
  if (!sid) return null;
  const c = C.get(sid, kind);
  const th = kind === 'threads';
  const name = th ? '스레드' : '인스타';
  const oauth = c?.hasToken && c.via === 'oauth' ? c : null;
  const go = async () => {
    setBusy(true);
    try {
      const r = await api<{ url: string }>(
        `connections/ig-oauth/url?scope=${encodeURIComponent(sid)}&kind=${kind}`,
      );
      window.location.href = r.url;
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="tb-mkt-fd">
      <span className="tb-mkt-fl">
        {name}로 로그인
        <small>
          {who
            ? `@${who} 계정으로`
            : `이 ${store ? '매장' : '개발사'} ${name} 계정으로`}
          {store ? ' · 로그인하면 개발사 토큰 대신 이 토큰만 써요' : ''}
        </small>
      </span>
      {oauth ? (
        <p className="tb-mka-note">
          {oauth.username ? `@${oauth.username} ` : ''}
          {oauth.status === 'connected'
            ? '로그인 연결됨'
            : (oauth.message ?? '확인 필요')}
          {oauth.checkedAt ? ` · 확인 ${dt(oauth.checkedAt)}` : ''}
          {store ? ' · 연결을 해제하면 개발사 토큰으로 돌아가요' : ''}
        </p>
      ) : (
        <p className="tb-mka-note">
          {c?.hasToken
            ? `지금은 붙여 넣은 토큰을 써요. 로그인하면 로그인 토큰으로 바뀌어요.`
            : store
              ? `아직 로그인 안 함. 지금처럼 ${th ? '붙여 넣은 토큰' : '개발사 토큰'}을 쓰다가, 로그인하면 이 매장은 로그인 토큰만 써요.`
              : `아직 연결 안 됨. 개발사 공식 ${name} 계정으로 로그인해 주세요.`}
        </p>
      )}
      <div className="tb-mka-row">
        <button
          type="button"
          className="tb-btn tb-btn-pri"
          disabled={busy}
          onClick={() => void go()}
        >
          {busy
            ? `${name}로 이동 중`
            : oauth
              ? '다시 로그인'
              : `${name}로 로그인`}
        </button>
      </div>
      {store ? <InviteLink sid={sid} /> : null}
    </div>
  );
}

/**
 * 사장님께 보낼 링크 (7일): 관리자 로그인 없이 열어 인스타 · 스레드로 로그인하면 이 매장 칸에 바로 저장된다.
 * 링크 하나로 인스타 · 스레드 둘 다
 */
function InviteLink({ sid }: { sid: string }) {
  const [busy, setBusy] = useState(false);
  const [v, setV] = useState<{ url: string; expiresAt: string } | null>(null);
  const copy = (url: string) =>
    navigator.clipboard
      .writeText(url)
      .then(() => toast('링크를 복사했어요. 사장님께 보내 주세요'))
      .catch(() => toast('복사하지 못했어요. 링크를 길게 눌러 복사해 주세요'));
  const make = async () => {
    setBusy(true);
    try {
      const r = await api<{ url: string; expiresAt: string }>(
        'connections/ig-oauth/invite',
        { method: 'POST', body: { scope: sid } },
      );
      setV(r);
      void copy(r.url);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="tb-mka-invite">
      <p className="tb-mka-note">
        사장님이 직접 로그인하게 하려면 링크를 보내 주세요. 링크를 열어 인스타 ·
        스레드로 로그인하면 이 매장에 바로 연결돼요.
      </p>
      {v ? (
        <p className="tb-mka-note">
          <a
            href={v.url}
            target="_blank"
            rel="noreferrer"
            className="tb-mka-link"
          >
            {v.url}
          </a>
          <br />
          {dt(v.expiresAt)}까지 쓸 수 있어요
        </p>
      ) : null}
      <div className="tb-mka-row">
        <button
          type="button"
          className="tb-btn"
          disabled={busy}
          onClick={() => (v ? void copy(v.url) : void make())}
        >
          {busy
            ? '링크 만드는 중'
            : v
              ? '링크 다시 복사'
              : '사장님께 보낼 링크 복사'}
        </button>
      </div>
    </div>
  );
}

/** 매장 네이버 칸: 플레이스 아이디와, 개발사 계정이 이 플레이스를 관리하는지 */
function NvStoreBox({
  r,
  nv,
  hq,
}: {
  r: Row;
  nv: NvBiz | null;
  hq: Conn | undefined;
}) {
  const x = nv?.stores.find((y) => y.storeId === r.id);
  const pid = x?.placeId ?? null;
  const biz = pid ? nv?.bizes.find((b) => b.placeId === pid) : undefined;
  return (
    <div className="tb-mkt-fd">
      <span className="tb-mkt-fl">
        플레이스 연동
        <small>
          {pid
            ? `플레이스 아이디 ${pid}`
            : '아래 매장 링크에 플레이스 주소를 넣어 주세요'}
        </small>
      </span>
      {!hq?.username ? (
        <p className="tb-mka-note">
          개발사 칸에 네이버 계정을 먼저 넣어 주세요.
        </p>
      ) : !pid ? (
        <p className="tb-mka-note">
          플레이스 주소가 있어야 이 매장 리뷰를 가져오고 답글을 달 수 있어요.
        </p>
      ) : x?.managed === true ? (
        <p className="tb-mka-note">
          <Stat t="ok">연동됨</Stat> {biz?.name ?? ''} · 리뷰 답글을 개발사
          계정({hq.username})으로 달아요.
        </p>
      ) : x?.managed === false ? (
        <p className="tb-mka-note">
          <Stat t="risk">연동 안 됨</Stat> 개발사 계정({hq.username})이 이
          플레이스를 관리하지 않아요. 사장님이 스마트플레이스 → 업체 정보 → 멤버
          관리에서 개발사 계정을 주인 또는 관리자로 초대하면, 개발사 칸의
          &apos;연동 확인&apos;을 다시 눌러 주세요.
        </p>
      ) : (
        <p className="tb-mka-note">
          <Stat t="warn">확인 전</Stat> 개발사 칸에서 &apos;관리 업체
          확인&apos;을 눌러 주세요.
        </p>
      )}
    </div>
  );
}

/** 본사 네이버 칸: 개발사 계정이 관리하는 업체를 맥미니로 읽어 와 매장과 맞춰 본다 */
function NvBizBox({
  nv,
  S,
  onDone,
}: {
  nv: NvBiz | null;
  S: Store[];
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const { jobId } = await api<{ jobId: string }>('collector/naver/bizes', {
        method: 'POST',
      });
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const j = await api<{
          status: string;
          error: string | null;
          result: { bizes?: number } | null;
        }>(`collector/login/${jobId}`).catch(() => null);
        if (!j || ['QUEUED', 'LEASED', 'RUNNING'].includes(j.status)) continue;
        toast(
          j.status === 'DONE'
            ? `개발사 계정에서 플레이스 ${j.result?.bizes ?? 0}곳을 가져왔어요`
            : `연동 확인 실패: ${j.error ?? '맥미니가 답하지 않았어요'}`,
          5000,
        );
        onDone();
        return;
      }
      toast('맥미니가 아직 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const name = (id: string) =>
    storeShort(S.find((s) => s.id === id)?.name ?? '');
  const L = nv?.stores.filter((x) => x.placeId) ?? [];
  const yes = L.filter((x) => x.managed === true);
  const no = L.filter((x) => x.managed === false);
  return (
    <div className="tb-mkt-fd">
      <span className="tb-mkt-fl">
        관리 업체
        <small>
          {nv?.at
            ? `확인 ${dt(nv.at)} · 업체 ${nv.bizes.length}곳`
            : '아직 확인 전'}
        </small>
      </span>
      {nv?.at ? (
        <p className="tb-mka-note">
          연동됨 {yes.length}곳
          {yes.length ? ` (${yes.map((x) => name(x.storeId)).join(', ')})` : ''}
          {no.length
            ? ` · 연동 안 됨 ${no.length}곳 (${no.map((x) => name(x.storeId)).join(', ')})`
            : ''}
        </p>
      ) : (
        <p className="tb-mka-note">
          맥미니 로그인 뒤 눌러 주세요. 스마트플레이스 업체 목록의 플레이스
          아이디를 매장 플레이스 주소와 맞춰 봐요.
        </p>
      )}
      {!busy && nv?.last?.status === 'FAILED' && nv.last.error ? (
        <p className="tb-mka-msg is-risk">
          마지막 확인 실패
          {nv.last.finishedAt ? ` (${dt(nv.last.finishedAt)})` : ''}:{' '}
          {/^리스 만료/.test(nv.last.error)
            ? '맥미니가 5분 안에 결과를 보내지 않았어요. 맥미니 수집기가 멈췄거나 네이버 창이 응답하지 않는 상태예요'
            : nv.last.error}
        </p>
      ) : null}
      <div className="tb-mka-row">
        <button
          type="button"
          className="tb-btn"
          disabled={busy}
          onClick={() => void go()}
        >
          {busy ? '확인하는 중' : '플레이스 연동 확인'}
        </button>
      </div>
    </div>
  );
}

/** 답글 등록에 어느 계정을 쓰는지, 맥미니에 로그인돼 있는지 (기존 MacLogin 과 같은 규칙) */
function macState(
  scope: string,
  kind: 'naver_place' | 'instagram',
  own: boolean,
  isBad: boolean,
  mac: Mac,
): ReactNode {
  if (!mac) return null;
  if (kind === 'naver_place' && scope !== 'hq')
    return <Stat t="off">답글은 개발사 네이버 계정으로 등록해요</Stat>;
  if (kind === 'instagram' && !own) return null;
  const prof = `${kind === 'instagram' ? 'instagram' : 'naver'}/${scope}`;
  if (!mac.alive) return <Stat t="risk">맥미니 수집기 꺼짐</Stat>;
  if (mac.profiles.includes(prof) && !isBad)
    return <Stat t="ok">맥미니 로그인됨</Stat>;
  return (
    <span
      title={`'맥미니에서 로그인' 버튼을 누르거나, 맥미니에서: npm run login -- <브랜드>/${prof} ${kind === 'instagram' ? 'https://www.instagram.com/accounts/login/' : 'https://new.smartplace.naver.com'}`}
    >
      <Stat t="warn">맥미니 로그인 필요</Stat>
    </span>
  );
}

/** '맥미니에서 로그인': 저장된 계정으로 맥미니 브라우저에 로그인시키고 끝날 때까지 지켜본다 (기존 MacLoginButton 과 같은 흐름) */
function MacBtn({
  scope,
  kind,
  onDone,
}: {
  scope: string;
  kind: MacKind;
  onDone: () => void;
}) {
  const { run, msg, challenge, start, answer } = useMacLogin(
    scope,
    kind,
    onDone,
  );
  return (
    <>
      <div className="tb-mka-row">
        <button
          type="button"
          className="tb-btn"
          disabled={run}
          onClick={() => start(false)}
        >
          {run ? '맥미니 로그인 중…' : '맥미니에서 로그인'}
        </button>
        <button
          type="button"
          className="tb-btn"
          disabled={run}
          title="자동 로그인이 막힐 때: 맥미니에 로그인 창만 열고, 화면 공유로 직접 입력해요"
          onClick={() => start(true)}
        >
          직접 로그인 (창만 열기)
        </button>
      </div>
      {challenge ? <MacChallengeBox n c={challenge} onAnswer={answer} /> : null}
      {msg ? <p className="tb-mka-cap">{msg}</p> : null}
    </>
  );
}

/** 매장 링크 (매장 정보의 links). 인스타 · 스레드는 이 아이디로 토큰이 다루는 계정과 짝지어진다 */
function LinkField({ s, k, onSave }: { s: Store; k: Ch; onSave: SetLink }) {
  const id = useId();
  const lk = LINK_OF[k];
  const cur = s.links?.[lk] ?? '';
  const [v, setV] = useState(cur);
  const [busy, setBusy] = useState(false);
  useEffect(() => setV(cur), [cur]);
  const next = normLink(lk, v);
  const save = async () => {
    setBusy(true);
    if (await onSave(s, lk, next))
      toast(next ? '링크를 저장했어요' : '링크를 지웠어요');
    setBusy(false);
  };
  return (
    <div className="tb-mkt-fd">
      <label className="tb-mkt-fl" htmlFor={id}>
        매장{' '}
        {k === 'instagram'
          ? '인스타'
          : k === 'threads'
            ? '스레드'
            : k === 'kakao_channel'
              ? '카카오톡 채널'
              : '플레이스'}{' '}
        링크
        {k === 'instagram' ? (
          <small>개발사 인스타를 같이 쓰면 @{HQ_IG}</small>
        ) : null}
      </label>
      <div className="tb-mka-row">
        <input
          id={id}
          className="tb-in"
          value={v}
          placeholder={LINK_PH[lk]}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && next !== cur && save()}
        />
        <button
          type="button"
          className="tb-btn"
          disabled={busy || next === cur}
          onClick={save}
        >
          {busy ? '저장하는 중' : '링크 저장'}
        </button>
      </div>
      <p className="tb-mka-cap">
        {cur ? (
          <>
            지금{' '}
            <a href={cur} target="_blank" rel="noreferrer">
              {cur}
            </a>
          </>
        ) : (
          '아직 링크가 없어요'
        )}
      </p>
    </div>
  );
}

/** 인스타: 본사 페이스북 토큰이 어떤 계정을 다루는지, 매장 링크와 맞는지 */
function IgCover({
  M,
  S,
  onLink,
}: {
  M: AcctModel;
  S: Store[];
  onLink: SetLink;
}) {
  const c = M.hqIg;
  if (!c?.hasToken)
    return (
      <div className="tb-mka-box">
        <p>
          개발사 줄에 <b>페이스북 토큰(EAA…)</b>을 넣으면 페이스북 페이지에
          연결된 매장 인스타를 한 번에 다뤄요. 매장 인스타 토큰(IGAA…)은 그 매장
          줄에 넣어요.
        </p>
      </div>
    );
  const own = new Map(
    S.map((s) => [igHandle(s.links?.insta), storeShort(s.name)]),
  );
  own.set(HQ_IG, '개발사');
  const covers = handlesOf(c);
  const stray = covers.filter((h) => !own.has(h));
  const missing = S.filter((s) => {
    const h = igHandle(s.links?.insta);
    return (
      h &&
      !shared(s) &&
      !covers.includes(h) &&
      !M.cell({ id: s.id, name: s.name, s }, 'instagram').ok
    );
  });
  return (
    <div className="tb-mka-box">
      <p className="tb-mka-bh">
        <b>개발사 페이스북 토큰</b>
        <Stat t={c.status === 'connected' ? 'ok' : 'risk'}>
          {CONN_STATUS_LABEL[c.status] ?? c.status}
        </Stat>
        <span>이 토큰으로 잡힌 인스타 {covers.length}개</span>
      </p>
      <ul className="tb-mka-hl">
        {covers.map((h) => (
          <li key={h}>
            <Dot t={own.has(h) ? 'ok' : 'warn'} />@{h}
            <span>{own.has(h) ? own.get(h) : '매장 링크에 없음'}</span>
          </li>
        ))}
      </ul>
      {stray.length ? (
        <>
          <p>
            ‘매장 링크에 없음’ 계정은 매장에 붙지 않아요. <b>다시 확인</b>을
            누르면 페이지 이름에 매장 이름이 있는 계정은 인스타 링크가 빈 매장에
            자동으로 붙어요. 남은 계정은 매장을 골라 붙여 주세요 (그 매장 인스타
            링크가 이 계정으로 바뀌어요).
          </p>
          <div className="tb-mka-stray">
            {stray.map((h) => (
              <label key={h}>
                <span>@{h}</span>
                <select
                  className="tb-mka-sel"
                  defaultValue=""
                  onChange={async (e) => {
                    const s = S.find((x) => x.id === e.target.value);
                    e.target.value = '';
                    if (!s) return;
                    const cur = igHandle(s.links?.insta);
                    if (
                      cur &&
                      !confirm(
                        `${s.name} 인스타 링크가 @${cur} 에서 @${h} 로 바뀌어요. 바꿀까요?`,
                      )
                    )
                      return;
                    if (
                      await onLink(
                        s,
                        'insta',
                        `https://www.instagram.com/${h}/`,
                      )
                    )
                      toast(`${s.name}에 @${h} 를 붙였어요`);
                  }}
                >
                  <option value="">매장에 연결…</option>
                  {S.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {igHandle(s.links?.insta)
                        ? ` (지금 @${igHandle(s.links?.insta)})`
                        : ' (링크 없음)'}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </>
      ) : null}
      {missing.length ? (
        <p>
          토큰이 없는 매장: {missing.map((s) => storeShort(s.name)).join(', ')}{' '}
          · 그 매장 인스타를 이 토큰 계정이 관리하는 페이스북 페이지에 연결한 뒤{' '}
          <b>다시 확인</b>을 누르거나, 매장 줄에 인스타 토큰을 넣어 주세요.
        </p>
      ) : null}
    </div>
  );
}

/** 인스타 위치 태그: 게시물을 올릴 때 붙일 장소 (주소가 있는 페이스북 페이지). 기존 IgLocation 과 같은 API */
function IgLocN({ handle, scope }: { handle: string; scope: string }) {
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
      const r = await api<IgLoc>('mkt/ig-location', {
        method: 'PUT',
        body: { handle, storeId: scope, ...body },
      });
      setD(r);
      setInp('');
      toast(
        r.setting?.off
          ? '위치를 붙이지 않아요'
          : r.setting?.place
            ? '위치를 저장했어요'
            : '자동으로 바꿨어요',
      );
    } catch (e) {
      toast((e as Error).message);
    }
    setBusy(false);
  };
  const s = d?.setting;
  const pn = (p: IgPlace) => p.name ?? `페이지 ${p.id}`;
  const now = !d
    ? '불러오는 중…'
    : s?.off
      ? '안 붙임'
      : s?.place
        ? `${pn(s.place)} · 직접 고름`
        : d.auto
          ? `${pn(d.auto)} · 자동`
          : '아직 없음';
  return (
    <details className="tb-mka-more">
      <summary>
        게시물 위치 태그 <small>{now}</small>
      </summary>
      <p className="tb-mka-cap">
        @{handle} 로 올리는 피드 · 릴스에 매장 위치를 붙여요 (스토리 제외).
        인스타 위치는 주소가 등록된 페이스북 페이지예요. 페이스북 토큰으로
        연결된 계정은 그 페이지 주소를 자동으로 써요. 다른 장소를 쓰려면
        페이스북 페이지 주소(facebook.com/…)나 숫자 ID 를 넣어 주세요.
      </p>
      <div className="tb-mka-row">
        <input
          className="tb-in"
          placeholder="facebook.com/매장페이지 또는 숫자 ID"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={inp}
          onChange={(e) => setInp(e.target.value)}
        />
        <button
          type="button"
          className="tb-btn"
          disabled={busy || !inp.trim()}
          onClick={() => save({ place: inp })}
        >
          확인 · 저장
        </button>
      </div>
      <div className="tb-mka-row">
        {s?.place || s?.off ? (
          <button
            type="button"
            className="tb-btn is-s"
            disabled={busy}
            onClick={() => save({})}
          >
            자동으로
          </button>
        ) : null}
        {!s?.off ? (
          <button
            type="button"
            className="tb-btn is-s"
            disabled={busy}
            onClick={() => save({ off: true })}
          >
            안 붙이기
          </button>
        ) : null}
      </div>
    </details>
  );
}

/* ---------- 매장 계정 로그인 창 (?bulk=1, 기존 BulkModal): 매장마다 네이버 · 인스타 · 제때 ---------- */
function connTone(c?: Conn): Tone {
  if (!c) return 'off';
  if (c.status === 'connected') return 'ok';
  if (bad(c)) return 'risk';
  return 'warn';
}
function BulkN({
  S,
  C,
  onClose,
}: {
  S: Store[];
  C: Conns;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const kindsOf = (sid: string): Kind[] =>
    sid === 'hq'
      ? ['naver_place', 'instagram']
      : ['naver_place', 'instagram', 'jette'];
  const saveCard = async (sid: string) => {
    setBusy(true);
    const n = await C.save(kindsOf(sid).map((k) => [sid, k] as [string, Kind]));
    setBusy(false);
    toast(n ? `${n}개 계정을 저장했어요` : '바뀐 계정이 없어요');
  };
  const saveAll = async () => {
    setBusy(true);
    const n = await C.save(
      ['hq', ...S.map((s) => s.id)].flatMap((sid) =>
        kindsOf(sid).map((k) => [sid, k] as [string, Kind]),
      ),
    );
    setBusy(false);
    toast(n ? `${n}개 계정을 저장했어요` : '바뀐 계정이 없어요');
  };
  const box = (
    scope: string,
    kind: Kind,
    title: string,
    ph: string,
    off?: string,
  ) => {
    const c = C.get(scope, kind);
    const v = C.val(scope, kind);
    const t = connTone(c);
    return (
      <div className="tb-mka-bf">
        <span className="tb-mka-bf-l">{title}</span>
        {off ? (
          <p className="tb-mka-cap">{off}</p>
        ) : (
          <>
            <input
              className="tb-in"
              aria-label={`${title} 아이디`}
              autoComplete="off"
              autoCapitalize="off"
              placeholder={ph}
              value={v.u ?? c?.username ?? ''}
              onChange={(e) => C.set(scope, kind, { u: e.target.value })}
            />
            <input
              className="tb-in"
              type="password"
              aria-label={`${title} 비밀번호`}
              autoComplete="new-password"
              placeholder={c?.hasPassword ? '저장됨 · 바꿀 때만' : '비밀번호'}
              value={v.p ?? ''}
              onChange={(e) =>
                C.set(scope, kind, {
                  u: v.u ?? c?.username ?? '',
                  p: e.target.value,
                })
              }
            />
            <Stat t={t}>
              {!c
                ? '계정 없음'
                : c.status === 'unchecked'
                  ? '저장됨 · 확인 전'
                  : (CONN_STATUS_LABEL[c.status] ?? c.status)}
            </Stat>
            {c?.message ? <p className="tb-mka-cap">{c.message}</p> : null}
          </>
        )}
      </div>
    );
  };
  const card = (sid: string, name: string, sub: string, fields: ReactNode) => (
    <div key={sid} className="tb-mka-bk">
      <div className="tb-mka-bk-h">
        <b>{name}</b>
        {sub ? <span>{sub}</span> : null}
        <button
          type="button"
          className="tb-btn is-s"
          onClick={() => saveCard(sid)}
          disabled={busy}
        >
          저장
        </button>
      </div>
      <div className="tb-mka-bk-g">{fields}</div>
    </div>
  );
  return (
    <MktDialog
      title="매장 계정 로그인"
      wide
      onClose={onClose}
      foot={
        <>
          <p>
            비밀번호는 서버 키로 암호화돼요. 네이버 = 리뷰 답글 · 인스타 = 댓글
            · 제때 = 점주 앱 발주 자동 입력
          </p>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button
            type="button"
            className="tb-btn tb-btn-pri"
            onClick={saveAll}
            disabled={busy}
          >
            입력한 것 모두 저장
          </button>
        </>
      }
    >
      <div className="tb-mka-dlg">
        <MktAlert tone="info" head="점주와 통화하면서 한 곳씩">
          아이디 · 비밀번호를 넣고 저장을 누르세요. 수집기가 로그인해 보면
          결과가 바로 아래에 떠요. 승인 대기가 뜨면 점주님께 휴대폰 로그인
          알림을 승인해 달라고 하세요.
        </MktAlert>
        <div className="tb-mka-bks">
          {card(
            'hq',
            '개발사 (통합)',
            '매장 계정과 오갈 때 필요 · 먼저 넣어 주세요',
            <>
              {box(
                'hq',
                'naver_place',
                '네이버 (개발사 계정)',
                '개발사 네이버 아이디',
              )}
              {box('hq', 'instagram', '인스타', '개발사 인스타')}
              {box(
                'hq',
                'jette',
                '제때',
                '',
                '개발사 제때는 연동 메뉴에서 관리해요',
              )}
            </>,
          )}
          {S.map((s) =>
            card(
              s.id,
              storeShort(s.name),
              '계정 사용 동의 완료',
              <>
                {box(
                  s.id,
                  'naver_place',
                  '네이버 스마트플레이스',
                  '',
                  '개발사 계정 하나로 관리해요 · 스마트플레이스에서 개발사 계정을 초대해 주세요',
                )}
                {box(
                  s.id,
                  'instagram',
                  `인스타${s.links?.insta ? ` @${igHandle(s.links.insta)}` : ''}`,
                  '인스타 아이디',
                  shared(s)
                    ? '개발사 인스타로 같이 관리해요'
                    : s.links?.insta
                      ? ''
                      : '매장 인스타가 없어요',
                )}
                {box(s.id, 'jette', '제때 (발주 자동 입력)', '제때 아이디')}
              </>,
            ),
          )}
        </div>
      </div>
    </MktDialog>
  );
}
