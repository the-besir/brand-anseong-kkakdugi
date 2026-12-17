'use client';

import { useCallback, useEffect, useState } from 'react';
import { Kpi, SkKpis, SkList, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { META_FALLBACK, dLabel, kd, type Brief, type Meta, type Summary } from './lead';
import { LeadForm } from './lead-form';

/** 가맹 개설: 기존 본사앱 viewOpen (창업 문의 단계 카드 · 숙려 기간 · 오픈 준비) */
export default function OpenPage() {
  const { me } = useMe();
  const canWrite = me?.access.open === 'WRITE';
  const [meta, setMeta] = useState<Meta>(META_FALLBACK);
  const [sum, setSum] = useState<Summary | null>(null);
  const [rows, setRows] = useState<Brief[] | null>(null);
  const [f, setF] = useState<string>('act');
  const [edit, setEdit] = useState<string | 'new' | null>(null);
  // 첫 불러오기가 끝났는지 (실패해도 끝): 그 전에는 숫자 칸 · 문의 카드 자리에 뼈대
  const [sumReady, setSumReady] = useState(false);
  const [rowsReady, setRowsReady] = useState(false);

  useEffect(() => {
    api<Meta>('leads/meta')
      .then((m) => m?.stages?.length && setMeta(m))
      .catch(() => undefined);
  }, []);
  const reload = useCallback(() => {
    api<Summary>('leads/summary')
      .then(setSum)
      .catch((e: Error) => toast(e.message))
      .finally(() => setSumReady(true));
    api<Brief[]>(`leads?stage=${encodeURIComponent(f)}`)
      .then(setRows)
      .catch((e: Error) => toast(e.message))
      .finally(() => setRowsReady(true));
  }, [f]);
  useEffect(() => {
    reload();
  }, [reload]);

  const total = sum ? Object.values(sum.byStage).reduce((a, b) => a + (b ?? 0), 0) : 0;
  const segs: [string, string][] = [
    ['act', '진행 중'],
    ...meta.stages.map((s): [string, string] => [s.key, `${s.label} ${sum?.byStage[s.key] ?? 0}`]),
    ['all', '전체'],
  ];

  return (
    <>
      {!sumReady ? (
        <div style={{ marginBottom: 14 }}>
          <SkKpis n={4} />
        </div>
      ) : (
        <div className="grid g4" style={{ marginBottom: 14 }}>
          <Kpi label="진행 중인 문의" value={`${sum?.active ?? 0}건`} sub="오픈 · 보류 제외" />
          <Kpi label="이번 달 새 문의" value={`${sum?.newThisMonth ?? 0}건`} />
          <Kpi label="계약 대기" value={`${sum?.waiting ?? 0}건`} sub="정보공개서 제공 후 숙려 기간" />
          <Kpi label="오픈 준비" value={`${sum?.opening ?? 0}곳`} sub="계약 ~ 교육" />
        </div>
      )}
      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        <div className="seg" style={{ overflowX: 'auto', maxWidth: '100%', flexWrap: 'nowrap' }}>
          {segs.map(([k, l]) => (
            <button key={k} style={{ whiteSpace: 'nowrap', flex: '0 0 auto' }} className={f === k ? 'on' : ''} onClick={() => setF(k)}>
              {l}
            </button>
          ))}
        </div>
        <span className="grow" />
        {canWrite && (
          <button className="btn pri" onClick={() => setEdit('new')}>
            + 창업 문의 등록
          </button>
        )}
      </div>

      {rows?.length ? (
        rows.map((l) => {
          const w = l.coolingOff;
          const ci = l.stageIndex;
          const hold = l.stage === 'ON_HOLD';
          return (
            <div key={l.id} className="card" style={{ marginBottom: 10, cursor: 'pointer' }} onClick={() => setEdit(l.id)}>
              <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
                <b style={{ fontSize: 16 }}>{l.name || '이름 없음'}</b>
                <span className={`tag ${hold ? '' : ci >= 4 ? 'grn' : 'blu'}`}>{l.stageName}</span>
                {w && <span className={`tag ${w.left > 0 ? 'yel' : 'grn'}`}>{w.left > 0 ? `계약 가능까지 D-${w.left}` : '계약 가능'}</span>}
                <span className="grow" />
                <span className="xs mut">
                  {l.region ?? ''}
                  {l.budget ? ` · 예산 ${l.budget}` : ''}
                </span>
              </div>
              <div className="sm" style={{ marginTop: 6 }}>
                다음 할 일: <b>{l.next}</b>
              </div>
              <div className="row wrap xs mut" style={{ gap: 12, marginTop: 6 }}>
                <span>{l.source || '경로 미입력'}</span>
                <span>문의 {kd(l.createdAt)}</span>
                {l.checklistDone != null && (
                  <span>
                    오픈 준비 {l.checklistDone}/{l.checklistTotal}
                  </span>
                )}
                {l.openTarget && <span>오픈 목표 {dLabel(l.openTarget)}</span>}
              </div>
              <div style={{ display: 'flex', gap: 3, marginTop: 8 }}>
                {meta.stages.slice(0, 8).map((s, i) => (
                  <i key={s.key} style={{ flex: 1, height: 4, borderRadius: 2, background: !hold && i <= ci ? '#e5432f' : 'var(--line)' }} />
                ))}
              </div>
            </div>
          );
        })
      ) : !rowsReady ? (
        <SkList rows={4} title={false} />
      ) : rows ? (
        <div className="empty">
          {total
            ? '이 단계에 해당하는 문의가 없어요'
            : '아직 등록한 창업 문의가 없어요. 전화 · 홈페이지 · 소개로 들어온 문의를 등록하면 오픈까지 단계별로 챙겨 드려요.'}
        </div>
      ) : null}
      <div className="note" style={{ marginTop: 12 }}>
        정보공개서는 가맹금을 받거나 계약하기 <b>14일 전</b>까지 줘야 해요 (가맹희망자가 변호사 · 가맹거래사 자문을 받으면 7일). 인근 가맹점 현황
        문서도 함께 줘야 해요. 앱이 제공일부터 날짜를 세서 그 전에 계약 단계로 옮기면 경고해요. 정확한 적용은 가맹거래사에게 한 번 확인해 주세요.
      </div>

      {edit && (
        <LeadForm
          id={edit === 'new' ? null : edit}
          meta={meta}
          canWrite={canWrite}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            reload();
          }}
        />
      )}
    </>
  );
}
