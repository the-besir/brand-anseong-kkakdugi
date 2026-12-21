'use client';

import { useState } from 'react';
import { TbPanel, TbSeg, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { LogiDialog } from './dialog-n';
import { fmt, gross, won, type Product } from './data';

/* =====================================================================
 * 품목 관리 2차 (옛 ProductTab · ProductForm 과 같은 API: products · PATCH products/:id · POST products)
 *   ① 윗부분 왼쪽: 판매 중인 품목 수(큰 숫자) · 구입강제/부재료 · 평균 마진 · 매입가 확인할 품목 · 거래처 수
 *      윗부분 오른쪽: 마진이 낮은 품목 (매입가가 있는 판매 품목, 낮은 순 막대). 누르면 그 품목 고치기
 *   ② 목록: 칩(전체 · 구입강제 · 부재료 · 판매 중지 · 매입가 확인)으로 거르고, 분류별(A) 또는 한 목록(B) (선택지 logi_prod)
 *      한 줄 = 품목(굵게) + 분류 · 단위 · 거래처 / 점주가(부가세 포함) / 매입가 / 마진 / 판매 / 고치기
 *   ③ 고치기 창: 옛 폼과 같은 칸. 쓰기 권한이 없으면 모든 칸을 잠그고 '보기'만
 * ===================================================================== */

type Chip = 'all' | 'req' | 'sup' | 'off' | 'cost';
const CHIPS: [Chip, string][] = [
  ['all', '전체'],
  ['req', '구입강제'],
  ['sup', '부재료'],
  ['off', '판매 중지'],
  ['cost', '매입가 확인'],
];
const inChip = (p: Product, c: Chip) =>
  c === 'all'
    ? true
    : c === 'req'
      ? p.category === 'REQUIRED'
      : c === 'sup'
        ? p.category === 'SUPPLY'
        : c === 'off'
          ? !p.active
          : p.cost == null || p.costEstimated;
/** 마진(%): 공급가(부가세 빼고) 대비. 옛 화면과 같은 식 */
const marginOf = (p: Pick<Product, 'price' | 'cost'>) =>
  p.cost == null || !p.price ? null : ((p.price - p.cost) / p.price) * 100;
const taxNote = (p: Pick<Product, 'price' | 'taxable' | 'vatIncluded'>) =>
  !p.taxable
    ? '면세'
    : p.vatIncluded
      ? '부가세 포함가'
      : `공급가 ${fmt(p.price)} + 부가세`;

function Plus() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path
        d="M8 3v10M3 8h10"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* ---------- 윗부분 ---------- */
function ProdHero({
  products,
  onChip,
  onEdit,
}: {
  products: Product[];
  onChip: (c: Chip) => void;
  onEdit: (p: Product) => void;
}) {
  const live = products.filter((p) => p.active);
  const req = live.filter((p) => p.category === 'REQUIRED').length;
  const off = products.length - live.length;
  const withCost = live.filter((p) => marginOf(p) != null);
  const avg = withCost.length
    ? withCost.reduce((a, p) => a + (marginOf(p) ?? 0), 0) / withCost.length
    : null;
  const check = products.filter((p) => inChip(p, 'cost')).length;
  const sup = new Set(live.map((p) => p.supplier).filter(Boolean)).size;
  const low = [...withCost]
    .sort((a, b) => (marginOf(a) ?? 0) - (marginOf(b) ?? 0))
    .slice(0, 6);
  const max = Math.max(1, ...withCost.map((p) => marginOf(p) ?? 0));
  return (
    <TbPanel className="tb-hero tb-logi-hero tb-logi-pdh">
      <div className="tb-hero-k">
        <p className="tb-hero-l">판매 중인 품목</p>
        <p className="tb-hero-v">
          {fmt(live.length)}
          <span className="tb-u">개</span>
        </p>
        <p className="tb-hero-d">
          <span>
            구입강제 {req} · 부재료 {live.length - req}
            {off ? ` · 판매 중지 ${off}` : ''}
          </span>
        </p>
        <dl className="tb-kv">
          <div>
            <dt>평균 마진</dt>
            <dd>{avg == null ? '–' : `${avg.toFixed(1)}%`}</dd>
          </div>
          <div>
            <dt>매입가 확인</dt>
            <dd>
              {check ? (
                <button
                  type="button"
                  className="tb-link"
                  onClick={() => onChip('cost')}
                >
                  {check}개 보기
                </button>
              ) : (
                '없어요'
              )}
            </dd>
          </div>
          <div>
            <dt>거래처</dt>
            <dd>{sup}곳</dd>
          </div>
        </dl>
      </div>
      <div className="tb-hero-c">
        <header className="tb-sec-h">
          <h2>마진이 낮은 품목</h2>
          <p>매입가가 있는 판매 품목 · 낮은 순</p>
        </header>
        {low.length ? (
          <ul className="tb-logi-mg">
            {low.map((p) => {
              const m = marginOf(p) ?? 0;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onEdit(p)}
                    aria-label={`${p.name} 마진 ${m.toFixed(1)}% · 고치기`}
                  >
                    <span className="n">{p.name}</span>
                    <span className="b">
                      <i
                        style={{
                          width: `${Math.max(2, (Math.max(0, m) / max) * 100)}%`,
                        }}
                      />
                    </span>
                    <span className="v">{m.toFixed(1)}%</span>
                    <span className="g">
                      {p.unit || '개'}당 {won(p.price - (p.cost ?? 0))}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="tb-empty">
            매입가(원가)를 넣으면 품목별 마진이 여기에 보여요
          </p>
        )}
        <p className="tb-foot">
          마진 = (공급가 − 매입가) ÷ 공급가. 공급가는 부가세를 뺀 값이에요.
        </p>
      </div>
    </TbPanel>
  );
}

/* ---------- 한 줄 ---------- */
function ProdRow({
  p,
  canWrite,
  onEdit,
}: {
  p: Product;
  canWrite: boolean;
  onEdit: (p: Product) => void;
}) {
  const m = marginOf(p);
  return (
    <div className={`tb-logi-pd-r ${p.active ? '' : 'is-off'}`} role="row">
      <span role="cell" className="nm">
        <span className="n">
          <b>{p.name}</b>
          {p.category === 'REQUIRED' ? (
            <em className="tb-logi-req">구입강제</em>
          ) : null}
        </span>
        <span className="s">
          {[p.group, p.unit, p.supplier].filter(Boolean).join(' · ') ||
            '분류 · 거래처 없음'}
        </span>
      </span>
      <span role="cell" className="pr">
        <span className="k">점주가</span>
        <b>{won(gross(p))}</b>
        <span className="s">{taxNote(p)}</span>
      </span>
      <span role="cell" className="co">
        <span className="k">매입가</span>
        {p.cost == null ? (
          <span className="none">없음</span>
        ) : (
          <span>{won(p.cost)}</span>
        )}
        {p.costEstimated ? <span className="tb-lv is-warn">추정</span> : null}
      </span>
      <span role="cell" className="mg">
        <span className="k">마진</span>
        {m == null ? (
          <span className="none">–</span>
        ) : (
          <>
            <span className="b" aria-hidden="true">
              <i
                style={{
                  width: `${Math.max(2, Math.min(100, Math.max(0, m) * 2))}%`,
                }}
              />
            </span>
            <span>{m.toFixed(1)}%</span>
          </>
        )}
      </span>
      <span role="cell" className="st">
        {p.active ? (
          <span className="tb-lv is-ok">판매</span>
        ) : (
          <span className="tb-lv">중지</span>
        )}
      </span>
      <span role="cell" className="a">
        <button
          type="button"
          className="tb-btn"
          onClick={() => onEdit(p)}
          aria-label={`${p.name} ${canWrite ? '고치기' : '보기'}`}
        >
          {canWrite ? '고치기' : '보기'}
        </button>
      </span>
    </div>
  );
}

export function ProdN({
  products,
  canWrite,
  onChanged,
}: {
  products: Product[];
  canWrite: boolean;
  onChanged: () => void;
}) {
  const v = useOption('logi_prod');
  const [chip, setChip] = useState<Chip>('all');
  const [edit, setEdit] = useState<Partial<Product> | null>(null);
  const L = products.filter((p) => inChip(p, chip));
  const chips = CHIPS.map(
    ([k, l]) => [k, l, products.filter((p) => inChip(p, k)).length] as const,
  ).filter(([k, , n]) => k === 'all' || n || k === chip);
  const toList = (c: Chip) => {
    setChip(c);
    document
      .querySelector('.tb-logi-pdp')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // A 분류별: 품목 순서대로 처음 나온 분류부터. B 한 목록: 구입강제 먼저
  const groups: [string, Product[]][] =
    v === 'a'
      ? [
          ...L.reduce(
            (m, p) =>
              m.set(p.group || '분류 없음', [
                ...(m.get(p.group || '분류 없음') ?? []),
                p,
              ]),
            new Map<string, Product[]>(),
          ),
        ]
      : [
          [
            '',
            [...L].sort((a, b) =>
              a.category === b.category
                ? 0
                : a.category === 'REQUIRED'
                  ? -1
                  : 1,
            ),
          ],
        ];

  return (
    <div className="tb-stack tb-logi-prod">
      {products.length ? (
        <ProdHero products={products} onChip={toList} onEdit={setEdit} />
      ) : null}
      <TbPanel
        className="tb-logi-pdp"
        title="물류 품목"
        note={`${products.length}개 · 점주에게는 부가세 포함 가격으로 보여요`}
        actions={
          canWrite ? (
            <button
              type="button"
              className="tb-btn"
              onClick={() =>
                setEdit({
                  category: 'SUPPLY',
                  taxable: true,
                  vatIncluded: false,
                  active: true,
                })
              }
            >
              <Plus />
              품목 추가
            </button>
          ) : null
        }
      >
        {products.length ? (
          <>
            <div className="tb-rk-ctl">
              <div className="tb-chips" role="group" aria-label="품목 거르기">
                {chips.map(([k, l, n]) => (
                  <button
                    key={k}
                    type="button"
                    className="tb-chip"
                    aria-pressed={chip === k}
                    onClick={() => setChip(k)}
                  >
                    {l} {n}
                  </button>
                ))}
              </div>
            </div>
            {L.length ? (
              <div className="tb-logi-pd" role="table" aria-label="물류 품목">
                <div className="tb-logi-pd-h" role="row">
                  <span role="columnheader">품목</span>
                  <span role="columnheader" className="r">
                    점주가
                  </span>
                  <span role="columnheader" className="r">
                    매입가
                  </span>
                  <span role="columnheader" className="r">
                    마진
                  </span>
                  <span role="columnheader">판매</span>
                  <span role="columnheader" />
                </div>
                {groups.map(([g, ps]) => (
                  <div
                    key={g || 'all'}
                    role="rowgroup"
                    className="tb-logi-pd-gs"
                  >
                    {g ? (
                      <p className="tb-logi-pd-g" role="row">
                        <span role="rowheader">
                          {g} <em>{ps.length}개</em>
                        </span>
                      </p>
                    ) : null}
                    {ps.map((p) => (
                      <ProdRow
                        key={p.id}
                        p={p}
                        canWrite={canWrite}
                        onEdit={setEdit}
                      />
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <p className="tb-empty">이 조건에 맞는 품목이 없어요</p>
            )}
            <p className="tb-foot">
              제때 발주 기록에서 실제로 시킨 품목과 최근 공급가로 만든
              초안이에요. 매입가(원가)를 넣으면 마진이 계산돼요.
            </p>
          </>
        ) : (
          <p className="tb-empty">
            아직 품목이 없어요
            {canWrite ? ' · 오른쪽 위 품목 추가로 넣어 주세요' : ''}
          </p>
        )}
      </TbPanel>
      {edit ? (
        <ProdDialog
          p={edit}
          canWrite={canWrite}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            onChanged();
          }}
        />
      ) : null}
    </div>
  );
}

/* ---------- 고치기 · 추가 창 (옛 ProductForm 과 같은 칸 · 같은 저장) ---------- */
function ProdDialog({
  p,
  canWrite,
  onClose,
  onSaved,
}: {
  p: Partial<Product>;
  canWrite: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState(p);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Product>(k: K, v: Product[K] | null) =>
    setF((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v === '' ? null : Number(v.replace(/\D/g, '')));
  const dirty = JSON.stringify(f) !== JSON.stringify(p);
  const owner = gross({
    price: f.price ?? 0,
    taxable: !!f.taxable,
    vatIncluded: !!f.vatIncluded,
  });
  const m =
    f.price != null ? marginOf({ price: f.price, cost: f.cost ?? null }) : null;

  const save = async () => {
    if (!f.name || f.price == null)
      return toast('품목명과 공급가를 넣어 주세요');
    const body = {
      name: f.name,
      unit: f.unit ?? '',
      category: f.category,
      group: f.group ?? undefined,
      price: f.price,
      taxable: f.taxable,
      vatIncluded: f.vatIncluded,
      cost: f.cost ?? undefined,
      supplier: f.supplier ?? undefined,
      active: f.active,
      note: f.note ?? undefined,
    };
    setBusy(true);
    try {
      await api(f.id ? `products/${f.id}` : 'products', {
        method: f.id ? 'PATCH' : 'POST',
        body,
      });
      toast('저장했어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <LogiDialog
      title={!f.id ? '품목 추가' : canWrite ? '품목 고치기' : '품목 보기'}
      note={
        f.jetteName
          ? `제때 품목명 ${f.jetteName}`
          : '점주에게는 부가세 포함 가격으로 보여요'
      }
      persist={dirty}
      onClose={onClose}
      footer={
        <>
          <p className="tb-logi-px-sum">
            {f.price != null ? (
              <>
                점주가 <b>{won(owner)}</b>
                <span>
                  {m == null
                    ? '매입가를 넣으면 마진이 보여요'
                    : `마진 ${m.toFixed(1)}%`}
                </span>
              </>
            ) : (
              <span>공급가를 넣으면 점주가가 보여요</span>
            )}
          </p>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          {canWrite ? (
            <button
              type="button"
              className="tb-btn tb-btn-pri"
              disabled={busy}
              onClick={() => void save()}
            >
              저장
            </button>
          ) : null}
        </>
      }
    >
      <fieldset className="tb-logi-pdf" disabled={!canWrite}>
        <label className="tb-logi-f is-wide">
          <span>품목명</span>
          <input
            className="tb-in"
            value={f.name ?? ''}
            onChange={(e) => set('name', e.target.value)}
          />
        </label>
        <div className="tb-logi-f">
          <span>구분</span>
          <TbSeg
            full
            label="구분"
            value={f.category ?? 'SUPPLY'}
            onChange={(k) => set('category', k)}
            items={[
              ['REQUIRED', '구입강제'],
              ['SUPPLY', '부재료'],
            ]}
          />
        </div>
        <label className="tb-logi-f">
          <span>단위</span>
          <input
            className="tb-in"
            value={f.unit ?? ''}
            placeholder="BOX, PK, 5.4kg"
            onChange={(e) => set('unit', e.target.value)}
          />
        </label>
        <label className="tb-logi-f">
          <span>공급가 (원 · 부가세 {f.vatIncluded ? '포함' : '별도'})</span>
          <input
            className="tb-in"
            inputMode="numeric"
            value={f.price ?? ''}
            onChange={(e) => set('price', num(e.target.value))}
          />
        </label>
        <label className="tb-logi-f">
          <span>매입가 (원가)</span>
          <input
            className="tb-in"
            inputMode="numeric"
            value={f.cost ?? ''}
            placeholder="모르면 비워 두세요"
            onChange={(e) => set('cost', num(e.target.value))}
          />
        </label>
        <label className="tb-logi-f">
          <span>분류</span>
          <input
            className="tb-in"
            value={f.group ?? ''}
            placeholder="수산 · 공산 · 소모품"
            onChange={(e) => set('group', e.target.value)}
          />
        </label>
        <label className="tb-logi-f">
          <span>거래처</span>
          <input
            className="tb-in"
            value={f.supplier ?? ''}
            onChange={(e) => set('supplier', e.target.value)}
          />
        </label>
        <label className="tb-logi-f is-wide">
          <span>점주에게 보일 메모</span>
          <textarea
            className="tb-in tb-logi-ta"
            rows={2}
            value={f.note ?? ''}
            onChange={(e) => set('note', e.target.value)}
          />
        </label>
        <div className="tb-logi-f">
          <span>세금</span>
          <TbSeg
            full
            label="세금"
            value={f.taxable ? 'y' : 'n'}
            onChange={(k) => set('taxable', k === 'y')}
            items={[
              ['y', '과세 품목'],
              ['n', '면세'],
            ]}
          />
        </div>
        <div className="tb-logi-f">
          <span>판매</span>
          <TbSeg
            full
            label="판매"
            value={f.active ? 'y' : 'n'}
            onChange={(k) => set('active', k === 'y')}
            items={[
              ['y', '판매 중'],
              ['n', '중지'],
            ]}
          />
        </div>
      </fieldset>
    </LogiDialog>
  );
}
