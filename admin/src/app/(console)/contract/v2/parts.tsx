'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, Sk, SkWrap, TbPanel } from '@the-besir/ui';
import type { Contract, Signer, TplKey } from '../doc';
import { ST, type St, type Tone } from './model';

/* =====================================================================
 * 계약서 2차 작은 부품: 상태 이름표 · 사람별 서명 점 · 새 계약서 메뉴 · 뼈대 · 오류
 * ===================================================================== */

/** 상태 이름표 (색은 뜻이 있을 때만: 본사 차례 주황 · 서명 대기 파랑 · 기한 지남 빨강, 나머지 회색) */
export function Lv({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`tb-lv ${tone ? `is-${tone}` : ''}`}>{children}</span>;
}
export function StTag({ st }: { st: St }) {
  const [l, t] = ST[st];
  return <Lv tone={t}>{l}</Lv>;
}

/** 사람별 서명 점: ● 서명 · ◐ 열어 봄 · ○ 아직 · ✕ 거절 */
const mk = (s: Signer) => (s.status === '서명' ? 'ok' : s.status === '열람' ? 'seen' : s.status === '거절' ? 'no' : 'wait');
const MK_TXT = { ok: '서명함', seen: '열어 봄', no: '거절', wait: '아직' } as const;
export function Marks({ c, names = true }: { c: Contract; names?: boolean }) {
  if (c.kind === '보관') return <span className="tb-contract-marks is-paper">종이 · PDF</span>;
  return (
    <span className="tb-contract-marks">
      {c.signers.map((s, i) => {
        const k = mk(s);
        return (
          <span key={i} className={`m is-${k}`} title={`${s.role} ${s.name} · ${MK_TXT[k]}`}>
            <i aria-hidden="true" />
            {names ? <span className="n">{s.role === '갑' ? '본사' : s.name || s.role}</span> : null}
            <span className="tb-sr">{names ? ` ${MK_TXT[k]}` : `${s.role === '갑' ? '본사' : s.name || s.role} ${MK_TXT[k]}`}</span>
          </span>
        );
      })}
    </span>
  );
}
/** 점 뜻 풀이 */
export function MarksKey() {
  return (
    <span className="tb-legend tb-contract-mkey">
      <span><i className="m is-ok" />서명</span>
      <span><i className="m is-seen" />열어 봄</span>
      <span><i className="m is-wait" />아직</span>
    </span>
  );
}

/* ---------- 제목 줄 오른쪽: 새 계약서 (양식 고르기 + 종이 보관) ---------- */
const NEW: [TplKey, string, string][] = [
  ['franchise', '가맹계약서', '매장을 고르면 점포 · 점주가 채워져요'],
  ['disclosure', '정보공개서 제공 확인서', '가맹계약 전에 받는 확인서'],
  ['nda', '비밀유지 서약서', '직원 · 협력업체'],
  ['blank', '일반 계약서', '물류 · 공급 · 용역 같은 두 사람 계약'],
];
export function NewMenu({ onNew, onPaper }: { onNew: (t: TplKey) => void; onPaper: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', out);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const pick = (f: () => void) => {
    setOpen(false);
    f();
  };
  return (
    <div className="tb-contract-new" ref={root}>
      <button type="button" className="tb-btn tb-btn-pri" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        새 계약서
        <Icon name="chevD" size={16} />
      </button>
      {open ? (
        <div className="tb-pop tb-contract-new-pop" role="menu" aria-label="새 계약서 양식">
          <p className="h">전자서명 양식</p>
          {NEW.map(([k, l, d]) => (
            <button key={k} type="button" role="menuitem" onClick={() => pick(() => onNew(k))}>
              <span className="n">{l}</span>
              <span className="d">{d}</span>
            </button>
          ))}
          <p className="h is-line">이미 서명한 계약서</p>
          <button type="button" role="menuitem" onClick={() => pick(onPaper)}>
            <span className="n">종이 · PDF 계약서 보관</span>
            <span className="d">파일 링크와 기간만 적어 두고 만료를 챙겨요</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- 불러오는 중: 2차 모양 그대로 회색 막대 ---------- */
export function ContractSk({ label = '계약서를 불러오는 중' }: { label?: string }) {
  return (
    <SkWrap label={label}>
      <div className="tb-stack">
        <TbPanel className="tb-hero">
          <div className="tb-hero-k">
            <Sk w={168} h={14} />
            <Sk w={96} h={40} r={8} style={{ marginTop: 16 }} />
            <Sk w={200} h={12} style={{ marginTop: 16 }} />
            <div className="tb-contract-sk-kv">
              {[0, 1, 2, 3].map((i) => (
                <div key={i}>
                  <Sk w={[112, 72, 88, 96][i]} h={12} />
                  <Sk w={40} h={12} />
                </div>
              ))}
            </div>
          </div>
          <div className="tb-hero-c">
            <Sk w={96} h={18} />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="tb-contract-sk-li">
                <Sk w={56} h={18} r={4} />
                <div>
                  <Sk w={[220, 180, 240, 160][i]} h={14} />
                  <Sk w={[300, 260, 280, 220][i]} h={12} style={{ marginTop: 8 }} />
                </div>
                <Sk w={88} h={36} r={8} />
              </div>
            ))}
          </div>
        </TbPanel>
        <TbPanel>
          <Sk w={120} h={18} />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="tb-contract-sk-li">
              <Sk w={56} h={18} r={4} />
              <div>
                <Sk w={[160, 120, 180, 140, 150][i]} h={14} />
                <Sk w={88} h={12} style={{ marginTop: 8 }} />
              </div>
              <Sk w={120} h={12} />
            </div>
          ))}
        </TbPanel>
      </div>
    </SkWrap>
  );
}

/** 불러오지 못했을 때 */
export function LoadFail({ msg, onRetry }: { msg: string; onRetry: () => void }) {
  return (
    <TbPanel title="계약서를 불러오지 못했어요">
      <p className="tb-contract-fail">
        {msg || '잠시 뒤 다시 해 주세요.'}
        <button type="button" className="tb-btn" onClick={onRetry}>
          <Icon name="refresh" size={16} />
          다시 불러오기
        </button>
      </p>
    </TbPanel>
  );
}
