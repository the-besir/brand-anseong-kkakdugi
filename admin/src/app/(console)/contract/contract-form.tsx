'use client';

import { useState } from 'react';
import { Modal, Select, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { phoneChange } from '@/lib/phone';
import {
  TEMPLATES,
  addDays,
  daysBetween,
  fieldsIn,
  phoneOk,
  previewDoc,
  roleFields,
  kstToday,
  toDto,
  type Contract,
  type SrvContract,
  type TplKey,
} from './doc';

export interface CStore {
  id: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  status: 'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';
  address: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
  contractStart: string | null;
  contractEnd: string | null;
}

/** 매장 정보로 계약서 항목 채우기 (기존 fillFromStore) */
function fillFromStore(c: Contract, s: CStore): Contract {
  const f: Record<string, string> = { ...c.fields, 점포명: s.name, 점포소재지: s.address ?? '' };
  if (s.ownerName) {
    f['가맹점 사장님명'] = s.ownerName;
    f['성명'] = s.ownerName;
  }
  return { ...c, fields: f };
}

/** 새 계약서 초안 (기존 contractForm) */
export function newDraft(tpl: TplKey, s: CStore | null): Contract {
  const t = TEMPLATES[tpl];
  const owner = { role: '을', name: s?.ownerName ?? '', phone: s?.ownerPhone ?? '', email: s?.ownerEmail ?? '' };
  const c: Contract = {
    title: t.title + (s ? ` - ${s.name}` : ''),
    kind: t.kind,
    body: t.body,
    storeId: s?.id ?? '',
    fields: { ...(t.defaults ?? {}) },
    tpl,
    signers: t.solo ? [owner] : [{ role: '갑', name: '주식회사 푸름에프엔비 (대표 김영진)', phone: '', email: 'anseongkkakdugi@gmail.com' }, owner],
  };
  c.fields['계약체결일'] = c.fields['계약체결일'] || kstToday();
  c.fields['계약일'] = kstToday();
  return s ? fillFromStore(c, s) : c;
}

/** 정보공개서 제공일 → 계약체결일 14일 숙고기간 확인 (기존 disclosureWarn) */
function DisclosureWarn({ c }: { c: Contract }) {
  const a = c.fields['정보공개서 제공일'];
  const b = c.fields['계약체결일'];
  if (!a || !b || (c.tpl !== 'franchise' && !/가맹계약서/.test(c.title))) return null;
  const d = daysBetween(a.replace(/\./g, '-'), b.replace(/\./g, '-'));
  if (Number.isNaN(d)) return null;
  return d < 14 ? (
    <div className="banner no" style={{ margin: '6px 0' }}>
      <div className="sm">
        정보공개서 제공일({a})부터 계약체결일({b})까지 <b>{d}일</b>입니다. 가맹사업법상 14일(변호사·가맹거래사 자문 시 7일)이 지나야 계약
        체결·가맹금 수령이 가능합니다.
      </div>
    </div>
  ) : (
    <div className="xs grn" style={{ margin: '4px 0' }}>
      정보공개서 제공 후 {d}일 경과 (14일 숙고기간 충족)
    </div>
  );
}

/** 전자계약 작성 팝업: 기존 renderCForm (양식 · 매장 자동 채움 · 항목 · 서명자 · 본문 · 미리보기) */
export function ContractForm({
  init,
  stores,
  onClose,
  onSaved,
}: {
  init: Contract;
  stores: CStore[];
  onClose: () => void;
  onSaved: (c: SrvContract) => void;
}) {
  const [c, setC] = useState<Contract>(init);
  const [busy, setBusy] = useState(false);
  const [storeSel, setStoreSel] = useState(init.storeId);
  const fl = fieldsIn(c.body);
  const rf = roleFields(c.body);
  const spots = (c.body.match(/\[\[서명:/g) ?? []).length;
  const setField = (k: string, v: string) => setC((x) => ({ ...x, fields: { ...x.fields, [k]: v } }));
  const setSigner = (i: number, k: 'role' | 'name' | 'phone' | 'email', v: string) =>
    setC((x) => ({ ...x, signers: x.signers.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));

  const pickTpl = (k: TplKey) => setC(newDraft(k, stores.find((s) => s.id === c.storeId) ?? null));
  const pickStore = (id: string) => {
    setStoreSel(id);
    if (id === '__new') {
      setC((x) => ({ ...x, storeId: '' }));
      return toast('신규 가맹점은 점포명 · 주소 · 사장님명을 직접 넣어주세요');
    }
    const s = stores.find((x) => x.id === id);
    if (!s) return setC((x) => ({ ...x, storeId: '' }));
    setC((x) => {
      const n = fillFromStore({ ...x, storeId: id }, s);
      n.signers = n.signers.map((o) =>
        o.role === '을' ? { ...o, name: s.ownerName || o.name, email: s.ownerEmail || o.email, phone: s.ownerPhone || o.phone } : o,
      );
      if (!/ - /.test(n.title)) n.title += ` - ${s.name}`;
      return n;
    });
  };

  const save = async () => {
    if (!c.title.trim()) return toast('제목을 입력하세요');
    const noName = c.signers.filter((s) => !s.role.trim() || !s.name.trim());
    if (noName.length) return toast(`서명자 ${noName.map((s) => s.role || '?').join(', ')}의 구분 · 이름을 넣어 주세요`);
    const a = c.fields['정보공개서 제공일'];
    const b = c.fields['계약체결일'];
    if (c.tpl === 'franchise' && a && b && daysBetween(a, b) < 14 && !confirm(`정보공개서 제공 후 ${daysBetween(a, b)}일밖에 안 됐습니다 (법정 숙고기간 14일). 그래도 저장할까요?`)) return;
    const noPhone = c.signers.filter((s) => s.role !== '갑' && !phoneOk(s.phone));
    if (
      noPhone.length &&
      !confirm(`${noPhone.map((s) => `${s.role} ${s.name || ''}`).join(', ')} 휴대폰 번호가 없어 카카오톡·문자 발송과 본인 확인을 할 수 없습니다. 그래도 저장할까요?`)
    )
      return;
    setBusy(true);
    try {
      const r = await api<SrvContract>(c.id ? `contracts/${c.id}` : 'contracts', { method: c.id ? 'PATCH' : 'POST', body: toDto(c) });
      toast('저장했어요');
      onSaved(r);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const endDefault = c.endDate || (c.tpl === 'franchise' && c.fields['계약체결일'] ? addDays(c.fields['계약체결일'], 365 * 3 - 1) : '');

  return (
    <Modal
      wide
      onClose={onClose}
      title={c.id ? '계약서 수정' : '새 전자계약'}
      footer={
        <>
          <button className="btn pri" onClick={save} disabled={busy}>
            {busy ? '저장 중…' : '저장'}
          </button>
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
          <span className="grow" />
          <button className="btn sm" onClick={() => previewDoc(c)}>
            미리보기
          </button>
        </>
      }
    >
      <div className="fg">
        {!c.id && (
          <div>
            <label>양식</label>
            <div className="seg">
              {(Object.keys(TEMPLATES) as TplKey[]).map((k) => (
                <button key={k} className={c.tpl === k ? 'on' : ''} onClick={() => pickTpl(k)}>
                  {TEMPLATES[k].title.replace('안성깍뚜기 ', '')}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="fg fg3">
          <div>
            <label>제목</label>
            <input value={c.title} onChange={(e) => setC((x) => ({ ...x, title: e.target.value }))} />
          </div>
          <div>
            <label>구분</label>
            <input value={c.kind} readOnly title="양식에 따라 정해져요" />
          </div>
          <div>
            <label>매장 (선택하면 자동 채움)</label>
            <Select<string>
              value={storeSel}
              placeholder="선택 안 함"
              options={[
                { value: '', label: '선택 안 함' },
                ...stores.map((s) => ({ value: s.id, label: s.name + (s.status === 'CLOSED' ? ' (폐업)' : '') })),
                { value: '__new', label: '+ 신규 가맹점 (아직 매장 없음)' },
              ]}
              onChange={pickStore}
            />
          </div>
        </div>
        <div>
          <label>본사가 채울 항목 · {fl.length}개</label>
          <div className="fg fg3">
            {fl.map((k) => (
              <div key={k}>
                <label className="xs">{k}</label>
                <input type={/일$/.test(k) ? 'date' : undefined} value={c.fields[k] ?? ''} onChange={(e) => setField(k, e.target.value)} />
              </div>
            ))}
          </div>
          <DisclosureWarn c={c} />
        </div>
        <div className="note">
          서명자가 서명할 때 직접 채우는 칸: {rf.length ? rf.join(', ') : '없음'} · 서명란 {spots}곳 (갑 {(c.body.match(/\[\[서명:갑\]\]/g) ?? []).length} · 을{' '}
          {(c.body.match(/\[\[서명:을\]\]/g) ?? []).length})
        </div>
        <div>
          <label>서명자 · 카카오톡/문자는 휴대폰 번호로 갑니다 (번호 뒤 4자리가 본인 확인 번호)</label>
          {c.signers.map((s, i) => (
            <div key={i} className="fg" style={{ gridTemplateColumns: '60px 1.3fr 1fr 1fr 32px', marginBottom: 6 }}>
              <input value={s.role} onChange={(e) => setSigner(i, 'role', e.target.value)} />
              <input value={s.name} onChange={(e) => setSigner(i, 'name', e.target.value)} placeholder="이름/회사" />
              <input value={s.phone ?? ''} onChange={(e) => setSigner(i, 'phone', phoneChange(e, s.phone ?? ''))} placeholder="휴대폰 010-" inputMode="tel" maxLength={13} />
              <input value={s.email ?? ''} onChange={(e) => setSigner(i, 'email', e.target.value)} placeholder="이메일 (선택)" />
              <button className="btn sm ghost" onClick={() => setC((x) => ({ ...x, signers: x.signers.filter((_, j) => j !== i) }))}>
                ×
              </button>
            </div>
          ))}
          <button className="btn sm" onClick={() => setC((x) => ({ ...x, signers: [...x.signers, { role: '병', name: '', phone: '' }] }))}>
            + 서명자
          </button>
        </div>
        <details>
          <summary className="sm mut" style={{ cursor: 'pointer' }}>
            본문 보기 ({c.body.length.toLocaleString('ko-KR')}자)
          </summary>
          <textarea style={{ minHeight: 260, fontSize: 12, marginTop: 8 }} value={c.body} readOnly />
          <div className="xs mut">
            {'본문은 회사 원본 양식 그대로 쓰고, 바꿀 내용은 위 항목(특약사항 등)에 넣어요. {{항목}} = 본사가 채움 · {{을:항목}} = 을이 서명 때 입력 · [[서명:을]] = 을 서명란'}
          </div>
        </details>
        <div className="fg fg3">
          <div>
            <label>계약 시작일 (관리용)</label>
            <input
              type="date"
              value={c.startDate ?? c.fields['계약체결일'] ?? ''}
              onChange={(e) => setC((x) => ({ ...x, startDate: e.target.value }))}
            />
          </div>
          <div>
            <label>계약 종료일 (만료 알림)</label>
            <input type="date" value={endDefault} onChange={(e) => setC((x) => ({ ...x, endDate: e.target.value }))} />
          </div>
        </div>
      </div>
    </Modal>
  );
}
