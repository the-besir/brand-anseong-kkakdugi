'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { TbSelect, toast, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { perim, polyArea, type Area, type AreaShape, type AreaStatus, type AreaStore } from '../area-geo';
import { CUSTOM_COLS, STAGES, STAGE_CLS, STAGE_KO, customColor, fewNames, km2, mFmt, overlapWith, pyeong, short, stageColor, storesInside } from './lib-n';
import { DlgN, PanelHead } from './ui-n';

/* =====================================================================
 * 상권 저장 · 고치기 2차 (옛 AreaEdit 와 같은 API · 같은 규칙)
 *  - 지도 탭: 옆 패널 안에서 (그린 모양을 보면서 이름을 붙인다)
 *  - 관리 탭: 가운데 창(DlgN) 안에서
 *  - 영업지역 매장을 고르면 단계는 영업지역, 단계를 바꾸면 매장 연결을 푼다 (옛 화면과 같다)
 *  - 지도 색: 비워 두면 단계 색을 따른다 (null 로 저장)
 * ===================================================================== */

/** 상권 저장 · 고치기 폼. 패널 · 창 어디에 넣어도 [본문 | 아래 버튼 줄] 두 덩어리로 그려진다 */
export function AreaFormN({
  shape,
  area,
  areas,
  stores,
  nextNo,
  defOwner = '',
  onClose,
  onSaved,
  head,
}: {
  shape: AreaShape;
  area?: Area;
  areas: Area[];
  stores: AreaStore[];
  nextNo?: number;
  /** 매장 영업지역으로 그리기 시작했으면 그 매장 */
  defOwner?: string;
  onClose: () => void;
  onSaved: (a: Area) => void;
  /** 폼 위 제목 줄 (패널에서는 닫기 버튼이 있는 줄) */
  head?: ReactNode;
}) {
  const ownerStore = stores.find((s) => s.id === defOwner);
  const [name, setName] = useState(area?.name ?? (ownerStore ? `${short(ownerStore)} 영업지역` : `새 상권 ${nextNo ?? 1}`));
  const [stage, setStage] = useState<AreaStatus>(area ? area.status : defOwner ? 'TERRITORY' : 'CANDIDATE');
  const [owner, setOwner] = useState(area?.storeId ?? defOwner);
  const [col, setCol] = useState<string | null>(area ? customColor(area) : null);
  const [tags, setTags] = useState(area?.tags.join(', ') ?? '');
  const [memo, setMemo] = useState(area?.memo ?? '');
  const [busy, setBusy] = useState(false);

  const m2 = polyArea(shape.pts);
  const over = useMemo(() => overlapWith(shape.pts, areas, area?.id), [shape.pts, areas, area?.id]);
  const inside = useMemo(() => storesInside(shape.pts, stores), [shape.pts, stores]);
  const cols = col && !CUSTOM_COLS.includes(col) ? [col, ...CUSTOM_COLS] : CUSTOM_COLS;
  const opts: TbOption[] = [
    { value: '', label: '없음' },
    ...stores.filter((s) => s.status !== 'CLOSED').map((s) => ({ value: s.id, label: short(s), hint: s.type === 'DIRECT' ? '직영' : s.status === 'PREPARING' ? '오픈 준비' : undefined })),
  ];

  const save = async () => {
    if (!name.trim()) return toast('상권 이름을 넣어 주세요');
    setBusy(true);
    try {
      const body = {
        name: name.trim(),
        status: owner ? 'TERRITORY' : stage,
        storeId: owner || null,
        color: col,
        tags: tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        memo,
        ...(area ? {} : { shape }),
      };
      const a = await api<Area>(area ? `areas/${area.id}` : 'areas', { method: area ? 'PATCH' : 'POST', body });
      toast(area ? '상권을 고쳤어요' : '상권을 저장했어요');
      onSaved(a);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="tb-area-body">
        {head}
        <dl className="tb-kv tb-area-kv tb-area-fkv">
          <div>
            <dt>넓이</dt>
            <dd>
              <span>{pyeong(m2)}</span>
              {km2(m2)}
            </dd>
          </div>
          <div>
            <dt>둘레</dt>
            <dd>{mFmt(perim(shape.pts))}</dd>
          </div>
          <div>
            <dt>안에 있는 매장</dt>
            <dd title={inside.length > 3 ? inside.map(short).join(' · ') : undefined}>{inside.length ? fewNames(inside.map(short)) : '없음'}</dd>
          </div>
          <div>
            <dt>겹치는 상권</dt>
            <dd>
              {over.length ? (
                <span className={`tb-lv ${over.some((a) => a.status === 'TERRITORY') ? 'is-risk' : 'is-warn'}`} title={over.map((a) => a.name).join(', ')}>{fewNames(over.map((a) => a.name), 2, ', ')}</span>
              ) : (
                '없음'
              )}
            </dd>
          </div>
        </dl>
        <div className="tb-area-form">
          <label className="tb-area-f">
            <span>상권 이름</span>
            <input className="tb-in tb-area-in" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && void save()} />
          </label>
          <div className="tb-area-f" role="group" aria-label="단계">
            <span>단계</span>
            <div className="tb-chips tb-area-stgpick">
              {STAGES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="tb-chip"
                  aria-pressed={stage === s}
                  onClick={() => {
                    setStage(s);
                    if (s !== 'TERRITORY') setOwner('');
                  }}
                >
                  <i className={`tb-area-sw ${STAGE_CLS[s]}`} />
                  {STAGE_KO[s]}
                </button>
              ))}
            </div>
          </div>
          <div className="tb-area-f">
            <span>영업지역으로 지정할 매장</span>
            <TbSelect
              label="매장"
              value={owner}
              options={opts}
              searchable
              onChange={(v) => {
                setOwner(v);
                if (v) setStage('TERRITORY');
              }}
            />
            <em>매장을 고르면 단계가 영업지역이 돼요</em>
          </div>
          <div className="tb-area-f" role="group" aria-label="지도 색">
            <span>지도 색</span>
            <div className="tb-area-sws">
              <button type="button" className="is-auto" aria-pressed={!col} onClick={() => setCol(null)}>
                <i style={{ background: stageColor(owner ? 'TERRITORY' : stage) }} />
                단계 색
              </button>
              {cols.map((c) => (
                <button key={c} type="button" aria-pressed={col === c} aria-label={`색 ${c}`} onClick={() => setCol(c)}>
                  <i style={{ background: c }} />
                </button>
              ))}
            </div>
          </div>
          <label className="tb-area-f">
            <span>태그</span>
            <input className="tb-in tb-area-in" value={tags} placeholder="쉼표로 나눠요 · 예: 대학가, 신도시" onChange={(e) => setTags(e.target.value)} />
          </label>
          <label className="tb-area-f">
            <span>메모</span>
            <textarea className="tb-in tb-area-in tb-area-ta" rows={4} placeholder="유동인구, 경쟁점, 임대료, 상권 특징" value={memo} onChange={(e) => setMemo(e.target.value)} />
          </label>
        </div>
      </div>
      <div className="tb-area-act">
        <button type="button" className="tb-btn" onClick={onClose}>
          취소
        </button>
        <span className="tb-grow" />
        <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void save()}>
          {area ? '고치기' : '상권 저장'}
        </button>
      </div>
    </>
  );
}

/** 관리 탭에서 고치기: 가운데 창 */
export function AreaEditDlg({ area, areas, stores, onClose, onSaved }: { area: Area; areas: Area[]; stores: AreaStore[]; onClose: () => void; onSaved: (a: Area) => void }) {
  return (
    <DlgN label="상권 고치기" onClose={onClose}>
      <AreaFormN
        shape={area.shape}
        area={area}
        areas={areas}
        stores={stores}
        onClose={onClose}
        onSaved={onSaved}
        head={<PanelHead k="상권 고치기" title={area.name} sub={area.address ?? undefined} onClose={onClose} />}
      />
    </DlgN>
  );
}
