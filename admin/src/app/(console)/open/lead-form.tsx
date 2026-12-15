'use client';

import { PHASE2 } from '@/lib/phase';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Modal, Select, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { dLabel, dtLabel, isLate, leadWait, type Full, type LeadStage, type Meta } from './lead';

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
const toForm = (l: Full): F => ({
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
  checklist: l.checklist ?? {},
});

/** 창업 문의 팝업: 기존 leadEdit · leadSave · leadDel · leadCall · leadArea */
export function LeadForm({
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
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!id) return;
    api<Full>(`leads/${id}`)
      .then((l) => {
        setLead(l);
        setF(toForm(l));
      })
      .catch((e: Error) => {
        toast(e.message);
        closeRef.current();
      });
  }, [id]);

  if (id && !lead) return null;
  const set = <K extends keyof F>(k: K, v: F[K]) => setF((x) => ({ ...x, [k]: v }));
  const ci = meta.stages.findIndex((s) => s.key === f.stage);
  const w = leadWait(f.disclosedAt, f.advised);

  const inp = (k: Text, lb: string, ph = '', t?: string) => (
    <div>
      <label>{lb}</label>
      <input type={t} value={f[k]} placeholder={ph} onChange={(e) => set(k, e.target.value)} />
    </div>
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
      // 경고가 있으면 저장 안내 대신 경고를 띄운다 (기존과 같음, 저장은 막지 않는다)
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

  return (
    <Modal
      wide
      onClose={onClose}
      title={id ? `창업 문의 · ${lead?.name ?? ''}` : '새 창업 문의'}
      footer={
        <>
          {canWrite && (
            <button className="btn pri" disabled={busy} onClick={() => void save()}>
              저장
            </button>
          )}
          {id && (
            <>
              <button className="btn" onClick={area}>
                상권 매출 보기
              </button>
              {PHASE2 && (
                <button className="btn" onClick={() => router.push(`/contract?lead=${encodeURIComponent(id)}`)}>
                  가맹계약서 만들기
                </button>
              )}
              <button className="btn" onClick={call}>
                연락하기
              </button>
              <span className="grow" />
              {canWrite && (
                <button className="btn ghost red" onClick={() => void del()}>
                  삭제
                </button>
              )}
            </>
          )}
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
        </>
      }
    >
      <div className="fg">
        {inp('name', '이름', '예: 김OO')}
        {inp('phone', '연락처', '010-')}
        {inp('region', '희망 지역', '예: 평택 고덕')}
        {inp('budget', '예산', '예: 1억')}
        {inp('source', '문의 경로', '홈페이지 · 전화 · 소개 · 박람회')}
        {inp('address', '후보 점포 주소', '정해졌으면')}
        {inp('openTarget', '오픈 목표일', '', 'date')}
        <div>
          <label>단계</label>
          <Select<LeadStage> value={f.stage} options={meta.stages.map((s) => ({ value: s.key, label: s.label }))} onChange={(v) => set('stage', v)} />
        </div>
      </div>
      <div className="card" style={{ marginTop: 10, background: 'var(--bgs)' }}>
        <b className="sm">정보공개서 · 숙려 기간</b>
        <div className="fg" style={{ marginTop: 6 }}>
          {inp('disclosedAt', '정보공개서 제공일', '', 'date')}
          {inp('disclosedHow', '제공 방법', '이메일(수신확인) · 직접 전달 · 등기')}
        </div>
        <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={f.advised} onChange={(e) => set('advised', e.target.checked)} /> 가맹희망자가 변호사 ·
          가맹거래사 자문을 받음 (7일로 단축)
        </label>
        <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={f.nearbyDoc} onChange={(e) => set('nearbyDoc', e.target.checked)} /> 인근 가맹점 현황
          문서도 함께 제공함
        </label>
        {w && (
          <div className={`sm ${w.left > 0 ? 'yel' : 'grn'}`} style={{ marginTop: 6 }}>
            계약 · 가맹금 수령 가능일: <b>{dLabel(w.ok)}</b> {w.left > 0 ? `(D-${w.left})` : '(가능)'}
          </div>
        )}
        {inp('contractedAt', '계약일', '', 'date')}
      </div>
      {(isLate(ci) || !id) && (
        <div className="card" style={{ marginTop: 10, background: 'var(--bgs)' }}>
          <b className="sm">오픈 준비 체크리스트</b>
          <div style={{ marginTop: 6 }}>
            {meta.checklist.map((c, i) => (
              <label key={c} className="sm" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '3px 0' }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={!!f.checklist[String(i)]}
                  onChange={(e) => set('checklist', { ...f.checklist, [String(i)]: e.target.checked })}
                />
                {c}
              </label>
            ))}
          </div>
        </div>
      )}
      <div style={{ marginTop: 10 }}>
        <label>메모 · 상담 기록</label>
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="오늘 상담 내용을 적고 저장하면 기록에 쌓여요" />
        {(lead?.activities ?? []).slice(0, 6).map((g) => (
          <div key={g.id} className="xs" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
            <span className="mut">{dtLabel(g.at)}</span> {g.body}
          </div>
        ))}
      </div>
    </Modal>
  );
}
