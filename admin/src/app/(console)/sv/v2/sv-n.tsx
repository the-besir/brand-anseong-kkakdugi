'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Sk, SkWrap, TbPanel, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { SV_FALLBACK, kstToday, type Inspection, type Overview, type SvAction, type TplGroup } from '../sv-items';
import { DUE_DAYS, LOW, svModel, type StoreRow } from './model';
import { SvK, SvTop } from './top-n';
import { SvReq } from './req-n';
import { SvStores } from './stores-n';
import { SvFormN } from './form-n';
import { SvViewN } from './view-n';
import { canSeeMenu } from '@/lib/menus';
import { useSalesData } from '../../sales/sales-data';
import { healthOf } from '../../sales/health';
import './sv-n.css';

/* =====================================================================
 * 매장 점검 2차 ('n'): "점수가 낮거나 개선 요청이 남은 매장"을 먼저 보여 준다.
 *   ① 윗부분 왼쪽: 챙길 매장 수(큰 숫자) · 이유별 막대 · 옛 숫자 칸 넷(남은 요청 · 이번 달 점검 · 평균 점수 · 45일 넘은 매장)
 *      윗부분 오른쪽: 선택지 sv_top (A 매장 판 · B 점수 · 방문 지도 · C 영역별 약한 곳)
 *   ② 개선 요청: 선택지 sv_req (A 매장별 묶음 · B 기한별 줄), 체크하면 완료
 *   ③ 매장별 점검: 챙길 이유 순 한 줄씩 (점수 흐름 · 영역 넷 · 방문 · 요청 · 지난 점검 · 점검하기)
 *   팝업: 점검표(form-n) · 점검 보기(view-n). 처리 함수 · API 는 옛 화면(page.tsx SvLegacy)과 같다.
 *   탭이 없는 화면이라 ?tab= 은 쓰지 않는다.
 * ===================================================================== */

type FormState = { storeId?: string; rec?: Inspection };

export function SvN() {
  const { me } = useMe();
  const canWrite = me?.access.sv === 'WRITE';
  const [ov, setOv] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  const [tpl, setTpl] = useState<TplGroup[]>(SV_FALLBACK);
  const [form, setForm] = useState<FormState | null>(null);
  const [view, setView] = useState<string | null>(null);
  // 방금 완료로 바꾼 요청: 다시 불러온 목록에 아직 남아 있어도 화면에서는 뺀다
  const [done, setDone] = useState<Set<string>>(new Set());
  const today = kstToday();
  // 매장 진단 점수 (매출을 볼 수 있는 사람만 받는다)
  const [dx, setDx] = useState<Record<string, number>>({});
  const canSales = canSeeMenu(me?.access, 'sales');

  const reload = useCallback(() => {
    setErr('');
    api<Overview>('inspections/overview')
      .then(setOv)
      .catch((e: Error) => {
        toast(e.message);
        setErr(e.message || '매장 점검을 불러오지 못했어요');
      });
  }, []);
  useEffect(() => {
    reload();
    api<TplGroup[]>('inspections/template')
      .then((t) => t?.length && setTpl(t))
      .catch(() => undefined);
  }, [reload]);

  const finish = useCallback(
    (a: SvAction) =>
      api(`inspections/actions/${a.id}`, { method: 'PATCH', body: { done: true } })
        .then(() => {
          setDone((s) => new Set(s).add(a.id));
          toast('완료로 바꿨어요');
          reload();
        })
        .catch((e: Error) => toast(e.message)),
    [reload],
  );

  // 제목 줄 오른쪽: 점검하기 (매장을 팝업에서 고른다)
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  const m = useMemo(() => (ov ? svModel(ov, today, done) : null), [ov, today, done]);
  const openForm = (r: StoreRow) => setForm({ storeId: r.storeId });

  let body;
  if (!ov && err) body = <LoadFail msg={err} onRetry={reload} />;
  else if (!m || !ov) body = <SvSk />;
  else if (!m.rows.length)
    body = (
      <TbPanel title="매장 점검">
        <p className="tb-empty">점검할 매장이 없어요. 매장 메뉴에서 매장을 먼저 등록해 주세요.</p>
      </TbPanel>
    );
  else
    body = (
      <div className="tb-stack tb-sv-x">
        <TbPanel className="tb-hero tb-sv-hero">
          <SvK m={m} />
          <SvTop m={m} tpl={tpl} onView={setView} onForm={openForm} />
        </TbPanel>
        <SvReq m={m} tpl={tpl} today={today} canWrite={canWrite} onDone={finish} onView={setView} />
        <SvStores m={m} dx={dx} canWrite={canWrite} onView={setView} onForm={openForm} />
        <p className="tb-foot">
          {`점검표는 맛 · 품질, 서비스, 청결 · 위생, 브랜드 · 운영 ${tpl.reduce((n, g) => n + g.items.length, 0)}개 항목을 좋음 2 · 보통 1 · 미흡 0으로 매겨 100점으로 바꿔요. 85점 이상 양호, ${LOW}~84점 보통, ${LOW}점 아래는 낮음이에요. 미흡 항목은 사진과 함께 7일 기한의 개선 요청이 되고, 점검 보기에서 점주 소통으로 바로 보낼 수 있어요. ${DUE_DAYS}일 넘게 점검이 없으면 방문할 때가 된 매장이에요. 매출 › 매장 진단에서 위험 · 주의로 나온 매장도 함께 챙겨 주세요.`}
        </p>
      </div>
    );

  return (
    <>
      {canSales && <HealthScores onData={setDx} />}
      {acts && canWrite && ov?.stores.length
        ? createPortal(
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => setForm({})}>
              <Icon name="sv" size={16} />
              점검하기
            </button>,
            acts,
          )
        : null}
      {body}
      {form && ov ? (
        <SvFormN
          tpl={tpl}
          stores={ov.stores}
          storeId={form.storeId}
          rec={form.rec}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            reload();
          }}
        />
      ) : null}
      {view && ov ? (
        <SvViewN
          id={view}
          tpl={tpl}
          stores={ov.stores}
          today={today}
          canWrite={canWrite}
          done={done}
          onDone={finish}
          onOpen={setView}
          onClose={() => setView(null)}
          onEdit={(r) => {
            setView(null);
            setForm({ storeId: r.storeId, rec: r });
          }}
          onChanged={reload}
        />
      ) : null}
    </>
  );
}

/** 불러오는 중: 2차 모양 그대로의 회색 뼈대 */
function SvSk() {
  return (
    <SkWrap label="매장 점검을 불러오는 중">
      <div className="tb-stack tb-sv-x">
        <TbPanel className="tb-hero tb-sv-hero">
          <div className="tb-hero-k">
            <Sk w={72} h={14} />
            <Sk w={120} h={48} style={{ marginTop: 12 }} />
            <Sk w={220} h={12} style={{ marginTop: 16 }} />
            <Sk w="100%" h={8} style={{ marginTop: 20 }} />
            <div className="tb-sv-sk-kv">
              {[0, 1, 2, 3].map((i) => (
                <div key={i}>
                  <Sk w={[96, 72, 88, 136][i]} h={12} />
                  <Sk w={40} h={12} />
                </div>
              ))}
            </div>
          </div>
          <div className="tb-hero-c">
            <Sk w={80} h={18} />
            <div className="tb-sv-board tb-sv-sk-board">
              {Array.from({ length: 15 }, (_, i) => (
                <Sk key={i} w="100%" h={80} r={8} />
              ))}
            </div>
          </div>
        </TbPanel>
        <TbPanel>
          <Sk w={96} h={18} />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="tb-sv-sk-li">
              <Sk w={16} h={16} r={4} />
              <Sk w={[260, 200, 300, 220, 240][i]} h={14} />
              <Sk w={96} h={12} />
            </div>
          ))}
        </TbPanel>
      </div>
    </SkWrap>
  );
}

function LoadFail({ msg, onRetry }: { msg: string; onRetry: () => void }) {
  return (
    <TbPanel title="매장 점검을 불러오지 못했어요">
      <p className="tb-sv-fail">
        {msg || '잠시 뒤 다시 해 주세요.'}
        <button type="button" className="tb-btn" onClick={onRetry}>
          <Icon name="refresh" size={16} />
          다시 불러오기
        </button>
      </p>
    </TbPanel>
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
