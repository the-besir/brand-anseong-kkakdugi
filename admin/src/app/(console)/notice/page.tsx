'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, Empty, Kpi, Modal, Select, toast, SkCards } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { PORTAL_URL, copyText } from '@/lib/urls';

type NType = 'GENERAL' | 'NEGOTIATION' | 'CONSENT';
type CKind = 'ACCOUNT' | 'AD' | 'PROMO' | 'ETC';
interface PromoMeta {
  event?: string;
  from?: string;
  to?: string;
  rate?: string;
  limit?: string;
  cost?: string;
}
interface NoticeRow {
  id: string;
  type: NType;
  title: string;
  body: string;
  allStores: boolean;
  startsAt: string | null;
  endsAt: string | null;
  status: 'active' | 'closed' | 'void';
  consentKind: CKind | null;
  meta: PromoMeta | null;
  meeting: string | null;
  result: string | null;
  createdAt: string;
  targetCount: number;
  responded: number;
  opinions: number;
  agreed: number;
  disagreed: number;
  consent: { need: number | null; pct: number; ok: boolean | null; short: number; franchise: number; agreed: number } | null;
}
interface StoreAck {
  id: string;
  name: string;
  type: string;
  target: boolean;
  readAt: string | null;
  opinion: string | null;
  opinionAt: string | null;
  agreedAt: string | null;
  disagreedAt: string | null;
  disagreeReason: string | null;
  signerName: string | null;
  signerBirth: string | null;
  signerPhone: string | null;
  signature: string | null;
}
type Detail = Omit<NoticeRow, 'targetCount' | 'responded' | 'opinions' | 'agreed' | 'disagreed'> & {
  resultAt: string | null;
  storeIds: string[];
  stores: StoreAck[];
};
interface Req {
  id: string;
  storeName: string;
  userName: string;
  kind: string;
  body: string;
  status: 'open' | 'doing' | 'done';
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
}
interface Store {
  id: string;
  name: string;
  type: string;
  status: string;
}

const TYPE_TAG: Record<NType, [string, string]> = {
  GENERAL: ['공지', 'blu'],
  NEGOTIATION: ['필수품목 협의', 'yel'],
  CONSENT: ['동의서', 'red'],
};
const CKIND: Record<CKind, string> = { ACCOUNT: '매장 계정 로그인 동의', AD: '광고 동의', PROMO: '판촉 동의', ETC: '기타 동의' };
const REQ: Record<Req['status'], [string, string]> = { open: ['접수', 'red'], doing: ['처리중', 'yel'], done: ['완료', 'grn'] };

const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const dt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const md = (ymd: string | null) => (ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}` : '');
const phone = (v: string | null) => (v ? v.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3') : '');
const brand = (ss: Store[]) => ss.filter((s) => s.type !== 'PARTNER' && s.status !== 'CLOSED');
const won = (v?: string) => (v ? `${Number(v.replace(/\D/g, '')).toLocaleString('ko-KR')}원` : '');

const NEGOTIATION_BODY = (from: string, to: string) =>
  `1. 변경 내용\n- 품목: \n- 현재 공급가: 원 → 변경 공급가: 원 (적용 예정일: )\n\n2. 변경 사유와 근거\n- (원재료 시세 · 매입가 변동 자료 등 구체적으로)\n\n3. 협의 방법과 기간\n- 기간: ${md(from)} ~ ${md(to)}\n- 방법: 점주 앱 공지 탭에 의견 남기기 또는 본사 방문 · 전화 협의\n\n의견을 주시면 본사 입장과 판단 근거를 정리해 결과를 다시 알려 드리겠습니다. 결과 통지 전에는 변경을 적용하지 않습니다.`;

/** 초안: 서버가 계정 정보를 암호화해 두고 정해진 일에만 쓴다는 현재 구조에 맞춘 문구. 보내기 전에 검토 필요 */
const ACCOUNT_BODY = `안성깍두기 본사는 매장 운영 지원을 위해 아래와 같이 매장 계정 사용에 대한 동의를 요청드립니다.

1. 사용하는 계정
- 매장 POS(키움 · 오케이포스), 배달앱, 네이버 플레이스 등 본사가 안내한 매장 계정

2. 사용 목적
- 매출 · 메뉴 판매 기록 조회와 집계
- 리뷰 확인과 (승인된) 답글 등록
- 위 목적 외에는 사용하지 않습니다. 결제 · 정산 계좌 변경, 메뉴 · 가격 변경은 하지 않습니다.

3. 보관과 보호
- 계정 정보는 본사 서버에 암호화해서 보관하고, 담당자도 원문을 볼 수 없습니다.
- 자동 조회는 본사 서버에서만 실행되고, 접속 기록을 남깁니다.

4. 기간과 철회
- 가맹계약 기간 동안 사용하며, 언제든 점주 앱 요청 탭에서 "동의 철회"로 철회할 수 있습니다.
- 철회하면 보관 중인 계정 정보를 지체 없이 지웁니다.`;

const promoBody = (kind: 'AD' | 'PROMO', m: PromoMeta) =>
  `${kind === 'AD' ? '광고' : '판촉행사'} 실시에 대한 동의를 요청드립니다.

1. 행사 이름: ${m.event ?? ''}
2. 실시 기간: ${md(m.from ?? null)} ~ ${md(m.to ?? null)}
3. 점주 분담 비율: ${m.rate ? `${m.rate}%` : ''}
4. 점주 분담 한도: 매장당 ${won(m.limit)}${m.cost ? `\n5. 예상 총비용: ${won(m.cost)}` : ''}

행사 내용:
`;

/** 점주 소통: 기존 본사앱 viewNotice (공지 · 필수품목 협의 · 동의서 · 점주 요청) */
export default function NoticePage() {
  const { me } = useMe();
  const canWrite = me?.access.notice === 'WRITE';
  const [tab, setTab] = useState<'list' | 'req'>('list');
  // ?tab=req 로 들어오면 점주 요청부터 (대시보드 '챙길 일')
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'req') setTab('req');
  }, []);
  const [rows, setRows] = useState<NoticeRow[] | null>(null);
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [stores, setStores] = useState<Store[]>([]);
  const [view, setView] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Detail> | null>(null);

  const reload = useCallback(() => {
    api<NoticeRow[]>('notices')
      .then(setRows)
      .catch((e: Error) => toast(e.message));
    api<Req[]>('owner-requests')
      .then(setReqs)
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(() => {
    reload();
    api<Store[]>('stores')
      .then(setStores)
      .catch((e: Error) => toast(e.message));
  }, [reload]);

  const live = (rows ?? []).filter((n) => n.status !== 'void');
  const newReq = (reqs ?? []).filter((r) => r.status === 'open').length;
  const today = kstToday();

  return (
    <div>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Kpi label="공지 · 협의" value={`${live.length}건`} />
        <Kpi
          label="미확인 점주"
          value={`${live.filter((n) => n.status === 'active').reduce((a, n) => a + n.targetCount - n.responded, 0)}건`}
          sub="확인 버튼을 안 누른 매장"
        />
        <Kpi label="새 요청" value={`${newReq}건`} sub="점주가 보낸 요청 · 건의" />
        <Kpi label="진행 중 협의" value={`${live.filter((n) => n.type === 'NEGOTIATION' && n.status === 'active').length}건`} sub="필수품목 거래조건 변경" />
      </div>

      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        <div className="seg">
          <button className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>
            공지 · 협의
          </button>
          <button className={tab === 'req' ? 'on' : ''} onClick={() => setTab('req')}>
            점주 요청 {newReq || ''}
          </button>
        </div>
        <span className="grow" />
        {canWrite && (
          <>
            <button className="btn" onClick={() => setEdit({ type: 'CONSENT', consentKind: 'ACCOUNT', title: '매장 계정 사용 동의서', body: ACCOUNT_BODY, allStores: true })}>
              + 매장 계정 로그인 동의서
            </button>
            <button className="btn" onClick={() => setEdit({ type: 'CONSENT', consentKind: 'PROMO', allStores: true, endsAt: addDays(today, 5), meta: { from: addDays(today, 7), to: addDays(today, 37) } })}>
              + 광고 · 판촉 동의서
            </button>
            <button
              className="btn"
              onClick={() =>
                setEdit({
                  type: 'NEGOTIATION',
                  title: '필수품목 거래조건 변경 협의 안내',
                  body: NEGOTIATION_BODY(today, addDays(today, 14)),
                  allStores: true,
                  startsAt: today,
                  endsAt: addDays(today, 14),
                })
              }
            >
              + 필수품목 협의
            </button>
            <button className="btn pri" onClick={() => setEdit({ type: 'GENERAL', allStores: true })}>
              + 공지 쓰기
            </button>
          </>
        )}
      </div>

      {tab === 'list' ? (
        !rows ? (
          <SkCards n={4} cols={1} lines={2} label="점주 소통 기록을 불러오는 중" />
        ) : !rows.length ? (
          <Empty>아직 보낸 공지가 없어요</Empty>
        ) : (
          rows.map((n) => <NoticeCard key={n.id} n={n} onOpen={() => setView(n.id)} />)
        )
      ) : (
        <Requests reqs={reqs} canWrite={canWrite} onChanged={reload} />
      )}

      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          점주 앱 <span className="r xs mut">발주 · 본사 공지 · 요청을 한 곳에서</span>
        </h3>
        <div className="sm">점주는 이 앱 하나로 발주하고, 공지를 확인하고, 협의 의견과 요청을 보내요. 매장별 아이디 · 비밀번호로 들어가요.</div>
        <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
          <span className="sm b">{PORTAL_URL}</span>
          <span className="grow" />
          <button className="btn sm" onClick={() => copyText(PORTAL_URL, () => toast('링크를 복사했어요'))}>
            링크 복사
          </button>
          <a className="btn sm" href={PORTAL_URL} target="_blank" rel="noreferrer">
            열기
          </a>
        </div>
        <div className="xs mut" style={{ marginTop: 6 }}>
          확인 안 한 공지가 있으면 발주 포털 위쪽 안내에도 &apos;본사 공지 N건 확인 대기&apos;가 떠요.
        </div>
      </div>
      {/* 기존 앱의 점주 PIN 카드 자리: 이제 점주는 아이디 · 비밀번호로 들어온다 */}
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          점주 계정 <span className="r xs mut">아이디 · 비밀번호 · 발주 포털과 점주 앱에 같이 써요</span>
        </h3>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="sm grow">점주 아이디 · 비밀번호는 설정 → 점주 계정에서 만들고, 비밀번호를 잊으면 새로 정해 주면 돼요.</span>
          <Link className="btn" href="/settings?tab=owner">
            점주 계정 관리
          </Link>
        </div>
        <div className="row wrap" style={{ gap: 8, marginTop: 10 }}>
          <span className="sm grow">점주 네이버 · 인스타 · 제때 계정은 한 화면에서 넣어요</span>
          <Link className="btn acc" href="/conn">
            매장 계정 연동 화면
          </Link>
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          비밀번호는 서버에 암호화(해시)로만 저장돼요. 점주가 앱에서 계정 요청을 보내면 점주 요청에 떠요.
        </div>
      </div>

      {view && (
        <NoticeView
          id={view}
          canWrite={canWrite}
          onClose={() => setView(null)}
          onChanged={reload}
          onEdit={(d) => {
            setView(null);
            setEdit(d);
          }}
        />
      )}
      {edit && (
        <NoticeEditor
          n={edit}
          stores={brand(stores)}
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

function NoticeCard({ n, onOpen }: { n: NoticeRow; onOpen: () => void }) {
  const [label, cls] = TYPE_TAG[n.type];
  return (
    <div className={`card ${n.status === 'void' ? 'mut' : ''}`} style={{ marginBottom: 10, cursor: 'pointer' }} onClick={onOpen}>
      <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
        <span className={`tag ${cls}`}>{n.type === 'CONSENT' && n.consentKind ? CKIND[n.consentKind] : label}</span>
        {n.status === 'void' && <span className="tag">무효 (재발행됨)</span>}
        <b>{n.title}</b>
        <span className="grow" />
        <span className="xs mut">{dt(n.createdAt)}</span>
      </div>
      <div className="row wrap xs" style={{ gap: 12, marginTop: 6 }}>
        {n.consent?.need != null ? (
          <span className={n.consent.ok ? 'grn' : 'yel'}>
            동의 {n.consent.agreed}/{n.consent.franchise}곳 ({Math.round(n.consent.pct * 100)}%) · 기준 {Math.round(n.consent.need * 100)}%
            {n.consent.short ? ` · ${n.consent.short}곳 더 필요` : ''}
          </span>
        ) : n.type === 'CONSENT' ? (
          <span className={n.agreed < n.targetCount ? 'yel' : 'grn'}>
            서명 {n.agreed}/{n.targetCount}곳{n.disagreed ? ` · 미동의 ${n.disagreed}곳` : ''}
          </span>
        ) : (
          <span className={n.responded < n.targetCount ? 'yel' : 'grn'}>
            확인 {n.responded}/{n.targetCount}곳
          </span>
        )}
        {n.type === 'NEGOTIATION' && (
          <>
            <span>의견 {n.opinions}건</span>
            {n.endsAt && <span>마감 {md(n.endsAt)}</span>}
            <span className={`tag ${n.status === 'closed' ? 'grn' : ''}`}>{n.status === 'closed' ? '결과 통지 완료' : '협의 중'}</span>
          </>
        )}
        {n.type === 'CONSENT' && n.endsAt && <span>동의 마감 {md(n.endsAt)}</span>}
      </div>
    </div>
  );
}

function NoticeView({
  id,
  canWrite,
  onClose,
  onChanged,
  onEdit,
}: {
  id: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: () => void;
  onEdit: (d: Detail) => void;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [meeting, setMeeting] = useState('');
  const [result, setResult] = useState('');
  const [sig, setSig] = useState<StoreAck | null>(null);

  const load = useCallback(() => {
    api<Detail>(`notices/${id}`)
      .then((x) => {
        setD(x);
        setMeeting(x.meeting ?? '');
        setResult(x.result ?? '');
      })
      .catch((e: Error) => toast(e.message));
  }, [id]);
  useEffect(load, [load]);

  const run = async (fn: () => Promise<unknown>, msg: string, close = false) => {
    try {
      await fn();
      toast(msg);
      onChanged();
      if (close) onClose();
      else load();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  if (!d) return null;
  const [label, cls] = TYPE_TAG[d.type];
  const targets = d.stores.filter((s) => s.target || s.readAt || s.agreedAt || s.disagreedAt);
  const signed = d.stores.some((s) => s.agreedAt);

  return (
    <Modal
      wide
      onClose={onClose}
      title={
        <>
          <span className={`tag ${cls}`}>{d.type === 'CONSENT' && d.consentKind ? CKIND[d.consentKind] : label}</span> {d.title}
        </>
      }
      footer={
        <>
          {canWrite && d.status !== 'void' && (
            <>
              {d.type === 'NEGOTIATION' && (
                <button
                  className="btn pri"
                  onClick={() =>
                    result.trim()
                      ? void run(() => api(`notices/${id}/result`, { body: { meeting, result } }), '결과를 저장하고 점주에게 알렸어요')
                      : toast('결과 내용을 적어 주세요')
                  }
                >
                  {d.status === 'closed' ? '결과 고쳐 저장' : '결과 통지 보내기'}
                </button>
              )}
              {d.status === 'active' && (
                <button className="btn" onClick={() => void run(() => api(`notices/${id}/remind`, { method: 'POST' }), '아직 확인 안 한 매장에 다시 알렸어요')}>
                  다시 알리기
                </button>
              )}
              {!(d.type === 'CONSENT' && signed) && (
                <button className="btn" onClick={() => onEdit(d)}>
                  고치기
                </button>
              )}
            </>
          )}
          {d.type === 'NEGOTIATION' && (
            <button className="btn" onClick={() => printNegotiation(d, targets, meeting, result)}>
              협의 기록 인쇄 · PDF
            </button>
          )}
          {d.type === 'CONSENT' && (
            <button className="btn" onClick={() => printConsent(d, targets)}>
              동의 현황 인쇄 · PDF
            </button>
          )}
          <span className="grow" />
          {canWrite && d.status !== 'void' && (
            <button
              className="btn ghost red"
              onClick={() =>
                confirm(
                  d.stores.some((s) => s.readAt || s.agreedAt || s.disagreedAt)
                    ? '이미 확인 · 서명한 매장이 있어 기록은 남기고 무효로 바꿔요. 점주 앱에서는 사라져요. 진행할까요?'
                    : '이 공지를 지울까요?',
                ) && void run(() => api(`notices/${id}`, { method: 'DELETE' }), '처리했어요', true)
              }
            >
              {d.stores.some((s) => s.readAt || s.agreedAt || s.disagreedAt) ? '무효 처리' : '삭제'}
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
        </>
      }
    >
        <div className="xs mut">
          {dt(d.createdAt)}
          {d.type === 'NEGOTIATION' && d.endsAt ? ` · 협의 ${md(d.startsAt)} ~ ${md(d.endsAt)}` : ''}
          {d.type === 'CONSENT' && d.endsAt ? ` · 동의 마감 ${md(d.endsAt)}` : ''}
          {d.status === 'void' ? ' · 무효' : ''}
        </div>
        <div className="sm" style={{ whiteSpace: 'pre-wrap', marginTop: 10, maxHeight: 220, overflow: 'auto' }}>
          {d.body}
        </div>

        <div className="b sm" style={{ marginTop: 14 }}>
          매장별 {d.type === 'CONSENT' ? '동의 · 서명' : d.type === 'NEGOTIATION' ? '확인 · 의견' : '확인'}
        </div>
        <div>
          {targets.map((s) => (
            <div key={s.id} className="row" style={{ gap: 8, padding: '6px 0', borderBottom: '1px solid var(--line)', alignItems: 'flex-start' }}>
              <b className="sm" style={{ width: 120 }}>
                {s.name}
                {!s.target && <span className="xs mut"> (대상 아님)</span>}
              </b>
              <span className="sm grow">
                {d.type === 'CONSENT' ? (
                  s.agreedAt ? (
                    <>
                      <span className="grn">서명 {dt(s.agreedAt)}</span> · {s.signerName} · {s.signerBirth} · {phone(s.signerPhone)}{' '}
                      <button className="btn sm ghost" onClick={() => setSig(s)}>
                        서명 보기
                      </button>
                    </>
                  ) : s.disagreedAt ? (
                    <span className="red">
                      동의하지 않음 {dt(s.disagreedAt)}
                      {s.disagreeReason ? ` · ${s.disagreeReason}` : ''}
                    </span>
                  ) : (
                    <span className="yel">아직 응답 안 함</span>
                  )
                ) : s.readAt ? (
                  <>
                    <span className="grn">확인 {dt(s.readAt)}</span>
                    {s.opinion && <div style={{ whiteSpace: 'pre-wrap', marginTop: 2 }}>의견: {s.opinion}</div>}
                  </>
                ) : (
                  <span className="red">아직 확인 안 함</span>
                )}
              </span>
            </div>
          ))}
        </div>

        {d.type === 'NEGOTIATION' && (
          <div style={{ marginTop: 12 }}>
            <label>협의 회의록 (날짜 · 장소 · 방식 · 참석자 · 나온 의견)</label>
            <textarea rows={3} value={meeting} readOnly={!canWrite} onChange={(e) => setMeeting(e.target.value)} />
            <label style={{ marginTop: 8 }}>결과 통지 (의견별 본사 입장 · 판단 근거 · 최종 결정 조건)</label>
            <textarea rows={4} value={result} readOnly={!canWrite} onChange={(e) => setResult(e.target.value)} />
            <div className="xs mut" style={{ marginTop: 4 }}>
              처음 통지하면 같은 매장에 &quot;[협의 결과]&quot; 공지가 자동으로 올라가요.
            </div>
          </div>
        )}

        {sig && (
          <div className="note" style={{ marginTop: 12 }}>
            <div className="row">
              <b className="grow">
                {sig.name} · {sig.signerName} 서명 ({dt(sig.agreedAt)})
              </b>
              <button className="btn sm ghost" onClick={() => setSig(null)}>
                닫기
              </button>
            </div>
            {sig.signature && (
              <div style={{ background: '#fff', borderRadius: 10, padding: 4, marginTop: 6 }}>
                <img src={sig.signature} alt={`${sig.signerName} 서명`} style={{ width: '100%', maxWidth: 420, height: 'auto' }} />
              </div>
            )}
          </div>
        )}
    </Modal>
  );
}

const esc = (v: string | null | undefined) =>
  String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const ymdDot = (v: string | null) => (v ? v.slice(0, 10).replace(/-/g, '.') : '');
const full = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '';
const HQ_NAME = '주식회사 푸름에프엔비 (안성깍두기 가맹본부)';
const PRINT_CSS =
  'body{font-family:-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;padding:28px;line-height:1.6;color:#111}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin-top:22px;border-bottom:1px solid #ccc}.m{color:#555;font-size:12px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;font-size:12px;vertical-align:top;text-align:left}th{background:#f4f4f4}tr{break-inside:avoid}pre{white-space:pre-wrap;font-family:inherit;margin:4px 0}img.sig{max-width:160px;max-height:60px;display:block}.ok{color:#0a7a3b}.no{color:#c0392b}.wait{color:#999}@page{margin:14mm}@media print{body{padding:0}}';

/** 새 창에 그려 인쇄 창을 띄운다 (PDF 로 저장 가능). 서명 이미지가 다 그려진 뒤 인쇄 */
function openPrint(title: string, body: string) {
  const w = window.open('', '_blank');
  if (!w) return toast('팝업이 막혔어요. 이 사이트의 팝업을 허용해 주세요');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>${body}</body></html>`);
  w.document.close();
  const imgs = Array.from(w.document.images);
  void Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => ((i.onload = r), (i.onerror = r)))))).then(() =>
    setTimeout(() => w.print(), 300),
  );
}

/** 기존 ntPrint: 필수품목 협의 기록 (통지 · 점주 확인과 의견 · 회의록 · 결과 통지) */
function printNegotiation(d: Detail, targets: StoreAck[], meeting: string, result: string) {
  const e = esc;
  const read = targets.filter((s) => s.readAt).length;
  openPrint(
    `협의 기록 · ${d.title}`,
    `<h1>필수품목 거래조건 변경 협의 기록</h1><div class="m">${HQ_NAME} · 출력 ${ymdDot(kstToday())}${d.status === 'void' ? ' · 무효 처리된 공지' : ''}</div>` +
      `<h2>1. 통지 (${e(full(d.createdAt))})</h2><b>${e(d.title)}</b><pre>${e(d.body)}</pre>` +
      `<div>협의 기간: ${e(ymdDot(d.startsAt))} ~ ${e(ymdDot(d.endsAt))}</div><div>대상 ${targets.length}곳: ${targets.map((s) => e(s.name)).join(', ')}</div>` +
      `<h2>2. 점주 확인 · 의견 (확인 ${read}/${targets.length}곳)</h2><table><tr><th style="width:22%">매장</th><th style="width:20%">확인 시각</th><th>의견</th><th style="width:16%">의견 시각</th></tr>${targets
        .map(
          (s) =>
            `<tr><td>${e(s.name)}</td><td>${s.readAt ? e(full(s.readAt)) : '<span class="no">미확인</span>'}</td><td><pre>${e(s.opinion) || '<span class="wait">없음</span>'}</pre></td><td>${e(full(s.opinionAt))}</td></tr>`,
        )
        .join('')}</table>` +
      `<h2>3. 협의 회의록</h2><pre>${e(meeting || '(없음)')}</pre>` +
      `<h2>4. 결과 통지${d.resultAt ? ` (${e(full(d.resultAt))})` : ''}</h2><pre>${e(result || '(아직 없음)')}</pre>`,
  );
}

/** 동의 현황: 동의서 내용 · 행사 조건 · 동의율 · 매장별 서명(서명자 · 생년월일 · 연락처 · 서명 이미지) */
function printConsent(d: Detail, targets: StoreAck[]) {
  const e = esc;
  const kind = d.consentKind ? CKIND[d.consentKind] : '동의서';
  const m = d.meta ?? {};
  const promo = d.consentKind === 'AD' || d.consentKind === 'PROMO';
  const agreed = targets.filter((s) => s.agreedAt);
  const no = targets.filter((s) => !s.agreedAt && s.disagreedAt);
  const c = d.consent;
  const rate =
    c && c.need != null
      ? `<div><b class="${c.ok ? 'ok' : 'no'}">가맹점 동의 ${c.agreed}/${c.franchise}곳 (${Math.round(c.pct * 100)}%) · 기준 ${Math.round(c.need * 100)}% ${c.ok ? '충족' : `미달 (${c.short}곳 더 필요)`}</b></div><div class="m">가맹사업법 시행령: 비용을 나눠 내는 광고는 전체 가맹점의 50%, 판촉은 70% 이상이 미리 동의해야 해요. 분모는 전체 가맹점 수예요.</div>`
      : '';
  const row = (s: StoreAck) =>
    s.agreedAt
      ? `<tr><td>${e(s.name)}</td><td class="ok">동의</td><td>${e(full(s.agreedAt))}</td><td>${e(s.signerName)}</td><td>${e(s.signerBirth)}</td><td>${e(phone(s.signerPhone))}</td><td>${s.signature?.startsWith('data:image/') ? `<img class="sig" src="${e(s.signature)}" alt="서명">` : ''}</td></tr>`
      : s.disagreedAt
        ? `<tr><td>${e(s.name)}</td><td class="no">동의하지 않음</td><td>${e(full(s.disagreedAt))}</td><td colspan="4">${e(s.disagreeReason) || '<span class="wait">사유 없음</span>'}</td></tr>`
        : `<tr><td>${e(s.name)}</td><td class="wait">응답 없음</td><td></td><td colspan="4"></td></tr>`;
  openPrint(
    `동의 현황 · ${d.title}`,
    `<h1>${e(kind)} 현황</h1><div class="m">${HQ_NAME} · 출력 ${ymdDot(kstToday())}${d.status === 'void' ? ' · 무효 처리된 동의서' : ''}</div>` +
      `<h2>1. 동의서 (${e(full(d.createdAt))} 발송${d.endsAt ? ` · 마감 ${e(ymdDot(d.endsAt))}` : ''})</h2><b>${e(d.title)}</b><pre>${e(d.body)}</pre>` +
      (promo
        ? `<table><tr><th style="width:22%">행사</th><td>${e(m.event)}</td></tr><tr><th>기간</th><td>${e(ymdDot(m.from ?? null))} ~ ${e(ymdDot(m.to ?? null))}</td></tr><tr><th>점주 분담 비율</th><td>${e(m.rate ? `${m.rate}%` : '')}</td></tr><tr><th>매장당 분담 한도</th><td>${e(won(m.limit))}</td></tr><tr><th>예상 총비용</th><td>${e(won(m.cost))}</td></tr></table>`
        : '') +
      `<h2>2. 집계</h2>${rate}<div>대상 ${targets.length}곳 · 동의 ${agreed.length}곳 · 동의하지 않음 ${no.length}곳 · 응답 없음 ${targets.length - agreed.length - no.length}곳</div>` +
      `<h2>3. 매장별 동의 · 서명</h2><table><tr><th>매장</th><th>결과</th><th>시각</th><th>서명자</th><th>생년월일</th><th>연락처</th><th>서명</th></tr>${targets.map(row).join('')}</table>` +
      `<p class="m">이 문서에는 서명자 개인정보(생년월일 · 연락처 · 서명)가 들어 있어요. 보관 · 전달에 주의해 주세요.</p>`,
  );
}

function NoticeEditor({
  n,
  stores,
  onClose,
  onSaved,
}: {
  n: Partial<Detail>;
  stores: Store[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState<Partial<Detail>>({ ...n, storeIds: n.storeIds ?? [] });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Detail>(k: K, v: Detail[K]) => setF((x) => ({ ...x, [k]: v }));
  const meta = f.meta ?? {};
  const setMeta = (k: keyof PromoMeta, v: string) => setF((x) => ({ ...x, meta: { ...(x.meta ?? {}), [k]: v } }));
  const promo = f.type === 'CONSENT' && (f.consentKind === 'AD' || f.consentKind === 'PROMO');
  const franchise = stores.filter((s) => s.type === 'FRANCHISE');

  const save = async () => {
    if (!f.title?.trim()) return toast('제목을 넣어 주세요');
    if (!f.body?.trim()) return toast('내용을 넣어 주세요');
    if (!f.allStores && !f.storeIds?.length) return toast('받는 매장을 골라 주세요');
    setBusy(true);
    const body = {
      type: f.type,
      title: f.title,
      body: f.body,
      allStores: !!f.allStores,
      storeIds: f.allStores ? [] : f.storeIds,
      startsAt: f.startsAt || null,
      endsAt: f.endsAt || null,
      consentKind: f.type === 'CONSENT' ? f.consentKind : undefined,
      meta: promo ? f.meta : undefined,
    };
    try {
      if (f.id) await api(`notices/${f.id}`, { method: 'PATCH', body: { ...body, type: undefined, consentKind: undefined } });
      else await api('notices', { body });
      toast(f.id ? '고쳤어요' : '점주 앱에 올리고 알렸어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      wide
      onClose={onClose}
      title={f.id ? '고치기' : f.type === 'NEGOTIATION' ? '필수품목 거래조건 변경 협의' : f.type === 'CONSENT' ? '동의서 만들기' : '공지 쓰기'}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
          <button className="btn pri" onClick={save} disabled={busy}>
            {f.id ? '저장' : '점주 앱에 올리기'}
          </button>
        </>
      }
    >
        <div className="col" style={{ gap: 10 }}>
          {f.type === 'CONSENT' && !f.id && (
            <div>
              <label>동의서 종류</label>
              <Select
                value={f.consentKind ?? 'PROMO'}
                onChange={(k) =>
                  setF((x) => ({
                    ...x,
                    consentKind: k,
                    ...(k === 'ACCOUNT' ? { title: '매장 계정 사용 동의서', body: ACCOUNT_BODY } : {}),
                  }))
                }
                options={(Object.keys(CKIND) as CKind[]).map((k) => ({ value: k, label: CKIND[k] }))}
              />
            </div>
          )}
          {promo && (
            <>
              <div className="note">
                점주가 비용을 일부라도 내는 광고 · 판촉은 <b>전체 가맹점({franchise.length}곳)의 광고 50% · 판촉 70% 이상</b>에게 미리 동의를 받아야 해요. 동의서에는
                행사 이름 · 기간 · 점주 분담 비율 · 분담 한도가 꼭 들어가야 해요.
              </div>
              <div className="grid g3">
                <div>
                  <label>행사 이름</label>
                  <input value={meta.event ?? ''} placeholder="예: 12월 2인 볶음밥 무료" onChange={(e) => setMeta('event', e.target.value)} />
                </div>
                <div>
                  <label>실시 시작</label>
                  <input type="date" value={meta.from ?? ''} onChange={(e) => setMeta('from', e.target.value)} />
                </div>
                <div>
                  <label>실시 끝</label>
                  <input type="date" value={meta.to ?? ''} onChange={(e) => setMeta('to', e.target.value)} />
                </div>
                <div>
                  <label>점주 분담 비율 (%)</label>
                  <input inputMode="numeric" value={meta.rate ?? ''} onChange={(e) => setMeta('rate', e.target.value.replace(/\D/g, ''))} />
                </div>
                <div>
                  <label>점주 분담 한도 (1곳당, 원)</label>
                  <input inputMode="numeric" value={meta.limit ?? ''} onChange={(e) => setMeta('limit', e.target.value.replace(/\D/g, ''))} />
                </div>
                <div>
                  <label>예상 총비용 (원, 선택)</label>
                  <input inputMode="numeric" value={meta.cost ?? ''} onChange={(e) => setMeta('cost', e.target.value.replace(/\D/g, ''))} />
                </div>
              </div>
              <div className="row">
                <span className="grow" />
                <button
                  className="btn sm"
                  onClick={() =>
                    setF((x) => ({
                      ...x,
                      title: x.title || `[${x.consentKind === 'AD' ? '광고' : '판촉'} 동의] ${meta.event ?? ''}`,
                      body: promoBody(x.consentKind as 'AD' | 'PROMO', meta) + (x.body?.split('행사 내용:\n')[1] ?? ''),
                    }))
                  }
                >
                  위 조건으로 본문 채우기
                </button>
              </div>
            </>
          )}
          <div>
            <label>제목</label>
            <input value={f.title ?? ''} onChange={(e) => set('title', e.target.value)} />
          </div>
          {f.type !== 'GENERAL' && (
            <div className="grid g3">
              {f.type === 'NEGOTIATION' && (
                <div>
                  <label>협의 시작</label>
                  <input type="date" value={f.startsAt ?? ''} onChange={(e) => set('startsAt', e.target.value)} />
                </div>
              )}
              <div>
                <label>{f.type === 'NEGOTIATION' ? '협의 마감' : '동의 마감'}</label>
                <input type="date" value={f.endsAt ?? ''} onChange={(e) => set('endsAt', e.target.value)} />
              </div>
            </div>
          )}
          <div>
            <label>내용</label>
            <textarea rows={10} value={f.body ?? ''} onChange={(e) => set('body', e.target.value)} />
          </div>
          {f.consentKind === 'ACCOUNT' && f.type === 'CONSENT' && (
            <div className="note">
              초안이에요. 지금 서비스 구조(본사 서버에 암호화 보관, 정해진 조회 · 답글에만 사용)에 맞췄어요. 실제로 쓰는 계정 · 목적과 맞는지 확인하고 필요하면 법률 검토 후
              보내 주세요.
            </div>
          )}
          {f.type === 'NEGOTIATION' && (
            <div className="note">
              공정위 고시에 따라 ① 변경 내용 · 사유 · 근거와 협의 기간 · 방법을 충분한 기간을 두고 알리고 ② 의견을 듣고 ③ 결과(의견별 본사 입장 · 판단 근거 · 결정된
              조건)를 변경 전에 다시 알려야 해요.
            </div>
          )}
          <div>
            <label>받는 매장</label>
            <div className="row wrap" style={{ gap: 10 }}>
              <label className="row sm" style={{ gap: 6, color: 'inherit' }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={!!f.allStores} onChange={(e) => set('allStores', e.target.checked)} />
                전체 매장 (운영 중인 직영 · 가맹)
              </label>
              {!f.allStores &&
                stores.map((s) => (
                  <label key={s.id} className="row sm" style={{ gap: 4, color: 'inherit' }}>
                    <input
                      type="checkbox"
                      style={{ width: 'auto' }}
                      checked={!!f.storeIds?.includes(s.id)}
                      onChange={(e) =>
                        set('storeIds', e.target.checked ? [...(f.storeIds ?? []), s.id] : (f.storeIds ?? []).filter((x) => x !== s.id))
                      }
                    />
                    {s.name}
                  </label>
                ))}
            </div>
          </div>
        </div>
    </Modal>
  );
}

function Requests({ reqs, canWrite, onChanged }: { reqs: Req[] | null; canWrite: boolean; onChanged: () => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const send = async (r: Req, status?: Req['status']) => {
    try {
      await api(`owner-requests/${r.id}`, { method: 'PATCH', body: { status, answer: draft[r.id] || undefined } });
      setDraft((d) => ({ ...d, [r.id]: '' }));
      toast('점주에게 알렸어요');
      onChanged();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  if (!reqs)
    return <SkCards n={3} cols={1} lines={2} label="점주 요청을 불러오는 중" />;
  if (!reqs.length) return <Empty>점주 요청이 아직 없어요. 점주 앱 요청 탭에서 요청을 보내면 여기에 쌓여요.</Empty>;
  return (
    <>
      {reqs.map((r) => (
        <div key={r.id} className="card" style={{ marginBottom: 10 }}>
          <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
            <b>{r.storeName}</b>
            <span className="tag">{r.kind}</span>
            <span className={`tag ${REQ[r.status][1]}`}>{REQ[r.status][0]}</span>
            <span className="xs mut">{r.userName}</span>
            <span className="grow" />
            <span className="xs mut">{dt(r.createdAt)}</span>
          </div>
          <div className="sm" style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>
            {r.body}
          </div>
          {r.answer && (
            <div className="sm blu" style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>
              본사 답변 ({dt(r.answeredAt)}): {r.answer}
            </div>
          )}
          {canWrite && (
            <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
              <input
                placeholder={r.answer ? '답변 고쳐 쓰기' : '답변 쓰기'}
                style={{ flex: 1, minWidth: 160 }}
                value={draft[r.id] ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, [r.id]: e.target.value }))}
              />
              <button className="btn sm pri" onClick={() => (draft[r.id]?.trim() ? void send(r, 'doing') : toast('답변을 적어 주세요'))}>
                답변
              </button>
              {r.status !== 'done' && (
                <button className="btn sm" onClick={() => void send(r, 'done')}>
                  완료
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </>
  );
}
