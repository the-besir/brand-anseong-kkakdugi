'use client';

import { useId, useMemo, useState } from 'react';
import { TbSelect, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import type { Store } from '../common';
import { MktDialog, n0 } from './mkt-ui';

/**
 * 리뷰 붙여넣기 (2차 창). 기존 ImportReviews 와 같은 규칙 · 같은 API(mkt/reviews/import, 500건씩).
 * 엑셀 · 구글 시트에서 복사한 표(탭 구분) 또는 CSV. 열: 작성일, 작성자, 본문, 별점(선택), 답글(선택). 첫 줄이 머리글이면 건너뛴다.
 * 넣기 전에 읽은 앞 세 줄을 보여 줘서 열 순서가 맞는지 바로 알 수 있다.
 */
type Row = { writtenAt?: string; author?: string; body: string; rating?: number; replyBody?: string };

export function ImportReviewsN({ stores, cur, onClose, onDone }: { stores: Store[]; cur: string; onClose: () => void; onDone: () => void }) {
  const [storeId, setStoreId] = useState(cur || stores[0]?.id || '');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const taId = useId();
  const rows = useMemo<Row[]>(() => {
    const L = text
      .split(/\r?\n/)
      .map((l) => (l.includes('\t') ? l.split('\t') : l.split(',')).map((c) => c.trim().replace(/^"|"$/g, '')))
      .filter((c) => c.some(Boolean));
    if (L[0] && !/\d{4}[-./]\d{1,2}/.test(L[0][0] ?? '')) L.shift();
    return L.map((c) => {
      const m = (c[0] ?? '').match(/(\d{4})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})/);
      const r = Number(c[3]);
      return {
        writtenAt: m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T12:00:00+09:00` : undefined,
        author: c[1] || undefined,
        body: c[2] ?? '',
        rating: r >= 1 && r <= 5 ? r : undefined,
        replyBody: c[4] || undefined,
      };
    }).filter((r) => r.body);
  }, [text]);

  const go = async () => {
    if (!storeId) return toast('매장을 골라 주세요');
    if (!rows.length) return toast('붙여넣은 리뷰가 없어요');
    setBusy(true);
    try {
      let added = 0;
      let skipped = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const r = await api<{ added: number; skipped: number }>('mkt/reviews/import', { body: { storeId, rows: rows.slice(i, i + 500) } });
        added += r.added;
        skipped += r.skipped;
      }
      toast(`${added}건을 넣었어요${skipped ? ` · 이미 있는 ${skipped}건은 건너뜀` : ''}`);
      onDone();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <MktDialog
      title="리뷰 붙여넣기"
      onClose={onClose}
      wide
      foot={
        <>
          <p>{rows.length ? `읽은 리뷰 ${n0(rows.length)}건` : '아직 읽은 리뷰가 없어요'}</p>
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy || !rows.length} onClick={() => void go()}>
            {busy ? '넣는 중…' : `${n0(rows.length)}건 넣기`}
          </button>
        </>
      }
    >
      <div className="tb-mkt-fd">
        <TbSelect
          label="매장"
          value={storeId}
          options={stores.map((s) => ({ value: s.id, label: storeShort(s.name), hint: s.type === 'DIRECT' ? '직영' : undefined }))}
          onChange={setStoreId}
          searchable
        />
      </div>
      <div className="tb-mkt-fd">
        <label className="tb-mkt-fl" htmlFor={taId}>
          리뷰 표<small>작성일 · 작성자 · 본문 · 별점 · 답글 순서 (엑셀 · 구글 시트에서 복사)</small>
        </label>
        <textarea
          id={taId}
          data-first
          className="tb-mkt-ta"
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'2026-12-01\t김**\t쭈꾸미가 쫄깃하고 맛있어요\t5\t감사합니다!'}
        />
        <p className="tb-mkt-note">같은 리뷰(작성자 · 날짜 · 본문이 같으면)는 한 번만 들어가요. 답글이 있는 리뷰는 &apos;게시됨&apos;으로 들어가요.</p>
      </div>
      {rows.length ? (
        <div className="tb-mkt-fd tb-mkt-pv">
          <span className="tb-mkt-fl">
            읽은 모양 <small>앞 {Math.min(3, rows.length)}줄</small>
          </span>
          <div className="tb-tw">
            <table className="tb-table">
              <thead>
                <tr>
                  <th className="l">작성일</th>
                  <th className="l">작성자</th>
                  <th className="l">본문</th>
                  <th>별점</th>
                  <th>답글</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 3).map((r, i) => (
                  <tr key={i}>
                    <td className="l">{r.writtenAt ? r.writtenAt.slice(0, 10) : '—'}</td>
                    <td className="l">{r.author ?? '익명'}</td>
                    <td className="l t" title={r.body}>
                      {r.body}
                    </td>
                    <td>{r.rating ?? '—'}</td>
                    <td>{r.replyBody ? '있음' : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </MktDialog>
  );
}
