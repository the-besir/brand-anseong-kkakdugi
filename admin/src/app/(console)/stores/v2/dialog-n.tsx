'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { DaumPostcode, postcodeHint, type PostcodeResult } from '@/components/daum-postcode';
import { PinMap, type PinPick } from '@/components/pin-map';
import { Ico, StLv } from './parts';
import { StoreSheet, type Can } from './sheet-n';
import {
  POS_LABEL,
  ROYALTY_LABEL,
  STATUS_LABEL,
  TYPE_LABEL,
  placeOf,
  posKey,
  short,
  toBody,
  type Draft,
  type RoyaltyType,
  type Store,
  type StoreStatus,
  type StoreType,
} from './model';

/* =====================================================================
 * 매장 정보 창 2차 (옛 StoreForm 과 같은 필드 · 같은 API: POST stores · PATCH stores/:id)
 *   - 있는 매장은 '보기'로 연다 (StoreSheet). 고칠 수 있는 사람은 '정보 고치기' → 입력칸
 *   - 새 매장 · 새 거래처는 바로 입력칸
 *   - 공용 Modal 은 옛 모양이라 2차 틀에 맞춰 이 화면 안에 따로 만든다 (발주 · 상권 2차와 같은 방식)
 * ===================================================================== */

function Dlg({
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
  /** 고치던 내용이 있으면 바깥을 눌러도 닫지 않는다 (닫기 · Esc 로만) */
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const back = document.activeElement as HTMLElement | null;
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      back?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (mounted) box.current?.focus();
  }, [mounted]);
  if (!mounted) return null;
  return createPortal(
    <div className="tb tb-stores-dlg" onPointerDown={(e) => e.target === e.currentTarget && !persist && onClose()}>
      <div ref={box} className="tb-stores-dlg-box" role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <header className="tb-stores-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {note ? <p>{note}</p> : null}
          </div>
          <button type="button" className="tb-stores-dlg-x" aria-label="닫기" onClick={onClose}>
            <Ico n="x" />
          </button>
        </header>
        <div className="tb-stores-dlg-b">{children}</div>
        {footer ? <footer className="tb-stores-dlg-f">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}

/** 정보 창: 보기 ↔ 고치기 */
export function StoreDialog({
  store,
  edit: startEdit,
  canWrite,
  can,
  td,
  onClose,
  onSaved,
}: {
  store: Draft;
  edit?: boolean;
  canWrite: boolean;
  can: Can;
  td: string;
  onClose: () => void;
  onSaved: (s: Store | null) => void;
}) {
  const isNew = !store.id;
  const [edit, setEdit] = useState(isNew || (!!startEdit && canWrite));
  const [f, setF] = useState<Draft>(() => ({ ...store, posVendor: posKey(store.posVendor) || store.posVendor || null }));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const partner = f.type === 'PARTNER';
  const { me } = useMe();
  // 매장 지우기는 대표 · 운영사만 (서버도 같은 기준으로 막는다)
  const canDelete = !isNew && canWrite && !!me && (!!me.user.full || me.user.kind === 'OPERATOR' || me.user.hqRole === 'ADMIN');
  const remove = async () => {
    const full = store.name ?? '';
    const name = short(store);
    const typed = window.prompt(
      `'${name}'을(를) 지우면 이 매장의 매출 · 리뷰 · 발주 · 청구 · 점검 · 계약서 · 연동 계정 기록이 모두 지워지고 되돌릴 수 없어요.\n시험 매장 정리용이에요. 지우려면 매장 이름을 똑같이 적어 주세요.`,
    );
    if (typed == null) return;
    if (typed.trim() !== name && typed.trim() !== full) return toast(`매장 이름이 달라서 지우지 않았어요. '${name}'라고 적어 주세요`);
    setBusy(true);
    try {
      await api(`stores/${store.id}/delete`, { body: { name: full } });
      toast(`${name}을(를) 지웠어요`);
      setDirty(false);
      onSaved(null);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const tryClose = () => {
    if (dirty && !window.confirm('고친 내용을 저장하지 않고 닫을까요?')) return;
    onClose();
  };

  const save = async () => {
    if (!f.name?.trim()) return toast('매장 이름을 넣어 주세요');
    setBusy(true);
    try {
      const r = await api<Store>(f.id ? `stores/${f.id}` : 'stores', { method: f.id ? 'PATCH' : 'POST', body: toBody({ ...f, name: f.name.trim() }) });
      toast(isNew ? `${short(f)}을 추가했어요` : '저장했어요');
      setDirty(false);
      onSaved(r && typeof r === 'object' && 'id' in r ? r : null);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!edit && store.id) {
    const s = store as Store;
    return (
      <Dlg
        title={
          <span className="tb-stores-dlg-t">
            {short(s)}
            <StLv st={s.status} />
          </span>
        }
        note={`${TYPE_LABEL[s.type]} · ${placeOf(s)} · ${s.code}`}
        onClose={onClose}
        footer={
          <>
            <span className="tb-stores-dlg-n">{canWrite ? '고친 내용은 발주 · 회계 · 계약서 화면에도 바로 쓰여요' : '보기 권한이라 고칠 수 없어요'}</span>
            <button type="button" className="tb-btn" onClick={onClose}>
              닫기
            </button>
            {canWrite ? (
              <button type="button" className="tb-btn tb-btn-pri" onClick={() => setEdit(true)}>
                <Ico n="pen" />
                정보 고치기
              </button>
            ) : null}
          </>
        }
      >
        <StoreSheet s={s} td={td} can={can} wide head={false} />
      </Dlg>
    );
  }

  return (
    <Dlg
      title={isNew ? (partner ? '거래처 추가' : '매장 추가') : `${short(store)} 정보 고치기`}
      note={isNew ? `${partner ? '거래처' : '매장'} 이름만 있어도 저장돼요. 나머지는 나중에 채워도 돼요` : '저장하면 발주 · 회계 · 계약서 화면에도 바로 쓰여요'}
      persist={dirty}
      onClose={tryClose}
      footer={
        <>
          {!isNew ? (
            <button
              type="button"
              className="tb-btn"
              onClick={() => {
                if (dirty && !window.confirm('고친 내용을 버리고 보기로 돌아갈까요?')) return;
                setF({ ...store, posVendor: posKey(store.posVendor) || store.posVendor || null });
                setDirty(false);
                setEdit(false);
              }}
            >
              보기로
            </button>
          ) : null}
          {canDelete ? (
            <button type="button" className="tb-btn tb-btn-text" style={{ color: 'var(--tb-risk, #d33)' }} disabled={busy} onClick={() => void remove()}>
              매장 지우기
            </button>
          ) : null}
          <span className="tb-stores-dlg-n">{dirty ? '고친 내용이 있어요' : ''}</span>
          <button type="button" className="tb-btn" onClick={tryClose}>
            취소
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy || !canWrite} onClick={() => void save()}>
            {busy ? '저장하는 중' : '저장'}
          </button>
        </>
      }
    >
      <StoreForm
        f={f}
        set={(p) => {
          setF((x) => ({ ...x, ...p }));
          setDirty(true);
        }}
        ro={!canWrite}
      />
    </Dlg>
  );
}

/* ---------- 입력칸 ---------- */
function Chips<T extends string>({ label, value, items, onChange, ro }: { label: string; value: T | undefined; items: [T, string][]; onChange: (v: T) => void; ro?: boolean }) {
  return (
    <div className="tb-stores-f">
      <span>{label}</span>
      <div className="tb-chips" role="group" aria-label={label}>
        {items.map(([k, l]) => (
          <button key={k || '_'} type="button" className="tb-chip" aria-pressed={value === k} disabled={ro} onClick={() => onChange(k)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

function StoreForm({ f, set, ro }: { f: Draft; set: (p: Draft) => void; ro: boolean }) {
  const partner = f.type === 'PARTNER';
  const inp = (k: keyof Store, label: string, o: { type?: string; ph?: string; wide?: boolean; hint?: string } = {}) => (
    <label className={`tb-stores-f ${o.wide ? 'is-wide' : ''}`}>
      <span>
        {label}
        {o.hint ? <em>{o.hint}</em> : null}
      </span>
      <input
        className="tb-in tb-stores-in"
        type={o.type ?? 'text'}
        value={(f[k] as string | number | null | undefined) ?? ''}
        placeholder={o.ph}
        readOnly={ro}
        onChange={(e) => set({ [k]: e.target.value } as Draft)}
      />
    </label>
  );
  const link = (k: 'place' | 'insta' | 'blog', label: string) => (
    <label className="tb-stores-f">
      <span>{label}</span>
      <input className="tb-in tb-stores-in" value={f.links?.[k] ?? ''} placeholder="https://" readOnly={ro} onChange={(e) => set({ links: { ...(f.links ?? {}), [k]: e.target.value } })} />
    </label>
  );
  return (
    <div className="tb-stores-form">
      <section>
        <h3>기본</h3>
        <div className="tb-stores-fg">
          {inp('name', partner ? '거래처 이름' : '매장 이름', { ph: partner ? '예: 바다수산 (쭈꾸미 납품)' : '예: 안성깍두기 판교역점', wide: true })}
          <Chips<StoreType> label="구분" value={f.type} ro={ro} items={(['DIRECT', 'FRANCHISE', 'PARTNER'] as StoreType[]).map((k) => [k, TYPE_LABEL[k]])} onChange={(v) => set({ type: v })} />
          <Chips<StoreStatus> label="상태" value={f.status} ro={ro} items={(['PREPARING', 'OPEN', 'CHECK', 'CLOSED'] as StoreStatus[]).map((k) => [k, STATUS_LABEL[k]])} onChange={(v) => set({ status: v })} />
          <AddrField f={f} set={set} ro={ro} />
          {inp('phone', partner ? '회사 전화' : '매장 전화', { type: 'tel' })}
          {inp('hours', '영업시간', { ph: '예: 11:00 - 22:00' })}
          {partner ? null : inp('region', '지역', { ph: '예: 안성', hint: '게시물 {지역}' })}
          {partner ? null : inp('hoods', '동네', { ph: '예: 아양동, 안성시내', hint: '게시물 {동네} · 쉼표로 여러 개' })}
          {inp('closeNote', '폐업 · 상태 메모', { wide: true, ph: '확인 필요 · 폐업일 때 이유를 적어 두면 목록에 보여요' })}
        </div>
      </section>

      <section>
        <h3>{partner ? '담당자' : '점주'}</h3>
        <div className="tb-stores-fg">
          {inp('ownerName', partner ? '담당자 이름' : '점주 이름')}
          {inp('ownerPhone', partner ? '담당자 연락처' : '점주 연락처', { type: 'tel', ph: '010-0000-0000' })}
          {inp('ownerEmail', partner ? '이메일' : '점주 이메일', { type: 'email', hint: partner ? undefined : '계약서 발송용', wide: true })}
        </div>
      </section>

      <section>
        <h3>계약 · 로열티</h3>
        <div className="tb-stores-fg">
          {inp('contractStart', partner ? '계약 시작일' : '가맹계약일', { type: 'date' })}
          {inp('contractEnd', '계약 만료일', { type: 'date' })}
          <Chips<RoyaltyType> label="로열티" value={f.royaltyType} ro={ro} items={(['RATE', 'FIXED', 'NONE'] as RoyaltyType[]).map((k) => [k, ROYALTY_LABEL[k]])} onChange={(v) => set({ royaltyType: v })} />
          {f.royaltyType === 'NONE' ? <p className="tb-stores-f is-note">로열티를 받지 않아요</p> : inp('royaltyValue', f.royaltyType === 'FIXED' ? '한 달 금액 (원)' : '매출 대비 비율 (%)', { type: 'number' })}
        </div>
      </section>

      <section>
        <h3>POS · 온라인</h3>
        <div className="tb-stores-fg">
          <Chips<string> label="POS" value={posKey(f.posVendor)} ro={ro} items={Object.entries(POS_LABEL) as [string, string][]} onChange={(v) => set({ posVendor: v })} />
          {inp('posStoreId', 'POS 매장 ID', { ph: '연동 후 입력' })}
          {link('place', '네이버 플레이스')}
          {link('insta', '인스타그램')}
          {link('blog', '블로그')}
        </div>
      </section>

      <section>
        <h3>
          사업자 정보
          <em>{partner ? '세금계산서를 받을 사업자' : '로열티 · 물류비 세금계산서를 이 사업자로 발행해요. 직영은 본사 법인(또는 종사업장) 번호'}</em>
        </h3>
        <div className="tb-stores-fg">
          {inp('bizNo', '사업자등록번호', { ph: '000-00-00000' })}
          {inp('bizName', '상호')}
          {inp('bizOwner', '대표자')}
          {inp('taxEmail', '세금계산서 이메일', { type: 'email' })}
          {inp('bizType', '업태', { ph: '예: 음식점업' })}
          {inp('bizItem', '종목', { ph: '예: 한식' })}
          {inp('bizAddress', '사업장 주소', { wide: true, hint: '매장 주소와 다를 때만' })}
        </div>
      </section>

      <section>
        <h3>메모</h3>
        <label className="tb-stores-f is-wide">
          <textarea className="tb-in tb-stores-in tb-stores-ta" aria-label="메모" placeholder="매장 특징 · 점주 요청 · 주의할 점" rows={3} value={f.note ?? ''} readOnly={ro} onChange={(e) => set({ note: e.target.value })} />
        </label>
        {f.aliases?.length ? <p className="tb-stores-f is-note">다른 이름 (발주 · 제때 등): {f.aliases.join(', ')}</p> : null}
      </section>
    </div>
  );
}

/* ---------- 주소: 직접 입력 · 주소 검색 · 지도에서 고르기 ---------- */
type Geo = { lat: number; lng: number };
function AddrField({ f, set, ro }: { f: Draft; set: (p: Draft) => void; ro: boolean }) {
  const [post, setPost] = useState(false);
  const [pin, setPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const closePost = useCallback(() => setPost(false), []);
  const closePin = useCallback(() => setPin(false), []);
  const has = f.lat != null && f.lng != null;

  // 주소 검색에서 고른 주소 → 좌표 (도로명으로 못 찾으면 지번으로 한 번 더)
  const fromPostcode = async (r: PostcodeResult) => {
    setPost(false);
    const address = r.buildingName ? `${r.address} (${r.buildingName})` : r.address;
    setBusy(true);
    try {
      let h: Geo | undefined;
      for (const a of [r.roadAddress, r.jibunAddress].filter(Boolean)) {
        h = (await api<Geo[]>(`stores/geo/geocode?q=${encodeURIComponent(a)}`))[0];
        if (h) break;
      }
      if (h) set({ address, lat: h.lat, lng: h.lng, geoPicked: true });
      else {
        set({ address, geoPicked: false });
        toast('이 주소의 위치를 찾지 못했어요. 지도에서 골라 주세요');
      }
    } catch (e) {
      set({ address, geoPicked: false });
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const fromPin = (p: PinPick) => {
    setPin(false);
    set({ address: p.address ?? f.address ?? '', lat: p.lat, lng: p.lng, geoPicked: true });
    if (!p.address) toast('이 자리의 주소를 읽지 못했어요. 주소 칸에 직접 적어 주세요');
  };

  return (
    <div className="tb-stores-f is-wide">
      <span>
        주소
        <em>{busy ? '위치를 찾는 중' : has ? `지도 위치 있음 (${f.lat!.toFixed(5)}, ${f.lng!.toFixed(5)})` : '지도 위치 없음 · 주소를 넣고 저장하면 그 주소로 찾아요'}</em>
      </span>
      <input
        className="tb-in tb-stores-in"
        value={f.address ?? ''}
        placeholder="주소 검색이나 지도에서 골라 주세요. 층 · 호수는 뒤에 적어도 돼요"
        readOnly={ro}
        onChange={(e) => set({ address: e.target.value })}
      />
      {ro ? null : (
        <div className="tb-stores-geo">
          <button type="button" className="tb-btn" onClick={() => setPost(true)} disabled={busy}>
            주소 검색
          </button>
          <button type="button" className="tb-btn" onClick={() => setPin(true)} disabled={busy}>
            지도에서 고르기
          </button>
          {has ? (
            <a className="tb-link" href={`https://map.naver.com/p/search/${f.lat},${f.lng}`} target="_blank" rel="noreferrer">
              지도로 확인
            </a>
          ) : null}
        </div>
      )}
      {post ? (
        <DaumPostcode
          q={postcodeHint(f.address)}
          onClose={closePost}
          onPick={(r) => void fromPostcode(r)}
          onError={(m) => {
            setPost(false);
            toast(m);
          }}
        />
      ) : null}
      {pin ? <PinMap geoBase="stores/geo" start={has ? { lat: f.lat!, lng: f.lng! } : null} address={f.address} onPick={fromPin} onClose={closePin} /> : null}
    </div>
  );
}
