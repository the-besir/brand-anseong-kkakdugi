'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, Empty, Modal, Select, toast, SkTable, ChipBar } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { useSkin } from '@/design/skin';
import { StoresN } from './v2/stores-n';

type StoreType = 'DIRECT' | 'FRANCHISE' | 'PARTNER';
type StoreStatus = 'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';

interface Store {
  id: string;
  code: string;
  name: string;
  type: StoreType;
  status: StoreStatus;
  closeNote: string | null;
  address: string | null;
  phone: string | null;
  hours: string | null;
  links: { place?: string; insta?: string; blog?: string } | null;
  profile: { holiday?: string | null; delivery?: string | null; sido?: string | null; sigungu?: string | null } | null;
  ownerName: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
  contractStart: string | null;
  contractEnd: string | null;
  royaltyType: 'RATE' | 'FIXED' | 'NONE';
  royaltyValue: number | null;
  posVendor: string | null;
  posStoreId: string | null;
  note: string | null;
  aliases: string[];
  bizNo: string | null;
  bizName: string | null;
  bizOwner: string | null;
  bizType: string | null;
  bizItem: string | null;
  bizAddress: string | null;
  taxEmail: string | null;
}

const TYPE_LABEL: Record<StoreType, string> = { DIRECT: '직영', FRANCHISE: '가맹', PARTNER: '거래처' };
const STATUS_LABEL: Record<StoreStatus, string> = { PREPARING: '오픈준비', OPEN: '운영', CHECK: '확인필요', CLOSED: '폐업' };
const opts = <T extends string>(m: Record<T, string>) => (Object.keys(m) as T[]).map((value) => ({ value, label: m[value] }));
const TABS = [
  { key: 'open', label: '운영', match: (s: Store) => s.type !== 'PARTNER' && s.status !== 'CLOSED' },
  { key: 'closed', label: '폐업', match: (s: Store) => s.type !== 'PARTNER' && s.status === 'CLOSED' },
  { key: 'partner', label: '거래처', match: (s: Store) => s.type === 'PARTNER' },
] as const;

const daysLeft = (ymd: string | null) => (ymd ? Math.ceil((new Date(`${ymd}T00:00:00+09:00`).getTime() - Date.now()) / 86_400_000) : null);

/** 매장: 시안 전환. 2차('n')는 v2/stores-n.tsx, 그 밖에는 옛 화면 그대로 */
export default function StoresPage() {
  const skin = useSkin();
  return skin === 'n' ? <StoresN /> : <StoresLegacy />;
}

/** 매장: 기존 본사앱의 매장 목록 + 매장 정보 팝업(보기·수정) */
function StoresLegacy() {
  const { me } = useMe();
  const canWrite = me?.access.stores === 'WRITE';
  const [rows, setRows] = useState<Store[] | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('open');
  const [edit, setEdit] = useState<Partial<Store> | null>(null);

  const reload = useCallback(() => {
    api<Store[]>('stores?closed=1')
      .then(setRows)
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(reload, [reload]);

  const current = TABS.find((t) => t.key === tab)!;
  const list = rows?.filter(current.match) ?? [];

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row">
        <ChipBar label="매장 구분" items={TABS.map((t) => [t.key, `${t.label} ${rows ? rows.filter(t.match).length : ''}`.trim()] as const)} value={tab} onChange={setTab} />
        <span className="grow" />
        {canWrite && (
          <button className="btn sm" onClick={() => setEdit({ type: 'FRANCHISE', status: 'PREPARING', royaltyType: 'RATE', royaltyValue: 2.2 })}>
            + 매장 추가 (직영/가맹)
          </button>
        )}
      </div>

      <Card>
        {!rows ? (
          <SkTable rows={8} cols={7} title={false} card={false} />
        ) : list.length === 0 ? (
          <Empty>해당하는 매장이 없어요.</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th align="left">매장</th>
                  <th align="left">구분</th>
                  <th align="left">상태</th>
                  <th align="left">주소</th>
                  <th align="left">전화</th>
                  <th align="left">영업시간 · 휴무</th>
                  <th align="left">점주</th>
                  <th align="left">계약 만료</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((s) => {
                  const left = daysLeft(s.contractEnd);
                  return (
                    <tr key={s.id}>
                      <td>
                        <b>{s.name}</b>
                        {s.type !== 'PARTNER' && !s.bizNo && <span className="tag yel" style={{ marginLeft: 6 }}>사업자 정보 없음</span>}
                      </td>
                      <td>{TYPE_LABEL[s.type]}</td>
                      <td className={s.status === 'OPEN' ? 'grn' : s.status === 'CLOSED' ? 'mut' : 'yel'}>{STATUS_LABEL[s.status]}</td>
                      <td className="sm">{s.address ?? '–'}</td>
                      <td className="sm">{s.phone ?? '–'}</td>
                      <td className="xs mut">
                        {s.hours ?? ''}
                        {s.profile?.holiday ? ` · ${s.profile.holiday}` : ''}
                      </td>
                      <td className="sm">{s.ownerName ?? '–'}</td>
                      <td className="sm">
                        {s.contractEnd ?? '–'}
                        {left != null && left <= 90 && <span className={`tag ${left < 0 ? 'red' : 'yel'}`} style={{ marginLeft: 6 }}>{left < 0 ? `${-left}일 지남` : `D-${left}`}</span>}
                      </td>
                      <td align="right">
                        <button className="btn sm ghost" onClick={() => setEdit(s)}>정보</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {edit && (
        <StoreForm
          store={edit}
          canWrite={canWrite}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function StoreForm({
  store,
  canWrite,
  onClose,
  onSaved,
}: {
  store: Partial<Store>;
  canWrite: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState<Partial<Store>>(store);
  const set = (k: keyof Store, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const setLink = (k: 'place' | 'insta' | 'blog', v: string) => setF((p) => ({ ...p, links: { ...(p.links ?? {}), [k]: v } }));
  const input = (k: keyof Store, label: string, type = 'text') => (
    <div>
      <label>{label}</label>
      <input type={type} value={(f[k] as string | number | null) ?? ''} readOnly={!canWrite} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  const save = async () => {
    if (!f.name) return toast('매장명을 입력하세요');
    const body = {
      name: f.name,
      type: f.type,
      status: f.status,
      closeNote: f.closeNote ?? undefined,
      address: f.address ?? undefined,
      phone: f.phone ?? undefined,
      hours: f.hours ?? undefined,
      links: f.links ?? undefined,
      ownerName: f.ownerName ?? undefined,
      ownerPhone: f.ownerPhone ?? undefined,
      ownerEmail: f.ownerEmail ?? undefined,
      contractStart: f.contractStart || null,
      contractEnd: f.contractEnd || null,
      royaltyType: f.royaltyType,
      royaltyValue: f.royaltyValue === null || f.royaltyValue === undefined || String(f.royaltyValue) === '' ? null : Number(f.royaltyValue),
      posVendor: f.posVendor ?? undefined,
      posStoreId: f.posStoreId ?? undefined,
      note: f.note ?? undefined,
      bizNo: f.bizNo ?? undefined,
      bizName: f.bizName ?? undefined,
      bizOwner: f.bizOwner ?? undefined,
      bizType: f.bizType ?? undefined,
      bizItem: f.bizItem ?? undefined,
      bizAddress: f.bizAddress ?? undefined,
      taxEmail: f.taxEmail ?? undefined,
    };
    try {
      await api(f.id ? `stores/${f.id}` : 'stores', { method: f.id ? 'PATCH' : 'POST', body });
      toast('저장했습니다');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <Modal
      title={f.id ? '매장 정보' : '매장 추가'}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>닫기</button>
          {canWrite && <button className="btn pri" onClick={save}>저장</button>}
        </>
      }
    >
        <div className="col" style={{ gap: 10 }}>
          <div className="grid g3">
            {input('name', '매장명')}
            <div>
              <label>구분</label>
              <Select value={f.type} disabled={!canWrite} onChange={(v) => set('type', v)} options={opts(TYPE_LABEL)} />
            </div>
            <div>
              <label>상태</label>
              <Select value={f.status} disabled={!canWrite} onChange={(v) => set('status', v)} options={opts(STATUS_LABEL)} />
            </div>
          </div>
          {input('address', '주소')}
          <div className="grid g3">
            {input('phone', '매장 전화')}
            {input('ownerName', '점주명')}
            {input('ownerPhone', '점주 연락처')}
          </div>
          <div className="grid g3">
            {input('ownerEmail', '점주 이메일 (계약서 발송용)')}
            {input('contractStart', '가맹계약일', 'date')}
            {input('contractEnd', '계약만료일', 'date')}
          </div>
          <div className="grid g3">
            <div>
              <label>로열티</label>
              <Select
                value={f.royaltyType}
                disabled={!canWrite}
                onChange={(v) => set('royaltyType', v)}
                options={[
                  { value: 'RATE', label: '정률 (%)' },
                  { value: 'FIXED', label: '정액 (원)' },
                  { value: 'NONE', label: '없음' },
                ]}
              />
            </div>
            {input('royaltyValue', f.royaltyType === 'FIXED' ? '금액 (원)' : '비율 (%)', 'number')}
            {input('hours', '영업시간')}
          </div>
          <div className="grid g3">
            {(['place', 'insta', 'blog'] as const).map((k) => (
              <div key={k}>
                <label>{{ place: '네이버 플레이스', insta: '인스타그램', blog: '블로그' }[k]}</label>
                <input value={f.links?.[k] ?? ''} readOnly={!canWrite} onChange={(e) => setLink(k, e.target.value)} />
              </div>
            ))}
          </div>
          <div className="grid g3">
            <div>
              <label>POS</label>
              <Select
                value={f.posVendor ?? ''}
                disabled={!canWrite}
                onChange={(v) => set('posVendor', v)}
                options={[
                  { value: '', label: '미연동' },
                  { value: 'kiwoom', label: '키움POS' },
                  { value: 'okpos', label: '오케이포스' },
                ]}
              />
            </div>
            {input('posStoreId', 'POS 매장 ID')}
            {input('closeNote', '폐업 · 상태 메모')}
          </div>
          <div className="b sm" style={{ marginTop: 6 }}>
            사업자 정보 <span className="xs mut">로열티 · 물류비 세금계산서를 이 사업자로 발행해요. 직영은 본사 법인(또는 종사업장) 번호</span>
          </div>
          <div className="grid g3">
            {input('bizNo', '사업자등록번호 (예: 644-86-01384)')}
            {input('bizName', '상호')}
            {input('bizOwner', '대표자')}
          </div>
          <div className="grid g3">
            {input('bizType', '업태 (예: 음식점업)')}
            {input('bizItem', '종목 (예: 한식)')}
            {input('taxEmail', '세금계산서 이메일', 'email')}
          </div>
          {input('bizAddress', '사업장 주소 (매장 주소와 다를 때만)')}
          <div>
            <label>메모</label>
            <textarea rows={2} value={f.note ?? ''} readOnly={!canWrite} onChange={(e) => set('note', e.target.value)} />
          </div>
          {!!f.aliases?.length && <div className="xs mut">다른 이름(제때 등): {f.aliases.join(', ')}</div>}
        </div>
    </Modal>
  );
}
