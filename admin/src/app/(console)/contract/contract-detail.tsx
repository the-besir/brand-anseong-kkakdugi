'use client';

import { useEffect, useRef, useState } from 'react';
import { Modal, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { copyText } from '@/lib/urls';
import { CST, dtLabel, fmtPhone, fromServer, phoneOk, previewDoc, type CStatus, type Contract, type Signer, type SrvContract } from './doc';
import { SignaturePad, type SignaturePadHandle } from './signature-pad';

const STEPS: CStatus[] = ['작성중', '서명대기', '완료'];
const sTag = (s: Signer) => (s.status === '서명' ? 'grn' : s.status === '거절' ? 'red' : s.status === '열람' ? 'blu' : '');

/** 서명 요청 문구 (카카오톡 · 문자 · 메일에 그대로 붙여 쓴다) */
const msgOf = (c: Contract, s: Signer) =>
  `[안성깍두기] ${s.name}님, "${c.title}" 전자서명 요청입니다.\n아래 링크에서 휴대폰 번호 뒤 4자리로 본인 확인 후 서명해 주세요.\n${s.link ?? ''}`;

/** 계약서 상세 팝업: 기존 contractDetail (진행 단계 · 서명 요청 · 본사 서명 · 문자/메일 · 인쇄 · 폐기 · 삭제)
 *  카카오 알림톡 자동 발송은 알림톡(솔라피) 연결 후에 붙는다. 그 전에는 문구 복사 · 문자 · 메일로 보낸다. */
export function ContractDetail({
  c: init,
  kakaoReady,
  onEdit,
  onChanged,
  onClose,
}: {
  c: Contract;
  kakaoReady: boolean;
  onEdit: (c: Contract) => void;
  /** 목록을 다시 불러온다 */
  onChanged: () => void;
  onClose: () => void;
}) {
  const [c, setC] = useState<Contract>(init);
  const [busy, setBusy] = useState(false);
  const [signing, setSigning] = useState(false);
  const status = c.status ?? '작성중';
  const live = status === '서명대기';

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
    }
  };

  const send = () => {
    if (!confirm('서명 요청을 시작할까요? 시작하면 본문 · 항목을 더 고칠 수 없어요.')) return;
    void act('/send', 'POST', {}, '서명 요청을 시작했어요. 서명자별 링크를 보내 주세요.');
  };
  const cancel = () => {
    const reason = prompt('폐기 사유 (선택)');
    if (reason === null) return;
    void act('/void', 'POST', { reason: reason.trim() || undefined }, '폐기했어요');
  };
  const remove = () => {
    if (!confirm('이 계약서를 삭제할까요? 되돌릴 수 없어요.')) return;
    void act('', 'DELETE', undefined, '삭제했어요');
  };
  const copyMsg = (s: Signer) => copyText(msgOf(c, s), () => toast('문구를 복사했어요. 카카오톡에 붙여 보내세요.'));
  const sms = (s: Signer) => {
    window.location.href = `sms:${(s.phone ?? '').replace(/\D/g, '')}?&body=${encodeURIComponent(msgOf(c, s))}`;
  };
  const mail = (s: Signer) => {
    window.location.href = `mailto:${s.email}?subject=${encodeURIComponent(`[안성깍두기] ${c.title} 전자서명 요청`)}&body=${encodeURIComponent(msgOf(c, s))}`;
  };
  const kakao = () => toast('카카오 알림톡은 연결 설정 후에 보낼 수 있어요. 지금은 문구 복사로 보내 주세요.');

  return (
    <Modal
      wide
      onClose={onClose}
      title={c.title}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
          <span className="grow" />
          {status === '서명대기' && (
            <button className="btn sm dan" onClick={cancel} disabled={busy}>
              폐기
            </button>
          )}
          {(status === '작성중' || status === '폐기') && (
            <button className="btn sm dan" onClick={remove} disabled={busy}>
              삭제
            </button>
          )}
        </>
      }
    >
      <div className="stepper">
        {STEPS.map((s, i) => (
          <span key={s} className={STEPS.indexOf(status) >= i ? 'on' : ''} />
        ))}
      </div>
      <div className="row sm mut" style={{ margin: '6px 0 14px' }}>
        {STEPS.map((s) => (
          <span key={s} className="grow">
            {s}
          </span>
        ))}
      </div>
      <div className="row wrap" style={{ marginBottom: 10 }}>
        <span className={`tag ${CST[status]}`}>
          <span className="d" />
          {status}
        </span>
        {c.docHash && <span className="xs mut">문서 지문 {c.docHash.slice(0, 16)}</span>}
        {c.hash && <span className="xs mut">완료본 지문 {c.hash.slice(0, 16)}</span>}
        <span className="grow" />
        {status === '작성중' && (
          <button className="btn sm" onClick={() => onEdit(c)} disabled={!c.full}>
            수정
          </button>
        )}
        <button className="btn sm" onClick={() => previewDoc(c)} disabled={!c.full}>
          {status === '완료' ? '완료본 · PDF' : '문서 보기'}
        </button>
      </div>
      {c.voidReason && (
        <div className="banner no" style={{ marginBottom: 10 }}>
          <div className="sm">폐기 사유: {c.voidReason}</div>
        </div>
      )}
      {(c.warnings ?? []).map((w, i) => (
        <div key={i} className="banner no" style={{ marginBottom: 6 }}>
          <div className="sm">{w}</div>
        </div>
      ))}
      {status === '작성중' && (
        <div className="banner" style={{ marginBottom: 10 }}>
          <div className="grow sm">
            서명 요청을 시작하면 본문이 잠기고(문서 지문 기록), 서명자별 전용 링크가 만들어집니다.
            {kakaoReady ? ' 휴대폰 번호가 있는 서명자에게는 카카오 알림톡이 바로 발송됩니다.' : ''}
          </div>
          <button className="btn acc" onClick={send} disabled={busy || !c.full}>
            서명 요청 시작{kakaoReady ? ' + 카카오톡 발송' : ''}
          </button>
        </div>
      )}
      {live && c.signers.some((s) => s.role !== '갑' && s.status !== '서명' && phoneOk(s.phone)) && (
        <div className="row" style={{ marginBottom: 6 }}>
          <span className="sm mut grow">{kakaoReady ? '카카오 알림톡 자동 발송 사용 중' : '알림톡 설정 전: 문구 복사 · 문자 · 메일로 보냅니다'}</span>
          {kakaoReady && (
            <button className="btn sm pri" onClick={kakao}>
              을에게 카카오톡 다시 보내기
            </button>
          )}
        </div>
      )}
      <h3 style={{ fontSize: 13, margin: '6px 0 0' }}>서명자</h3>
      {c.signers.map((s, i) => {
        const open = live && s.status !== '서명';
        return (
          <div key={i} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
            <div className="row wrap">
              <b style={{ width: 28 }}>{s.role}</b>
              <span>{s.name}</span>
              <span className="mut sm">{fmtPhone(s.phone)}</span>
              <span className="grow" />
              <span className={`tag ${sTag(s)}`}>
                {s.status ?? '대기'}
                {s.signedAt ? ` ${dtLabel(s.signedAt)}` : ''}
              </span>
            </div>
            {s.signature && (
              <img src={s.signature} alt={`${s.name} 서명`} style={{ height: 48, width: 'auto', marginTop: 6, background: '#fff', borderRadius: 6 }} />
            )}
            {s.inputs && Object.keys(s.inputs).length > 0 && (
              <div className="xs mut" style={{ marginTop: 4 }}>
                {Object.entries(s.inputs)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(' · ')}
              </div>
            )}
            {open && (
              <div className="row wrap" style={{ marginTop: 8 }}>
                {s.role === '갑' ? (
                  <button className="btn sm acc" onClick={() => setSigning(true)}>
                    본사 서명하기
                  </button>
                ) : (
                  <>
                    {kakaoReady && (
                      <button className="btn sm acc" onClick={kakao}>
                        카카오톡 보내기
                      </button>
                    )}
                    {phoneOk(s.phone) && s.link && (
                      <button className="btn sm" onClick={() => sms(s)}>
                        문자
                      </button>
                    )}
                  </>
                )}
                {s.link && (
                  <button className="btn sm ghost" onClick={() => copyMsg(s)}>
                    문구 복사
                  </button>
                )}
                {s.link && /@/.test(s.email ?? '') && (
                  <button className="btn sm ghost" onClick={() => mail(s)}>
                    메일 초안
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      <h3 style={{ fontSize: 13, margin: '16px 0 6px' }}>기록</h3>
      <div className="xs mut" style={{ maxHeight: 150, overflow: 'auto' }}>
        {(c.audit ?? [])
          .slice()
          .reverse()
          .map((a, i) => (
            <div key={i}>
              {dtLabel(a.at)} · {a.ev}
            </div>
          ))}
      </div>
      {signing && (
        <HqSign
          c={c}
          busy={busy}
          onClose={() => setSigning(false)}
          onSign={(signature, inputs) => {
            setSigning(false);
            void act('/hq-sign', 'POST', { signature, inputs }, '본사 서명을 마쳤어요');
          }}
        />
      )}
    </Modal>
  );
}

/** 본사(갑) 서명: 갑이 채울 칸 + 서명 캔버스 */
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
  const pad = useRef<SignaturePadHandle>(null);
  const submit = () => {
    const miss = need.find((k) => !inputs[k]?.trim());
    if (miss) return toast(`"${miss}" 칸을 채워 주세요`);
    const sig = pad.current?.value();
    if (!sig) return toast('서명 칸에 서명해 주세요');
    onSign(sig, inputs);
  };
  return (
    <Modal
      onClose={onClose}
      title="본사 서명"
      footer={
        <>
          <button className="btn pri" onClick={submit} disabled={busy}>
            서명 완료
          </button>
          <button className="btn ghost" onClick={() => pad.current?.clear()}>
            다시 쓰기
          </button>
          <span className="grow" />
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
        </>
      }
    >
      <div className="fg">
        {need.map((k) => (
          <div key={k}>
            <label>{k}</label>
            <input value={inputs[k] ?? ''} onChange={(e) => setInputs((x) => ({ ...x, [k]: e.target.value }))} />
          </div>
        ))}
        <div>
          <label>서명 (마우스 · 손가락으로)</label>
          <SignaturePad ref={pad} />
        </div>
        <div className="xs mut">문서를 먼저 확인하세요. 서명하면 되돌릴 수 없고, 서명 시각 · 서명한 사람이 기록에 남아요.</div>
      </div>
    </Modal>
  );
}
