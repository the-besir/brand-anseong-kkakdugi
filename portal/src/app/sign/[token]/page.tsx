'use client';

import { use, useEffect, useRef, useState } from 'react';
import { Modal, SkBlock, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { ContractDoc } from '@/components/contract-doc';
import { SignaturePad, type SignaturePadHandle } from '@/components/signature-pad';

interface Peek {
  title: string;
  statusName: string;
  role: string;
  name: string;
  needsAuth: boolean;
  signed: boolean;
}
interface Doc {
  title: string;
  status: 'DRAFT' | 'SENT' | 'SIGNED' | 'EXPIRED' | 'CANCELED';
  statusName: string;
  body: string;
  fields: Record<string, string>;
  inputs: Record<string, Record<string, string>>;
  signatures: Record<string, string>;
  me: { role: string; name: string; signed: boolean; fields: string[]; spots: number };
  signers: { role: string; name: string; signedAt: string | null }[];
  docHash: string | null;
  hash: string | null;
  signedAt: string | null;
}

const dt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('ko-KR') : '');

/** 전자서명 페이지 (로그인 없음). 링크 + 휴대폰 뒤 4자리로 본인 확인 → 칸 채우기 → 서명 자리마다 서명 */
export default function SignPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [peek, setPeek] = useState<Peek | null>(null);
  const [err, setErr] = useState('');
  const [last4, setLast4] = useState('');
  const [doc, setDoc] = useState<Doc | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [sig, setSig] = useState<string | null>(null);
  const [applied, setApplied] = useState<Set<number>>(new Set());
  const [padOpen, setPadOpen] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const pad = useRef<SignaturePadHandle>(null);
  const pendingSpot = useRef<number | null>(null);

  useEffect(() => {
    api<Peek>(`public/sign/${token}`)
      .then(setPeek)
      .catch((e: Error) => setErr(e.message));
  }, [token]);

  const open = async (code?: string) => {
    setBusy(true);
    try {
      const d = await api<Doc>(`public/sign/${token}/open`, { body: { last4: code || undefined } });
      setDoc(d);
      setInputs(d.inputs[d.me.role] ?? {});
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (peek && !peek.needsAuth) void open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peek]);

  if (err)
    return (
      <Shell>
        <div className="card red">{err}</div>
      </Shell>
    );
  if (!peek)
    return (
      <Shell>
        <div className="card">
          <SkBlock lines={4} />
        </div>
      </Shell>
    );

  if (!doc)
    return (
      <Shell>
        <div className="card">
          <div className="xs mut">전자서명 요청</div>
          <h2 style={{ margin: '6px 0 4px', fontSize: 19 }}>{peek.title}</h2>
          <div className="sm mut">
            {peek.name}님 ({peek.role}) · {peek.statusName}
          </div>
          {peek.needsAuth && (
            <form
              className="col"
              style={{ marginTop: 14, gap: 8 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (last4.length === 4) void open(last4);
              }}
            >
              <label htmlFor="l4">본인 확인: 휴대폰 번호 뒤 4자리</label>
              <input
                id="l4"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={last4}
                onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))}
              />
              <button className="btn pri" disabled={busy || last4.length !== 4}>
                {busy ? '확인 중…' : '문서 열기'}
              </button>
            </form>
          )}
        </div>
      </Shell>
    );

  const myDone = doc.me.signed;
  const allSpots = Array.from({ length: doc.me.spots }, (_, i) => i);
  // 서명 자리 번호는 문서 전체 순번이라 내 자리 번호를 모은다
  const mySpotIds: number[] = [];
  {
    let n = 0;
    for (const m of doc.body.matchAll(/\[\[\s*서명\s*:\s*([^\]]+?)\s*\]\]/g)) {
      if (m[1] === doc.me.role) mySpotIds.push(n);
      n++;
    }
  }
  const missing = doc.me.fields.filter((k) => !inputs[k]?.trim());
  const left = mySpotIds.filter((i) => !applied.has(i)).length;

  const tapSpot = (spot: number) => {
    if (!sig) {
      pendingSpot.current = spot;
      setPadOpen(true);
      return;
    }
    setApplied((a) => {
      const n = new Set(a);
      if (n.has(spot)) n.delete(spot);
      else n.add(spot);
      return n;
    });
  };
  const savePad = () => {
    const v = pad.current?.value();
    if (!v) return toast('서명 칸에 서명해 주세요');
    setSig(v);
    setPadOpen(false);
    if (pendingSpot.current != null) setApplied((a) => new Set(a).add(pendingSpot.current!));
    pendingSpot.current = null;
  };
  const submit = async () => {
    if (missing.length) return toast(`"${missing[0]}" 칸을 채워 주세요`);
    if (!sig) return toast('서명을 먼저 해 주세요');
    if (left) return toast(`서명 자리 ${left}곳이 남았어요`);
    if (!agree) return toast('동의 체크를 해 주세요');
    setBusy(true);
    try {
      const d = await api<Doc>(`public/sign/${token}`, { body: { last4: last4 || undefined, signature: sig, inputs } });
      setDoc(d);
      toast(d.status === 'SIGNED' ? '모든 서명이 끝났어요' : '서명했어요. 감사합니다');
      window.scrollTo(0, 0);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <div className="card no-print" style={{ marginBottom: 12 }}>
        <div className="row wrap" style={{ gap: 8 }}>
          <b className="grow">{doc.title}</b>
          <span className={`ot-tag ${doc.status === 'SIGNED' ? 'g' : myDone ? 'b' : 'y'}`}>
            {doc.status === 'SIGNED' ? '완료' : myDone ? '내 서명 완료' : '서명 필요'}
          </span>
        </div>
        <div className="xs mut" style={{ marginTop: 6 }}>
          {doc.signers.map((s) => `${s.role} ${s.name} ${s.signedAt ? '서명 ' + dt(s.signedAt) : '대기'}`).join(' · ')}
        </div>
        {!myDone && doc.status === 'SENT' && (
          <div className="note" style={{ marginTop: 10 }}>
            ① 빈칸({doc.me.fields.join(', ') || '없음'})을 채우고 ② "여기에 서명"을 눌러 서명한 뒤 ③ 서명 자리 {doc.me.spots}곳을 모두 눌러 주세요.
          </div>
        )}
      </div>

      <div className="card cdoc-card">
        <ContractDoc
          body={doc.body}
          fields={doc.fields}
          inputs={doc.inputs}
          signatures={doc.signatures}
          me={myDone ? undefined : doc.me.role}
          myInputs={inputs}
          onInput={myDone ? undefined : (k, v) => setInputs((x) => ({ ...x, [k]: v }))}
          applied={applied}
          mySignature={sig}
          onSpot={myDone || doc.status !== 'SENT' ? undefined : tapSpot}
        />
        {(doc.docHash || doc.hash) && (
          <div className="xs mut" style={{ marginTop: 16, wordBreak: 'break-all' }}>
            문서 지문 {doc.docHash}
            {doc.hash && (
              <>
                <br />
                완료본 지문 {doc.hash} · 완료 {dt(doc.signedAt)}
              </>
            )}
          </div>
        )}
      </div>

      {!myDone && doc.status === 'SENT' ? (
        <div className="card no-print" style={{ position: 'sticky', bottom: 0, marginTop: 12 }}>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn" onClick={() => setPadOpen(true)}>
              {sig ? '서명 다시 하기' : '서명 그리기'}
            </button>
            {sig && left > 0 && (
              <button className="btn ghost" onClick={() => setApplied(new Set(mySpotIds))}>
                남은 {left}곳에 모두 넣기
              </button>
            )}
            <span className="grow" />
            <span className="xs mut">
              서명 {allSpots.length - left}/{allSpots.length} · 빈칸 {doc.me.fields.length - missing.length}/{doc.me.fields.length}
            </span>
          </div>
          <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 10 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={agree} onChange={(e) => setAgree(e.target.checked)} />위 내용을 모두 읽고 동의하며
            전자서명합니다
          </label>
          <button className="btn pri" style={{ width: '100%', marginTop: 10 }} onClick={submit} disabled={busy}>
            {busy ? '보내는 중…' : '서명 완료하기'}
          </button>
        </div>
      ) : (
        <div className="row no-print" style={{ marginTop: 12 }}>
          <span className="grow sm mut">
            {doc.status === 'SIGNED' ? '모든 서명이 끝났어요. 인쇄해서 PDF 로 저장할 수 있어요.' : '내 서명은 끝났어요. 다른 서명자가 서명하면 완료돼요.'}
          </span>
          <button className="btn" onClick={() => window.print()}>
            인쇄 · PDF 저장
          </button>
        </div>
      )}

      {padOpen && (
        <Modal
          title="서명"
          onClose={() => setPadOpen(false)}
          footer={
            <>
              <button className="btn ghost" onClick={() => pad.current?.clear()}>
                지우기
              </button>
              <span className="grow" />
              <button className="btn ghost" onClick={() => setPadOpen(false)}>
                닫기
              </button>
              <button className="btn pri" onClick={savePad}>
                이 서명 쓰기
              </button>
            </>
          }
        >
          <div className="xs mut">아래 칸에 손가락으로 서명해 주세요. 이 서명이 모든 서명 자리에 들어가요.</div>
          <SignaturePad ref={pad} />
        </Modal>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div id="app">
      <div className="main" style={{ maxWidth: 760, margin: '0 auto' }}>
        <div className="brand no-print" style={{ padding: '0 0 14px' }}>
          <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
          <div>
            <b>안성깍두기 전자계약</b>
            <small>주식회사 푸름에프엔비</small>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
