'use client';

import { useCallback, useEffect, useState } from 'react';
import { Kpi, SkKpis, SkList, SkWrap, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { SvForm } from './sv-form';
import { SvView } from './sv-view';
import { canSeeMenu } from '@/lib/menus';
import { useSalesData } from '../sales/sales-data';
import { healthLv, healthOf } from '../sales/health';
import { SV_FALLBACK, dLabel, kstToday, scoreTag, type Inspection, type Overview, type TplGroup } from './sv-items';
import { useSkin } from '@/design/skin';
import { SvN } from './v2/sv-n';

/** 매장 점검: 시안 전환. 2차('n')는 v2/sv-n.tsx, 그 밖에는 옛 화면 그대로 */
export default function SvPage() {
  const skin = useSkin();
  return skin === 'n' ? <SvN /> : <SvLegacy />;
}

/** 매장 점검: 기존 본사앱 viewSv (매장별 QSC 점검 카드 · 개선 요청 · 점검표 팝업 · 점검 기록 보기) */
function SvLegacy() {
  const { me } = useMe();
  const canWrite = me?.access.sv === 'WRITE';
  const [ov, setOv] = useState<Overview | null>(null);
  const [tpl, setTpl] = useState<TplGroup[]>(SV_FALLBACK);
  const [form, setForm] = useState<{ storeId: string; name: string; rec?: Inspection } | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [ready, setReady] = useState(false); // 첫 불러오기가 끝났는지 (실패해도 끝)
  // 매장 진단 점수 (매출을 볼 수 있는 사람만 받는다)
  const [dx, setDx] = useState<Record<string, number>>({});
  const canSales = canSeeMenu(me?.access, 'sales');
  const td = kstToday();

  const reload = useCallback(() => {
    api<Overview>('inspections/overview')
      .then(setOv)
      .catch((e: Error) => toast(e.message))
      .finally(() => setReady(true));
  }, []);
  useEffect(() => {
    reload();
    api<TplGroup[]>('inspections/template')
      .then((t) => t?.length && setTpl(t))
      .catch(() => undefined);
  }, [reload]);

  const k = ov?.kpi;
  const acts = ov?.actions ?? [];
  const stNm = (id: string) => ov?.stores.find((s) => s.storeId === id)?.name ?? '';

  const done = (id: string) =>
    api(`inspections/actions/${id}`, { method: 'PATCH', body: { done: true } })
      .then(() => {
        toast('완료로 바꿨어요');
        reload();
      })
      .catch((e: Error) => toast(e.message));

  // 받기 전: 숫자 칸 + 매장별 점검 카드 모양
  if (!ready)
    return (
      <SkWrap className="sk-page">
        <SkKpis n={4} />
        <SkList rows={5} title={false} />
      </SkWrap>
    );
  return (
    <>
      {canSales && <HealthScores onData={setDx} />}
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Kpi label="이번 달 점검" value={`${k?.thisMonth ?? 0}회`} />
        <Kpi
          label="개선 요청 진행 중"
          value={`${k?.openActions ?? 0}건`}
          sub={k?.overdueActions ? <span className="red">기한 지남 {k.overdueActions}건</span> : undefined}
        />
        <Kpi label="방문할 때 된 매장" value={`${k?.dueStores ?? 0}곳`} sub="45일 넘게 점검 없음" />
        <Kpi label="평균 점검 점수" value={k?.avgScore != null ? `${k.avgScore}점` : '—'} sub="매장별 최근 점검" />
      </div>

      {acts.length > 0 && (
        <div className="card" style={{ marginBottom: 14 }}>
          <h3>
            개선 요청 <span className="r xs mut">완료하면 체크</span>
          </h3>
          {acts.map((a) => (
            <label key={a.id} className="row" style={{ gap: 8, padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
              <input type="checkbox" style={{ width: 'auto' }} disabled={!canWrite} onChange={() => void done(a.id)} />
              <span className="sm grow">
                <b>{a.storeName || stNm(a.storeId)}</b> · {a.text}
              </span>
              <span className={`xs ${a.dueAt && a.dueAt < td ? 'red' : 'mut'}`}>{a.dueAt ? `~${dLabel(a.dueAt)}` : ''}</span>
            </label>
          ))}
        </div>
      )}

      {(ov?.stores ?? []).map((s) => {
        const last = s.last;
        const sc = last?.score ?? null;
        return (
          <div key={s.storeId} className="card" style={{ marginBottom: 10 }}>
            <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
              <b style={{ fontSize: 16 }}>{s.name}</b>
              {sc != null ? <span className={`tag ${scoreTag(sc)}`}>점검 {sc}점</span> : <span className="tag">점검 기록 없음</span>}
              {dx[s.storeId] != null && (
                <a href="/sales?tab=health" className={`tag ${healthLv(dx[s.storeId])[1]}`} title="매출 › 매장 진단 (최근 3개월 매출 · 발주 기준)">
                  매장 진단 {dx[s.storeId]}점
                </a>
              )}
              <span className="grow" />
              {canWrite && (
                <button className="btn sm pri" onClick={() => setForm({ storeId: s.storeId, name: s.name })}>
                  점검하기
                </button>
              )}
            </div>
            <div className="row wrap xs mut" style={{ gap: 12, marginTop: 6 }}>
              <span>마지막 방문 {last ? `${dLabel(last.visitedAt)} (${last.daysAgo}일 전)` : '—'}</span>
              {s.openActions > 0 && <span className="red">개선 요청 {s.openActions}건 진행 중</span>}
              {last && (
                <span>
                  Q {last.cat.Q ?? '—'} · S {last.cat.S ?? '—'} · C {last.cat.C ?? '—'} · B {last.cat.B ?? '—'}
                </span>
              )}
            </div>
            {s.trend.length > 1 && (
              <div className="xs mut" style={{ marginTop: 4 }}>
                점수 흐름: {s.trend.map((x) => x ?? '—').join(' → ')}
              </div>
            )}
            {s.recent.length > 0 && (
              <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                {s.recent.map((r) => (
                  <button key={r.id} className="btn sm ghost" onClick={() => setView(r.id)}>
                    {dLabel(r.visitedAt)} 보기
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <div className="note">
        점검표는 맛 · 품질(Q), 서비스(S), 청결 · 위생(C), 브랜드 · 운영(B) {tpl.reduce((n, g) => n + g.items.length, 0)}개 항목을 좋음 2 · 보통 1 · 미흡 0으로
        매겨요. 미흡 항목은 사진과 함께 개선 요청이 되고, 점주 소통으로 바로 보낼 수 있어요. 매장 진단에서 위험 · 주의로 나온 매장부터 방문하세요.
      </div>

      {form && (
        <SvForm
          tpl={tpl}
          storeId={form.storeId}
          storeName={form.name}
          rec={form.rec}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            reload();
          }}
        />
      )}
      {view && (
        <SvView
          id={view}
          tpl={tpl}
          storeName={(id) => stNm(id)}
          canWrite={canWrite}
          onClose={() => setView(null)}
          onEdit={(r) => {
            setView(null);
            setForm({ storeId: r.storeId, name: stNm(r.storeId), rec: r });
          }}
          onChanged={reload}
        />
      )}
    </>
  );
}

/** 매장 진단 점수만 받아서 올려 준다 (화면에는 안 보임) */
function HealthScores({ onData }: { onData: (m: Record<string, number>) => void }) {
  const h = healthOf(useSalesData());
  const key = h ? h.R.map((r) => `${r.s.id}:${r.score}`).join(',') : '';
  useEffect(() => {
    if (h) onData(Object.fromEntries(h.R.map((r) => [r.s.id, r.score])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}
