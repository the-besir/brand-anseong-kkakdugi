'use client';

import { useRef, useState } from 'react';
import { SkList, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { SignaturePad, type SignaturePadHandle } from '@/components/signature-pad';
import { Empty, LoadFail, PageH, St } from '@/components/on';
import { dlx, dtx, useNoticeData, type OwnerNotice } from '@/lib/notices';

const CONSENT_TAG: Record<string, string> = { AD: '광고 동의 요청', PROMO: '판촉 동의 요청', ACCOUNT: '계정 사용 동의 요청', ETC: '동의 요청' };

/** 공지 탭: 기존 점주앱 renderTalk(공지 · 필수품목 협의) + consentCard(동의서 서명) */
export default function NoticeTab() {
  const { data, err, load } = useNoticeData();
  const todo = data?.unread ?? 0;
  return (
    <div className="on-pg">
      <PageH title="공지" sub={data && todo ? `확인하거나 답할 것 ${todo}건` : '본사 공지 · 필수품목 협의 · 동의 요청'} />
      {err ? (
        <LoadFail msg={err} retry={() => void load()} />
      ) : !data ? (
        <SkList rows={4} avatar={false} />
      ) : !data.notices.length ? (
        <Empty>본사 공지가 아직 없어요</Empty>
      ) : (
        <div className="on-cards">
          {data.notices.map((n) =>
            n.type === 'CONSENT' ? <ConsentCard key={n.id} n={n} onDone={load} /> : <NoticeCard key={n.id} n={n} onDone={load} />,
          )}
        </div>
      )}
    </div>
  );
}

function NoticeCard({ n, onDone }: { n: OwnerNotice; onDone: () => Promise<void> }) {
  const nego = n.type === 'NEGOTIATION';
  const open = n.status === 'active';
  const [op, setOp] = useState(n.ack?.opinion ?? '');
  const [busy, setBusy] = useState(false);
  const ack = async (withOpinion: boolean) => {
    setBusy(true);
    try {
      await api(`owner/notices/${n.id}/ack`, { body: withOpinion ? { opinion: op } : {} });
      toast(withOpinion && op.trim() ? '의견을 보냈어요' : '확인했어요');
      await onDone();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="on-card on-art">
      <div className="on-art-h">
        <St tone={nego ? 'warning' : 'neutral'} dot={false}>
          {nego ? '필수품목 협의' : '공지'}
        </St>
        {nego && n.status === 'closed' && <St tone="success">결과 통지됨</St>}
        <time>{dtx(n.createdAt)}</time>
      </div>
      <h2 className="on-art-t">
        {n.unread && <span className="on-new" aria-label="새 공지" />}
        {n.title}
      </h2>
      {nego && n.endsAt && <p className="on-art-d">의견 마감 {dlx(n.endsAt)}</p>}
      <div className="on-art-b">{n.body}</div>
      {n.result && (
        <div className="on-note">
          <div className="on-note-h">협의 결과</div>
          <div className="on-pre">{n.result}</div>
        </div>
      )}
      {nego && open && (
        <div className="on-fld" style={{ marginTop: 16 }}>
          <label htmlFor={`op-${n.id}`}>의견 (없으면 비워 두셔도 돼요)</label>
          <textarea id={`op-${n.id}`} className="tb-field" rows={3} maxLength={2000} value={op} onChange={(e) => setOp(e.target.value)} />
        </div>
      )}
      <div className="on-art-f">
        {n.ack?.readAt && <St tone="success">확인함 {dtx(n.ack.readAt)}</St>}
        {n.ack?.opinion && <St tone="info">의견 보냄</St>}
        {nego && open ? (
          <button type="button" className="tb-btn tb-btn-dark" onClick={() => void ack(true)} disabled={busy}>
            {n.ack?.opinion ? '의견 고쳐 보내기' : '확인 · 의견 보내기'}
          </button>
        ) : (
          !n.ack?.readAt && (
            <button type="button" className="tb-btn tb-btn-dark" onClick={() => void ack(false)} disabled={busy}>
              확인했어요
            </button>
          )
        )}
      </div>
    </article>
  );
}

const bdFmt = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return d.length > 6 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : d.length > 4 ? `${d.slice(0, 4)}-${d.slice(4)}` : d;
};
const phFmt = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 11);
  return d.length > 7 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d;
};

function ConsentCard({ n, onDone }: { n: OwnerNotice; onDone: () => Promise<void> }) {
  const a = n.ack;
  const done = !!a?.agreedAt;
  const pad = useRef<SignaturePadHandle>(null);
  const [f, setF] = useState({ name: '', birth: '', phone: '', agree: false });
  const [busy, setBusy] = useState(false);

  const sign = async () => {
    if (!f.name.trim()) return toast('점주 이름을 적어 주세요');
    if (!/^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(f.birth)) return toast('생년월일을 예: 1980-05-17 처럼 적어 주세요');
    if (f.phone.replace(/\D/g, '').length < 10) return toast('연락처를 적어 주세요');
    const signature = pad.current?.value();
    if (!signature) return toast('서명 칸에 서명해 주세요');
    if (!f.agree) return toast('동의 체크를 해 주세요');
    setBusy(true);
    try {
      await api(`owner/notices/${n.id}/sign`, { body: { name: f.name, birth: f.birth, phone: f.phone, signature } });
      toast('서명을 보냈어요. 감사합니다');
      await onDone();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  const disagree = async () => {
    const why = prompt('동의하지 않는 이유가 있으면 적어 주세요 (비워도 돼요)', '');
    if (why === null) return;
    setBusy(true);
    try {
      await api(`owner/notices/${n.id}/disagree`, { body: { reason: why } });
      toast('동의하지 않음으로 보냈어요');
      await onDone();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="on-card on-art">
      <div className="on-art-h">
        <St tone="danger" dot={false}>
          {CONSENT_TAG[n.consentKind ?? 'ETC']}
        </St>
        {done && <St tone="success">서명 완료</St>}
        <time>{dtx(n.createdAt)}</time>
      </div>
      <h2 className="on-art-t">
        {!done && <span className="on-new" aria-label="답할 것" />}
        {n.title}
      </h2>
      {n.endsAt && <p className="on-art-d">동의 마감 {dlx(n.endsAt)}</p>}
      <div className="on-art-b">{n.body}</div>
      {done ? (
        <div className="on-note">
          <div className="on-note-h">
            서명 완료 <span>{a?.signerName} · {dtx(a?.agreedAt ?? null)}</span>
          </div>
          {a?.signature && <img className="on-sig-img" src={a.signature} alt="내 서명" />}
          <p className="on-cap" style={{ marginTop: 8 }}>
            철회하려면 요청 탭에서 &quot;동의 철회&quot;로 보내 주세요.
          </p>
        </div>
      ) : n.status !== 'active' ? null : (
        <>
          <div className="on-form">
            <div className="on-fld">
              <label htmlFor={`cn-${n.id}`}>점주 이름</label>
              <input id={`cn-${n.id}`} className="tb-field" placeholder="예: 홍길동" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </div>
            <div className="on-fld">
              <label htmlFor={`cb-${n.id}`}>생년월일</label>
              <input
                id={`cb-${n.id}`}
                className="tb-field"
                placeholder="예: 1980-05-17"
                inputMode="numeric"
                maxLength={10}
                value={f.birth}
                onChange={(e) => setF({ ...f, birth: bdFmt(e.target.value) })}
              />
            </div>
            <div className="on-fld">
              <label htmlFor={`cp-${n.id}`}>연락처</label>
              <input
                id={`cp-${n.id}`}
                className="tb-field"
                placeholder="010-0000-0000"
                inputMode="tel"
                autoComplete="tel"
                maxLength={13}
                value={f.phone}
                onChange={(e) => setF({ ...f, phone: phFmt(e.target.value) })}
              />
            </div>
            <div className="on-fld on-sig">
              <div className="on-sig-h">
                <span className="on-lab">아래 칸에 손가락으로 서명해 주세요</span>
                <button type="button" className="tb-btn tb-btn-text" onClick={() => pad.current?.clear()}>
                  지우기
                </button>
              </div>
              <SignaturePad ref={pad} />
            </div>
            <label className="on-check">
              <input type="checkbox" checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} />위 내용을 읽고 동의합니다
            </label>
          </div>
          <div className="on-btns">
            <button type="button" className="tb-btn tb-btn-pri is-l is-w" onClick={sign} disabled={busy}>
              {busy ? '보내는 중…' : '동의하고 서명하기'}
            </button>
            {a?.disagreedAt ? (
              <div className="on-note">동의하지 않음으로 응답했어요 ({dtx(a.disagreedAt)}). 마음이 바뀌면 위에서 서명하시면 돼요.</div>
            ) : (
              <button type="button" className="tb-btn is-l is-w" onClick={() => void disagree()} disabled={busy}>
                동의하지 않음
              </button>
            )}
          </div>
        </>
      )}
    </article>
  );
}
