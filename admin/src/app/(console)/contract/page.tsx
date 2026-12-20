'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SkList, SkTable, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { ArchiveForm } from './archive-form';
import { ContractDetail } from './contract-detail';
import { ContractForm, newDraft, type CStore } from './contract-form';
import { CST, daysBetween, dtLabel, fromServer, kstToday, type CKind, type Contract, type SrvContract, type TplKey } from './doc';
import { useSkin } from '@/design/skin';
import { ContractN } from './v2/contract-n';

type Tab = CKind | 'expiry';
const TABS: [Tab, string][] = [
  ['가맹', '가맹점 계약서'],
  ['본사', '본사 계약서'],
  ['기타', '기타 계약서'],
  ['expiry', '가맹계약 만료 현황'],
];
/** 창업 문의(api/v1/leads/:id)에서 계약서에 옮겨 담는 값 */
interface LeadPrefill {
  name: string | null;
  phone: string | null;
  address: string | null;
  storeId: string | null;
  disclosedAt: string | null;
  contractedAt: string | null;
}
const tabOf = (c: Contract) => (c.kind === '보관' ? c.category : c.kind);

/** 계약서: 시안 전환. 2차('n')는 v2/contract-n.tsx, 그 밖에는 옛 화면 그대로 */
export default function ContractPage() {
  const skin = useSkin();
  return skin === 'n' ? <ContractN /> : <ContractLegacy />;
}

/** 계약서: 기존 본사앱 viewContract (전자계약 목록 · 가맹계약 만료 현황 · 작성 · 보관)
 *  전자계약은 api/v1/contracts. 카카오 알림톡 자동 발송은 알림톡 연결 후(그 전에는 문구 복사 · 문자 · 메일).
 *  종이/PDF 보관은 api/v1/contracts/archive (파일은 비공개 저장소). */
function ContractLegacy() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('가맹');
  const [stores, setStores] = useState<CStore[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  // 첫 불러오기가 끝났는지 (실패해도 끝): 그 전에는 목록 · 만료 현황 자리에 뼈대
  const [cReady, setCReady] = useState(false);
  const [sReady, setSReady] = useState(false);
  // 카카오 알림톡(솔라피) 연결 전
  const kakaoReady = false;
  const load = useCallback(() => {
    api<SrvContract[]>('contracts')
      .then((r) => setContracts(r.map(fromServer)))
      .catch((e: Error) => toast(e.message))
      .finally(() => setCReady(true));
  }, []);
  useEffect(load, [load]);
  const [form, setForm] = useState<Contract | null>(null);
  const [archive, setArchive] = useState<{ c?: Contract } | null>(null);
  const [detail, setDetail] = useState<Contract | null>(null);

  useEffect(() => {
    api<CStore[]>('stores')
      .then((ss) => {
        const list = ss.filter((s) => s.type !== 'PARTNER');
        setStores(list);
        // 가맹 개설 › 창업 문의에서 '가맹계약서 만들기'로 오면 (?lead=) 문의 내용으로 가맹계약서를 채워 연다
        const leadId = new URLSearchParams(window.location.search).get('lead');
        if (!leadId) return;
        router.replace('/contract');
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
            const signers = c.signers.map((o) =>
              o.role === '을' ? { ...o, name: o.name || l.name || '', phone: o.phone || l.phone || '' } : o,
            );
            setForm({ ...c, leadId, fields: f, signers, title: c.storeId ? c.title : `${c.title}${l.name ? ` - ${l.name}` : ''}` });
          })
          .catch((e: Error) => toast(e.message));
      })
      .catch((e: Error) => toast(e.message))
      .finally(() => setSReady(true));
  }, [router]);

  const list = contracts.filter((c) => tabOf(c) === tab);
  const cnt = (k: Tab) => contracts.filter((c) => tabOf(c) === k).length;
  const open = (tpl: TplKey, storeId?: string) => setForm(newDraft(tpl, stores.find((s) => s.id === storeId) ?? null));
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name;
  const td = kstToday();

  return (
    <>
      <div className="row wrap" style={{ marginBottom: 6 }}>
        <button className="btn acc" onClick={() => open('franchise')}>
          + 가맹계약서 (전자서명)
        </button>
        <button className="btn" onClick={() => open('disclosure')}>
          + 정보공개서 제공 확인서
        </button>
        <button className="btn" onClick={() => open('nda')}>
          + 기타 양식
        </button>
        <button className="btn ghost" onClick={() => setArchive({})}>
          + 종이/PDF 계약서 보관
        </button>
        <span className="grow" />
        <span className="sm mut">
          카카오 자동발송{' '}
          {kakaoReady ? (
            <span className="grn">● 켜짐</span>
          ) : (
            <Link href="/conn" className="yel">
              ● 설정 전
            </Link>
          )}{' '}
          · 서명 대기 {contracts.filter((c) => c.status === '서명대기').length} · 완료 {contracts.filter((c) => c.status === '완료').length}
        </span>
      </div>
      <div className="tabs">
        {TABS.map(([k, l]) => (
          <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>
            {l}
            {k !== 'expiry' && <span className="c">{cnt(k)}</span>}
          </button>
        ))}
      </div>

      {tab === 'expiry' && !(sReady && cReady) ? (
        <SkTable rows={7} cols={7} title={false} />
      ) : tab !== 'expiry' && !cReady ? (
        <SkList rows={5} title={false} />
      ) : tab === 'expiry' ? (
        <Expiry stores={stores} contracts={contracts} onInfo={() => router.push('/stores')} onWrite={(id) => open('franchise', id)} />
      ) : list.length ? (
        list.map((c, i) => {
          const signed = c.signers.filter((s) => s.status === '서명').length;
          const dd = c.endDate ? daysBetween(td, c.endDate) : null;
          const nm = c.storeName ?? (c.storeId ? storeName(c.storeId) : undefined);
          return (
            <div key={c.id ?? i} className="task" style={{ cursor: 'pointer' }} onClick={() => (c.kind === '보관' ? setArchive({ c }) : setDetail(c))}>
              <div className="row wrap">
                {c.kind === '보관' ? (
                  <span className="tag">보관</span>
                ) : (
                  <span className={`tag ${CST[c.status ?? '작성중']}`}>
                    <span className="d" />
                    {c.status}
                  </span>
                )}
                <span className="t">{c.title}</span>
                {nm && <span className="tag">{nm}</span>}
                <span className="grow" />
                {dd != null && c.status === '완료' && (
                  <span className={`tag ${dd < 0 ? 'red' : dd <= 90 ? 'yel' : ''}`}>{dd < 0 ? '만료' : `만료 D-${dd}`}</span>
                )}
                <span className="mut sm">{dtLabel(c.updatedAt)}</span>
              </div>
              {c.kind !== '보관' ? (
                <div className="meta">
                  {c.signers.map((s, j) => (
                    <span key={j} className={`tag ${s.status === '서명' ? 'grn' : s.status === '거절' ? 'red' : s.status === '열람' ? 'blu' : ''}`}>
                      {s.role} {s.name} · {s.status}
                    </span>
                  ))}
                  <span className="xs mut">
                    {signed}/{c.signers.length} 서명
                  </span>
                </div>
              ) : (
                <div className="xs mut" style={{ marginTop: 6 }}>
                  {c.startDate ?? ''} ~ {c.endDate ?? ''} {c.amount ? `· ${c.amount}` : ''} {c.hasFile ? '· 파일 있음' : c.fileUrl ? '· 파일 링크 있음' : ''}
                </div>
              )}
            </div>
          );
        })
      ) : (
        <div className="card empty">아직 {tab} 계약서가 없습니다.</div>
      )}

      <div className="note" style={{ marginTop: 12 }}>
        <b>모두싸인처럼 쓰는 법</b> · ① 가맹계약서(회사 원본 양식)를 고르고 매장을 선택하면 점포명·주소·점주가 채워집니다 → ② 서명자에 점주{' '}
        <b>휴대폰 번호</b>를 넣고 저장 → ③ &apos;서명 요청 시작&apos; → ④ <b>카카오톡으로 보내기</b>(알림톡 자동 발송, 설정 전에는 카카오톡 공유/문자) → ⑤
        점주는 휴대폰 뒤 4자리로 본인 확인 후 각 서명란에 서명하고 자택 주소 등 칸을 채움 → ⑥ 본사도 &apos;본사 서명하기&apos;로 서명 → 둘 다 끝나면
        완료본(문서 지문 포함)을 PDF로 저장.
      </div>

      {form && (
        <ContractForm
          init={form}
          stores={stores}
          onClose={() => setForm(null)}
          onSaved={(r) => {
            setForm(null);
            load();
            setDetail(fromServer(r));
          }}
        />
      )}
      {archive && (
        <ArchiveForm
          c={archive.c}
          category={tab === 'expiry' ? '가맹' : tab}
          stores={stores}
          onClose={() => setArchive(null)}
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
        <ContractDetail
          key={detail.id}
          c={detail}
          kakaoReady={kakaoReady}
          onEdit={(full) => {
            setForm(full);
            setDetail(null);
          }}
          onChanged={load}
          onClose={() => setDetail(null)}
        />
      )}
    </>
  );
}

/** 가맹계약 만료 현황 (기존 contractExpiry): 매장의 계약 시작 · 만료일로 잔여 일수 계산 */
function Expiry({
  stores,
  contracts,
  onInfo,
  onWrite,
}: {
  stores: CStore[];
  contracts: Contract[];
  onInfo: (id: string) => void;
  onWrite: (id: string) => void;
}) {
  const td = kstToday();
  const fr = stores.filter((s) => s.type === 'FRANCHISE' && s.status !== 'CLOSED');
  return (
    <div className="card">
      <table>
        <thead>
          <tr>
            <th>가맹점</th>
            <th>점주</th>
            <th>계약일</th>
            <th>만료일</th>
            <th>잔여</th>
            <th>전자계약</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {fr.map((s) => {
            const d = s.contractEnd ? daysBetween(td, s.contractEnd) : null;
            const c = contracts.find((x) => x.storeId === s.id && x.kind !== '보관');
            const kept = !c && contracts.some((x) => x.storeId === s.id && x.kind === '보관' && x.category === '가맹');
            return (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{s.ownerName ?? ''}</td>
                <td>{s.contractStart ?? '—'}</td>
                <td>{s.contractEnd ?? '—'}</td>
                <td>
                  {d == null ? (
                    <span className="mut">미입력</span>
                  ) : (
                    <span className={d < 0 ? 'red' : d <= 90 ? 'yel' : ''}>{d < 0 ? `만료 ${-d}일 지남` : `D-${d}`}</span>
                  )}
                </td>
                <td>{c ? <span className={`tag ${CST[c.status ?? '작성중']}`}>{c.status}</span> : kept ? <span className="tag">종이 보관</span> : '—'}</td>
                <td>
                  <button className="btn sm ghost" onClick={() => onInfo(s.id)}>
                    정보
                  </button>{' '}
                  <button className="btn sm" onClick={() => onWrite(s.id)}>
                    {d != null && d <= 90 ? '갱신 계약서' : '계약서 작성'}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="note" style={{ marginTop: 10 }}>
        계약기간은 3년, 갱신 시 갱신가맹비 330만원(부가세 포함)입니다 (가맹계약서 제6조). 본사는 만료 180~90일 전에 조건 변경·갱신 거절을 서면 통지해야
        하므로, 만료 180일 이내 매장은 미리 챙기세요.
      </div>
    </div>
  );
}
