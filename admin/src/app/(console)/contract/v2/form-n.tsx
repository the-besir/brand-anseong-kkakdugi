'use client';

import { useCallback, useMemo, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { Icon, TbSelect, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { phoneChange } from '@/lib/phone';
import { newDraft, type CStore } from '../contract-form';
import {
  TEMPLATES,
  addDays,
  daysBetween,
  fieldsIn,
  phoneOk,
  previewDoc,
  roleFields,
  toDto,
  type Contract,
  type SrvContract,
  type TplKey,
} from '../doc';
import { dot, nameOf } from './model';
import { Ask, ContractDialog } from './dialog-n';
import { Paper, fieldId, jumpTo, parseDoc, spotsOf } from './paper-n';
import './form-n.css';
import { DateField } from '@/components/date-field';

/* =====================================================================
 * 계약서 2차 — 새 전자계약 · 계약서 수정 팝업 (옛 ContractForm 과 같은 일 · 같은 API)
 *   이 팝업에서 가장 먼저 알아야 하는 것: "보내기 전에 빠진 것이 있나" 와 "문서가 어떻게 보일까"
 *   그래서 맨 위에 '저장 전에 볼 것'(빈칸 · 휴대폰 · 숙려 기간 · 기간)을 두고, 문서를 옆에서 바로 보여 준다.
 *   선택지 contract_pop: A 문서 옆에서 쓰기 · B 단계로 나눠 쓰기 · C 문서에 바로 쓰기
 *   저장: POST contracts (새로) · PATCH contracts/:id (수정). 옛 confirm() 두 가지는 버튼 줄에서 묻는다.
 * ===================================================================== */

/** 항목 묶음: 문서를 읽는 순서대로 (없는 항목은 '그 밖의 항목') */
const GROUPS: [string, string[]][] = [
  ['상대', ['점포명', '가맹점 사장님명', '점포소재지', '성명', '관계(직원/협력업체)', '갑', '을']],
  ['날짜 · 조건', ['계약체결일', '계약 형태', '정보공개서 제공일', '제공 방법', '계약일', '계약 시작일', '계약 종료일', '영업지역', '목적']],
  ['돈', ['가입비', '교육비', '계약이행보증금', '로열티', '금액', '가맹비 비고']],
  ['특약', ['특약사항']],
];
const KINDS = ['신규', '갱신', '양수도', '명의변경'];
const TPL_NOTE: Record<TplKey, string> = {
  franchise: '점주와 본사가 서명',
  disclosure: '예비 점주만 서명',
  nda: '직원 · 협력업체만 서명',
  blank: '두 사람이 서명',
};
const tplName = (k: TplKey) => TEMPLATES[k].title.replace('안성깍뚜기 ', '').replace('가맹계약서·', '');

/** 매장 정보로 계약서 항목 채우기 (옛 fillFromStore 와 같음) */
function fillFromStore(c: Contract, s: CStore): Contract {
  const f: Record<string, string> = { ...c.fields, 점포명: s.name, 점포소재지: s.address ?? '' };
  if (s.ownerName) {
    f['가맹점 사장님명'] = s.ownerName;
    f['성명'] = s.ownerName;
  }
  return { ...c, fields: f };
}

type Tone = 'ok' | 'warn' | 'risk';
interface Chk {
  k: string;
  tone: Tone;
  text: string;
  /** 누르면 그 칸으로 */
  go?: string;
}

/* ---------- 상태 · 처리 (옛 ContractForm 의 함수를 그대로 옮김) ---------- */
function useForm(init: Contract, stores: CStore[], onSaved: (r: SrvContract) => void) {
  const [c, setC] = useState<Contract>(init);
  const [busy, setBusy] = useState(false);
  const [storeSel, setStoreSel] = useState(init.storeId);
  const [active, setActive] = useState('');
  const [ask, setAsk] = useState<string[] | null>(null);
  const fl = useMemo(() => fieldsIn(c.body), [c.body]);
  const rf = useMemo(() => roleFields(c.body), [c.body]);
  const lines = useMemo(() => parseDoc(c.body), [c.body]);
  const spots = useMemo(() => spotsOf(lines), [lines]);
  const touch = () => setAsk(null);
  const setField = useCallback((k: string, v: string) => {
    touch();
    setC((x) => ({ ...x, fields: { ...x.fields, [k]: v } }));
  }, []);
  const setSigner = (i: number, k: 'role' | 'name' | 'phone' | 'email', v: string) => {
    touch();
    setC((x) => ({ ...x, signers: x.signers.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));
  };
  const addSigner = () => {
    touch();
    setC((x) => ({ ...x, signers: [...x.signers, { role: '병', name: '', phone: '' }] }));
  };
  const dropSigner = (i: number) => {
    touch();
    setC((x) => ({ ...x, signers: x.signers.filter((_, j) => j !== i) }));
  };
  const setTitle = (v: string) => {
    touch();
    setC((x) => ({ ...x, title: v }));
  };
  const pickTpl = (k: TplKey) => {
    touch();
    setC(newDraft(k, stores.find((s) => s.id === c.storeId) ?? null));
  };
  const pickStore = (id: string) => {
    touch();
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

  // 기간: 옛 화면처럼 시작일 = 계약체결일, 가맹계약 종료일 = 체결일부터 3년. 2차는 보이는 값을 그대로 저장한다
  const start = c.startDate ?? c.fields['계약체결일'] ?? '';
  const end = c.endDate || (c.tpl === 'franchise' && c.fields['계약체결일'] ? addDays(c.fields['계약체결일'], 365 * 3 - 1) : '');
  const setStart = (v: string) => {
    touch();
    setC((x) => ({ ...x, startDate: v }));
  };
  const setEnd = (v: string) => {
    touch();
    setC((x) => ({ ...x, endDate: v }));
  };

  // 숙려 기간 (옛 DisclosureWarn 과 같은 조건 · 같은 계산)
  const a = c.fields['정보공개서 제공일'];
  const b = c.fields['계약체결일'];
  const showGap = !!a && !!b && (c.tpl === 'franchise' || /가맹계약서/.test(c.title));
  const gap = showGap ? daysBetween(a.replace(/\./g, '-'), b.replace(/\./g, '-')) : NaN;

  const empty = fl.filter((k) => !c.fields[k]?.trim());
  const noName = c.signers.filter((s) => !s.role.trim() || !s.name.trim());
  const noPhone = c.signers.filter((s) => s.role !== '갑' && !phoneOk(s.phone));
  const checks: Chk[] = [
    c.title.trim() ? { k: 'title', tone: 'ok', text: '제목을 정했어요' } : { k: 'title', tone: 'risk', text: '제목이 비어 있어요', go: 'tb-contract-f-title' },
    empty.length
      ? { k: 'fields', tone: 'warn', text: `본사가 채울 항목 ${fl.length}칸 중 ${empty.length}칸이 비어 있어요 · ${empty.slice(0, 3).join(', ')}${empty.length > 3 ? ' …' : ''}`, go: `tb-contract-f-${empty[0]}` }
      : { k: 'fields', tone: 'ok', text: `본사가 채울 항목 ${fl.length}칸을 모두 채웠어요` },
    noName.length
      ? { k: 'signer', tone: 'risk', text: `서명자 ${noName.map((s) => s.role || '?').join(', ')}의 구분 · 이름이 비어 있어요`, go: 'tb-contract-f-signers' }
      : noPhone.length
        ? { k: 'signer', tone: 'warn', text: `${noPhone.map((s) => `${s.role} ${s.name}`.trim()).join(', ')} 휴대폰 번호가 없어 카카오톡 · 문자와 본인 확인을 못 해요`, go: 'tb-contract-f-signers' }
        : { k: 'signer', tone: 'ok', text: `서명자 ${c.signers.length}명 · 휴대폰 번호까지 있어요` },
    ...(showGap && !Number.isNaN(gap)
      ? [
          gap < 14
            ? ({ k: 'gap', tone: 'risk', text: `정보공개서 제공(${dot(a)}) 후 ${gap}일에 계약해요. 14일(자문 받으면 7일)이 지나야 계약 · 가맹금 받기가 돼요`, go: 'tb-contract-f-계약체결일' } as Chk)
            : ({ k: 'gap', tone: 'ok', text: `정보공개서 제공 후 ${gap}일 · 14일 숙려 기간을 채웠어요` } as Chk),
        ]
      : []),
    end
      ? { k: 'end', tone: 'ok', text: `계약 기간 ${dot(start) || '?'} ~ ${dot(end)} · 끝나기 180일 전에 만료 알림에 올라와요` }
      : { k: 'end', tone: 'warn', text: '계약 종료일이 없으면 만료 알림을 받을 수 없어요', go: 'tb-contract-f-end' },
  ];
  const left = checks.filter((x) => x.tone !== 'ok').length;

  const doSave = async () => {
    setAsk(null);
    setBusy(true);
    try {
      const r = await api<SrvContract>(c.id ? `contracts/${c.id}` : 'contracts', {
        method: c.id ? 'PATCH' : 'POST',
        body: toDto({ ...c, startDate: start || undefined, endDate: end || undefined }),
      });
      toast('저장했어요');
      onSaved(r);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  /** 옛 save 와 같은 검사. confirm() 두 가지(숙려 기간 · 휴대폰)는 버튼 줄에서 '그래도 저장'으로 묻는다 */
  const save = () => {
    if (!c.title.trim()) return toast('제목을 입력하세요');
    if (noName.length) return toast(`서명자 ${noName.map((s) => s.role || '?').join(', ')}의 구분 · 이름을 넣어 주세요`);
    const why: string[] = [];
    if (c.tpl === 'franchise' && a && b && daysBetween(a, b) < 14) why.push(`정보공개서 제공 후 ${daysBetween(a, b)}일밖에 안 됐어요 (법정 숙려 기간 14일)`);
    if (noPhone.length) why.push(`${noPhone.map((s) => `${s.role} ${s.name || ''}`.trim()).join(', ')} 휴대폰 번호가 없어 카카오톡 · 문자 발송과 본인 확인을 할 수 없어요`);
    if (why.length) return setAsk(why);
    void doSave();
  };

  return {
    c, busy, storeSel, active, setActive, ask, setAsk, fl, rf, lines, spots, empty, checks, left, start, end,
    setField, setSigner, addSigner, dropSigner, setTitle, pickTpl, pickStore, setStart, setEnd, save, doSave,
  };
}
type F = ReturnType<typeof useForm>;

/* ---------- 작은 부품 ---------- */
function Sec({ title, note, id, children, aside }: { title: string; note?: ReactNode; id?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="tb-contract-fsec" id={id}>
      <header>
        <h3>{title}</h3>
        {note ? <p>{note}</p> : null}
        {aside ? <span className="a">{aside}</span> : null}
      </header>
      {children}
    </section>
  );
}

/** 저장 전에 볼 것 */
function Checks({ f, compact, onGo }: { f: F; compact?: boolean; onGo: (id: string) => void }) {
  const L = compact ? f.checks.filter((x) => x.tone !== 'ok') : f.checks;
  return (
    <div className={`tb-contract-chk ${compact ? 'is-compact' : ''}`}>
      <p className="h">
        저장 전에 볼 것
        <b className={f.left ? 'is-warn' : 'is-ok'}>{f.left ? `${f.left}개 남음` : '모두 됐어요'}</b>
      </p>
      {L.length ? (
        <ul>
          {L.map((x) => (
            <li key={x.k} className={`is-${x.tone}`}>
              <i aria-hidden="true">{x.tone === 'ok' ? <Icon name="check" size={16} /> : '!'}</i>
              {x.go ? (
                <button type="button" onClick={() => onGo(x.go!)}>
                  {x.text}
                </button>
              ) : (
                <span>{x.text}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function TplPick({ f }: { f: F }) {
  return (
    <div className="tb-contract-tpl" role="radiogroup" aria-label="양식">
      {(Object.keys(TEMPLATES) as TplKey[]).map((k) => (
        <button key={k} type="button" role="radio" aria-checked={f.c.tpl === k} onClick={() => f.pickTpl(k)}>
          <span className="n">{tplName(k)}</span>
          <span className="d">{TPL_NOTE[k]}</span>
        </button>
      ))}
    </div>
  );
}

function StoreTitle({ f, stores }: { f: F; stores: CStore[] }) {
  return (
    <div className="tb-contract-fgrid">
      <div className="tb-contract-fl is-wide">
        <span>매장 · 고르면 점포 · 주소 · 점주가 채워져요</span>
        <TbSelect
          label="매장"
          searchable
          value={f.storeSel}
          options={[
            { value: '', label: '선택 안 함' },
            ...stores.map((s) => ({ value: s.id, label: s.name, hint: s.status === 'CLOSED' ? '폐업' : s.type === 'DIRECT' ? '직영' : undefined })),
            { value: '__new', label: '신규 가맹점 (아직 매장 없음)' },
          ]}
          onChange={f.pickStore}
        />
      </div>
      <label className="tb-contract-fl is-wide">
        <span>제목</span>
        <input id="tb-contract-f-title" className="tb-in" value={f.c.title} onChange={(e) => f.setTitle(e.target.value)} />
      </label>
      <p className="tb-contract-fkind">
        구분 <b>{f.c.kind}</b> · 양식에 따라 정해져요
      </p>
    </div>
  );
}

/** 항목 한 칸 */
function Field({ f, k }: { f: F; k: string }) {
  const v = f.c.fields[k] ?? '';
  const id = `tb-contract-f-${k}`;
  const on = () => f.setActive(k);
  if (k === '계약 형태')
    return (
      <div className="tb-contract-fl is-wide">
        <span id={`${id}-l`}>{k}</span>
        <div className="tb-chips" role="group" aria-labelledby={`${id}-l`} id={id}>
          {[...KINDS, ...(v && !KINDS.includes(v) ? [v] : [])].map((x) => (
            <button key={x} type="button" className="tb-chip" aria-pressed={v === x} onFocus={on} onClick={() => f.setField(k, x)}>
              {x}
            </button>
          ))}
        </div>
      </div>
    );
  if (k === '특약사항' || k === '목적')
    return (
      <label className="tb-contract-fl is-wide">
        <span>{k}</span>
        <textarea id={id} className="tb-in tb-contract-ta" value={v} rows={3} onFocus={on} onChange={(e) => f.setField(k, e.target.value)} />
      </label>
    );
  const date = /일$/.test(k);
  if (date)
    return (
      <label className={`tb-contract-fl ${v.trim() ? '' : 'is-empty'}`} onFocus={on}>
        <span>{k}</span>
        <DateField id={id} ariaLabel={k} clearable value={v} onChange={(x) => f.setField(k, x)} />
      </label>
    );
  const long = (v.length > 18 || k === '점포소재지' || k === '영업지역' || k === '로열티');
  return (
    <label className={`tb-contract-fl ${long ? 'is-wide' : ''} ${v.trim() ? '' : 'is-empty'}`}>
      <span>{k}</span>
      <input id={id} className="tb-in" value={v} onFocus={on} onChange={(e) => f.setField(k, e.target.value)} />
    </label>
  );
}

function Fields({ f, onGap }: { f: F; onGap?: ReactNode }) {
  const known = new Set(GROUPS.flatMap(([, ks]) => ks));
  const all: [string, string[]][] = [
    ...GROUPS.map(([g, ks]): [string, string[]] => [g, ks.filter((k) => f.fl.includes(k))]),
    ['그 밖의 항목', f.fl.filter((k) => !known.has(k))],
  ];
  const groups = all.filter(([, ks]) => ks.length);
  return (
    <>
      {groups.map(([g, ks]) => (
        <div key={g} className="tb-contract-fgroup">
          <p className="g">{g}</p>
          <div className="tb-contract-fgrid">
            {ks.map((k) => (
              <Field key={k} f={f} k={k} />
            ))}
          </div>
          {g === '날짜 · 조건' ? onGap : null}
        </div>
      ))}
    </>
  );
}

/* 서명자 칸 contract_signers (2026-12-19 피드백: 이름 · 회사 · 휴대폰 · 이메일을 한 줄에 넣으니 칸이 너무 좁다)
 *  A 한 사람을 두 줄로 · B 요약 줄을 눌러 펼쳐 고치기 · C 한 줄 그대로, 왼쪽 칸을 넓힌다 */
const XIco = () => (
  <Icon name="x" size={16} />
);
function Signers({ f }: { f: F }) {
  const v = useOption('contract_signers') as 'a' | 'b' | 'c';
  const sp = Object.entries(f.spots);
  const bad = (s: F['c']['signers'][number]) => !s.role.trim() || !s.name.trim() || (s.role !== '갑' && !phoneOk(s.phone));
  const [open, setOpen] = useState<number | null>(() => {
    const i = f.c.signers.findIndex(bad);
    return i < 0 ? null : i;
  });
  const role = (s: F['c']['signers'][number], i: number) => (
    <input className="tb-in" aria-label="구분" value={s.role} onChange={(e) => f.setSigner(i, 'role', e.target.value)} />
  );
  const name = (s: F['c']['signers'][number], i: number) => (
    <input className="tb-in" aria-label="이름 · 회사" value={s.name} placeholder="이름 · 회사" onChange={(e) => f.setSigner(i, 'name', e.target.value)} />
  );
  const phone = (s: F['c']['signers'][number], i: number) => (
    <input
      className={`tb-in ${s.role !== '갑' && !phoneOk(s.phone) ? 'is-warn' : ''}`}
      aria-label="휴대폰"
      value={s.phone ?? ''}
      placeholder="휴대폰 010-"
      inputMode="tel"
      maxLength={13}
      onChange={(e) => f.setSigner(i, 'phone', phoneChange(e, s.phone ?? ''))}
    />
  );
  const mail = (s: F['c']['signers'][number], i: number) => (
    <input className="tb-in" aria-label="이메일" value={s.email ?? ''} placeholder="이메일 (선택)" onChange={(e) => f.setSigner(i, 'email', e.target.value)} />
  );
  const drop = (s: F['c']['signers'][number], i: number) => (
    <button type="button" className="x" aria-label={`${s.role} ${s.name} 빼기`} onClick={() => f.dropSigner(i)}>
      <XIco />
    </button>
  );
  return (
    <>
      <div className={`tb-contract-signers is-${v}`} id="tb-contract-f-signers">
        {v === 'c' ? (
          <div className="h" aria-hidden="true">
            <span>구분</span>
            <span>이름 · 회사</span>
            <span>휴대폰</span>
            <span>이메일 (선택)</span>
            <span />
          </div>
        ) : null}
        {f.c.signers.map((s, i) => {
          if (v === 'a')
            return (
              <div key={i} className="r">
                <div className="r1">
                  {role(s, i)}
                  {name(s, i)}
                  {drop(s, i)}
                </div>
                <div className="r2">
                  {phone(s, i)}
                  {mail(s, i)}
                </div>
              </div>
            );
          if (v === 'b') {
            const on = open === i;
            const warn = bad(s);
            return (
              <div key={i} className={`r ${on ? 'is-open' : ''}`}>
                <button type="button" className="sum" aria-expanded={on} onClick={() => setOpen(on ? null : i)}>
                  <span className="who">{s.role || '?'}</span>
                  <span className="nm">{s.name || '이름 없음'}</span>
                  <span className={`ph ${warn ? 'is-warn' : ''}`}>
                    {s.phone ? s.phone : s.role === '갑' ? '휴대폰 없음' : '휴대폰 필요'}
                  </span>
                  <Icon name="chevD" size={16} />
                </button>
                {on ? (
                  <div className="ed">
                    <label className="tb-contract-fl is-wide">
                      <span>이름 · 회사</span>
                      {name(s, i)}
                    </label>
                    <label className="tb-contract-fl">
                      <span>휴대폰</span>
                      {phone(s, i)}
                    </label>
                    <label className="tb-contract-fl">
                      <span>이메일 (선택)</span>
                      {mail(s, i)}
                    </label>
                    <label className="tb-contract-fl">
                      <span>구분</span>
                      {role(s, i)}
                    </label>
                    <div className="dr">
                      <button type="button" className="tb-btn tb-btn-text" onClick={() => { f.dropSigner(i); setOpen(null); }}>
                        이 서명자 빼기
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          }
          return (
            <div key={i} className="r">
              {role(s, i)}
              {name(s, i)}
              {phone(s, i)}
              {mail(s, i)}
              {drop(s, i)}
            </div>
          );
        })}
      </div>
      <div className="tb-contract-signers-f">
        <button
          type="button"
          className="tb-btn tb-btn-text"
          onClick={() => {
            f.addSigner();
            setOpen(f.c.signers.length);
          }}
        >
          서명자 더하기
        </button>
        <p>
          카카오톡 · 문자는 휴대폰 번호로 가요. 번호 뒤 4자리가 본인 확인 번호예요.
          <br />
          서명할 때 직접 채우는 칸: {f.rf.length ? f.rf.join(', ') : '없음'} · 서명란 {sp.reduce((n, [, v]) => n + v, 0)}곳
          {sp.length ? ` (${sp.map(([r, n]) => `${r === '갑' ? '본사' : r} ${n}`).join(' · ')})` : ''}
        </p>
      </div>
    </>
  );
}

function Period({ f }: { f: F }) {
  return (
    <div className="tb-contract-fgrid">
      <label className="tb-contract-fl">
        <span>계약 시작일 (관리용)</span>
        <DateField ariaLabel="시작일" value={f.start} onChange={(v) => f.setStart(v)} />
      </label>
      <label className="tb-contract-fl">
        <span>계약 종료일 (만료 알림)</span>
        <DateField id="tb-contract-f-end" ariaLabel="만료일" value={f.end} onChange={(v) => f.setEnd(v)} />
      </label>
    </div>
  );
}

/** 숙려 기간 한 줄 (계약 조건 아래) */
function GapLine({ f }: { f: F }) {
  const x = f.checks.find((k) => k.k === 'gap');
  if (!x) return null;
  return <p className={`tb-contract-gap is-${x.tone}`}>{x.text}</p>;
}

/** 버튼 줄 */
function Foot({ f, onClose, extra, hint }: { f: F; onClose: () => void; extra?: ReactNode; hint?: ReactNode }) {
  if (f.ask)
    return (
      <Ask
        text={
          <>
            {f.ask.join(' · ')}
            <br />
            그래도 저장할까요?
          </>
        }
        go="그래도 저장"
        onGo={() => void f.doSave()}
        onBack={() => f.setAsk(null)}
        busy={f.busy}
      />
    );
  return (
    <>
      <p className="tb-contract-dlg-hint">{hint ?? '저장하면 작성 중으로 남아요. 서명 요청은 저장한 뒤 상세에서 시작해요'}</p>
      {extra}
      <button type="button" className="tb-btn" onClick={() => previewDoc(f.c)}>
        새 창 · 인쇄
      </button>
      <button type="button" className="tb-btn" onClick={onClose}>
        닫기
      </button>
      <button type="button" className="tb-btn tb-btn-pri" onClick={f.save} disabled={f.busy}>
        {f.busy ? '저장 중…' : '저장'}
      </button>
    </>
  );
}

/** 칸으로 가기: 왼쪽 입력 칸에 초점 */
const focusInput = (id: string) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  (el.matches('input,textarea,button') ? el : el.querySelector<HTMLElement>('input,button'))?.focus({ preventScroll: true });
};

/* =====================================================================
 * A 문서 옆에서 쓰기: 왼쪽 입력 · 오른쪽 문서. 고친 값이 문서 어디에 들어가는지 바로 보인다
 * ===================================================================== */
function FormA({ f, stores }: { f: F; stores: CStore[] }) {
  const pv = useRef<HTMLDivElement>(null);
  // 문서에서 값을 눌러 왼쪽 칸으로 갈 때는 문서를 다시 옮기지 않는다 (같은 값이 여러 번 나오는 항목)
  const fromPaper = useRef(false);
  const onFocusIn = (e: FocusEvent) => {
    const el = (e.target as HTMLElement).closest('[id^="tb-contract-f-"]');
    const k = el?.id.slice('tb-contract-f-'.length) ?? '';
    if (!f.fl.includes(k)) return;
    f.setActive(k);
    if (fromPaper.current) fromPaper.current = false;
    else jumpTo(fieldId(k), pv.current);
  };
  return (
    <div className="tb-contract-fa">
      <div className="l" onFocus={onFocusIn}>
        <Checks f={f} onGo={focusInput} />
        {!f.c.id ? (
          <Sec title="양식">
            <TplPick f={f} />
          </Sec>
        ) : null}
        <Sec title="상대 · 제목">
          <StoreTitle f={f} stores={stores} />
        </Sec>
        <Sec
          title="계약 내용"
          note={`본사가 채울 항목 ${f.fl.length}칸`}
          aside={f.empty.length ? <span className="tb-lv is-warn">{f.empty.length}칸 비어 있음</span> : <span className="tb-lv is-ok">다 채움</span>}
        >
          <Fields f={f} onGap={<GapLine f={f} />} />
        </Sec>
        <Sec title="서명자" note={`${f.c.signers.length}명`}>
          <Signers f={f} />
        </Sec>
        <Sec title="기간">
          <Period f={f} />
        </Sec>
      </div>
      <div className="r" ref={pv}>
        <div className="tb-contract-pvh">
          <p>
            문서 미리보기 <span>값을 누르면 입력 칸으로 가요</span>
          </p>
          <PaperKey />
        </div>
        <Paper
          lines={f.lines}
          fields={f.c.fields}
          mode="edit"
          active={f.active}
          onField={(k) => {
            fromPaper.current = true;
            focusInput(`tb-contract-f-${k}`);
          }}
        />
        <p className="tb-contract-pvf">본문은 회사 원본 양식 그대로예요. 바꿀 내용은 항목(특약사항 등)에 넣어요.</p>
      </div>
    </div>
  );
}

function PaperKey() {
  return (
    <span className="tb-legend tb-contract-pkey">
      <span>
        <i className="k-v" />
        채운 값
      </span>
      <span>
        <i className="k-e" />
        빈칸
      </span>
      <span>
        <i className="k-s" />
        서명란
      </span>
    </span>
  );
}

/* =====================================================================
 * B 단계로 나눠 쓰기: 양식 · 상대 → 계약 내용 → 서명자 · 기간 → 확인. 한 번에 한 가지만 본다
 * ===================================================================== */
const STEPS = ['양식 · 상대', '계약 내용', '서명자 · 기간', '확인'] as const;
function FormB({ f, stores, step, setStep }: { f: F; stores: CStore[]; step: number; setStep: (n: number) => void }) {
  const n = nameOf(f.c);
  const stepWarn = [
    f.checks.some((x) => x.k === 'title' && x.tone !== 'ok'),
    f.checks.some((x) => (x.k === 'fields' || x.k === 'gap') && x.tone !== 'ok'),
    f.checks.some((x) => (x.k === 'signer' || x.k === 'end') && x.tone !== 'ok'),
    false,
  ];
  return (
    <div className="tb-contract-fb">
      {step === 0 ? (
        <>
          {!f.c.id ? (
            <Sec title="양식">
              <TplPick f={f} />
            </Sec>
          ) : null}
          <Sec title="상대 · 제목">
            <StoreTitle f={f} stores={stores} />
          </Sec>
        </>
      ) : step === 1 ? (
        <Sec title="계약 내용" note={`본사가 채울 항목 ${f.fl.length}칸 · ${f.empty.length ? `${f.empty.length}칸 비어 있음` : '다 채움'}`}>
          <Fields f={f} onGap={<GapLine f={f} />} />
        </Sec>
      ) : step === 2 ? (
        <>
          <Sec title="서명자" note={`${f.c.signers.length}명`}>
            <Signers f={f} />
          </Sec>
          <Sec title="기간">
            <Period f={f} />
          </Sec>
        </>
      ) : (
        <>
          <Checks f={f} onGo={(id) => {
            const s = id === 'tb-contract-f-title' ? 0 : id === 'tb-contract-f-signers' || id === 'tb-contract-f-end' ? 2 : 1;
            setStep(s);
            window.setTimeout(() => focusInput(id), 60);
          }} />
          <Sec title="한눈에">
            <dl className="tb-contract-sum">
              <div>
                <dt>계약서</dt>
                <dd>
                  {n.who}
                  {n.doc ? <em>{n.doc}</em> : null}
                </dd>
              </div>
              <div>
                <dt>서명자</dt>
                <dd>{f.c.signers.map((s) => `${s.role === '갑' ? '본사' : s.role} ${s.role === '갑' ? '' : s.name}`.trim()).join(' · ')}</dd>
              </div>
              <div>
                <dt>기간</dt>
                <dd>{f.end ? `${dot(f.start) || '?'} ~ ${dot(f.end)}` : '종료일 없음'}</dd>
              </div>
              {['계약 형태', '가입비', '로열티', '금액', '특약사항']
                .filter((k) => f.fl.includes(k))
                .map((k) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd className={f.c.fields[k]?.trim() ? '' : 'is-off'}>{f.c.fields[k]?.trim() || '비어 있음'}</dd>
                  </div>
                ))}
            </dl>
          </Sec>
          <details className="tb-contract-fold">
            <summary>
              문서 펼쳐 읽기 <Icon name="chevD" size={16} />
            </summary>
            <Paper lines={f.lines} fields={f.c.fields} mode="read" />
          </details>
        </>
      )}
      <ol className="tb-contract-steplist" aria-label="단계">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'is-now' : i < step ? 'is-done' : ''}>
            <button type="button" onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined}>
              <i>{i < step && !stepWarn[i] ? <Icon name="check" size={16} /> : i + 1}</i>
              {s}
              {stepWarn[i] ? <span className="tb-lv is-warn">확인</span> : null}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* =====================================================================
 * C 문서에 바로 쓰기: 문서의 빈칸에 직접 쓴다. 왼쪽은 빈칸 목록 · 서명자 · 기간
 * ===================================================================== */
function FormC({ f, stores }: { f: F; stores: CStore[] }) {
  const pv = useRef<HTMLDivElement>(null);
  const go = (k: string) => {
    f.setActive(k);
    jumpTo(fieldId(k), pv.current);
  };
  return (
    <div className="tb-contract-fc">
      <div className="l">
        <Checks f={f} compact onGo={(id) => {
          const k = id.slice('tb-contract-f-'.length);
          if (f.fl.includes(k)) go(k);
          else focusInput(id);
        }} />
        {!f.c.id ? (
          <Sec title="양식">
            <TplPick f={f} />
          </Sec>
        ) : null}
        <Sec title="상대 · 제목">
          <StoreTitle f={f} stores={stores} />
        </Sec>
        <Sec title="빈칸" note={`${f.fl.length}칸 중 ${f.fl.length - f.empty.length}칸 채움`}>
          <ul className="tb-contract-blanks">
            {f.fl.map((k) => {
              const v = f.c.fields[k]?.trim();
              return (
                <li key={k} className={`${v ? '' : 'is-empty'} ${f.active === k ? 'is-on' : ''}`}>
                  <button type="button" onClick={() => go(k)}>
                    <span className="k">{k}</span>
                    <span className="v">{v || '비어 있음'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Sec>
        <Sec title="서명자" note={`${f.c.signers.length}명`}>
          <Signers f={f} />
        </Sec>
        <Sec title="기간">
          <Period f={f} />
        </Sec>
      </div>
      <div className="r" ref={pv}>
        <div className="tb-contract-pvh">
          <p>
            문서에 바로 쓰기 <span>점선 칸에 쓰면 같은 항목이 문서 곳곳에 같이 바뀌어요</span>
          </p>
          <PaperKey />
        </div>
        <Paper lines={f.lines} fields={f.c.fields} mode="inline" active={f.active} onField={f.setActive} onInput={f.setField} />
        <p className="tb-contract-pvf">본문은 회사 원본 양식 그대로예요. 빈칸만 쓸 수 있어요.</p>
      </div>
    </div>
  );
}

/* ---------- 팝업 ---------- */
export function ContractFormN({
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
  const v = useOption('contract_pop');
  const f = useForm(init, stores, onSaved);
  const [step, setStep] = useState(0);
  const n = nameOf(f.c);
  const title = f.c.id ? '계약서 수정' : '새 전자계약';
  const note = f.c.id ? `${n.who}${n.doc ? ` · ${n.doc}` : ''}` : '양식을 고르고 매장을 고르면 점포 · 주소 · 점주가 채워져요';
  if (v === 'b')
    return (
      <ContractDialog title={title} note={note} onClose={onClose} size="m" persist footer={<BFoot f={f} step={step} setStep={setStep} onClose={onClose} />}>
        <FormB f={f} stores={stores} step={step} setStep={setStep} />
      </ContractDialog>
    );
  return (
    <ContractDialog title={title} note={note} onClose={onClose} size="xl" flush persist footer={<Foot f={f} onClose={onClose} />}>
      {v === 'c' ? <FormC f={f} stores={stores} /> : <FormA f={f} stores={stores} />}
    </ContractDialog>
  );
}

/** B 의 버튼 줄: 이전 · 다음, 마지막 단계에서 저장 */
function BFoot({ f, step, setStep, onClose }: { f: F; step: number; setStep: (n: number) => void; onClose: () => void }) {
  const last = step === STEPS.length - 1;
  if (f.ask) return <Foot f={f} onClose={onClose} />;
  return (
        <>
          <p className="tb-contract-dlg-hint">
            {step + 1} / {STEPS.length} · {STEPS[step]}
          </p>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          {step ? (
            <button type="button" className="tb-btn" onClick={() => setStep(step - 1)}>
              이전
            </button>
          ) : null}
          {last ? (
            <button type="button" className="tb-btn tb-btn-pri" onClick={f.save} disabled={f.busy}>
              {f.busy ? '저장 중…' : '저장'}
            </button>
          ) : (
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => setStep(step + 1)}>
              다음 · {STEPS[step + 1]}
            </button>
          )}
        </>
  );
}
