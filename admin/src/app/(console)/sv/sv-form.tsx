'use client';

import { useState } from 'react';
import { Modal, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { imgShrink, kstToday, svScore, type Inspection, type TplGroup } from './sv-items';

const MARKS: [number | null, string][] = [
  [2, '좋음'],
  [1, '보통'],
  [0, '미흡'],
  [null, '해당 없음'],
];

/** 점검표 팝업: 기존 svNew · svRow · svSave. 항목별 좋음/보통/미흡/해당 없음 + 사진 + 미흡 메모.
 *  저장하면 점검을 만들고(고치기면 PATCH) 붙인 사진을 차례로 올린다. 미흡 항목은 서버가 개선 요청(+7일)으로 만든다. */
export function SvForm({
  tpl,
  storeId,
  storeName,
  rec,
  onClose,
  onSaved,
}: {
  tpl: TplGroup[];
  storeId: string;
  storeName: string;
  rec?: Inspection;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(rec?.visitedAt ?? kstToday());
  const [by, setBy] = useState(rec?.inspector ?? '');
  const [scores, setScores] = useState<Record<string, number>>(rec?.scores ?? {});
  const [memos, setMemos] = useState<Record<string, string>>(rec?.memos ?? {});
  const [memo, setMemo] = useState(rec?.summary ?? '');
  // 저장할 때 올릴 새 사진 (이미 줄인 data URL)
  const [photos, setPhotos] = useState<{ key: string; data: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const total = tpl.reduce((n, g) => n + g.items.length, 0);

  const mark = (k: string, v: number | null) =>
    setScores((s) => {
      const n = { ...s };
      if (v == null) delete n[k];
      else n[k] = v;
      return n;
    });
  const sc = svScore(scores);

  const addPhoto = async (k: string, f: File) => {
    try {
      const data = await imgShrink(f, 1100, 0.68);
      setPhotos((p) => [...p, { key: k, data }]);
      toast('사진을 붙였어요 · 저장할 때 올라가요');
    } catch {
      toast('사진을 읽지 못했어요');
    }
  };

  const save = async () => {
    if (!Object.keys(scores).length) return toast('한 항목 이상 매겨 주세요');
    setBusy(photos.length ? '사진 올리는 중…' : '저장 중…');
    try {
      // 미흡이 아닌 항목의 메모는 보내지 않는다
      const m = Object.fromEntries(Object.entries(memos).filter(([k, v]) => scores[k] === 0 && v.trim()));
      const body = { storeId, visitedAt: date || kstToday(), inspector: by.trim() || undefined, scores, memos: m, summary: memo.trim() };
      const r = rec
        ? await api<Inspection>(`inspections/${rec.id}`, { method: 'PATCH', body })
        : await api<Inspection>('inspections', { body });
      for (const p of photos) {
        try {
          await api(`inspections/${r.id}/photos`, { body: { itemKey: p.key, data: p.data } });
        } catch (e) {
          toast(`사진 1장을 올리지 못했어요: ${(e as Error).message}`, 4000);
        }
      }
      const open = r.actions.filter((a) => !a.doneAt).length;
      toast(`점검을 저장했어요${open ? ` · 개선 요청 ${open}건` : ''}`);
      onSaved();
    } catch (e) {
      toast((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <Modal
      wide
      onClose={onClose}
      title={`${storeName} 매장 점검`}
      footer={
        <>
          <button className="btn pri" disabled={!!busy} onClick={() => void save()}>
            {busy ?? '저장'}
          </button>
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
          <span className="grow" />
          <span className="xs mut">{sc == null ? '아직 매긴 항목 없음' : `현재 ${sc}점 · ${Object.keys(scores).length}/${total}항목`}</span>
        </>
      }
    >
      <div className="fg">
        <div>
          <label>점검일</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label>점검자</label>
          <input value={by} maxLength={40} onChange={(e) => setBy(e.target.value)} placeholder="예: 대표 · 김SV" />
        </div>
      </div>
      <div>
        {tpl.map((g) => (
          <div key={g.cat}>
            <div className="b sm" style={{ margin: '14px 0 4px' }}>
              {g.cat} · {g.name}
            </div>
            {g.items.map(({ key: k, label: lb }) => {
              const v = scores[k];
              const ph = (rec?.photos ?? []).filter((p) => p.itemKey === k).length + photos.filter((p) => p.key === k).length;
              return (
                <div key={k} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                  <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                    <span className="sm grow">{lb}</span>
                    <div className="seg">
                      {MARKS.map(([x, l]) => (
                        <button key={l} className={v === x || (x == null && v == null) ? 'on' : ''} onClick={() => mark(k, x)}>
                          {l}
                        </button>
                      ))}
                    </div>
                    <label className="btn sm ghost" style={{ margin: 0, position: 'relative' }}>
                      사진{ph ? ` ${ph}` : ''}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void addPhoto(k, f);
                        }}
                      />
                    </label>
                  </div>
                  {v === 0 && (
                    <input
                      style={{ marginTop: 6 }}
                      placeholder="무엇이 미흡했나요? (개선 요청으로 만들어져요)"
                      value={memos[k] ?? ''}
                      onChange={(e) => setMemos((m) => ({ ...m, [k]: e.target.value }))}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 10 }}>
        <label>총평 · 메모</label>
        <textarea rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} />
      </div>
    </Modal>
  );
}
