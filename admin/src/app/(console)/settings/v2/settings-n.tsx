'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { TbPanel, TbTabs, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { HqTab } from './hq-n';
import { OwnerTab } from './owner-n';
import { RequestTab } from './request-n';
import { LoadFail, SettingsSk } from './parts';
import { TABS, errMsg, isTab, type AccountRequestRow, type StoreRow, type Tab, type UserPatch, type UserRow } from './model';
import './settings-n.css';

/* =====================================================================
 * 계정 2차 ('n'): "누가 들어올 수 있고, 어디까지 할 수 있나"를 먼저 보여 준다.
 *   탭(옛 화면과 같은 키, 주소 ?tab=): hq(본사 계정, 기본) · owner(점주 계정) · request(계정 요청)
 *   제목 줄 오른쪽: 본사 계정 탭 '계정 추가', 점주 계정 탭 '점주 추가'
 *   데이터 · API 는 옛 화면(page.tsx SettingsLegacy)과 같다. 계정 관리는 대표 · 관리자만 (서버도 같은 규칙).
 *   고친 뒤에는 서버가 돌려준 값(없으면 보낸 값)으로 그 줄만 바꾼다 — 목록 전체를 다시 읽지 않아 스크롤 · 열린 팝업이 그대로.
 * ===================================================================== */

/** 서버가 돌려준 값이 계정 한 줄이면 그 값을, 아니면 보낸 값을 덮는다 */
const merge = (u: UserRow, body: UserPatch, res: unknown): UserRow => {
  const r = res && typeof res === 'object' && (res as UserRow).id === u.id ? (res as UserRow) : null;
  return { ...u, ...(body as Partial<UserRow>), ...(r ?? {}) };
};

export function SettingsN() {
  const { me } = useMe();
  // 탭은 주소에서 바로 읽는다 (상태를 따로 두지 않아 ?tab= 링크가 그대로 열린다)
  const raw = useUrlParam('tab');
  const tab: Tab = isTab(raw) ? raw : 'hq';
  useEffect(() => {
    // 주소에 탭이 없거나 틀리면 기본 탭을 적어 둔다. 지금 주소에서 다시 읽어 링크로 연 탭을 덮지 않는다
    if (!isTab(new URLSearchParams(window.location.search).get('tab') ?? '')) setUrlParam('tab', 'hq');
  }, []);
  const go = useCallback((k: Tab) => {
    setUrlParam('tab', k);
    window.scrollTo({ top: 0 });
  }, []);

  const isAdmin = !!me?.user.full || me?.user.kind === 'OPERATOR' || me?.user.hqRole === 'ADMIN';
  const iAmOp = me?.user.kind === 'OPERATOR';

  /* ---------- 데이터 (옛 화면과 같은 API) ---------- */
  const [hq, setHq] = useState<UserRow[] | null>(null);
  const [owners, setOwners] = useState<UserRow[] | null>(null);
  const [reqs, setReqs] = useState<AccountRequestRow[] | null>(null);
  const [stores, setStores] = useState<StoreRow[] | null>(null);
  const [err, setErr] = useState('');

  const loadHq = useCallback(() => {
    // 본사 계정 탭에는 관리자(더비서 운영 계정)도 같이 보인다 (옛 화면과 같음)
    Promise.all([api<UserRow[]>('users?kind=OPERATOR'), api<UserRow[]>('users?kind=HQ')])
      .then(([a, b]) => setHq([...a, ...b]))
      .catch((e: Error) => {
        toast(e.message);
        setErr(errMsg(e));
      });
  }, []);
  const loadOwners = useCallback(() => {
    api<UserRow[]>('users?kind=OWNER')
      .then(setOwners)
      .catch((e: Error) => {
        toast(e.message);
        setErr(errMsg(e));
      });
  }, []);
  const loadReqs = useCallback(() => {
    api<AccountRequestRow[]>('account-requests')
      .then(setReqs)
      .catch((e: Error) => {
        toast(e.message);
        setErr(errMsg(e));
      });
  }, []);
  const loadAll = useCallback(() => {
    setErr('');
    loadHq();
    loadOwners();
    loadReqs();
    api<StoreRow[]>('stores')
      .then(setStores)
      .catch(() => setStores([]));
  }, [loadHq, loadOwners, loadReqs]);
  useEffect(() => {
    if (isAdmin) loadAll();
  }, [isAdmin, loadAll]);

  /* ---------- 고치기 (옛 처리 함수와 같은 API) ---------- */
  const putRow = (set: typeof setHq, u: UserRow) => set((l) => (l ? l.map((x) => (x.id === u.id ? u : x)) : l));
  const patchUser = useCallback(async (u: UserRow, body: UserPatch, msg?: string) => {
    try {
      const res = await api(`users/${u.id}`, { method: 'PATCH', body });
      const extra: Partial<UserRow> = {};
      // 역할을 관리자로 바꾸면 계정 종류도 운영 계정이 된다
      if (body.hqRole === 'OPERATOR') extra.kind = 'OPERATOR';
      else if (body.hqRole && u.kind === 'OPERATOR') extra.kind = 'HQ';
      const next = merge(u, { ...body, ...extra }, res);
      putRow(u.kind === 'OWNER' ? setOwners : setHq, next);
      if (msg) toast(msg);
      return next;
    } catch (e) {
      toast(errMsg(e));
      return null;
    }
  }, []);
  const savePerms = useCallback(async (u: UserRow, permissions: UserRow['permissions']) => {
    try {
      const res = await api(`users/${u.id}/permissions`, { method: 'PUT', body: { permissions } });
      const next = merge(u, { permissions }, res);
      putRow(setHq, next);
      toast('메뉴 권한을 저장했어요.');
      return next;
    } catch (e) {
      toast(errMsg(e));
      return null;
    }
  }, []);
  const resetPassword = useCallback(async (u: UserRow, password: string) => {
    try {
      await api(`users/${u.id}/password`, { body: { password } });
      return true;
    } catch (e) {
      toast(errMsg(e));
      return false;
    }
  }, []);
  const saveStores = useCallback(async (u: UserRow, storeIds: string[]) => {
    try {
      const res = await api(`users/${u.id}/stores`, { method: 'PUT', body: { storeIds } });
      const picked = (stores ?? []).filter((s) => storeIds.includes(s.id)).map(({ id, code, name }) => ({ id, code, name }));
      putRow(setOwners, merge(u, { stores: picked }, res));
      toast('매장을 바꿨어요.');
      return true;
    } catch (e) {
      toast(errMsg(e));
      return false;
    }
  }, [stores]);
  const addHq = useCallback((u: UserRow) => setHq((l) => (l ? [...l, u] : [u])), []);
  const addOwner = useCallback((u: UserRow) => setOwners((l) => (l ? [...l, u] : [u])), []);

  // 제목 줄 오른쪽 자리(틀이 만든 #top-acts)
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);
  const [adding, setAdding] = useState<'' | 'hq' | 'owner'>('');

  if (!me) return <SettingsSk />;
  // 내 비밀번호 · 화면 모드 등 개인 설정은 프로필 › 마이페이지(/me). 여기는 대표 · 운영자용 계정 관리
  if (!isAdmin)
    return (
      <TbPanel title="계정 관리는 대표만 할 수 있어요">
        <p className="tb-settings-fail">내 비밀번호는 오른쪽 위 프로필(마이페이지)에서 바꿔요.</p>
      </TbPanel>
    );

  const reqOpen = reqs?.filter((r) => r.status === 'open') ?? [];
  let body;
  if (err && !(tab === 'hq' ? hq : tab === 'owner' ? owners : reqs)) body = <LoadFail msg={err} onRetry={loadAll} />;
  else if (tab === 'hq')
    body = hq ? (
      <HqTab
        rows={hq}
        selfId={me.user.id}
        iAmOp={iAmOp}
        reqOpen={reqOpen.length}
        onGo={go}
        adding={adding === 'hq'}
        onAdding={(v) => setAdding(v ? 'hq' : '')}
        onAdded={addHq}
        patchUser={patchUser}
        savePerms={savePerms}
        resetPassword={resetPassword}
      />
    ) : (
      <SettingsSk label="본사 계정을 불러오는 중" />
    );
  else if (tab === 'owner')
    body = owners ? (
      <OwnerTab
        rows={owners}
        stores={stores ?? []}
        reqOpen={reqOpen.length}
        onGo={go}
        adding={adding === 'owner'}
        onAdding={(v) => setAdding(v ? 'owner' : '')}
        onAdded={addOwner}
        patchUser={patchUser}
        resetPassword={resetPassword}
        saveStores={saveStores}
      />
    ) : (
      <SettingsSk label="점주 계정을 불러오는 중" />
    );
  else
    body = reqs ? (
      <RequestTab rows={reqs} owners={owners ?? []} onGo={go} reload={loadReqs} setRows={setReqs} />
    ) : (
      <SettingsSk label="계정 요청을 불러오는 중" />
    );

  return (
    <>
      {acts && tab !== 'request' && (tab === 'hq' ? hq : owners)
        ? createPortal(
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => setAdding(tab === 'hq' ? 'hq' : 'owner')}>
              {tab === 'hq' ? '계정 추가' : '점주 추가'}
            </button>,
            acts,
          )
        : null}
      <TbTabs label="계정 보기" items={TABS} value={tab} onChange={go} />
      {body}
    </>
  );
}
