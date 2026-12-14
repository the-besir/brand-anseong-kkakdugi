'use client';

import { useEffect, useRef, useState } from 'react';
import { Modal, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { dLabel, scoreTag, type Inspection, type TplGroup } from './sv-items';

/** 점검 기록 보기: 기존 svView (미흡 · 보통 항목, 총평, 사진) + 점주에게 개선 요청 보내기(svSend) · 고치기 · 삭제 */
export function SvView({
  id,
  tpl,
  storeName,
  canWrite,
  onClose,
  onEdit,
  onChanged,
}: {
  id: string;
  tpl: TplGroup[];
  storeName: (storeId: string) => string;
  canWrite: boolean;
  onClose: () => void;
  onEdit: (r: Inspection) => void;
  onChanged: () => void;
}) {
  const [r, setR] = useState<Inspection | null>(null);
  const [pics, setPics] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  // 부모가 매번 새 함수를 넘겨도 다시 불러오지 않게
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    api<Inspection>(`inspections/${id}`)
      .then(async (x) => {
        setR(x);
        if (!x.photos.length) return setPics({});
        const got = await Promise.all(
          x.photos.map((p) =>
            api<{ id: string; data: string }>(`inspections/photos/${p.id}`)
              .then((d) => [p.id, d.data] as const)
              .catch(() => [p.id, ''] as const),
          ),
        );
        setPics(Object.fromEntries(got.filter(([, d]) => d)));
      })
      .catch((e: Error) => {
        toast(e.message);
        closeRef.current();
      });
  }, [id]);

  if (!r) return null;
  const all = tpl.flatMap((g) => g.items);
  const label = (k: string) => all.find((x) => x.key === k)?.label ?? k;
  const bad = all.filter(({ key }) => r.scores[key] === 0);
  const mid = all.filter(({ key }) => r.scores[key] === 1);
  const sc = r.score;

  const share = async () => {
    if (!confirm(`${storeName(r.storeId)} 점주 공지에 점검 결과와 개선 요청을 보낼까요?`)) return;
    setBusy(true);
    try {
      await api<{ noticeId: string }>(`inspections/${r.id}/share`, { method: 'POST' });
      toast('점주 소통 공지로 보냈어요');
      onChanged();
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!confirm('이 점검 기록을 지울까요?')) return;
    try {
      await api(`inspections/${r.id}`, { method: 'DELETE' });
      toast('지웠어요');
      onChanged();
      onClose();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <Modal
      wide
      onClose={onClose}
      title={
        <>
          {storeName(r.storeId)} · {dLabel(r.visitedAt)} 점검 {sc != null && <span className={`tag ${scoreTag(sc)}`}>{sc}점</span>}
        </>
      }
      footer={
        <>
          {canWrite && (
            <>
              <button className="btn pri" disabled={busy} onClick={() => void share()}>
                점주에게 개선 요청 보내기
              </button>
              <button className="btn" onClick={() => onEdit(r)}>
                고치기
              </button>
            </>
          )}
          <span className="grow" />
          {canWrite && (
            <button className="btn ghost red" onClick={() => void remove()}>
              삭제
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
        </>
      }
    >
      <div className="xs mut">
        {r.inspector ?? ''} · Q {r.cat.Q ?? '—'} · S {r.cat.S ?? '—'} · C {r.cat.C ?? '—'} · B {r.cat.B ?? '—'}
        {r.sharedAt ? ' · 점주에게 보냄' : ''}
      </div>
      {bad.length > 0 && (
        <>
          <div className="b sm red" style={{ marginTop: 10 }}>
            미흡 {bad.length}
          </div>
          {bad.map(({ key, label: lb }) => (
            <div key={key} className="sm">
              · {lb}
              {r.memos[key] ? (
                <>
                  {' '}
                  <span className="mut">{r.memos[key]}</span>
                </>
              ) : null}
            </div>
          ))}
        </>
      )}
      {mid.length > 0 && (
        <>
          <div className="b sm yel" style={{ marginTop: 10 }}>
            보통 {mid.length}
          </div>
          <div className="sm">{mid.map((x) => x.label).join(' · ')}</div>
        </>
      )}
      {r.summary && (
        <div className="sm" style={{ marginTop: 10 }}>
          총평: {r.summary}
        </div>
      )}
      <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
        {r.photos.length > 0 && !pics && <span className="xs mut">사진 불러오는 중…</span>}
        {pics && r.photos.length > 0 && !Object.keys(pics).length && <span className="xs red">사진을 불러오지 못했어요</span>}
        {pics &&
          r.photos.map((p) =>
            pics[p.id] ? (
              <a key={p.id} href={pics[p.id]} target="_blank" rel="noreferrer" title={label(p.itemKey)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pics[p.id]} alt={label(p.itemKey)} style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 10 }} />
              </a>
            ) : null,
          )}
      </div>
    </Modal>
  );
}
