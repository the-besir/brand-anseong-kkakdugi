'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { TbTabs, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { ACCOUNT_BODY, NEGOTIATION_BODY, addDays, brand, kstToday, type Detail, type NoticeRow, type Req, type Store } from '../notice-lib';
import { EditN } from './edit-n';
import { ListN, type ListActs } from './list-n';
import { TABS, grpOf, isTab, kindOf, listModel, type Tab } from './model';
import { LoadFail, NewMenu, NoticeSk, OwnerApp, type NewKind } from './parts-n';
import { ReqN, type SendReq, type StoreCtx } from './req-n';
import { ViewN } from './view-n';
import './notice-n.css';

/* =====================================================================
 * 점주 소통 2차 ('n'): "점주가 답을 다 했나, 지금 내가 챙길 것은 무엇인가"를 먼저 보여 준다.
 *   탭(옛 화면과 같은 키, 주소 ?tab=): list 공지 · 협의 · req 점주 요청 (대시보드 '챙길 일'의 ?tab=req 링크 그대로)
 *   제목 줄 오른쪽: 동의서 · 협의 ▾ (필수품목 협의 · 매장 계정 로그인 동의서 · 광고 · 판촉 동의서) + 공지 쓰기
 *   팝업: 상세(view-n) · 쓰기/고치기(edit-n) · (요청 상태 판 시안의) 답장
 *   데이터 · API 는 옛 화면(page.tsx NoticeLegacy)과 같다: notices · notices/:id · owner-requests · stores
 * ===================================================================== */

export function NoticeN() {
  const { me } = useMe();
  const canWrite = me?.access.notice === 'WRITE';

  // 탭은 주소에서 바로 읽는다 (상태를 따로 두지 않아 ?tab=req 링크가 그대로 열린다)
  const raw = useUrlParam('tab');
  const tab: Tab = isTab(raw) ? raw : 'list';
  useEffect(() => {
    if (!isTab(new URLSearchParams(window.location.search).get('tab') ?? '')) setUrlParam('tab', 'list');
  }, []);
  const go = useCallback((k: Tab) => setUrlParam('tab', k), []);

  const [rows, setRows] = useState<NoticeRow[] | null>(null);
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [stores, setStores] = useState<Store[]>([]);
  const [errN, setErrN] = useState('');
  const [errR, setErrR] = useState('');
  const reload = useCallback(() => {
    setErrN('');
    setErrR('');
    api<NoticeRow[]>('notices')
      .then(setRows)
      .catch((e: Error) => {
        toast(e.message);
        setErrN(e.message || '공지를 불러오지 못했어요');
      });
    api<Req[]>('owner-requests')
      .then(setReqs)
      .catch((e: Error) => {
        toast(e.message);
        setErrR(e.message || '점주 요청을 불러오지 못했어요');
      });
  }, []);
  useEffect(() => {
    reload();
    api<Store[]>('stores')
      .then(setStores)
      .catch((e: Error) => toast(e.message));
  }, [reload]);

  // 진행 중인 공지 · 동의서는 매장별 응답(상세)을 같이 읽는다: 공지를 안 본 매장 수 · 매장 판
  const [details, setDetails] = useState<Record<string, Detail>>({});
  useEffect(() => {
    if (!rows) return;
    const ids = rows.filter((n) => n.status === 'active').map((n) => n.id);
    let on = true;
    void Promise.allSettled(ids.map((id) => api<Detail>(`notices/${id}`))).then((rs) => {
      if (!on) return;
      const m: Record<string, Detail> = {};
      rs.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value?.id === ids[i]) m[ids[i]] = r.value;
      });
      setDetails(m);
    });
    return () => {
      on = false;
    };
  }, [rows]);

  // 답장 결과: 다시 불러오기 전에도 바로 옮겨 보이게 응답을 덮어 둔다 (서버 값이 오면 같은 값)
  const [patch, setPatch] = useState<Record<string, Req>>({});
  const reqList = useMemo(() => (reqs ? reqs.map((r) => patch[r.id] ?? r) : null), [reqs, patch]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const send: SendReq = useCallback(
    async (r, status, answer) => {
      try {
        const res = await api<Req>(`owner-requests/${r.id}`, { method: 'PATCH', body: { status, answer: answer || undefined } });
        const next: Req =
          res && res.id === r.id
            ? res
            : { ...r, status, answer: answer || r.answer, answeredAt: answer ? new Date().toISOString() : r.answeredAt };
        setPatch((p) => ({ ...p, [r.id]: next }));
        setDrafts((d) => ({ ...d, [r.id]: '' }));
        toast('점주에게 알렸어요');
        reload();
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      }
    },
    [reload],
  );
  const setDraft = useCallback((id: string, v: string) => setDrafts((d) => ({ ...d, [id]: v })), []);

  const [view, setView] = useState<{ id: string; focus?: 'result' } | null>(null);
  const [edit, setEdit] = useState<Partial<Detail> | null>(null);
  const [reminded, setReminded] = useState<Record<string, boolean>>({});
  const remind = useCallback(async (id: string) => {
    try {
      await api(`notices/${id}/remind`, { method: 'POST' });
      toast('아직 확인 안 한 매장에 다시 알렸어요');
      setReminded((m) => ({ ...m, [id]: true }));
    } catch (e) {
      toast((e as Error).message);
    }
  }, []);

  /** 새로 만들기 초안: 옛 화면 버튼 넷과 같은 값 */
  const onNew = useCallback((k: NewKind) => {
    const today = kstToday();
    if (k === 'GENERAL') return setEdit({ type: 'GENERAL', allStores: true });
    if (k === 'ACCOUNT') return setEdit({ type: 'CONSENT', consentKind: 'ACCOUNT', title: '매장 계정 사용 동의서', body: ACCOUNT_BODY, allStores: true });
    if (k === 'PROMO')
      return setEdit({ type: 'CONSENT', consentKind: 'PROMO', allStores: true, endsAt: addDays(today, 5), meta: { from: addDays(today, 7), to: addDays(today, 37) } });
    setEdit({
      type: 'NEGOTIATION',
      title: '필수품목 거래조건 변경 협의 안내',
      body: NEGOTIATION_BODY(today, addDays(today, 14)),
      allStores: true,
      startsAt: today,
      endsAt: addDays(today, 14),
    });
  }, []);

  const closeView = useCallback(() => setView(null), []);
  // 요청 답장 옆 '이 매장 참고': 진행 중인 공지 · 동의서 중 이 매장이 아직 확인 · 서명하지 않은 것
  const unread = useCallback(
    (storeName: string) => {
      const out: StoreCtx[] = [];
      for (const n of rows ?? []) {
        const d = details[n.id];
        if (!d || n.status !== 'active') continue;
        const s = d.stores.find((x) => x.name === storeName);
        if (!s?.target) continue;
        const wait = n.type === 'CONSENT' ? !s.agreedAt && !s.disagreedAt : !s.readAt;
        if (wait) out.push({ id: n.id, title: n.title, kind: kindOf(n), verb: n.type === 'CONSENT' ? '서명' : '확인' });
      }
      return out;
    },
    [rows, details],
  );
  const m = useMemo(() => (rows ? listModel(rows, details) : null), [rows, details]);
  const reqNeed = (reqList ?? []).filter((r) => grpOf(r) === 'need').length;
  const acts: ListActs = {
    canWrite,
    onOpen: (id, focus) => setView({ id, focus }),
    onRemind: (id) => void remind(id),
    reminded,
    onReq: () => go('req'),
    onNew,
  };

  // 제목 줄 오른쪽 자리(틀이 만든 #top-acts)
  const [top, setTop] = useState<HTMLElement | null>(null);
  useEffect(() => setTop(document.getElementById('top-acts')), []);

  let body;
  if (tab === 'list') {
    if (errN && !rows) body = <LoadFail what="공지 · 협의" msg={errN} onRetry={reload} />;
    else if (!m) body = <NoticeSk label="점주 소통 기록을 불러오는 중" />;
    else body = <ListN m={m} details={details} reqNeed={reqNeed} a={acts} />;
  } else {
    if (errR && !reqList) body = <LoadFail what="점주 요청" msg={errR} onRetry={reload} />;
    else if (!reqList) body = <NoticeSk label="점주 요청을 불러오는 중" req />;
    else body = <ReqN reqs={reqList} ra={{ canWrite, send, drafts, setDraft, unread, onNotice: (id) => setView({ id }) }} />;
  }

  return (
    <>
      {top && canWrite ? createPortal(<NewMenu onNew={onNew} />, top) : null}
      <TbTabs
        label="점주 소통 보기"
        items={TABS.map(([k, l]) => [k, k === 'req' && reqNeed ? `${l} ${reqNeed}` : l] as const)}
        value={tab}
        onChange={go}
      />
      <div className="tb-stack tb-notice">
        {body}
        <OwnerApp />
      </div>

      {view ? (
        <ViewN
          key={view.id}
          id={view.id}
          focus={view.focus}
          canWrite={canWrite}
          onClose={closeView}
          onChanged={reload}
          onReminded={(id) => setReminded((x) => ({ ...x, [id]: true }))}
          onEdit={(d) => {
            setView(null);
            setEdit(d);
          }}
        />
      ) : null}
      {edit ? (
        <EditN
          n={edit}
          stores={brand(stores)}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            reload();
          }}
        />
      ) : null}
    </>
  );
}
