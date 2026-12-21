'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Icon, Sk, SkWrap, TbPanel, toast } from '@the-besir/ui';
import { PORTAL_URL, copyText } from '@/lib/urls';
import type { Tone } from './model';

/* =====================================================================
 * 점주 소통 2차 작은 부품: 이름표 · 응답 막대 · 새로 보내기 메뉴 · 뼈대 · 오류 · 점주 앱 안내
 * ===================================================================== */

export function Lv({ tone, children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`tb-lv ${tone ? `is-${tone}` : ''}`}>{children}</span>;
}

/**
 * 응답 막대: 답한 곳(진한 회색) · 동의하지 않은 곳(빨강) · 아직(빈칸). 기준(광고 50% · 판촉 70%)이 있으면 세로 눈금
 * 색은 뜻이 있을 때만: 기준에 못 미치면 막대가 주의 색
 */
export function Meter({
  done,
  no = 0,
  total,
  need,
  size = 's',
  label,
}: {
  done: number;
  no?: number;
  total: number;
  need?: number | null;
  size?: 's' | 'm' | 'l';
  label?: string;
}) {
  const t = Math.max(1, total);
  const short = need != null && done / t < need;
  return (
    <span
      className={`tb-notice-meter is-${size} ${short ? 'is-short' : ''} ${done >= total && total ? 'is-full' : ''}`}
      role="img"
      aria-label={label ?? `${total}곳 중 ${done}곳 답함${no ? `, ${no}곳 동의하지 않음` : ''}${need != null ? `, 기준 ${Math.round(need * 100)}%` : ''}`}
    >
      <i className="d" style={{ width: `${(done / t) * 100}%` }} />
      {no ? <i className="x" style={{ width: `${(no / t) * 100}%` }} /> : null}
      {need != null ? <b className="k" style={{ left: `${need * 100}%` }} /> : null}
    </span>
  );
}

/* ---------- 제목 줄 오른쪽: 동의서 · 협의 메뉴 + 공지 쓰기 ---------- */
export type NewKind = 'GENERAL' | 'NEGOTIATION' | 'ACCOUNT' | 'PROMO';
const MENU: [NewKind, string, string][] = [
  ['NEGOTIATION', '필수품목 협의', '공급가 · 거래조건을 바꾸기 전에 의견을 받아요'],
  ['ACCOUNT', '매장 계정 로그인 동의서', 'POS · 배달앱 · 플레이스 계정 사용 동의'],
  ['PROMO', '광고 · 판촉 동의서', '점주가 비용을 나눠 내는 행사 (광고 50% · 판촉 70%)'],
];
export function NewMenu({ onNew }: { onNew: (k: NewKind) => void }) {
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
  const pick = (k: NewKind) => {
    setOpen(false);
    onNew(k);
  };
  return (
    <div className="tb-notice-new" ref={root}>
      <button type="button" className="tb-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        동의서 · 협의
        <Icon name="chevD" size={16} />
      </button>
      {open ? (
        <div className="tb-pop tb-notice-new-pop" role="menu" aria-label="동의서 · 협의 양식">
          {MENU.map(([k, l, d]) => (
            <button key={k} type="button" role="menuitem" onClick={() => pick(k)}>
              <span className="n">{l}</span>
              <span className="d">{d}</span>
            </button>
          ))}
        </div>
      ) : null}
      <button type="button" className="tb-btn tb-btn-pri" onClick={() => onNew('GENERAL')}>
        공지 쓰기
      </button>
    </div>
  );
}

/* ---------- 불러오는 중: 2차 모양 그대로 회색 막대 ---------- */
export function NoticeSk({ label, req }: { label: string; req?: boolean }) {
  return (
    <SkWrap label={label}>
      <div className="tb-stack">
        <TbPanel className="tb-hero">
          <div className="tb-hero-k">
            <Sk w={180} h={14} />
            <Sk w={96} h={40} r={8} style={{ marginTop: 16 }} />
            <Sk w={200} h={12} style={{ marginTop: 16 }} />
            <div className="tb-notice-sk-kv">
              {[0, 1, 2, 3].map((i) => (
                <div key={i}>
                  <Sk w={[112, 88, 96, 72][i]} h={12} />
                  <Sk w={40} h={12} />
                </div>
              ))}
            </div>
          </div>
          <div className="tb-hero-c">
            <Sk w={96} h={18} />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="tb-notice-sk-li">
                <Sk w={56} h={18} r={4} />
                <div>
                  <Sk w={[220, 180, 240, 160][i]} h={14} />
                  <Sk w={[300, 260, 280, 220][i]} h={12} style={{ marginTop: 8 }} />
                </div>
                {req ? <Sk w={64} h={12} /> : <Sk w={88} h={36} r={8} />}
              </div>
            ))}
          </div>
        </TbPanel>
        <TbPanel>
          <Sk w={160} h={18} />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="tb-notice-sk-li">
              <Sk w={56} h={18} r={4} />
              <div>
                <Sk w={[240, 180, 260, 200, 220][i]} h={14} />
                <Sk w={120} h={12} style={{ marginTop: 8 }} />
              </div>
              <Sk w={120} h={8} r={4} />
            </div>
          ))}
        </TbPanel>
      </div>
    </SkWrap>
  );
}

/** 불러오지 못했을 때 */
export function LoadFail({ what, msg, onRetry }: { what: string; msg: string; onRetry: () => void }) {
  return (
    <TbPanel title={`${what}을 불러오지 못했어요`}>
      <p className="tb-notice-fail">
        {msg || '잠시 뒤 다시 해 주세요.'}
        <button type="button" className="tb-btn" onClick={onRetry}>
          <Icon name="refresh" size={16} />
          다시 불러오기
        </button>
      </p>
    </TbPanel>
  );
}

/* ---------- 맨 아래: 점주 앱 · 점주 계정 (옛 화면 아래 두 카드) ---------- */
export function OwnerApp() {
  return (
    <TbPanel className="tb-notice-app" title="점주가 쓰는 곳" note="발주 · 공지 확인 · 협의 의견 · 요청을 점주 앱 하나에서 해요">
      <div className="tb-notice-app-g">
        <div>
          <p className="tb-notice-app-h">점주 앱</p>
          <p className="tb-notice-app-t">매장별 아이디 · 비밀번호로 들어가요. 확인 안 한 공지가 있으면 발주 포털 위쪽에도 &apos;본사 공지 N건 확인 대기&apos;가 떠요.</p>
          <div className="tb-notice-app-a">
            <span className="tb-notice-app-u">{PORTAL_URL}</span>
            <button type="button" className="tb-btn" onClick={() => copyText(PORTAL_URL, () => toast('링크를 복사했어요'))}>
              <Icon name="copy" size={16} />
              링크 복사
            </button>
            <a className="tb-btn" href={PORTAL_URL} target="_blank" rel="noreferrer">
              열기
            </a>
          </div>
        </div>
        <div>
          <p className="tb-notice-app-h">점주 계정</p>
          <p className="tb-notice-app-t">
            아이디 · 비밀번호는 설정 › 점주 계정에서 만들고, 잊으면 새로 정해 줘요. 발주 포털과 점주 앱에 같이 쓰고, 비밀번호는 서버에 암호화(해시)로만 저장돼요. 점주
            네이버 · 인스타 · 제때 계정은 매장 계정 연동 한 화면에서 넣어요.
          </p>
          <div className="tb-notice-app-a">
            <Link className="tb-btn" href="/settings?tab=owner">
              점주 계정 관리
            </Link>
            <Link className="tb-btn" href="/conn">
              매장 계정 연동
            </Link>
          </div>
        </div>
      </div>
    </TbPanel>
  );
}
