'use client';

import { useState } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { ACCOUNT_BODY, CKIND, promoBody, type CKind, type Detail, type PromoMeta, type Store } from '../notice-lib';
import { NoticeDialog } from './dialog-n';
import { DateField } from '@/components/date-field';

/* =====================================================================
 * 공지 쓰기 · 필수품목 협의 · 동의서 만들기 · 고치기 (옛 NoticeEditor 의 2차 모양)
 *   저장은 옛 것 그대로: 새로 = POST notices, 고치기 = PATCH notices/:id (종류는 바꾸지 않음)
 *   받는 매장: '전체 매장' 또는 매장 칩을 눌러 고르기
 * ===================================================================== */

export function EditN({ n, stores, onClose, onSaved }: { n: Partial<Detail>; stores: Store[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Partial<Detail>>({ ...n, storeIds: n.storeIds ?? [] });
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const set = <K extends keyof Detail>(k: K, v: Detail[K]) => {
    setDirty(true);
    setF((x) => ({ ...x, [k]: v }));
  };
  const meta = f.meta ?? {};
  const setMeta = (k: keyof PromoMeta, v: string) => {
    setDirty(true);
    setF((x) => ({ ...x, meta: { ...(x.meta ?? {}), [k]: v } }));
  };
  const promo = f.type === 'CONSENT' && (f.consentKind === 'AD' || f.consentKind === 'PROMO');
  const franchise = stores.filter((s) => s.type === 'FRANCHISE');
  const picked = f.storeIds ?? [];

  const save = async () => {
    if (!f.title?.trim()) return toast('제목을 넣어 주세요');
    if (!f.body?.trim()) return toast('내용을 넣어 주세요');
    if (!f.allStores && !f.storeIds?.length) return toast('받는 매장을 골라 주세요');
    setBusy(true);
    const body = {
      type: f.type,
      title: f.title,
      body: f.body,
      allStores: !!f.allStores,
      storeIds: f.allStores ? [] : f.storeIds,
      startsAt: f.startsAt || null,
      endsAt: f.endsAt || null,
      consentKind: f.type === 'CONSENT' ? f.consentKind : undefined,
      meta: promo ? f.meta : undefined,
    };
    try {
      if (f.id) await api(`notices/${f.id}`, { method: 'PATCH', body: { ...body, type: undefined, consentKind: undefined } });
      else await api('notices', { body });
      toast(f.id ? '고쳤어요' : '점주 앱에 올리고 알렸어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const title = f.id ? `${f.type === 'NEGOTIATION' ? '협의 안내' : f.type === 'CONSENT' ? '동의서' : '공지'} 고치기` : f.type === 'NEGOTIATION' ? '필수품목 거래조건 변경 협의' : f.type === 'CONSENT' ? '동의서 만들기' : '공지 쓰기';
  const note =
    f.type === 'NEGOTIATION'
      ? '바꾸려는 조건 · 이유 · 협의 기간을 알리고, 의견을 들은 뒤 결과를 다시 알려요'
      : f.type === 'CONSENT'
        ? '점주가 점주 앱에서 이름 · 생년월일 · 연락처와 손 서명으로 동의해요'
        : '점주 앱 공지 탭에 올라가고 알림이 가요. 매장마다 확인했는지 볼 수 있어요';

  return (
    <NoticeDialog
      title={title}
      note={note}
      size="m"
      persist={dirty}
      onClose={onClose}
      footer={
        <>
          <span className="tb-notice-grow" />
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void save()}>
            {f.id ? '저장' : '점주 앱에 올리기'}
          </button>
        </>
      }
    >
      <div className="tb-notice-form">
        {f.type === 'CONSENT' && !f.id ? (
          <div className="tb-notice-f">
            <span>동의서 종류</span>
            <div className="tb-chips" role="group" aria-label="동의서 종류">
              {(Object.keys(CKIND) as CKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  className="tb-chip"
                  aria-pressed={(f.consentKind ?? 'PROMO') === k}
                  onClick={() => {
                    setDirty(true);
                    setF((x) => ({ ...x, consentKind: k, ...(k === 'ACCOUNT' ? { title: '매장 계정 사용 동의서', body: ACCOUNT_BODY } : {}) }));
                  }}
                >
                  {CKIND[k]}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {promo ? (
          <div className="tb-notice-fs">
            <p className="tb-notice-tip">
              점주가 비용을 일부라도 내는 광고 · 판촉은 <b>전체 가맹점({franchise.length}곳)의 광고 50% · 판촉 70% 이상</b>에게 미리 동의를 받아야 해요. 동의서에는 행사 이름 ·
              기간 · 점주 분담 비율 · 분담 한도가 꼭 들어가야 해요.
            </p>
            <div className="tb-notice-g3">
              <label className="tb-notice-f is-wide">
                <span>행사 이름</span>
                <input className="tb-in" value={meta.event ?? ''} placeholder="예: 12월 2인 볶음밥 무료" onChange={(e) => setMeta('event', e.target.value)} />
              </label>
              <label className="tb-notice-f">
                <span>실시 시작</span>
                <DateField ariaLabel="시작일" clearable value={meta.from ?? ''} onChange={(v) => setMeta('from', v)} />
              </label>
              <label className="tb-notice-f">
                <span>실시 끝</span>
                <DateField ariaLabel="끝나는 날" clearable value={meta.to ?? ''} onChange={(v) => setMeta('to', v)} />
              </label>
              <label className="tb-notice-f">
                <span>점주 분담 비율 (%)</span>
                <input className="tb-in" inputMode="numeric" value={meta.rate ?? ''} onChange={(e) => setMeta('rate', e.target.value.replace(/\D/g, ''))} />
              </label>
              <label className="tb-notice-f">
                <span>분담 한도 (1곳당, 원)</span>
                <input className="tb-in" inputMode="numeric" value={meta.limit ?? ''} onChange={(e) => setMeta('limit', e.target.value.replace(/\D/g, ''))} />
              </label>
              <label className="tb-notice-f">
                <span>예상 총비용 (원, 선택)</span>
                <input className="tb-in" inputMode="numeric" value={meta.cost ?? ''} onChange={(e) => setMeta('cost', e.target.value.replace(/\D/g, ''))} />
              </label>
            </div>
            <div className="tb-notice-fa">
              <button
                type="button"
                className="tb-btn"
                onClick={() => {
                  setDirty(true);
                  setF((x) => ({
                    ...x,
                    title: x.title || `[${x.consentKind === 'AD' ? '광고' : '판촉'} 동의] ${meta.event ?? ''}`,
                    body: promoBody(x.consentKind as 'AD' | 'PROMO', meta) + (x.body?.split('행사 내용:\n')[1] ?? ''),
                  }));
                }}
              >
                위 조건으로 본문 채우기
              </button>
            </div>
          </div>
        ) : null}

        <label className="tb-notice-f">
          <span>제목</span>
          <input className="tb-in" value={f.title ?? ''} onChange={(e) => set('title', e.target.value)} />
        </label>

        {f.type !== 'GENERAL' ? (
          <div className="tb-notice-g3">
            {f.type === 'NEGOTIATION' ? (
              <label className="tb-notice-f">
                <span>협의 시작</span>
                <DateField ariaLabel="시작일" clearable value={f.startsAt ?? ''} onChange={(v) => set('startsAt', v)} />
              </label>
            ) : null}
            <label className="tb-notice-f">
              <span>{f.type === 'NEGOTIATION' ? '협의 마감' : '동의 마감'}</span>
              <DateField ariaLabel="끝나는 날" clearable value={f.endsAt ?? ''} onChange={(v) => set('endsAt', v)} />
            </label>
          </div>
        ) : null}

        <label className="tb-notice-f">
          <span>내용</span>
          <textarea className="tb-in tb-notice-ta" rows={10} value={f.body ?? ''} onChange={(e) => set('body', e.target.value)} />
        </label>

        {f.consentKind === 'ACCOUNT' && f.type === 'CONSENT' ? (
          <p className="tb-notice-tip">
            초안이에요. 지금 서비스 구조(본사 서버에 암호화 보관, 정해진 조회 · 답글에만 사용)에 맞췄어요. 실제로 쓰는 계정 · 목적과 맞는지 확인하고 필요하면 법률 검토 후 보내
            주세요.
          </p>
        ) : null}
        {f.type === 'NEGOTIATION' ? (
          <ol className="tb-notice-tip tb-notice-law">
            <li>바꾸는 내용 · 이유 · 근거와 협의 기간 · 방법을 충분한 기간을 두고 알려요</li>
            <li>점주 의견을 들어요 (점주 앱 의견 · 방문 · 전화)</li>
            <li>결과(의견별 본사 입장 · 판단 근거 · 결정된 조건)를 바꾸기 전에 다시 알려요</li>
          </ol>
        ) : null}

        <div className="tb-notice-f">
          <span>받는 매장</span>
          <div className="tb-chips" role="group" aria-label="받는 매장">
            <button type="button" className="tb-chip" aria-pressed={!!f.allStores} onClick={() => set('allStores', true)}>
              전체 매장 {stores.length}곳
            </button>
            <button type="button" className="tb-chip" aria-pressed={!f.allStores} onClick={() => set('allStores', false)}>
              골라서 보내기{!f.allStores && picked.length ? ` ${picked.length}곳` : ''}
            </button>
          </div>
          {f.allStores ? (
            <p className="tb-notice-hint">운영 중인 직영 · 가맹 매장 모두에게 가요</p>
          ) : (
            <div className="tb-notice-picks" role="group" aria-label="매장 고르기">
              {stores.map((s) => {
                const on = picked.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set('storeIds', on ? picked.filter((x) => x !== s.id) : [...picked, s.id])}
                  >
                    {storeShort(s.name)}
                    {s.type === 'DIRECT' ? <em>직영</em> : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </NoticeDialog>
  );
}
