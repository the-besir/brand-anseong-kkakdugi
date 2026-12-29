'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { TbTabs, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { menuOn } from '@/lib/phase';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { StoreDialog } from './dialog-n';
import { OpenN } from './open-n';
import { ClosedN, PartnerN } from './other-n';
import { Ico, LoadFail, StoresSk } from './parts';
import type { Can } from './sheet-n';
import { TAB_KEYS, TAB_LABEL, inTab, isTab, kstToday, newDraft, type Draft, type Store, type Tab } from './model';
import './stores-n.css';

/* =====================================================================
 * 매장 2차 ('n'): "지금 챙길 매장이 어디인가"를 먼저, 그다음 매장 하나를 빨리 찾아 정보 보기.
 *   탭(옛 화면과 같은 키, 주소 ?tab=): open(운영) · closed(폐업) · partner(거래처). 탭 이름 옆 숫자도 옛 화면처럼
 *   제목 줄 오른쪽: 매장 추가 (거래처 탭은 거래처 추가). 고칠 수 있는 사람만
 *   정보 창: 있는 매장은 보기 → 정보 고치기, 새 매장은 바로 입력. API 는 옛 화면과 같다 (GET stores · POST stores · PATCH stores/:id)
 *   주소 ?store=<id> 로 열면 그 매장 정보 창이 바로 열린다 (계약서 · 대시보드에서 매장 하나로 보낼 때)
 * ===================================================================== */

export function StoresN() {
  const { me } = useMe();
  const canWrite = me?.access.stores === 'WRITE';
  const can: Can = useMemo(
    () => ({
      contract: menuOn('contract') && (me?.access.contract ?? 'NONE') !== 'NONE',
      open: menuOn('open') && (me?.access.open ?? 'NONE') !== 'NONE',
    }),
    [me],
  );

  // 탭은 주소에서 바로 읽는다 (상태를 따로 두지 않아 ?tab= 링크가 그대로 열린다)
  const raw = useUrlParam('tab');
  const tab: Tab = isTab(raw) ? raw : 'open';
  useEffect(() => {
    // 주소에 탭이 없거나 틀리면 기본 탭을 적어 둔다. 지금 주소에서 다시 읽어 링크로 연 탭을 덮지 않는다
    if (!isTab(new URLSearchParams(window.location.search).get('tab') ?? '')) setUrlParam('tab', 'open');
  }, []);
  const go = (k: Tab) => setUrlParam('tab', k);

  const [rows, setRows] = useState<Store[] | null>(null);
  const [err, setErr] = useState('');
  const reload = useCallback(() => {
    setErr('');
    api<Store[]>('stores?closed=1')
      .then(setRows)
      .catch((e: Error) => {
        toast(e.message);
        setErr(e.message || '매장을 불러오지 못했어요');
      });
  }, []);
  useEffect(reload, [reload]);

  /** 정보 창: 보기(edit 없음) · 고치기(edit) · 새로(id 없음) */
  const [dlg, setDlg] = useState<{ s: Draft; edit?: boolean } | null>(null);
  const show = useCallback((s: Store) => setDlg({ s }), []);
  const edit = useCallback((s: Store) => setDlg({ s, edit: true }), []);
  const add = useCallback(() => setDlg({ s: newDraft(tab === 'partner') }), [tab]);

  // ?store=<id> 로 오면 그 매장 정보 창을 연다 (한 번)
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (!rows || opened) return;
    setOpened(true);
    const id = new URLSearchParams(window.location.search).get('store');
    if (!id) return;
    const s = rows.find((x) => x.id === id);
    if (!s) return;
    const t: Tab = s.type === 'PARTNER' ? 'partner' : s.status === 'CLOSED' ? 'closed' : 'open';
    if (t !== tab) go(t);
    setDlg({ s });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, opened]);
  const closeDlg = useCallback(() => {
    setDlg(null);
    const u = new URL(window.location.href);
    if (u.searchParams.has('store')) {
      u.searchParams.delete('store');
      window.history.replaceState(window.history.state, '', u.toString());
    }
  }, []);

  // 제목 줄 오른쪽 자리(틀이 만든 #top-acts)에 추가 버튼을 둔다
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  const td = kstToday();
  const items = useMemo(() => TAB_KEYS.map((k) => [k, rows ? `${TAB_LABEL[k]} ${rows.filter((s) => inTab(k, s)).length}` : TAB_LABEL[k]] as const), [rows]);
  const list = useMemo(() => (rows ?? []).filter((s) => inTab(tab, s)), [rows, tab]);

  let body;
  if (err && !rows) body = <LoadFail msg={err} onRetry={reload} />;
  else if (!rows) body = <StoresSk label={tab === 'partner' ? '거래처를 불러오는 중' : '매장을 불러오는 중'} />;
  else if (tab === 'closed') body = <ClosedN list={list} td={td} onShow={show} />;
  else if (tab === 'partner') body = <PartnerN list={list} can={can} canWrite={canWrite} onShow={show} onAdd={add} />;
  else body = <OpenN list={list} all={rows} td={td} can={can} canWrite={canWrite} onShow={show} onEdit={edit} onAdd={add} />;

  return (
    <>
      {acts && canWrite
        ? createPortal(
            <button type="button" className="tb-btn tb-btn-pri" onClick={add}>
              <Ico n="plus" />
              {tab === 'partner' ? '거래처 추가' : '매장 추가'}
            </button>,
            acts,
          )
        : null}
      <TbTabs label="매장 보기" items={items} value={tab} onChange={go} />
      {body}
      {dlg ? (
        <StoreDialog
          key={`${dlg.s.id ?? 'new'}-${dlg.edit ? 'e' : 'v'}`}
          store={dlg.s}
          edit={dlg.edit}
          canWrite={canWrite}
          can={can}
          td={td}
          onClose={closeDlg}
          onSaved={(r) => {
            closeDlg();
            reload();
            // 새로 만든 매장은 그 탭으로 옮겨 보여 준다
            if (r && !dlg.s.id) go(r.type === 'PARTNER' ? 'partner' : r.status === 'CLOSED' ? 'closed' : 'open');
          }}
        />
      ) : null}
    </>
  );
}
