'use client';

import { Modal, toast } from '@the-besir/ui';
import { CST, dtLabel, fmtPhone, phoneOk, previewDoc, type CStatus, type Contract, type Signer } from './doc';

const STEPS: CStatus[] = ['작성중', '서명대기', '완료'];
const soon = () => toast('준비 중이에요');
const sTag = (s: Signer) => (s.status === '서명' ? 'grn' : s.status === '거절' ? 'red' : s.status === '열람' ? 'blu' : '');

/** 계약서 상세 팝업: 기존 contractDetail (진행 단계 · 서명 요청 · 본사 서명 · 카카오톡/문자/메일 · 인쇄 · 폐기 · 삭제) */
export function ContractDetail({ c, kakaoReady, onEdit, onClose }: { c: Contract; kakaoReady: boolean; onEdit: () => void; onClose: () => void }) {
  const status = c.status ?? '작성중';
  const live = status === '서명대기';
  const sentLog = (c.msgs ?? []).slice(-6).reverse();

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
            <button className="btn sm dan" onClick={soon}>
              폐기
            </button>
          )}
          {(status === '작성중' || status === '폐기') && (
            <button className="btn sm dan" onClick={soon}>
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
        <span className="grow" />
        {status === '작성중' && (
          <button className="btn sm" onClick={onEdit}>
            수정
          </button>
        )}
        <button className="btn sm" onClick={() => previewDoc(c)}>
          {status === '완료' ? '완료본 · PDF' : '문서 보기'}
        </button>
      </div>
      {status === '작성중' && (
        <div className="banner" style={{ marginBottom: 10 }}>
          <div className="grow sm">
            서명 요청을 시작하면 본문이 잠기고(문서 지문 기록), 서명자별 전용 링크가 만들어집니다.
            {kakaoReady ? ' 휴대폰 번호가 있는 서명자에게는 카카오 알림톡이 바로 발송됩니다.' : ''}
          </div>
          <button className="btn acc" onClick={soon}>
            서명 요청 시작{kakaoReady ? ' + 카카오톡 발송' : ''}
          </button>
        </div>
      )}
      {live && c.signers.some((s) => s.role !== '갑' && s.status !== '서명' && phoneOk(s.phone)) && (
        <div className="row" style={{ marginBottom: 6 }}>
          <span className="sm mut grow">{kakaoReady ? '카카오 알림톡 자동 발송 사용 중' : '알림톡 설정 전: 카카오톡 공유(폰) 또는 문구 복사로 보냅니다'}</span>
          <button className="btn sm pri" onClick={soon}>
            을에게 카카오톡 다시 보내기
          </button>
        </div>
      )}
      <h3 style={{ fontSize: 13, margin: '6px 0 0' }}>서명자</h3>
      {c.signers.map((s, i) => {
        const can = live && s.token && s.status !== '서명';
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
            {can && (
              <div className="row wrap" style={{ marginTop: 8 }}>
                {s.role === '갑' ? (
                  <button className="btn sm acc" onClick={soon}>
                    본사 서명하기
                  </button>
                ) : (
                  <>
                    <button className="btn sm acc" onClick={soon}>
                      카카오톡 보내기
                    </button>
                    <button className="btn sm" onClick={soon}>
                      문자
                    </button>
                  </>
                )}
                <button className="btn sm ghost" onClick={soon}>
                  문구 복사
                </button>
                {/@/.test(s.email ?? '') && (
                  <button className="btn sm ghost" onClick={soon}>
                    메일 초안
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {sentLog.length > 0 && (
        <div className="xs mut" style={{ marginTop: 8 }}>
          발송: {sentLog.map((m) => `${dtLabel(m.at)} ${m.via} → ${m.to}`).join(' · ')}
        </div>
      )}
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
    </Modal>
  );
}
