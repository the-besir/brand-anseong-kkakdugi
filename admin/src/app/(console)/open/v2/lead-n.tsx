'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Icon, Sk, SkWrap, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { PHASE2 } from '@/lib/phase';
import { dLabel, dtLabel, isLate, kd, leadWait, type Full, type LeadStage, type Meta } from '../lead';
import { checkNorm, dTxt } from './model';

/* =====================================================================
 * 창업 문의 팝업 2차: 옛 LeadForm(lead-form.tsx)과 같은 값 · 같은 API · 같은 버튼.
 *   위: 단계 흐름(누르면 단계가 바뀜) · 서버 경고
 *   왼쪽: 기본 정보 / 오른쪽: 정보공개서 · 숙려 기간(남은 날 막대)
 *   아래: 오픈 준비 체크리스트(계약 단계부터, 새 문의도) · 메모와 상담 기록
 *   버튼: 상권 매출 보기 · 가맹계약서 만들기 · 연락하기 · 삭제 · 닫기 · 저장
 * ===================================================================== */

interface F {
  name: string;
  phone: string;
  region: string;
  budget: string;
  source: string;
  address: string;
  openTarget: string;
  stage: LeadStage;
  disclosedAt: string;
  disclosedHow: string;
  advised: boolean;
  nearbyDoc: boolean;
  contractedAt: string;
  checklist: Record<string, boolean>;
}
type Text = Exclude<keyof F, 'stage' | 'advised' | 'nearbyDoc' | 'checklist'>;
const EMPTY: F = {
  name: '',
  phone: '',
  region: '',
  budget: '',
  source: '',
  address: '',
  openTarget: '',
  stage: 'INQUIRY',
  disclosedAt: '',
  disclosedHow: '',
  advised: false,
  nearbyDoc: false,
  contractedAt: '',
  checklist: {},
};
const toForm = (l: Full, meta: Meta): F => ({
  name: l.name ?? '',
  phone: l.phone ?? '',
  region: l.region ?? '',
  budget: l.budget ?? '',
  source: l.source ?? '',
  address: l.address ?? '',
  openTarget: l.openTarget ?? '',
  stage: l.stage,
  disclosedAt: l.disclosedAt ?? '',
  disclosedHow: l.disclosedHow ?? '',
  advised: l.advised,
  nearbyDoc: l.nearbyDoc,
  contractedAt: l.contractedAt ?? '',
  checklist: checkNorm(l.checklist, meta),
});

/* ---------- 2차 팝업 틀 (이 화면 전용: 공용 Modal 은 옛 모양이라) ---------- */
function OpenDialog({
  title,
  note,
  top,
  footer,
  onClose,
  persist,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  top?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  /** 고친 내용이 있으면 바깥을 눌러도 닫지 않는다 (닫기 · Esc 로만) */
  persist?: boolean;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const tid = useId();
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    setMounted(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const back = document.activeElement as HTMLElement | null;
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      back?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (mounted) box.current?.focus();
  }, [mounted]);
  if (!mounted) return null;
  return createPortal(
    <div className="tb tb-open-dlg" onPointerDown={(e) => e.target === e.currentTarget && !persist && onClose()}>
      <div ref={box} className="tb-open-dlg-box" role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <header className="tb-open-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {note ? <p>{note}</p> : null}
          </div>
          <button type="button" className="tb-open-dlg-x" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        {top ? <div className="tb-open-dlg-top">{top}</div> : null}
        <div className="tb-open-dlg-b">{children}</div>
        {footer ? <footer className="tb-open-dlg-f">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}

/** 단계 흐름: 문의 → … → 오픈 · 보류. 누르면 단계가 바뀐다 (옛 '단계' 선택 상자) */
function StageSteps({ meta, value, onChange, off }: { meta: Meta; value: LeadStage; onChange: (s: LeadStage) => void; off?: boolean }) {
  const ci = meta.stages.findIndex((s) => s.key === value);
  const hold = value === 'ON_HOLD';
  const flow = meta.stages.filter((s) => s.key !== 'ON_HOLD');
  const holdS = meta.stages.find((s) => s.key === 'ON_HOLD');
  return (
    <div className="tb-open-steps" role="radiogroup" aria-label="단계">
      <ol>
        {flow.map((s, i) => (
          <li key={s.key}>
            <button
              type="button"
              role="radio"
              aria-checked={s.key === value}
              disabled={off}
              className={!hold && i < ci ? 'is-past' : s.key === value ? 'is-now' : ''}
              onClick={() => onChange(s.key)}
            >
              <i aria-hidden="true" />
              {s.label}
            </button>
          </li>
        ))}
      </ol>
      {holdS ? (
        <button type="button" role="radio" aria-checked={hold} disabled={off} className={`tb-open-steps-hold ${hold ? 'is-now' : ''}`} onClick={() => onChange('ON_HOLD')}>
          {holdS.label}
        </button>
      ) : null}
    </div>
  );
}

/** 숙려 기간 막대: 준 날부터 하루 한 칸, 오늘까지 채움 */
function WaitBar({ from, days, okFrom, leftN }: { from: string; days: number; okFrom: string; leftN: number }) {
  const passed = Math.max(0, Math.min(days, days - leftN));
  return (
    <div className="tb-open-wbar">
      <div className="tb-open-wbar-c" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}>
        {Array.from({ length: days }, (_, i) => (
          <i key={i} className={i < passed ? 'is-on' : i === passed && leftN > 0 ? 'is-today' : ''} />
        ))}
      </div>
      <p className="tb-open-wbar-k">
        <span>{dLabel(from)} 제공</span>
        <span>
          {dLabel(okFrom)} 계약 가능 · <b className={leftN > 0 ? 'is-warn' : 'is-ok'}>{leftN > 0 ? dTxt(leftN) : '지금 가능'}</b>
        </span>
      </p>
    </div>
  );
}

/** 창업 문의 팝업: 기존 leadEdit · leadSave · leadDel · leadCall · leadArea */
export function LeadN({
  id,
  meta,
  canWrite,
  onClose,
  onSaved,
}: {
  id: string | null;
  meta: Meta;
  canWrite: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const router = useRouter();
  const [lead, setLead] = useState<Full | null>(null);
  const [f, setF] = useState<F>(EMPTY);
  const [base, setBase] = useState<F>(EMPTY);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!id) return;
    api<Full>(`leads/${id}`)
      .then((l) => {
        const v = toForm(l, meta);
        setLead(l);
        setF(v);
        setBase(v);
      })
      .catch((e: Error) => {
        toast(e.message);
        closeRef.current();
      });
  }, [id, meta]);

  const set = <K extends keyof F>(k: K, v: F[K]) => setF((x) => ({ ...x, [k]: v }));
  const ci = meta.stages.findIndex((s) => s.key === f.stage);
  const w = leadWait(f.disclosedAt, f.advised);
  const dirty = !!note.trim() || JSON.stringify(f) !== JSON.stringify(base);
  const loading = !!id && !lead;
  const off = !canWrite;

  const inp = (k: Text, lb: string, ph = '', t?: string, wide?: boolean) => (
    <label className={`tb-open-f ${wide ? 'is-wide' : ''}`}>
      <span>{lb}</span>
      <input className="tb-in" type={t} value={f[k]} placeholder={ph} disabled={off} onChange={(e) => set(k, e.target.value)} />
    </label>
  );

  const save = async () => {
    setBusy(true);
    const t = (s: string) => s.trim();
    const dt = (s: string) => s || null;
    const body = {
      ...(t(f.name) ? { name: t(f.name) } : {}),
      phone: t(f.phone),
      region: t(f.region),
      budget: t(f.budget),
      source: t(f.source),
      address: t(f.address),
      stage: f.stage,
      openTarget: dt(f.openTarget),
      disclosedAt: dt(f.disclosedAt),
      disclosedHow: t(f.disclosedHow),
      advised: f.advised,
      nearbyDoc: f.nearbyDoc,
      contractedAt: dt(f.contractedAt),
      checklist: f.checklist,
      ...(t(note) ? { note: t(note) } : {}),
    };
    try {
      const r = id
        ? await api<{ lead: Full; warnings: string[] }>(`leads/${id}`, { method: 'PATCH', body })
        : await api<{ lead: Full; warnings: string[] }>('leads', { body });
      // 경고가 있으면 저장 안내 대신 경고를 띄운다 (옛 화면과 같음, 저장은 막지 않는다)
      if (r.warnings?.length) r.warnings.forEach((m) => toast(m, 6000));
      else toast('저장했어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  const del = async () => {
    if (!id || !confirm('이 문의를 지울까요?')) return;
    try {
      await api(`leads/${id}`, { method: 'DELETE' });
      toast('지웠어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const call = () => {
    const p = f.phone.replace(/[^0-9+]/g, '');
    if (p) location.href = `tel:${p}`;
    else toast('연락처가 없어요');
  };
  const area = () => {
    const q = f.address || f.region;
    router.push(q ? `/area?q=${encodeURIComponent(q)}` : '/area');
  };

  // 저장 전에 보이는 경고: 서버가 준 경고 + 지금 고른 단계가 숙려 기간보다 이른 계약인지
  const warns: [string, 'warn' | 'risk'][] = [];
  if (w && w.left > 0 && isLate(ci) && ci !== 8)
    warns.push([`숙려 기간이 끝나기 전이에요. ${dLabel(w.ok)}부터 계약 · 가맹금 수령을 할 수 있어요 (저장은 돼요)`, 'risk']);
  for (const m of lead?.warnings ?? []) {
    // 숙려 기간 남은 날은 오른쪽 막대가 보여 주고, 인근 가맹점 문서는 칸을 고르면 바로 사라지게
    if (m.includes('숙려 기간')) continue;
    if (m.includes('인근 가맹점') && f.nearbyDoc) continue;
    warns.push([m, 'warn']);
  }
  const showCheck = isLate(ci) || !id;
  const done = meta.checklist.filter((_, i) => f.checklist[String(i)]).length;
  const acts = lead?.activities ?? [];

  return (
    <OpenDialog
      onClose={onClose}
      persist={dirty}
      title={id ? `창업 문의 · ${lead?.name ?? ''}` : '새 창업 문의'}
      note={
        lead ? (
          <>
            {lead.stageName} · {lead.region || '지역 미입력'} · 문의 {kd(lead.createdAt)} · {lead.source || '경로 미입력'}
          </>
        ) : id ? (
          '불러오는 중'
        ) : (
          '전화 · 홈페이지 · 소개로 들어온 문의를 적어 두면 오픈까지 단계별로 챙겨 드려요'
        )
      }
      top={loading ? null : <StageSteps meta={meta} value={f.stage} onChange={(s) => set('stage', s)} off={off} />}
      footer={
        <>
          {id ? (
            <span className="tb-open-dlg-fl">
              <button type="button" className="tb-btn" onClick={area}>
                <Icon name="area" size={16} />
                상권 매출 보기
              </button>
              {PHASE2 ? (
                <button type="button" className="tb-btn" onClick={() => router.push(`/contract?lead=${encodeURIComponent(id)}`)}>
                  <Icon name="contract" size={16} />
                  가맹계약서 만들기
                </button>
              ) : null}
              <button type="button" className="tb-btn" onClick={call}>
                <Icon name="consult" size={16} />
                연락하기
              </button>
            </span>
          ) : null}
          <span className="tb-open-dlg-fr">
            {id && canWrite ? (
              <button type="button" className="tb-btn tb-open-del" onClick={() => void del()}>
                삭제
              </button>
            ) : null}
            <button type="button" className="tb-btn" onClick={onClose}>
              닫기
            </button>
            {canWrite ? (
              <button type="button" className="tb-btn tb-btn-pri" disabled={busy || loading} onClick={() => void save()}>
                {busy ? '저장하는 중' : '저장'}
              </button>
            ) : null}
          </span>
        </>
      }
    >
      {loading ? (
        <SkWrap label="문의를 불러오는 중">
          <div className="tb-open-dlg-sk">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i}>
                <Sk w={64} h={12} />
                <Sk w="100%" h={36} r={8} style={{ marginTop: 8 }} />
              </div>
            ))}
          </div>
        </SkWrap>
      ) : (
        <>
          {warns.length ? (
            <ul className="tb-open-warns">
              {warns.map(([m, t]) => (
                <li key={m} className={`is-${t}`}>
                  {m}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="tb-open-cols">
            <section className="tb-open-sec">
              <h3 className="tb-h3">기본 정보</h3>
              <div className="tb-open-fg">
                {inp('name', '이름', '예: 김OO')}
                {inp('phone', '연락처', '010-')}
                {inp('region', '희망 지역', '예: 평택 고덕')}
                {inp('budget', '예산', '예: 1억')}
                {inp('source', '문의 경로', '홈페이지 · 전화 · 소개 · 박람회', undefined, true)}
                {inp('address', '후보 점포 주소', '정해졌으면', undefined, true)}
                {inp('openTarget', '오픈 목표일', '', 'date')}
              </div>
            </section>
            <section className="tb-open-sec">
              <h3 className="tb-h3">정보공개서 · 숙려 기간</h3>
              <div className="tb-open-fg">
                {inp('disclosedAt', '정보공개서 제공일', '', 'date')}
                {inp('contractedAt', '계약일', '', 'date')}
                {inp('disclosedHow', '제공 방법', '이메일(수신확인) · 직접 전달 · 등기', undefined, true)}
              </div>
              <label className="tb-open-ck">
                <input type="checkbox" checked={f.advised} disabled={off} onChange={(e) => set('advised', e.target.checked)} />
                가맹희망자가 변호사 · 가맹거래사 자문을 받음 (7일로 줄어요)
              </label>
              <label className="tb-open-ck">
                <input type="checkbox" checked={f.nearbyDoc} disabled={off} onChange={(e) => set('nearbyDoc', e.target.checked)} />
                인근 가맹점 현황 문서도 함께 줌
              </label>
              {w ? (
                <WaitBar from={f.disclosedAt} days={f.advised ? 7 : 14} okFrom={w.ok} leftN={w.left} />
              ) : (
                <p className="tb-open-hint">제공일을 넣으면 계약 · 가맹금 수령 가능일까지 남은 날을 세어 드려요</p>
              )}
            </section>
          </div>
          {showCheck ? (
            <section className="tb-open-sec is-line">
              <h3 className="tb-h3">
                오픈 준비 체크리스트
                <span className="tb-open-cnt">
                  {done}/{meta.checklist.length}
                </span>
              </h3>
              <div className="tb-open-cbar" aria-hidden="true">
                <i style={{ width: `${(done / Math.max(1, meta.checklist.length)) * 100}%` }} />
              </div>
              <div className="tb-open-cl">
                {meta.checklist.map((c, i) => (
                  <label key={c} className="tb-open-ck">
                    <input
                      type="checkbox"
                      checked={!!f.checklist[String(i)]}
                      disabled={off}
                      onChange={(e) => set('checklist', { ...f.checklist, [String(i)]: e.target.checked })}
                    />
                    {c}
                  </label>
                ))}
              </div>
            </section>
          ) : null}
          <section className="tb-open-sec is-line">
            <h3 className="tb-h3">메모 · 상담 기록</h3>
            <textarea
              className="tb-in tb-open-ta"
              rows={2}
              value={note}
              disabled={off}
              onChange={(e) => setNote(e.target.value)}
              placeholder="오늘 상담 내용을 적고 저장하면 아래 기록에 쌓여요"
            />
            {acts.length ? (
              <ol className="tb-open-log">
                {acts.slice(0, 6).map((g) => (
                  <li key={g.id} className={g.kind === 'stage' ? 'is-stage' : ''}>
                    <i aria-hidden="true" />
                    <span className="at">{dtLabel(g.at)}</span>
                    <span className="b">{g.body}</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        </>
      )}
    </OpenDialog>
  );
}
