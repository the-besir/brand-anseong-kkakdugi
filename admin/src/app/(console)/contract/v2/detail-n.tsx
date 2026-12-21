'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { copyText } from '@/lib/urls';
import { dtLabel, fmtPhone, fromServer, phoneOk, previewDoc, type CStatus, type Contract, type Signer, type SrvContract } from '../doc';
import { SignaturePad, type SignaturePadHandle } from '../signature-pad';
import { Ask, ContractDialog } from './dialog-n';
import { nameOf, stOf, turnOf, who } from './model';
import { Paper, PaperSk, parseDoc } from './paper-n';
import { Lv, StTag } from './parts';
import './form-n.css';
import './detail-n.css';

/* =====================================================================
 * 계약서 상세 2차 팝업 (옛 ContractDetail 과 같은 처리 · 같은 API)
 *   2026-12-19 요청 '상세 · 종이 보관 창도 2차 틀로'. 선택지 contract_detail
 *     A 한 칸에 진행 상황 (760): 단계 → 할 일 → 서명자 → 기록
 *     B 문서 옆에 진행 상황 (1200): 왼쪽 같은 내용, 오른쪽 문서(서명 · 채운 값 그대로)
 *   서명 요청 시작 · 폐기 · 삭제는 confirm/prompt 대신 버튼 줄에서 한 번 더 묻는다 (폐기는 사유 칸 포함)
 *   본사 서명은 상세 위에 작은 창(560)으로 뜬다. Esc 는 맨 위 창만 닫는다.
 * ===================================================================== */

const STEPS: [CStatus, string][] = [
  ['작성중', '작성'],
  ['서명대기', '서명 받기'],
  ['완료', '완료'],
];

/** 서명 요청 문구 (카카오톡 · 문자 · 메일에 그대로 붙여 쓴다) — 옛 화면과 같은 문구 */
const msgOf = (c: Contract, s: Signer) =>
  `[안성깍두기] ${s.name}님, "${c.title}" 전자서명 요청입니다.\n아래 링크에서 휴대폰 번호 뒤 4자리로 본인 확인 후 서명해 주세요.\n${s.link ?? ''}`;

const sgTone = (s: Signer) => (s.status === '서명' ? 'ok' : s.status === '거절' ? 'risk' : s.status === '열람' ? 'info' : '');
const sgText = (s: Signer) => (s.status === '서명' ? '서명함' : s.status === '열람' ? '열어 봄' : s.status === '거절' ? '거절' : '아직');

type AskKind = 'send' | 'void' | 'del';

export function ContractDetailN({
  c: init,
  kakaoReady,
  onEdit,
  onChanged,
  onClose,
}: {
  c: Contract;
  kakaoReady: boolean;
  onEdit: (c: Contract) => void;
  onChanged: () => void;
  onClose: () => void;
}) {
  const v = useOption('contract_detail') as 'a' | 'b';
  const [c, setC] = useState<Contract>(init);
  const [busy, setBusy] = useState(false);
  const [signing, setSigning] = useState(false);
  const [ask, setAsk] = useState<AskKind | null>(null);
  const [reason, setReason] = useState('');
  const status = c.status ?? '작성중';
  const live = status === '서명대기';
  const n = nameOf(c);

  useEffect(() => {
    if (!init.id) return;
    api<SrvContract>(`contracts/${init.id}`)
      .then((r) => setC(fromServer(r)))
      .catch((e: Error) => toast(e.message));
  }, [init.id]);

  const act = async (path: string, method: string, body?: unknown, done?: string) => {
    setBusy(true);
    try {
      const r = await api<SrvContract | { ok: boolean }>(`contracts/${c.id}${path}`, { method, body });
      if (done) toast(done);
      onChanged();
      if (method === 'DELETE') return onClose();
      setC(fromServer(r as SrvContract));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
      setAsk(null);
    }
  };
  const go = () => {
    if (ask === 'send') void act('/send', 'POST', {}, '서명 요청을 시작했어요. 서명자별 링크를 보내 주세요.');
    else if (ask === 'void') void act('/void', 'POST', { reason: reason.trim() || undefined }, '폐기했어요');
    else if (ask === 'del') void act('', 'DELETE', undefined, '삭제했어요');
  };

  const send = {
    copy: (s: Signer) => copyText(msgOf(c, s), () => toast('문구를 복사했어요. 카카오톡에 붙여 보내세요.')),
    sms: (s: Signer) => {
      window.location.href = `sms:${(s.phone ?? '').replace(/\D/g, '')}?&body=${encodeURIComponent(msgOf(c, s))}`;
    },
    mail: (s: Signer) => {
      window.location.href = `mailto:${s.email}?subject=${encodeURIComponent(`[안성깍두기] ${c.title} 전자서명 요청`)}&body=${encodeURIComponent(msgOf(c, s))}`;
    },
    kakao: () => toast('카카오 알림톡은 연결 설정 후에 보낼 수 있어요. 지금은 문구 복사로 보내 주세요.'),
  };

  const askText: Record<AskKind, ReactNode> = {
    send: (
      <>
        서명 요청을 시작할까요? 시작하면 본문이 잠겨 더 고칠 수 없어요.
        {kakaoReady ? ' 휴대폰 번호가 있는 서명자에게 카카오톡이 바로 가요.' : ''}
      </>
    ),
    void: '이 계약서를 폐기할까요? 보낸 서명 링크가 모두 막혀요.',
    del: '이 계약서를 지울까요? 되돌릴 수 없어요.',
  };

  const footer = ask ? (
    <Ask
      tone={ask === 'send' ? 'warn' : 'risk'}
      text={askText[ask]}
      go={ask === 'send' ? '서명 요청 시작' : ask === 'void' ? '폐기' : '지우기'}
      onGo={go}
      onBack={() => setAsk(null)}
      busy={busy}
      input={ask === 'void' ? { label: '폐기 사유 (선택)', value: reason, onChange: setReason, placeholder: '예: 조건 변경으로 다시 작성' } : undefined}
    />
  ) : (
    <>
      {live ? (
        <button type="button" className="tb-btn tb-btn-text tb-contract-del" onClick={() => setAsk('void')} disabled={busy}>
          폐기
        </button>
      ) : null}
      {status === '작성중' || status === '폐기' ? (
        <button type="button" className="tb-btn tb-btn-text tb-contract-del" onClick={() => setAsk('del')} disabled={busy}>
          지우기
        </button>
      ) : null}
      <p className="tb-contract-dlg-hint">
        {c.hash ? `완료본 지문 ${c.hash.slice(0, 16)}` : c.docHash ? `문서 지문 ${c.docHash.slice(0, 16)}` : ''}
      </p>
      {v === 'a' ? (
        <button type="button" className="tb-btn" onClick={() => previewDoc(c)} disabled={!c.full}>
          {status === '완료' ? '완료본 · PDF' : '문서 보기'}
        </button>
      ) : (
        <button type="button" className="tb-btn" onClick={() => previewDoc(c)} disabled={!c.full}>
          새 창 · 인쇄
        </button>
      )}
      <button type="button" className="tb-btn" onClick={onClose}>
        닫기
      </button>
    </>
  );

  const side = (
    <Side
      c={c}
      status={status}
      busy={busy}
      kakaoReady={kakaoReady}
      onEdit={() => onEdit(c)}
      onSend={() => setAsk('send')}
      onHqSign={() => setSigning(true)}
      send={send}
    />
  );

  return (
    <>
      <ContractDialog
        title={n.who}
        note={
          <span className="tb-contract-dnote">
            <StTag st={stOf(c)} />
            {n.doc ? <span>{n.doc}</span> : null}
            {c.updatedAt ? <span>{dtLabel(c.updatedAt)} 고침</span> : null}
          </span>
        }
        onClose={onClose}
        size={v === 'b' ? 'xl' : 'm'}
        flush={v === 'b'}
        footer={footer}
      >
        {v === 'b' ? (
          <div className="tb-contract-fa tb-contract-dx">
            <div className="l">{side}</div>
            <div className="r">
              <div className="tb-contract-pvh">
                <p>
                  {status === '완료' ? '완료본' : '문서'}
                  <span>{live ? '서명한 칸은 서명이 들어가 보여요' : status === '작성중' ? '서명 요청 전이라 고칠 수 있어요' : ''}</span>
                </p>
              </div>
              <DocPaper c={c} />
            </div>
          </div>
        ) : (
          side
        )}
      </ContractDialog>
      {signing ? (
        <HqSign
          c={c}
          busy={busy}
          onClose={() => setSigning(false)}
          onSign={(signature, inputs) => {
            setSigning(false);
            void act('/hq-sign', 'POST', { signature, inputs }, '본사 서명을 마쳤어요');
          }}
        />
      ) : null}
    </>
  );
}

function DocPaper({ c }: { c: Contract }) {
  const lines = useMemo(() => (c.full ? parseDoc(c.body) : null), [c.full, c.body]);
  if (!lines) return <PaperSk />;
  return <Paper lines={lines} fields={c.fields} signers={c.signers} mode="read" hqTurn={c.status === '서명대기' && turnOf(c).hqLeft} />;
}

/* ---------- 진행 상황 (A 는 이것만, B 는 왼쪽 칸) ---------- */
function Side({
  c,
  status,
  busy,
  kakaoReady,
  onEdit,
  onSend,
  onHqSign,
  send,
}: {
  c: Contract;
  status: CStatus;
  busy: boolean;
  kakaoReady: boolean;
  onEdit: () => void;
  onSend: () => void;
  onHqSign: () => void;
  send: { copy: (s: Signer) => void; sms: (s: Signer) => void; mail: (s: Signer) => void; kakao: () => void };
}) {
  const live = status === '서명대기';
  const at = STEPS.findIndex(([k]) => k === status);
  const off = status === '폐기' || status === '거절' || status === '만료';
  const t = turnOf(c);
  const [log, setLog] = useState(false);
  const audit = (c.audit ?? []).slice().reverse();

  /** 지금 할 일 한 줄 */
  let todo: ReactNode = null;
  if (status === '작성중')
    todo = (
      <div className="tb-contract-todo1">
        <div>
          <p className="t">서명 요청 전이에요</p>
          <p className="d">시작하면 본문이 잠기고(문서 지문 기록) 서명자마다 전용 링크가 생겨요.{kakaoReady ? ' 휴대폰 번호가 있으면 카카오톡이 바로 가요.' : ''}</p>
        </div>
        <div className="b">
          <button type="button" className="tb-btn" onClick={onEdit} disabled={!c.full || busy}>
            고치기
          </button>
          <button type="button" className="tb-btn tb-btn-pri" onClick={onSend} disabled={!c.full || busy}>
            서명 요청 시작{kakaoReady ? ' · 카카오톡' : ''}
          </button>
        </div>
      </div>
    );
  else if (live && t.kind === 'hq')
    todo = (
      <div className="tb-contract-todo1 is-warn">
        <div>
          <p className="t">본사 서명만 남았어요</p>
          <p className="d">상대가 모두 서명했어요. 문서를 확인하고 본사 서명을 하면 완료본이 만들어져요.</p>
        </div>
        <div className="b">
          <button type="button" className="tb-btn tb-btn-pri" onClick={onHqSign} disabled={busy}>
            본사 서명하기
          </button>
        </div>
      </div>
    );
  else if (live)
    todo = (
      <div className="tb-contract-todo1">
        <div>
          <p className="t">
            {t.left.map(who).join(' · ')} 서명을 기다려요{t.seen.length ? ` · ${t.seen.map(who).join(' · ')} 열어 봄` : ''}
          </p>
          <p className="d">{kakaoReady ? '카카오 알림톡으로 보냈어요. 다시 보내려면 아래 서명자 줄에서 보내요.' : '알림톡 설정 전이에요. 아래 서명자 줄에서 문구 복사 · 문자 · 메일로 보내요.'}</p>
        </div>
      </div>
    );

  return (
    <div className="tb-contract-dside">
      <ol className={`tb-contract-dsteps ${off ? 'is-off' : ''}`} aria-label="진행 단계">
        {STEPS.map(([k, l], i) => (
          <li key={k} className={!off && i < at ? 'is-done' : !off && i === at ? 'is-now' : ''} aria-current={!off && i === at ? 'step' : undefined}>
            <i aria-hidden="true">{!off && i < at ? <Icon name="check" size={14} /> : i + 1}</i>
            <span>{l}</span>
          </li>
        ))}
      </ol>

      {c.voidReason ? <p className="tb-contract-dwarn">폐기 사유: {c.voidReason}</p> : null}
      {(c.warnings ?? []).map((w, i) => (
        <p key={i} className="tb-contract-dwarn">
          {w}
        </p>
      ))}
      {todo}

      <section className="tb-contract-fsec">
        <header>
          <h3>서명자</h3>
          <p>{c.signers.length}명</p>
        </header>
        <ul className="tb-contract-dsg">
          {c.signers.map((s, i) => {
            const open = live && s.status !== '서명';
            return (
              <li key={i}>
                <div className="sg-h">
                  <span className="who">{s.role}</span>
                  <span className="nm">
                    {s.name}
                    {s.phone ? <span className="ph">{fmtPhone(s.phone)}</span> : null}
                  </span>
                  <Lv tone={sgTone(s)}>
                    {sgText(s)}
                    {s.signedAt ? ` · ${dtLabel(s.signedAt)}` : ''}
                  </Lv>
                </div>
                {s.signature || (s.inputs && Object.keys(s.inputs).length) ? (
                  <div className="sg-got">
                    {s.signature ? <img src={s.signature} alt={`${s.name} 서명`} /> : null}
                    {s.inputs && Object.keys(s.inputs).length ? (
                      <p>
                        {Object.entries(s.inputs)
                          .map(([k, x]) => `${k}: ${x}`)
                          .join(' · ')}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {open ? (
                  <div className="sg-acts">
                    {s.role === '갑' ? (
                      /* 본사만 남았으면 위 '지금 할 일' 줄에 같은 버튼이 있다 */
                      t.kind === 'hq' ? null : (
                        <button type="button" className="tb-btn tb-btn-pri" onClick={onHqSign} disabled={busy}>
                          본사 서명하기
                        </button>
                      )
                    ) : (
                      <>
                        {kakaoReady ? (
                          <button type="button" className="tb-btn tb-btn-pri" onClick={send.kakao}>
                            카카오톡 다시 보내기
                          </button>
                        ) : null}
                        {s.link ? (
                          <button type="button" className="tb-btn" onClick={() => send.copy(s)}>
                            문구 복사
                          </button>
                        ) : null}
                        {phoneOk(s.phone) && s.link ? (
                          <button type="button" className="tb-btn" onClick={() => send.sms(s)}>
                            문자
                          </button>
                        ) : null}
                      </>
                    )}
                    {s.link && /@/.test(s.email ?? '') ? (
                      <button type="button" className="tb-btn" onClick={() => send.mail(s)}>
                        메일 초안
                      </button>
                    ) : null}
                    {s.role !== '갑' && !phoneOk(s.phone) ? <span className="sg-no">휴대폰 번호가 없어 문자를 못 보내요</span> : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="tb-contract-fsec">
        <header>
          <h3>기록</h3>
          <p>{audit.length}건</p>
          {audit.length > 4 ? (
            <span className="a">
              <button type="button" className="tb-btn tb-btn-text" aria-expanded={log} onClick={() => setLog(!log)}>
                {log ? '접기' : '모두 보기'}
                <Icon name="chevD" size={16} />
              </button>
            </span>
          ) : null}
        </header>
        {audit.length ? (
          <ol className="tb-contract-dlog">
            {(log ? audit : audit.slice(0, 4)).map((a, i) => (
              <li key={i}>
                <time>{dtLabel(a.at)}</time>
                <span>{a.ev}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="tb-contract-dnone">아직 기록이 없어요</p>
        )}
      </section>
    </div>
  );
}

/* ---------- 본사(갑) 서명: 갑이 채울 칸 + 서명 칸 ---------- */
function HqSign({
  c,
  busy,
  onClose,
  onSign,
}: {
  c: Contract;
  busy: boolean;
  onClose: () => void;
  onSign: (signature: string, inputs: Record<string, string>) => void;
}) {
  const need = c.roles?.find((r) => r.role === '갑')?.fields ?? [];
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [miss, setMiss] = useState('');
  const pad = useRef<SignaturePadHandle>(null);
  const submit = () => {
    const k = need.find((x) => !inputs[x]?.trim());
    if (k) return setMiss(`'${k}' 칸을 채워 주세요`);
    const sig = pad.current?.value();
    if (!sig) return setMiss('서명 칸에 서명해 주세요');
    setMiss('');
    onSign(sig, inputs);
  };
  return (
    <ContractDialog
      title="본사 서명"
      note="문서를 먼저 확인하세요. 서명하면 되돌릴 수 없고, 서명 시각 · 서명한 사람이 기록에 남아요"
      onClose={onClose}
      size="s"
      persist
      footer={
        <>
          <p className={`tb-contract-dlg-hint ${miss ? 'is-miss' : ''}`}>{miss}</p>
          <button type="button" className="tb-btn" onClick={() => pad.current?.clear()}>
            다시 쓰기
          </button>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="tb-btn tb-btn-pri" onClick={submit} disabled={busy}>
            서명 완료
          </button>
        </>
      }
    >
      <div className="tb-contract-fgrid">
        {need.map((k) => (
          <label key={k} className="tb-contract-fl is-wide">
            <span>{k}</span>
            <input className="tb-in" value={inputs[k] ?? ''} onChange={(e) => setInputs((x) => ({ ...x, [k]: e.target.value }))} />
          </label>
        ))}
        <div className="tb-contract-fl is-wide tb-contract-pad">
          <span>서명 (마우스 · 손가락으로)</span>
          <SignaturePad ref={pad} />
        </div>
      </div>
    </ContractDialog>
  );
}
