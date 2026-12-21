'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { CONN_KINDS, connLabels, type ConnField, type ConnKind } from '@the-besir/shared';
import { TbSelect, toast, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOperator } from '@/components/openub-login';
import { storeShort } from '@/design/brand';
import { FIELD_UI, KIND_HINT, LV_TONE, TOKEN_HREF, kindLabel, lvOf, statusLabel, tokenOnly, whereOf, agoText, type Conn, type Form, type Store } from './model';

/**
 * 연동 2차 팝업. 공용 Modal 은 옛 모양이라 2차 틀에 맞춰 따로 만든다 (발주 · 매장 점검 2차 팝업과 같은 생김새).
 *  - body 에 붙여 헤더 위로 띄운다. 바깥을 누르거나 Esc 를 누르면 닫힌다 (적던 내용이 있으면 바깥 누르기로는 안 닫힌다)
 *  - 제목 줄 · 내용 · 버튼 줄. 안의 선택 상자 목록이 잘리지 않게 내용은 넘쳐도 보이게 두고, 바깥 판이 스크롤한다
 */
export function ConnDialog({
  title,
  note,
  footer,
  onClose,
  persist,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  persist?: boolean;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const tid = useId();
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    setMounted(true);
    // 안의 선택 상자가 열려 있으면 Esc 는 그 상자만 닫는다
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || box.current?.querySelector('.tb-pop')) return;
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const back = document.activeElement as HTMLElement | null;
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prev;
      back?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (mounted) box.current?.focus();
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <div className="tb tb-conn-dlg" onPointerDown={(e) => e.target === e.currentTarget && !persist && onClose()}>
      <div ref={box} className="tb-conn-dlg-box" role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <header className="tb-conn-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {note ? <p>{note}</p> : null}
          </div>
          <button type="button" className="tb-conn-dlg-x" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="tb-conn-dlg-b">{children}</div>
        {footer ? <footer className="tb-conn-dlg-f">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}

const ALL_KINDS = (Object.keys(CONN_KINDS) as ConnKind[]).map((k) => ({ value: k, label: CONN_KINDS[k].label }));

/** 계정 추가 · 수정. 옛 화면 ConnForm 과 같은 값을 같은 API(PUT connections)로 저장한다 */
export function ConnFormN({
  form,
  stores,
  onClose,
  onSaved,
  side,
}: {
  form: Form;
  stores: Store[];
  onClose: () => void;
  onSaved: (c: Conn) => void;
  /** 수정일 때 버튼 줄 왼쪽에 둘 것 (받기 · 지우기). 매장별 묶기(B)처럼 줄에 버튼이 없는 모양에서도 모든 일을 할 수 있게 */
  side?: ReactNode;
}) {
  const [f, setF] = useState(form);
  // 오픈업은 운영사(더비서) 계정: 운영사에게만 고를 수 있게
  const operator = useOperator();
  const kindOpts: TbOption[] = operator ? ALL_KINDS : ALL_KINDS.filter((o) => o.value !== 'openub');
  const [busy, setBusy] = useState(false);
  const pw = useRef<HTMLInputElement>(null);
  const def = CONN_KINDS[f.kind];
  const scope = def.scope === 'hq' ? 'hq' : f.scope;
  const lab = connLabels(f.kind);
  const prev = f.prev;
  const dirty = f.username !== form.username || !!f.password || JSON.stringify(f.config) !== JSON.stringify(form.config) || f.kind !== form.kind || f.scope !== form.scope;
  const fields = (def.fields as readonly ConnField[]).filter((fd) => !(fd.storeOnly && scope === 'hq'));

  // 끊긴 계정을 고치러 들어오면 비밀번호 칸부터
  useEffect(() => {
    if (form.isNew || !prev || lvOf(prev) !== 'bad' || tokenOnly(prev)) return;
    // 팝업 틀이 먼저 자리를 잡고 자기에게 초점을 준 뒤에 옮긴다
    const t = setTimeout(() => pw.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [form.isNew, prev]);

  const storeOpts: TbOption[] = [
    { value: '', label: '매장 고르기' },
    ...(def.scope === 'any' ? [{ value: 'hq', label: '본사' }] : []),
    ...stores.map((s) => ({ value: s.id, label: storeShort(s.name) })),
  ];

  const save = async () => {
    if (!scope) return toast('매장을 골라 주세요');
    if (!f.username.trim()) return toast(`${lab.user}를 넣어 주세요`);
    if (f.kind === 'pos_api' && !/^https?:\/\//.test((f.config.url ?? '').trim())) return toast('API 주소는 https:// 로 시작해요');
    setBusy(true);
    try {
      const c = await api<Conn>('connections', {
        method: 'PUT',
        body: { kind: f.kind, scope, username: f.username.trim(), password: f.password || undefined, config: f.config },
      });
      toast('저장했어요. 다음 수집 때 로그인을 확인해요.');
      onSaved(c);
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <ConnDialog
      title={f.isNew ? '계정 추가' : `${def.label} 계정 수정`}
      note={f.isNew ? '아이디 · 비밀번호는 수집하는 맥이 로그인할 때만 풀어 써요' : `${prev ? whereOf(prev) : ''} · ${prev ? `마지막 확인 ${agoText(prev.checkedAt)}` : ''}`}
      onClose={onClose}
      persist={dirty}
      footer={
        <>
          {side && !f.isNew ? <span className="tb-conn-dlg-side">{side}</span> : null}
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void save()}>
            {busy ? '저장하는 중' : '저장'}
          </button>
        </>
      }
    >
      {prev && lvOf(prev) !== 'ok' ? (
        <div className={`tb-conn-dlg-st is-${LV_TONE[lvOf(prev)]}`}>
          <span className={`tb-lv is-${LV_TONE[lvOf(prev)]}`}>{statusLabel(prev.status)}</span>
          <p>
            {prev.message ?? '다음 수집 때 확인해요'}
            {tokenOnly(prev) ? (
              <>
                {' '}
                토큰은 <Link className="tb-link" href={TOKEN_HREF}>마케팅 › 계정 · 로그인</Link>에서 바꿔요.
              </>
            ) : null}
          </p>
        </div>
      ) : null}

      <div className="tb-conn-fg">
        <div className="tb-conn-f">
          <span>서비스</span>
          {f.isNew ? (
            <TbSelect label="서비스" value={f.kind} options={kindOpts} onChange={(k) => setF({ ...f, kind: k as ConnKind, scope: '', config: {} })} searchable />
          ) : (
            <p className="tb-conn-ro">{def.label}</p>
          )}
        </div>
        <div className="tb-conn-f">
          <span>매장</span>
          {def.scope === 'hq' ? (
            <p className="tb-conn-ro">본사 (전체 매장 공통)</p>
          ) : f.isNew ? (
            <TbSelect label="매장" value={f.scope} options={storeOpts} onChange={(s) => setF({ ...f, scope: s })} searchable />
          ) : (
            <p className="tb-conn-ro">{prev ? whereOf(prev) : f.scope}</p>
          )}
        </div>
      </div>
      <p className="tb-conn-hint">{KIND_HINT[f.kind] ?? kindLabel(f.kind)}</p>

      {fields.map((fd) => (
        <div key={fd.key} className="tb-conn-f">
          <span>{FIELD_UI[fd.key]?.label ?? fd.label}{fd.optional ? <em> · 비워 둬도 돼요</em> : null}</span>
          {fd.options ? (
            <div className="tb-chips" role="group" aria-label={FIELD_UI[fd.key]?.label ?? fd.label}>
              {fd.options.map((o) => (
                <button key={o.value} type="button" className="tb-chip" aria-pressed={f.config[fd.key] === o.value} onClick={() => setF({ ...f, config: { ...f.config, [fd.key]: o.value } })}>
                  {o.label}
                </button>
              ))}
            </div>
          ) : (
            <input
              className="tb-in"
              value={f.config[fd.key] ?? ''}
              placeholder={FIELD_UI[fd.key]?.ph}
              onChange={(e) => setF({ ...f, config: { ...f.config, [fd.key]: e.target.value } })}
            />
          )}
        </div>
      ))}

      <div className="tb-conn-fg">
        <label className="tb-conn-f">
          <span>{lab.user}</span>
          <input className="tb-in" autoComplete="off" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
        </label>
        {f.kind !== 'openub' ? (
          <label className="tb-conn-f">
            <span>
              {lab.secret}
              {!f.isNew && prev ? <em> · {prev.hasPassword ? '저장돼 있어요' : '저장된 값 없음'}</em> : null}
            </span>
            <input
              ref={pw}
              className="tb-in"
              type="password"
              autoComplete="new-password"
              placeholder={f.isNew ? '' : prev?.hasPassword ? '바꿀 때만 입력' : '넣어 주세요'}
              value={f.password}
              onChange={(e) => setF({ ...f, password: e.target.value })}
            />
          </label>
        ) : null}
      </div>
      {f.kind !== 'openub' ? <p className="tb-conn-safe">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
        {lab.secret}는 암호화해 저장하고, 화면 · 기록 어디에도 다시 보여 주지 않아요.
      </p> : null}
    </ConnDialog>
  );
}

/** 지우기 확인 (옛 화면의 confirm 문구 그대로) */
export function ConnDelete({ c, onClose, onDone }: { c: Conn; onClose: () => void; onDone: (c: Conn) => void }) {
  const [busy, setBusy] = useState(false);
  const del = async () => {
    setBusy(true);
    try {
      await api(`connections/${c.id}`, { method: 'DELETE' });
      toast('연동 정보를 지웠어요.');
      onDone(c);
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <ConnDialog
      title="계정을 지울까요?"
      note={`${kindLabel(c.kind)} · ${whereOf(c)} · ${c.username ?? '아이디 없음'}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="tb-btn tb-conn-btn-del" disabled={busy} onClick={() => void del()}>
            지우기
          </button>
        </>
      }
    >
      <p className="tb-conn-dlg-t">저장된 비밀번호도 같이 지워지고, 이 계정으로 하던 수집이 멈춰요.</p>
    </ConnDialog>
  );
}
