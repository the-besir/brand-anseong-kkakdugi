'use client';

import { useState } from 'react';
import { Modal, Select, toast } from '@the-besir/ui';
import { useRouter } from 'next/navigation';
import { LEAD_ST, OPEN_CHK, dLabel, dtLabel, leadWait, type Lead, type LeadStage } from './lead';

type Text = 'name' | 'phone' | 'region' | 'budget' | 'source' | 'addr' | 'openTarget' | 'discAt' | 'discWay' | 'contractAt';

/** 창업 문의 팝업: 기존 leadEdit (기본 정보 · 정보공개서 숙려 기간 · 오픈 준비 체크리스트 · 상담 기록) */
export function LeadForm({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const router = useRouter();
  const id = lead?.id ?? '';
  const [l, setL] = useState<Lead>(lead ?? { id: '', stage: '문의', check: {}, log: [] });
  const [note, setNote] = useState('');
  const set = <K extends keyof Lead>(k: K, v: Lead[K]) => setL((x) => ({ ...x, [k]: v }));
  const w = leadWait(l);
  const ci = LEAD_ST.indexOf(l.stage);

  const inp = (k: Text, lb: string, ph = '', t?: string) => (
    <div>
      <label>{lb}</label>
      <input type={t} value={l[k] ?? ''} placeholder={ph} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  // 저장: 숙려 기간 경고는 기존과 같이 먼저 보여 주고, 실제 저장은 API 가 생기면
  const save = () => {
    const late = LEAD_ST.indexOf(l.stage) >= 4 && l.stage !== '보류';
    if (late && !l.discAt) toast('주의: 정보공개서 제공일이 없어요. 계약 전에 꼭 제공하고 날짜를 넣어 주세요', 5000);
    else if (late && w && l.contractAt && l.contractAt < w.ok)
      toast(`경고: 계약일이 숙려 기간(${dLabel(w.ok)}) 전이에요. 가맹사업법 위반 소지가 있어요`, 6000);
    else if (late && w && !l.contractAt && w.left > 0) toast(`주의: 아직 숙려 기간이에요. ${dLabel(w.ok)}부터 계약 · 가맹금 수령이 가능해요`, 5000);
    else toast('준비 중이에요');
  };

  return (
    <Modal
      wide
      onClose={onClose}
      title={id ? `창업 문의 · ${l.name ?? ''}` : '새 창업 문의'}
      footer={
        <>
          <button className="btn pri" onClick={save}>
            저장
          </button>
          {id && (
            <>
              <button className="btn" onClick={() => router.push('/area')}>
                상권 매출 보기
              </button>
              <button className="btn" onClick={() => router.push('/contract')}>
                가맹계약서 만들기
              </button>
              <button
                className="btn"
                onClick={() => (l.phone ? (location.href = `tel:${l.phone.replace(/[^0-9+]/g, '')}`) : toast('연락처가 없어요'))}
              >
                연락하기
              </button>
              <span className="grow" />
              <button className="btn ghost red" onClick={() => toast('준비 중이에요')}>
                삭제
              </button>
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
        {inp('addr', '후보 점포 주소', '정해졌으면')}
        {inp('openTarget', '오픈 목표일', '', 'date')}
        <div>
          <label>단계</label>
          <Select<LeadStage> value={l.stage} options={LEAD_ST.map((s) => ({ value: s, label: s }))} onChange={(v) => set('stage', v)} />
        </div>
      </div>
      <div className="card" style={{ marginTop: 10, background: 'var(--bgs)' }}>
        <b className="sm">정보공개서 · 숙려 기간</b>
        <div className="fg" style={{ marginTop: 6 }}>
          {inp('discAt', '정보공개서 제공일', '', 'date')}
          {inp('discWay', '제공 방법', '이메일(수신확인) · 직접 전달 · 등기')}
        </div>
        <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={!!l.advised} onChange={(e) => set('advised', e.target.checked)} /> 가맹희망자가 변호사 ·
          가맹거래사 자문을 받음 (7일로 단축)
        </label>
        <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={!!l.nearDoc} onChange={(e) => set('nearDoc', e.target.checked)} /> 인근 가맹점 현황 문서도
          함께 제공함
        </label>
        {w && (
          <div className={`sm ${w.left > 0 ? 'yel' : 'grn'}`} style={{ marginTop: 6 }}>
            계약 · 가맹금 수령 가능일: <b>{dLabel(w.ok)}</b> {w.left > 0 ? `(D-${w.left})` : '(가능)'}
          </div>
        )}
        {inp('contractAt', '계약일', '', 'date')}
      </div>
      {(ci >= 4 || !id) && (
        <div className="card" style={{ marginTop: 10, background: 'var(--bgs)' }}>
          <b className="sm">오픈 준비 체크리스트</b>
          <div style={{ marginTop: 6 }}>
            {OPEN_CHK.map((c, i) => (
              <label key={c} className="sm" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '3px 0' }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={!!l.check[i]}
                  onChange={(e) => set('check', { ...l.check, [i]: e.target.checked })}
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
        {l.log
          .slice(-6)
          .reverse()
          .map((g, i) => (
            <div key={i} className="xs" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
              <span className="mut">{dtLabel(g.at)}</span> {g.text}
            </div>
          ))}
      </div>
    </Modal>
  );
}
