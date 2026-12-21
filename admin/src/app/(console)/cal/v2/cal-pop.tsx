'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { GC_COL, GC_NAME, type CalEv } from '../cal-utils';
import { dDiff, dLabelD, dueLv, KIND_NAME, today, whenText, type Item } from './cal-model';
import { IcX, Mark } from './cal-ui';
import { DateField, TimeField } from '@/components/date-field';

/* =====================================================================
 * 일정 팝업 두 개
 *   ItemPop: 일정을 누르면 그 옆에 뜨는 자세히 보기 (구글 캘린더처럼 먼저 보고, 고치기 · 지우기)
 *   EditDlg: 만들기 · 고치기 (옛 CalEdit 와 같은 칸 · 같은 API: 제목, 종일, 날짜 · 시간, 장소, 설명, 색)
 * 둘 다 body 에 붙이고 .tb 를 씌워 2차 글자 · 버튼 모양을 그대로 쓴다.
 * ===================================================================== */

const SRC: Record<string, [string, string, string] | null> = {
  contract: ['가맹점 계약 기간으로 계산한 날이라 계약서에서 기간을 바꾸면 같이 바뀌어요.', '/contract', '계약서 열기'],
  law: ['가맹사업법에 정해진 본사 마감이라 해마다 같은 날에 들어가요.', '', ''],
  tax: ['법인 기준 일반 세무 일정이에요. 세무사 일정과 맞춰 주세요.', '', ''],
  royalty: ['회계 설정의 로열티 납부일이라 거기서 날짜를 바꿀 수 있어요.', '/acct?tab=set', '회계 설정 열기'],
  hq: null,
};

/** 구글 캘린더에 들어갔는지 */
function syncText(ev: CalEv): [string, string] {
  if (ev.syncError) return ['is-warn', `구글 캘린더에 넣지 못했어요 · ${ev.syncError}`];
  if (ev.google) return ['is-ok', '구글 캘린더에도 있어요'];
  return ['', '본사 콘솔에만 있어요'];
}

export function ItemPop({
  it,
  at,
  onClose,
  onEdit,
  onDelete,
}: {
  it: Item;
  at: DOMRect;
  onClose: () => void;
  onEdit: (ev: CalEv) => void;
  onDelete: (ev: CalEv) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const W = el.offsetWidth;
    const H = el.offsetHeight;
    const g = 8;
    let left = at.right + g;
    if (left + W > innerWidth - 16) left = at.left - g - W;
    if (left < 16) left = Math.max(16, Math.min(innerWidth - W - 16, at.left + at.width / 2 - W / 2));
    const top = Math.max(16, Math.min(at.top - 8, innerHeight - H - 16));
    setPos({ left, top });
    el.focus();
  }, [at]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const away = () => onClose();
    window.addEventListener('keydown', key);
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('resize', away);
    window.addEventListener('scroll', away, true);
    return () => {
      window.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('resize', away);
      window.removeEventListener('scroll', away, true);
    };
  }, [onClose]);

  const ev = it.ev;
  const src = SRC[it.kind];
  const d = dDiff(today(), it.d0);
  return createPortal(
    <div className="tb tb-cal-layer">
      <div
        ref={ref}
        className={`tb-cal-pop is-${it.cat}`}
        role="dialog"
        aria-label={it.title}
        tabIndex={-1}
        style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}
      >
        <header className="tb-cal-pop-h">
          <span className="k">
            <Mark it={it} />
            {KIND_NAME[it.kind]}
          </span>
          <button type="button" className="tb-cal-x" aria-label="닫기" onClick={onClose}>
            <IcX />
          </button>
        </header>
        <h2 className="tb-cal-pop-t">{it.title}</h2>
        <dl className="tb-cal-pop-l">
          <div>
            <dt>언제</dt>
            <dd>
              {whenText(it)}
              {!ev ? <span className={`tb-lv ${d >= 0 ? dueLv(d) : ''}`}>{dLabelD(d)}</span> : null}
            </dd>
          </div>
          {it.loc ? (
            <div>
              <dt>장소</dt>
              <dd>{it.loc}</dd>
            </div>
          ) : null}
          {ev?.description ? (
            <div>
              <dt>설명</dt>
              <dd className="x">{ev.description}</dd>
            </div>
          ) : null}
          {ev ? (
            <div>
              <dt>구글</dt>
              <dd>
                <span className={`tb-lv ${syncText(ev)[0]}`}>{syncText(ev)[1]}</span>
              </dd>
            </div>
          ) : null}
        </dl>
        {src ? <p className="tb-cal-pop-n">앱이 자동으로 넣는 일정이라 여기서는 고칠 수 없어요. {src[0]}</p> : null}
        <footer className="tb-cal-pop-f">
          {ev ? (
            <>
              <button type="button" className="tb-btn tb-cal-del" onClick={() => onDelete(ev)}>
                지우기
              </button>
              <span className="tb-grow" />
              <button type="button" className="tb-btn tb-btn-pri" onClick={() => onEdit(ev)}>
                고치기
              </button>
            </>
          ) : (
            <>
              {src?.[1] ? (
                <Link className="tb-link" href={src[1]}>
                  {src[2]}
                </Link>
              ) : null}
              <span className="tb-grow" />
              <button type="button" className="tb-btn" onClick={onClose}>
                닫기
              </button>
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- 만들기 · 고치기 ---------- */
export type EditInit = { ds: string; tm?: string; ev?: CalEv };
const hm = (s: string) => s.slice(11, 16);
const COLS = ['7', '1', '2', '3', '4', '5', '6', '8', '9', '10', '11'];

export function EditDlg({ init, google, onClose, onSaved }: { init: EditInit; google: boolean; onClose: () => void; onSaved: () => void }) {
  const ev = init.ev;
  const t0init =
    init.tm ??
    (() => {
      const h = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false })) % 24;
      return `${String(Math.min(22, h + 1)).padStart(2, '0')}:00`;
    })();
  const [title, setTitle] = useState(ev?.title ?? '');
  const [allDay, setAllDay] = useState(ev?.allDay ?? false);
  const [d0, setD0] = useState(ev ? ev.start.slice(0, 10) : init.ds);
  const [d1, setD1] = useState(ev ? ev.end.slice(0, 10) : init.ds);
  const [t0, setT0] = useState(ev && !ev.allDay ? hm(ev.start) : t0init);
  const [t1, setT1] = useState(
    ev && !ev.allDay ? hm(ev.end) : `${String(Math.min(23, Number(t0init.slice(0, 2)) + 1)).padStart(2, '0')}${t0init.slice(2)}`,
  );
  const [loc, setLoc] = useState(ev?.location ?? '');
  const [desc, setDesc] = useState(ev?.description ?? '');
  const [col, setCol] = useState(ev?.color ?? '7');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  // 옛 화면과 같은 저장 · 지우기
  const save = async () => {
    if (!title.trim()) return toast('제목을 넣어 주세요');
    const start = allDay ? d0 : `${d0}T${t0}`;
    const end = allDay ? d1 : `${d1}T${t1}`;
    if (end < start) return toast('끝나는 시간이 시작보다 빨라요');
    setBusy(true);
    try {
      const body = { title: title.trim(), allDay, start, end, location: loc, description: desc, color: col };
      const r = await api<CalEv>(ev ? `calendar/events/${ev.id}` : 'calendar/events', { method: ev ? 'PATCH' : 'POST', body });
      toast(r.syncError ? `저장했지만 구글 캘린더에는 못 넣었어요 · ${r.syncError}` : ev ? '일정을 고쳤어요' : '일정을 만들었어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!ev || !confirm(`'${ev.title}' 일정을 지울까요?`)) return;
    try {
      await api(`calendar/events/${ev.id}`, { method: 'DELETE' });
      toast('일정을 지웠어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return createPortal(
    <div className="tb tb-cal-layer is-dim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tb-cal-dlg" role="dialog" aria-modal="true" aria-labelledby="tb-cal-dlg-t">
        <header className="tb-cal-dlg-h">
          <h2 id="tb-cal-dlg-t">{ev ? '일정 고치기' : '새 일정'}</h2>
          <button type="button" className="tb-cal-x" aria-label="닫기" onClick={onClose}>
            <IcX />
          </button>
        </header>
        <input
          className="tb-in tb-cal-tin"
          placeholder="제목"
          aria-label="제목"
          value={title}
          autoFocus
          autoComplete="off"
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !busy && void save()}
        />
        <div className="tb-cal-fm">
          <span className="l">시작</span>
          <div className="tb-cal-dt">
            <DateField
              ariaLabel="시작 날짜"
              value={d0}
              onChange={(v) => {
                setD0(v);
                if (d1 < v) setD1(v);
              }}
            />
            {allDay ? null : <TimeField ariaLabel="시작 시간" value={t0} onChange={setT0} />}
            <label className="tb-cal-ck">
              <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
              종일
            </label>
          </div>
          <span className="l">끝</span>
          <div className="tb-cal-dt">
            <DateField ariaLabel="끝나는 날짜" min={d0} value={d1} onChange={setD1} />
            {allDay ? null : <TimeField ariaLabel="끝나는 시간" value={t1} onChange={setT1} />}
          </div>
          <label className="l" htmlFor="tb-cal-loc">
            장소
          </label>
          <input id="tb-cal-loc" className="tb-in" placeholder="장소 추가" value={loc} onChange={(e) => setLoc(e.target.value)} />
          <label className="l is-top" htmlFor="tb-cal-desc">
            설명
          </label>
          <textarea id="tb-cal-desc" className="tb-in tb-cal-ta" rows={3} placeholder="설명 추가" value={desc} onChange={(e) => setDesc(e.target.value)} />
          <span className="l">색</span>
          <div className="tb-cal-cols" role="radiogroup" aria-label="구글 캘린더 색">
            {COLS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={col === k}
                aria-label={GC_NAME[k]}
                title={GC_NAME[k]}
                style={{ background: GC_COL[k] }}
                onClick={() => setCol(k)}
              />
            ))}
            <span className="n">{GC_NAME[col] ?? ''}</span>
          </div>
        </div>
        {ev?.syncError ? <p className="tb-cal-warn">구글 캘린더에 반영하지 못했어요 · {ev.syncError}</p> : null}
        <footer className="tb-cal-dlg-f">
          {ev ? (
            <button type="button" className="tb-btn tb-cal-del" onClick={() => void del()}>
              지우기
            </button>
          ) : null}
          <span className="n">{google ? '저장하면 본사 구글 캘린더에도 똑같이 들어가요' : '구글 캘린더 연결 전이라 본사 콘솔에만 저장돼요'}</span>
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void save()}>
            저장
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
