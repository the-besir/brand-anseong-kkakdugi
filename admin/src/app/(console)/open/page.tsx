'use client';

import { useState } from 'react';
import { Kpi } from '@the-besir/ui';
import { LEAD_ST, OPEN_CHK, dLabel, kd, kstToday, leadNext, leadWait, type Lead } from './lead';
import { LeadForm } from './lead-form';

/** 가맹 개설: 기존 본사앱 viewOpen (창업 문의 단계 카드 · 숙려 기간 · 오픈 준비)
 *  창업 문의 API 가 아직 없어 목록은 비어 있고, 저장은 '준비 중' 안내만 한다. */
export default function OpenPage() {
  // 창업 문의: 서버 API 가 생기면 여기에 불러온다
  const [leads] = useState<Lead[]>([]);
  const [f, setF] = useState<string>('act');
  const [edit, setEdit] = useState<Lead | 'new' | null>(null);

  const ym = kstToday().slice(0, 7);
  const act = leads.filter((l) => !['오픈', '보류'].includes(l.stage));
  const wait = leads.filter((l) => l.stage === '정보공개서 제공');
  const opening = leads.filter((l) => ['계약', '공사 · 준비', '교육'].includes(l.stage));
  const L0 = leads
    .filter((l) => (f === 'all' ? true : f === 'act' ? !['오픈', '보류'].includes(l.stage) : l.stage === f))
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  const cnt = (k: string) => leads.filter((l) => l.stage === k).length;
  const segs: [string, string][] = [['act', '진행 중'], ...LEAD_ST.map((s): [string, string] => [s, `${s} ${cnt(s)}`]), ['all', '전체']];

  return (
    <>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Kpi label="진행 중인 문의" value={`${act.length}건`} sub="오픈 · 보류 제외" />
        <Kpi label="이번 달 새 문의" value={`${leads.filter((l) => (l.createdAt ?? '').slice(0, 7) === ym).length}건`} />
        <Kpi label="계약 대기" value={`${wait.length}건`} sub="정보공개서 제공 후 숙려 기간" />
        <Kpi label="오픈 준비" value={`${opening.length}곳`} sub="계약 ~ 교육" />
      </div>
      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        <div className="seg" style={{ overflowX: 'auto', maxWidth: '100%', flexWrap: 'nowrap' }}>
          {segs.map(([k, l]) => (
            <button key={k} style={{ whiteSpace: 'nowrap', flex: '0 0 auto' }} className={f === k ? 'on' : ''} onClick={() => setF(k)}>
              {l}
            </button>
          ))}
        </div>
        <span className="grow" />
        <button className="btn pri" onClick={() => setEdit('new')}>
          + 창업 문의 등록
        </button>
      </div>

      {L0.length ? (
        L0.map((l) => {
          const w = l.stage === '정보공개서 제공' ? leadWait(l) : null;
          const ci = LEAD_ST.indexOf(l.stage);
          const chk = Object.values(l.check ?? {}).filter(Boolean).length;
          return (
            <div key={l.id} className="card" style={{ marginBottom: 10, cursor: 'pointer' }} onClick={() => setEdit(l)}>
              <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
                <b style={{ fontSize: 16 }}>{l.name || '이름 없음'}</b>
                <span className={`tag ${l.stage === '보류' ? '' : ci >= 4 ? 'grn' : 'blu'}`}>{l.stage}</span>
                {w && <span className={`tag ${w.left > 0 ? 'yel' : 'grn'}`}>{w.left > 0 ? `계약 가능까지 D-${w.left}` : '계약 가능'}</span>}
                <span className="grow" />
                <span className="xs mut">
                  {l.region ?? ''}
                  {l.budget ? ` · 예산 ${l.budget}` : ''}
                </span>
              </div>
              <div className="sm" style={{ marginTop: 6 }}>
                다음 할 일: <b>{leadNext(l)}</b>
              </div>
              <div className="row wrap xs mut" style={{ gap: 12, marginTop: 6 }}>
                <span>{l.source || '경로 미입력'}</span>
                <span>문의 {l.createdAt ? kd(l.createdAt) : ''}</span>
                {ci >= 4 && (
                  <span>
                    오픈 준비 {chk}/{OPEN_CHK.length}
                  </span>
                )}
                {l.openTarget && <span>오픈 목표 {dLabel(l.openTarget)}</span>}
              </div>
              <div style={{ display: 'flex', gap: 3, marginTop: 8 }}>
                {LEAD_ST.slice(0, 8).map((s, i) => (
                  <i
                    key={s}
                    style={{ flex: 1, height: 4, borderRadius: 2, background: l.stage !== '보류' && i <= ci ? '#e5432f' : 'var(--line)' }}
                  />
                ))}
              </div>
            </div>
          );
        })
      ) : (
        <div className="empty">
          {leads.length
            ? '이 단계에 해당하는 문의가 없어요'
            : '아직 등록한 창업 문의가 없어요. 전화 · 홈페이지 · 소개로 들어온 문의를 등록하면 오픈까지 단계별로 챙겨 드려요.'}
        </div>
      )}
      <div className="note" style={{ marginTop: 12 }}>
        정보공개서는 가맹금을 받거나 계약하기 <b>14일 전</b>까지 줘야 해요 (가맹희망자가 변호사 · 가맹거래사 자문을 받으면 7일). 인근 가맹점 현황
        문서도 함께 줘야 해요. 앱이 제공일부터 날짜를 세서 그 전에 계약 단계로 옮기면 경고해요. 정확한 적용은 가맹거래사에게 한 번 확인해 주세요.
      </div>

      {edit && <LeadForm lead={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}
