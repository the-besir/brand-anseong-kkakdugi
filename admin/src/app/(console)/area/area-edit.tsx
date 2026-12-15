'use client';

import { useState } from 'react';
import { Modal, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { AREA_COL, AREA_ST, ST_COL, ST_KEY, ST_KO, areaFmt, polyArea, type Area, type AreaShape, type AreaStKo, type AreaStore } from './area-geo';

/** 상권 저장 · 고치기 (기존 본사앱 areaEdit). area 가 없으면 새 상권 */
export function AreaEdit({
  shape,
  area,
  stores,
  nextNo,
  onClose,
  onSaved,
}: {
  shape: AreaShape;
  area?: Area;
  stores: AreaStore[];
  nextNo?: number;
  onClose: () => void;
  onSaved: (a: Area) => void;
}) {
  const [name, setName] = useState(area?.name ?? `새 상권 ${nextNo ?? 1}`);
  const [status, setStatus] = useState<AreaStKo>(area ? ST_KO[area.status] : '후보');
  const [owner, setOwner] = useState(area?.storeId ?? '');
  const [col, setCol] = useState(area?.color ?? AREA_COL[0]);
  const [tags, setTags] = useState(area?.tags.join(', ') ?? '');
  const [memo, setMemo] = useState(area?.memo ?? '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) return toast('상권 이름을 넣어 주세요');
    if (owner && status !== '영업지역' && !confirm('영업지역 매장을 골랐어요. 상태를 영업지역으로 바꿀까요?')) return;
    setBusy(true);
    try {
      const body = {
        name: name.trim(),
        status: owner ? 'TERRITORY' : ST_KEY[status],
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
    <Modal onClose={onClose}>
      <h2>{area ? '상권 고치기' : '상권 저장'}</h2>
      <div className="xs mut" style={{ margin: '-8px 0 14px' }}>
        {areaFmt(polyArea(shape.pts))}
      </div>
      <div className="fg">
        <div>
          <label>상권 이름</label>
          <input id="ae_n" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="fg fg2">
          <div>
            <label>상태</label>
            <select
              id="ae_s"
              value={status}
              onChange={(e) => {
                const v = e.target.value as AreaStKo;
                setStatus(v);
                if (v !== '영업지역') setOwner('');
                // 색을 아직 안 바꿨으면 상태 색을 따라간다
                if (!area?.color) setCol(ST_COL[ST_KEY[v]]);
              }}
            >
              {AREA_ST.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label>영업지역으로 지정할 매장</label>
            <select
              id="ae_o"
              value={owner}
              onChange={(e) => {
                setOwner(e.target.value);
                if (e.target.value) setStatus('영업지역');
              }}
            >
              <option value="">없음</option>
              {stores
                .filter((s) => s.status !== 'CLOSED')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <div>
          <label>색상</label>
          <div className="row" id="ae_c" style={{ gap: 8 }}>
            {AREA_COL.map((c) => (
              <button key={c} type="button" className={`swatch ${c === col ? 'on' : ''}`} style={{ background: c }} onClick={() => setCol(c)} />
            ))}
          </div>
        </div>
        <div>
          <label>
            태그 <span className="xs mut">(쉼표로 구분)</span>
          </label>
          <input id="ae_t" value={tags} placeholder="예: 대학가, 신도시, 경쟁점 많음" onChange={(e) => setTags(e.target.value)} />
        </div>
        <div>
          <label>메모</label>
          <textarea id="ae_m" rows={3} placeholder="유동인구, 경쟁점, 임대료, 상권 특징 등" value={memo} onChange={(e) => setMemo(e.target.value)} />
        </div>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn ghost" onClick={onClose}>
          취소
        </button>
        <span className="grow" />
        <button className="btn pri" disabled={busy} onClick={save}>
          {area ? '고치기' : '상권 저장'}
        </button>
      </div>
    </Modal>
  );
}
