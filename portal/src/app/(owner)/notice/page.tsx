'use client';

import { useRef, useState } from 'react';
import { SkList, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { SignaturePad, type SignaturePadHandle } from '@/components/signature-pad';
import { dlx, dtx, useNoticeData, type OwnerNotice } from '@/lib/notices';

const CONSENT_TAG: Record<string, string> = { AD: '광고 동의 요청', PROMO: '판촉 동의 요청', ACCOUNT: '계정 사용 동의 요청', ETC: '동의 요청' };

/** 공지 탭: 기존 점주앱 renderTalk(공지 · 필수품목 협의) + consentCard(동의서 서명) */
export default function NoticeTab() {
  const { data, err, load } = useNoticeData();
  if (err) return <div className="card red">불러오지 못했어요: {err}</div>;
  if (!data) return <SkList rows={4} avatar={false} />; // 공지 카드 모양
  if (!data.notices.length) return <div className="card mut">본사 공지가 아직 없어요</div>;
  return (
    <div className="owner-pg">
      {data.notices.map((n) =>
        n.type === 'CONSENT' ? <ConsentCard key={n.id} n={n} onDone={load} /> : <NoticeCard key={n.id} n={n} onDone={load} />,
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
    <div className={`card ot-n${n.unread ? ' new' : ''}`}>
      <div className="row wrap">
        <span className={`ot-tag ${nego ? 'y' : 'b'}`}>{nego ? '필수품목 협의' : '공지'}</span>
        {nego && n.status === 'closed' && <span className="ot-tag g">결과 통지됨</span>}
        <span className="grow" />
        <span className="xs mut">{dtx(n.createdAt)}</span>
      </div>
      <div className="b brk" style={{ fontSize: 16, marginTop: 8 }}>
        {n.title}
      </div>
      {nego && n.endsAt && <div className="xs mut">의견 마감 {dlx(n.endsAt)}</div>}
      <div className="sm brk" style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>
        {n.body}
      </div>
      {n.result && (
        <div className="note" style={{ marginTop: 10 }}>
          <b>협의 결과</b>
          <div className="brk" style={{ whiteSpace: 'pre-wrap' }}>{n.result}</div>
        </div>
      )}
      {nego && open && (
        <>
          <label className="xs mut" style={{ display: 'block', marginTop: 10 }}>
            의견 (없으면 비워 두셔도 돼요)
          </label>
          <textarea rows={3} style={{ width: '100%' }} maxLength={2000} value={op} onChange={(e) => setOp(e.target.value)} />
        </>
      )}
      <div className="row wrap" style={{ marginTop: 10 }}>
        {n.ack?.readAt && <span className="ot-tag g">확인함 {dtx(n.ack.readAt)}</span>}
        {n.ack?.opinion && <span className="ot-tag">의견 보냄</span>}
        <span className="grow" />
        {nego && open ? (
          <button className={`btn ${n.ack ? '' : 'pri'}`} onClick={() => void ack(true)} disabled={busy}>
            {n.ack?.opinion ? '의견 고쳐 보내기' : '확인 · 의견 보내기'}
          </button>
        ) : (
          !n.ack?.readAt && (
            <button className="btn pri" onClick={() => void ack(false)} disabled={busy}>
              확인했어요
            </button>
          )
        )}
      </div>
    </div>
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
    <div className={`card ot-n${done ? '' : ' new'}`}>
      <div className="row wrap">
        <span className="ot-tag r">{CONSENT_TAG[n.consentKind ?? 'ETC']}</span>
        {done && <span className="ot-tag g">서명 완료</span>}
        <span className="grow" />
        <span className="xs mut">{dtx(n.createdAt)}</span>
      </div>
      <div className="b brk" style={{ fontSize: 16, marginTop: 8 }}>
        {n.title}
      </div>
      {n.endsAt && <div className="xs mut">동의 마감 {dlx(n.endsAt)}</div>}
      <div className="sm brk" style={{ whiteSpace: 'pre-wrap', marginTop: 8, lineHeight: 1.7 }}>
        {n.body}
      </div>
      {done ? (
        <div className="note" style={{ marginTop: 12 }}>
          <b>서명 완료</b> · {a?.signerName} · {dtx(a?.agreedAt ?? null)}
          {a?.signature && (
            <div style={{ marginTop: 6, background: '#fff', borderRadius: 10, padding: 4 }}>
              <img src={a.signature} alt="내 서명" style={{ width: '100%', maxWidth: 360, height: 'auto' }} />
            </div>
          )}
          <div className="xs mut" style={{ marginTop: 6 }}>
            철회하려면 요청 탭에서 &quot;동의 철회&quot;로 보내 주세요.
          </div>
        </div>
      ) : n.status !== 'active' ? null : (
        <>
          <div className="cs-g">
            <div>
              <label className="xs mut">점주 이름</label>
              <input placeholder="예: 홍길동" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </div>
            <div>
              <label className="xs mut">생년월일</label>
              <input placeholder="예: 1980-05-17" inputMode="numeric" maxLength={10} value={f.birth} onChange={(e) => setF({ ...f, birth: bdFmt(e.target.value) })} />
            </div>
            <div>
              <label className="xs mut">연락처</label>
              <input placeholder="010-0000-0000" inputMode="tel" autoComplete="tel" maxLength={13} value={f.phone} onChange={(e) => setF({ ...f, phone: phFmt(e.target.value) })} />
            </div>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <span className="xs mut grow">아래 칸에 손가락으로 서명해 주세요</span>
            <button className="btn sm ghost" onClick={() => pad.current?.clear()}>
              지우기
            </button>
          </div>
          <SignaturePad ref={pad} />
          <label className="xs op-check" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 10 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} />위 내용을 읽고 동의합니다
          </label>
          <button className="btn pri op-cta" style={{ width: '100%', marginTop: 10 }} onClick={sign} disabled={busy}>
            {busy ? '보내는 중…' : '동의하고 서명하기'}
          </button>
          {a?.disagreedAt ? (
            <div className="note" style={{ marginTop: 10 }}>
              동의하지 않음으로 응답했어요 ({dtx(a.disagreedAt)}). 마음이 바뀌면 위에서 서명하시면 돼요.
            </div>
          ) : (
            <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={() => void disagree()} disabled={busy}>
              동의하지 않음
            </button>
          )}
        </>
      )}
    </div>
  );
}
