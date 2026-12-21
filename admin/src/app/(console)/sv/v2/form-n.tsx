'use client';

import { useRef, useState } from 'react';
import { TbSelect, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { dLabel, imgShrink, kstToday, svScore, type Inspection, type TplGroup } from '../sv-items';
import { SvDialog } from './dialog-n';
import { lvOf } from './model';
import { DateField } from '@/components/date-field';

/* =====================================================================
 * 점검표 (2차 팝업). 옛 SvForm 과 같은 저장 흐름:
 *   점검 만들기(고치기면 PATCH) → 붙인 사진을 차례로 올림 → 미흡 항목은 서버가 개선 요청(+7일)으로 만든다
 * 바뀐 것: 위에 고정된 점수 줄(지금 점수 · 매긴 항목 · 미흡 = 요청 수)과 영역 바로 가기,
 *          영역마다 매긴 수 · 점수, 고른 칸 색(좋음 초록 · 보통 주황 · 미흡 빨강), 붙인 사진 미리 보기 · 빼기,
 *          제목 줄 '점검하기'로 열면 매장을 고른다
 * ===================================================================== */

const MARKS: [number | null, string, string][] = [
  [2, '좋음', 'ok'],
  [1, '보통', 'warn'],
  [0, '미흡', 'risk'],
  [null, '해당 없음', 'na'],
];

export function SvFormN({
  tpl,
  stores,
  storeId: sid0,
  rec,
  onClose,
  onSaved,
}: {
  tpl: TplGroup[];
  /** 매장 고르기에 쓸 목록 (제목 줄 '점검하기'로 열 때) */
  stores: { storeId: string; name: string }[];
  storeId?: string;
  rec?: Inspection;
  onClose: () => void;
  onSaved: (r: Inspection) => void;
}) {
  const [storeId, setStoreId] = useState(rec?.storeId ?? sid0 ?? '');
  const [date, setDate] = useState(rec?.visitedAt ?? kstToday());
  const [by, setBy] = useState(rec?.inspector ?? '');
  const [scores, setScores] = useState<Record<string, number>>(rec?.scores ?? {});
  const [memos, setMemos] = useState<Record<string, string>>(rec?.memos ?? {});
  const [memo, setMemo] = useState(rec?.summary ?? '');
  const [photos, setPhotos] = useState<{ id: number; key: string; data: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const seq = useRef(0);
  const body = useRef<HTMLDivElement>(null);
  const total = tpl.reduce((n, g) => n + g.items.length, 0);
  const pickable = !rec && !sid0;
  const name = stores.find((s) => s.storeId === storeId)?.name ?? '';
  const touched = Object.keys(scores).length > 0 || photos.length > 0 || !!memo.trim();

  const mark = (k: string, v: number | null) =>
    setScores((s) => {
      const n = { ...s };
      if (v == null) delete n[k];
      else n[k] = v;
      return n;
    });
  const sc = svScore(scores);
  const nMarked = Object.keys(scores).length;
  const nBad = Object.values(scores).filter((x) => x === 0).length;

  const addPhoto = async (k: string, f: File) => {
    try {
      const data = await imgShrink(f, 1100, 0.68);
      setPhotos((p) => [...p, { id: ++seq.current, key: k, data }]);
      toast('사진을 붙였어요 · 저장할 때 올라가요');
    } catch {
      toast('사진을 읽지 못했어요');
    }
  };

  const save = async () => {
    if (!storeId) return toast('매장을 골라 주세요');
    if (!nMarked) return toast('한 항목 이상 매겨 주세요');
    setBusy(photos.length ? '사진 올리는 중…' : '저장 중…');
    try {
      // 미흡이 아닌 항목의 메모는 보내지 않는다 (옛 화면과 같음)
      const m = Object.fromEntries(Object.entries(memos).filter(([k, v]) => scores[k] === 0 && v.trim()));
      const payload = { storeId, visitedAt: date || kstToday(), inspector: by.trim() || undefined, scores, memos: m, summary: memo.trim() };
      const r = rec
        ? await api<Inspection>(`inspections/${rec.id}`, { method: 'PATCH', body: payload })
        : await api<Inspection>('inspections', { body: payload });
      for (const p of photos) {
        try {
          await api(`inspections/${r.id}/photos`, { body: { itemKey: p.key, data: p.data } });
        } catch (e) {
          toast(`사진 1장을 올리지 못했어요: ${(e as Error).message}`, 4000);
        }
      }
      const open = r.actions.filter((a) => !a.doneAt).length;
      toast(`점검을 저장했어요${open ? ` · 개선 요청 ${open}건` : ''}`);
      onSaved(r);
    } catch (e) {
      toast((e as Error).message);
      setBusy(null);
    }
  };

  const jump = (cat: string) => body.current?.querySelector(`[data-cat="${cat}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });

  const top = (
    <>
      <div className="tb-sv-ff">
        {pickable ? (
          <div className="tb-sv-fi is-store">
            <span>매장</span>
            <TbSelect
              label="매장"
              value={storeId}
              options={[{ value: '', label: '매장 고르기' }, ...stores.map((s) => ({ value: s.storeId, label: storeShort(s.name) }))]}
              onChange={setStoreId}
              searchable
            />
          </div>
        ) : null}
        <label className="tb-sv-fi">
          <span>점검일</span>
          <DateField ariaLabel="점검 날짜" value={date} onChange={setDate} />
        </label>
        <label className="tb-sv-fi">
          <span>점검자</span>
          <input className="tb-in" value={by} maxLength={40} onChange={(e) => setBy(e.target.value)} placeholder="예: 대표 · 김SV" />
        </label>
      </div>
      <div className="tb-sv-fs">
        <p className={`v ${sc != null ? `is-${lvOf(sc)}` : ''}`}>
          {sc ?? '—'}
          <small>점</small>
        </p>
        <p className="m">
          <span>
            매긴 항목 <b>{nMarked}</b> / {total}
          </span>
          <span className={nBad ? 'is-bad' : ''}>
            미흡 <b>{nBad}</b> → 개선 요청 {nBad}건
          </span>
        </p>
        <nav className="tb-sv-fnav" aria-label="영역 바로 가기">
          {tpl.map((g) => {
            const n = g.items.filter((x) => scores[x.key] != null).length;
            return (
              <button key={g.cat} type="button" className={n === g.items.length ? 'is-full' : ''} onClick={() => jump(g.cat)}>
                {g.name.split(' · ')[0]}
                <em>
                  {n}/{g.items.length}
                </em>
              </button>
            );
          })}
        </nav>
      </div>
    </>
  );

  return (
    <SvDialog
      wide
      persist={touched}
      onClose={onClose}
      title={rec ? `${storeShort(name)} 점검 고치기` : name ? `${storeShort(name)} 매장 점검` : '매장 점검'}
      note={
        rec
          ? `${dLabel(rec.visitedAt)} 점검 · 미흡 항목은 개선 요청으로 남아요`
          : `${total}개 항목을 좋음 2 · 보통 1 · 미흡 0으로 매겨요. 미흡은 개선 요청이 돼요`
      }
      top={top}
      footer={
        <>
          <span className="tb-sv-ff-n">{touched ? '저장하지 않고 닫으면 적은 내용이 사라져요' : ''}</span>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={!!busy} onClick={() => void save()}>
            {busy ?? (rec ? '고친 내용 저장' : '점검 저장')}
          </button>
        </>
      }
    >
      <div ref={body} className="tb-sv-fb">
        {tpl.map((g) => {
          const keys = g.items.map((x) => x.key);
          const gs = svScore(Object.fromEntries(keys.filter((k) => scores[k] != null).map((k) => [k, scores[k]])));
          const n = keys.filter((k) => scores[k] != null).length;
          return (
            <section key={g.cat} className="tb-sv-fg" data-cat={g.cat}>
              <header>
                <h3>{g.name}</h3>
                <span>
                  {n}/{g.items.length}항목{gs != null ? ` · ${gs}점` : ''}
                </span>
              </header>
              {g.items.map(({ key: k, label }) => {
                const v = scores[k];
                const old = (rec?.photos ?? []).filter((p) => p.itemKey === k).length;
                const mine = photos.filter((p) => p.key === k);
                return (
                  <div key={k} className={`tb-sv-fr ${v === 0 ? 'is-bad' : ''}`}>
                    <div className="r">
                      <span className="l">{label}</span>
                      <div className="tb-sv-seg" role="radiogroup" aria-label={label}>
                        {MARKS.map(([x, l, t]) => {
                          const on = v === x || (x == null && v == null);
                          return (
                            <button key={l} type="button" role="radio" aria-checked={on} className={on ? `is-${t}` : ''} onClick={() => mark(k, x)}>
                              {l}
                            </button>
                          );
                        })}
                      </div>
                      <label className="tb-btn tb-sv-ph">
                        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                          <path d="M2.5 5.5h2l1-1.5h5l1 1.5h2v7h-11z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                          <circle cx="8" cy="8.75" r="2.25" fill="none" stroke="currentColor" strokeWidth="1.3" />
                        </svg>
                        사진{old + mine.length ? ` ${old + mine.length}` : ''}
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          aria-label={`${label} 사진 붙이기`}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void addPhoto(k, f);
                          }}
                        />
                      </label>
                    </div>
                    {v === 0 ? (
                      <input
                        className="tb-in tb-sv-memo"
                        placeholder="무엇이 미흡했나요? (개선 요청으로 만들어져요)"
                        value={memos[k] ?? ''}
                        onChange={(e) => setMemos((m) => ({ ...m, [k]: e.target.value }))}
                      />
                    ) : null}
                    {mine.length ? (
                      <div className="tb-sv-thumbs">
                        {mine.map((p) => (
                          <span key={p.id} className="th">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.data} alt={`${label} 사진`} />
                            <button type="button" aria-label="이 사진 빼기" onClick={() => setPhotos((l) => l.filter((x) => x.id !== p.id))}>
                              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                              </svg>
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </section>
          );
        })}
        <label className="tb-sv-fi is-sum">
          <span>총평 · 메모</span>
          <textarea className="tb-in tb-sv-ta" rows={3} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="점주와 나눈 이야기 · 다음 방문 때 볼 것" />
        </label>
      </div>
    </SvDialog>
  );
}
