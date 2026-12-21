'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { TbTabs, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { newDraft, type CStore } from '../contract-form';
import { addDays, fromServer, kstToday, type Contract, type SrvContract, type TplKey } from '../doc';
import { ArchiveN } from './archive-n';
import { ContractDetailN } from './detail-n';
import { DocsN } from './docs-n';
import { ContractFormN } from './form-n';
import { ExpiryN } from './expiry-n';
import { KAKAO_READY, TABS, isTab, renewTitle, type Tab } from './model';
import { ContractSk, LoadFail, NewMenu } from './parts';
import './contract-n.css';

/* =====================================================================
 * 계약서 2차 ('n'): "서명을 기다리는 것 · 곧 만료되는 것"을 먼저 보여 준다.
 *   탭(옛 화면과 같은 키, 주소 ?tab=): 가맹 · 본사 · 기타 · expiry
 *   제목 줄 오른쪽: 새 계약서 (양식 넷 + 종이 · PDF 보관)
 *   팝업: 작성(ContractFormN) · 상세(ContractDetailN) · 종이 보관(ArchiveN) 모두 2차 틀 (2026-12-19)
 *   데이터 · 처리 함수도 옛 화면(page.tsx ContractLegacy)과 같다. 창업 문의에서 오는 ?lead= 도 그대로 받는다.
 * ===================================================================== */

/** 갱신 계약 기간: 시작일부터 3년 (가맹계약서 제6조) → 3년 뒤 같은 날의 전날 */
const plus3y = (d: string) => addDays(`${Number(d.slice(0, 4)) + 3}${d.slice(4).replace('-02-29', '-02-28')}`, -1);

/** 창업 문의(api/v1/leads/:id)에서 계약서에 옮겨 담는 값 (옛 화면과 같음) */
interface LeadPrefill {
  name: string | null;
  phone: string | null;
  address: string | null;
  storeId: string | null;
  disclosedAt: string | null;
  contractedAt: string | null;
}

export function ContractN() {
  const router = useRouter();
  // 탭은 주소에서 바로 읽는다 (상태를 따로 두지 않아 ?tab= 링크가 그대로 열린다)
  const raw = useUrlParam('tab');
  const tab: Tab = isTab(raw) ? raw : '가맹';
  useEffect(() => {
    // 주소에 탭이 없거나 틀리면 기본 탭을 적어 둔다. 읽기는 지금 주소에서 다시 해서 링크로 연 탭을 덮지 않는다
    if (!isTab(new URLSearchParams(window.location.search).get('tab') ?? '')) setUrlParam('tab', '가맹');
  }, []);
  const go = (k: Tab) => setUrlParam('tab', k);

  const [stores, setStores] = useState<CStore[] | null>(null);
  const [contracts, setContracts] = useState<Contract[] | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    setErr('');
    api<SrvContract[]>('contracts')
      .then((r) => setContracts(r.map(fromServer)))
      .catch((e: Error) => {
        toast(e.message);
        setErr(e.message || '계약서를 불러오지 못했어요');
      });
  }, []);
  useEffect(load, [load]);

  // 진행 중인 계약서는 상세를 같이 읽는다: 서명 요청을 보낸 날(서명 기한) · 작성 중 경고(숙려 기간)
  const [full, setFull] = useState<Record<string, Contract>>({});
  useEffect(() => {
    if (!contracts) return;
    const ids = contracts.filter((c) => c.id && (c.status === '서명대기' || c.status === '작성중')).map((c) => c.id!);
    let on = true;
    void Promise.allSettled(ids.map((id) => api<SrvContract>(`contracts/${id}`))).then((rs) => {
      if (!on) return;
      const m: Record<string, Contract> = {};
      rs.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value.id === ids[i]) m[ids[i]] = fromServer(r.value);
      });
      setFull(m);
    });
    return () => {
      on = false;
    };
  }, [contracts]);

  const [form, setForm] = useState<Contract | null>(null);
  const [archive, setArchive] = useState<{ c?: Contract } | null>(null);
  const [detail, setDetail] = useState<Contract | null>(null);

  useEffect(() => {
    api<CStore[]>('stores')
      .then((ss) => {
        const list = ss.filter((s) => s.type !== 'PARTNER');
        setStores(list);
        // 가맹 개설 › 창업 문의에서 '가맹계약서 만들기'로 오면 (?lead=) 문의 내용으로 가맹계약서를 채워 연다 (옛 화면과 같음)
        const leadId = new URLSearchParams(window.location.search).get('lead');
        if (!leadId) return;
        // 주소에서 lead 만 지운다 (시안 · 탭 값은 남긴다)
        const u = new URL(window.location.href);
        u.searchParams.delete('lead');
        window.history.replaceState(window.history.state, '', u.toString());
        api<LeadPrefill>(`leads/${leadId}`)
          .then((l) => {
            const c = newDraft('franchise', list.find((s) => s.id === l.storeId) ?? null);
            const f = { ...c.fields };
            if (l.name) {
              f['가맹점 사장님명'] = f['가맹점 사장님명'] || l.name;
              f['성명'] = f['성명'] || l.name;
            }
            if (l.address && !f['점포소재지']) f['점포소재지'] = l.address;
            if (l.disclosedAt) f['정보공개서 제공일'] = l.disclosedAt;
            if (l.contractedAt) f['계약체결일'] = l.contractedAt;
            const signers = c.signers.map((o) => (o.role === '을' ? { ...o, name: o.name || l.name || '', phone: o.phone || l.phone || '' } : o));
            setForm({ ...c, leadId, fields: f, signers, title: c.storeId ? c.title : `${c.title}${l.name ? ` - ${l.name}` : ''}` });
          })
          .catch((e: Error) => toast(e.message));
      })
      .catch((e: Error) => {
        toast(e.message);
        setStores([]);
      });
  }, []);

  /** 새 계약서 초안. renew: 갱신 계약서 (계약 형태 '갱신', 제목에 (갱신), 기간은 지금 계약이 끝난 다음 날부터 3년) */
  const open = useCallback(
    (tpl: TplKey, storeId?: string, renew?: boolean) => {
      const s = stores?.find((x) => x.id === storeId) ?? null;
      const c = newDraft(tpl, s);
      if (!renew || tpl !== 'franchise') return setForm(c);
      const today = kstToday();
      const start = s?.contractEnd && s.contractEnd >= today ? addDays(s.contractEnd, 1) : today;
      setForm({
        ...c,
        title: renewTitle(c.title),
        fields: { ...c.fields, '계약 형태': '갱신' },
        startDate: start,
        endDate: plus3y(start),
      });
    },
    [stores],
  );
  const show = useCallback((c: Contract) => (c.kind === '보관' ? setArchive({ c }) : setDetail(c)), []);
  const closeForm = useCallback(() => setForm(null), []);
  const closeArchive = useCallback(() => setArchive(null), []);
  const closeDetail = useCallback(() => setDetail(null), []);

  // 제목 줄 오른쪽 자리(틀이 만든 #top-acts)에 새 계약서 버튼을 둔다
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  const td = kstToday();
  let body;
  if (err && !contracts) body = <LoadFail msg={err} onRetry={load} />;
  else if (!contracts || (tab === 'expiry' && !stores)) body = <ContractSk label={tab === 'expiry' ? '가맹계약 만료 현황을 불러오는 중' : '계약서를 불러오는 중'} />;
  else if (tab === 'expiry')
    body = <ExpiryN stores={stores ?? []} contracts={contracts} td={td} onShow={show} onNew={open} onInfo={() => router.push('/stores')} />;
  else body = <DocsN tab={tab} all={contracts} full={full} stores={stores} td={td} onShow={show} onNew={open} onTab={go} />;

  return (
    <>
      {acts
        ? createPortal(
            <NewMenu onNew={(t) => open(t)} onPaper={() => setArchive({})} />,
            acts,
          )
        : null}
      <TbTabs label="계약서 보기" items={TABS} value={tab} onChange={go} />
      {body}

      {form && (
        <ContractFormN
          init={form}
          stores={stores ?? []}
          onClose={closeForm}
          onSaved={(r) => {
            setForm(null);
            load();
            setDetail(fromServer(r));
          }}
        />
      )}
      {archive && (
        <ArchiveN
          c={archive.c}
          category={tab === 'expiry' ? '가맹' : tab}
          stores={stores ?? []}
          onClose={closeArchive}
          onSaved={() => {
            setArchive(null);
            load();
            // 가맹 보관이면 매장 계약 기간이 바뀌므로 매장도 다시 읽는다
            api<CStore[]>('stores')
              .then((ss) => setStores(ss.filter((s) => s.type !== 'PARTNER')))
              .catch(() => undefined);
          }}
        />
      )}
      {detail && (
        <ContractDetailN
          key={detail.id}
          c={detail}
          kakaoReady={KAKAO_READY}
          onEdit={(f) => {
            setForm(f);
            setDetail(null);
          }}
          onChanged={load}
          onClose={closeDetail}
        />
      )}
    </>
  );
}
