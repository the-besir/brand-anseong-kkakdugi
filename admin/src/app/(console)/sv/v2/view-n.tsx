'use client';

import { useEffect, useRef, useState } from 'react';
import { Sk, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { dLabel, type Inspection, type Overview, type SvAction, type TplGroup } from '../sv-items';
import { SvDialog } from './dialog-n';
import { CATS, dueText, lvOf, mdLabel } from './model';

/* =====================================================================
 * 점검 기록 보기 (2차 팝업). 옛 SvView 와 같은 기능:
 *   미흡 · 보통 항목, 총평, 사진 · 점주에게 개선 요청 보내기(share) · 고치기 · 삭제
 * 바뀐 것: 점수와 영역 넷을 맨 위에, 미흡 항목마다 그 항목 사진과 개선 요청 상태(기한 · 완료)를 붙여 한 줄로,
 *          요청을 여기서도 완료로 바꿀 수 있고, 같은 매장의 다른 점검으로 바로 넘어간다.
 *          사진은 팝업 안에서 크게 본다 (data 주소는 새 탭에서 열리지 않는 브라우저가 있어서).
 *          보내기 · 삭제는 확인 창 대신 버튼 줄에서 한 번 더 묻는다.
 * ===================================================================== */

export function SvViewN({
  id,
  tpl,
  stores,
  today,
  canWrite,
  done,
  onDone,
  onOpen,
  onClose,
  onEdit,
  onChanged,
}: {
  id: string;
  tpl: TplGroup[];
  stores: Overview['stores'];
  today: string;
  canWrite: boolean;
  /** 이 화면에서 방금 완료로 바꾼 요청 */
  done: ReadonlySet<string>;
  onDone: (a: SvAction) => Promise<void>;
  onOpen: (id: string) => void;
  onClose: () => void;
  onEdit: (r: Inspection) => void;
  onChanged: () => void;
}) {
  const [r, setR] = useState<Inspection | null>(null);
  const [pics, setPics] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<'share' | 'del' | null>(null);
  const [big, setBig] = useState<string | null>(null);
  const [acting, setActing] = useState<Set<string>>(new Set());
  // 부모가 매번 새 함수를 넘겨도 다시 불러오지 않게
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let on = true;
    setR(null);
    setPics(null);
    setAsk(null);
    setBig(null);
    api<Inspection>(`inspections/${id}`)
      .then(async (x) => {
        if (!on) return;
        setR(x);
        if (!x.photos.length) return setPics({});
        const got = await Promise.all(
          x.photos.map((p) =>
            api<{ id: string; data: string }>(`inspections/photos/${p.id}`)
              .then((d) => [p.id, d.data] as const)
              .catch(() => [p.id, ''] as const),
          ),
        );
        if (on) setPics(Object.fromEntries(got.filter(([, d]) => d)));
      })
      .catch((e: Error) => {
        toast(e.message);
        closeRef.current();
      });
    return () => {
      on = false;
    };
  }, [id]);

  const st = stores.find((s) => s.storeId === r?.storeId);
  const name = st ? storeShort(st.name) : '';

  if (!r)
    return (
      <SvDialog wide onClose={onClose} title="점검 기록을 불러오는 중">
        <div className="tb-sv-vsk" role="status" aria-busy="true" aria-label="점검 기록을 불러오는 중">
          <Sk w={120} h={48} />
          <Sk w="100%" h={12} />
          <Sk w="80%" h={12} />
          <Sk w="60%" h={12} />
        </div>
      </SvDialog>
    );

  const all = tpl.flatMap((g) => g.items.map((x) => ({ ...x, cat: g.cat })));
  const label = (k: string) => all.find((x) => x.key === k)?.label ?? k;
  const bad = all.filter(({ key }) => r.scores[key] === 0);
  const mid = all.filter(({ key }) => r.scores[key] === 1);
  const good = all.filter(({ key }) => r.scores[key] === 2);
  const sc = r.score;
  const photosOf = (k: string) => r.photos.filter((p) => p.itemKey === k);
  const openActs = r.actions.filter((a) => !a.doneAt && !done.has(a.id));

  const share = async () => {
    setBusy(true);
    try {
      await api<{ noticeId: string }>(`inspections/${r.id}/share`, { method: 'POST' });
      toast('점주 소통 공지로 보냈어요');
      onChanged();
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
      setAsk(null);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api(`inspections/${r.id}`, { method: 'DELETE' });
      toast('지웠어요');
      onChanged();
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
      setAsk(null);
    }
  };
  const finish = (a: SvAction) => {
    setActing((s) => new Set(s).add(a.id));
    void onDone(a).finally(() =>
      setActing((s) => {
        const n = new Set(s);
        n.delete(a.id);
        return n;
      }),
    );
  };

  const thumbs = (k: string) => {
    const L = photosOf(k);
    if (!L.length) return null;
    return (
      <span className="tb-sv-vth">
        {L.map((p) =>
          pics?.[p.id] ? (
            <button key={p.id} type="button" onClick={() => setBig(p.id)} aria-label={`${label(k)} 사진 크게 보기`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pics[p.id]} alt="" />
            </button>
          ) : (
            <span key={p.id} className="ph" aria-hidden="true" />
          ),
        )}
      </span>
    );
  };

  const recent = st?.recent ?? [];
  const top =
    recent.length > 1 ? (
      <div className="tb-chips tb-sv-vrec" role="group" aria-label={`${name} 다른 점검`}>
        {recent.map((x) => (
          <button key={x.id} type="button" className="tb-chip" aria-pressed={x.id === r.id} onClick={() => x.id !== r.id && onOpen(x.id)}>
            {dLabel(x.visitedAt)}
          </button>
        ))}
      </div>
    ) : null;

  const footer =
    ask === 'share' ? (
      <>
        <span className="tb-sv-ask">{name} 점주 공지에 점검 결과와 개선 요청 {openActs.length}건을 보낼까요?</span>
        <button type="button" className="tb-btn" onClick={() => setAsk(null)}>
          그만두기
        </button>
        <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void share()}>
          {busy ? '보내는 중…' : '보내기'}
        </button>
      </>
    ) : ask === 'del' ? (
      <>
        <span className="tb-sv-ask is-del">이 점검 기록과 사진을 지울까요? 되돌릴 수 없어요</span>
        <button type="button" className="tb-btn" onClick={() => setAsk(null)}>
          그만두기
        </button>
        <button type="button" className="tb-btn tb-sv-del" disabled={busy} onClick={() => void remove()}>
          {busy ? '지우는 중…' : '지우기'}
        </button>
      </>
    ) : canWrite ? (
      <>
        <button type="button" className="tb-btn tb-btn-text tb-sv-delq" onClick={() => setAsk('del')}>
          삭제
        </button>
        <span className="tb-grow" />
        <button type="button" className="tb-btn" onClick={() => onEdit(r)}>
          고치기
        </button>
        <button type="button" className="tb-btn tb-btn-pri" onClick={() => setAsk('share')}>
          {r.sharedAt ? '점주에게 다시 보내기' : '점주에게 개선 요청 보내기'}
        </button>
      </>
    ) : (
      <button type="button" className="tb-btn" onClick={onClose}>
        닫기
      </button>
    );

  const bigP = big ? r.photos.find((p) => p.id === big) : null;

  return (
    <SvDialog
      wide
      onClose={onClose}
      title={`${name} · ${dLabel(r.visitedAt)} 점검`}
      note={[r.inspector, r.sharedAt ? `점주에게 보냄 ${mdLabel(r.sharedAt.slice(0, 10))}` : '점주에게 아직 안 보냄'].filter(Boolean).join(' · ')}
      top={top}
      footer={footer}
    >
      {bigP && pics?.[bigP.id] ? (
        <div className="tb-sv-big">
          <button type="button" className="tb-btn tb-btn-text" onClick={() => setBig(null)}>
            ← 점검 내용으로
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={pics[bigP.id]} alt={`${label(bigP.itemKey)} 사진`} />
          <p>{label(bigP.itemKey)}</p>
        </div>
      ) : (
        <>
          <div className="tb-sv-vs">
            <div className="k">
              <p className={`v ${sc != null ? `is-${lvOf(sc)}` : ''}`}>
                {sc ?? '—'}
                <small>점</small>
              </p>
              <p className="c">
                <span>좋음 {good.length}</span>
                <span>보통 {mid.length}</span>
                <span className={bad.length ? 'is-bad' : ''}>미흡 {bad.length}</span>
              </p>
            </div>
            <ul className="tb-sv-vcat">
              {CATS.map(([c, n]) => {
                const v = r.cat[c];
                return (
                  <li key={c}>
                    <span className="l">{n}</span>
                    <span className="b" aria-hidden="true">
                      {v != null ? <i className={`is-${lvOf(v)}`} style={{ width: `${v}%` }} /> : null}
                    </span>
                    <span className={`x ${v != null ? `is-${lvOf(v)}` : ''}`}>{v ?? '—'}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          {bad.length ? (
            <section className="tb-sv-vsec">
              <h3 className="is-bad">
                미흡 {bad.length} <span>개선 요청으로 만들어졌어요</span>
              </h3>
              <ul className="tb-sv-vbad">
                {bad.map(({ key }) => {
                  const a = r.actions.find((x) => x.itemKey === key);
                  const isDone = !!a && (!!a.doneAt || done.has(a.id));
                  const late = !!a && !isDone && a.dueAt < today;
                  return (
                    <li key={key}>
                      <div className="t">
                        <p className="i">{label(key)}</p>
                        {r.memos[key] ? <p className="d">{r.memos[key]}</p> : null}
                      </div>
                      {thumbs(key)}
                      {a ? (
                        <span className={`s ${isDone ? 'is-done' : late ? 'is-late' : ''}`}>
                          {isDone ? (a.doneAt ? `완료 ${mdLabel(a.doneAt.slice(0, 10))}` : '방금 완료') : `${mdLabel(a.dueAt)}까지 · ${dueText(a.dueAt, today)}`}
                        </span>
                      ) : (
                        <span className="s">요청 없음</span>
                      )}
                      {a && !isDone && canWrite ? (
                        <button type="button" className="tb-btn" disabled={acting.has(a.id)} onClick={() => finish(a)}>
                          완료
                        </button>
                      ) : (
                        <span />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : (
            <p className="tb-sv-vok">미흡 항목이 없어요. 개선 요청도 없어요.</p>
          )}

          {mid.length ? (
            <section className="tb-sv-vsec">
              <h3>
                보통 {mid.length} <span>다음 방문 때 다시 볼 것</span>
              </h3>
              <ul className="tb-sv-vmid">
                {mid.map(({ key }) => (
                  <li key={key}>
                    {label(key)}
                    {thumbs(key)}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {r.summary ? (
            <section className="tb-sv-vsec">
              <h3>총평</h3>
              <p className="tb-sv-vsum">{r.summary}</p>
            </section>
          ) : null}

          {r.photos.length ? (
            <section className="tb-sv-vsec">
              <h3>
                사진 {r.photos.length} <span>누르면 크게</span>
              </h3>
              {!pics ? (
                <p className="tb-sv-vnote">사진 불러오는 중…</p>
              ) : !Object.keys(pics).length ? (
                <p className="tb-sv-vnote is-bad">사진을 불러오지 못했어요</p>
              ) : (
                <div className="tb-sv-vgal">
                  {r.photos.map((p) =>
                    pics[p.id] ? (
                      <button key={p.id} type="button" onClick={() => setBig(p.id)}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={pics[p.id]} alt={`${label(p.itemKey)} 사진`} />
                        <span>{label(p.itemKey)}</span>
                      </button>
                    ) : null,
                  )}
                </div>
              )}
            </section>
          ) : null}
        </>
      )}
    </SvDialog>
  );
}
