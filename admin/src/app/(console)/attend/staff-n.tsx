'use client';

import '../contract/v2/form-n.css';
import { useCallback, useEffect, useState } from 'react';
import { TbPanel, TbSeg, TbSelect, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { DateField } from '@/components/date-field';
import { DaumPostcode, postcodeHint, type PostcodeResult } from '@/components/daum-postcode';
import { PinMap, type PinPick } from '@/components/pin-map';
import { PORTAL_URL, copyText } from '@/lib/urls';
import { Ask, ContractDialog } from '../contract/v2/dialog-n';
import { AcctErr, AcctSk, wonS } from '../acct/v2/acct-kit';
import { kday, khm, phoneL, TAX_ITEMS, taxLabel, type Site, type Staff, type Tax } from './kit';

const STAFF_URL = `${PORTAL_URL}/work`;
const RADII = [
  ['50', '50m'],
  ['100', '100m'],
  ['200', '200m'],
  ['300', '300m'],
] as const;

/** 앱 안내 문자 (계정 만들 때 · 비밀번호 초기화 때 복사) */
const guide = (name: string, phone: string, pw: string) =>
  `[안성깍두기] ${name}님 출퇴근 앱 안내\n주소: ${STAFF_URL}\n아이디: ${phone.replace(/[^0-9]/g, '')}\n비밀번호: ${pw}\n매장 근처에서 출근 · 퇴근을 눌러 주세요. 로그인 뒤 마이에서 비밀번호를 바꿀 수 있어요.`;

/** 계정 탭: 매장별 직원 계정 발급 · 매장 출근 위치와 반경 */
export function StaffN({ canWrite }: { canWrite: boolean }) {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [storeId, setStoreId] = useState('');
  const [rows, setRows] = useState<Staff[] | null>(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);
  const [dlg, setDlg] = useState<{ s: Staff | null } | null>(null);
  const [siteDlg, setSiteDlg] = useState<Site | null>(null);
  const [made, setMade] = useState<{ name: string; phone: string; password: string } | null>(null);
  const [showLeft, setShowLeft] = useState(false);
  const reload = () => setTick((t) => t + 1);

  useEffect(() => {
    api<Site[]>('attend/sites')
      .then(setSites)
      .catch((e: Error) => setErr(e.message));
  }, [tick]);
  useEffect(() => {
    let dead = false;
    api<Staff[]>(`attend/staff${storeId ? `?storeId=${storeId}` : ''}`)
      .then((r) => !dead && setRows(r))
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [storeId, tick]);

  if (err) return <AcctErr what="직원 계정" msg={err} retry={() => (setErr(''), reload())} />;
  if (!sites || !rows) return <AcctSk label="직원 계정을 불러오는 중" />;

  const site = sites.find((s) => s.id === storeId) ?? null;
  const active = rows.filter((r) => r.active);
  const shown = showLeft ? rows : active;
  const noLoc = sites.filter((s) => s.lat == null);

  return (
    <div className="tb-stack tb-att">
      <div className="tb-ctl">
        <TbSelect
          label="매장"
          value={storeId}
          options={[{ value: '', label: '모든 매장' }, ...sites.map((s) => ({ value: s.id, label: s.short, hint: `${s.staff}명` }))]}
          onChange={setStoreId}
          searchable
        />
        <span className="tb-grow" />
        <button type="button" className="tb-btn" onClick={() => copyText(STAFF_URL, () => toast('직원 앱 주소를 복사했어요'))}>
          직원 앱 주소 복사
        </button>
        {canWrite ? (
          <button type="button" className="tb-btn tb-btn-pri" onClick={() => setDlg({ s: null })}>
            직원 추가
          </button>
        ) : null}
      </div>

      {site ? (
        <TbPanel
          title="출근 위치"
          note={site.lat == null ? '위치가 없어 이 매장 직원은 출퇴근을 찍을 수 없어요' : `${site.address ?? '좌표만 있음'} · 반경 ${site.radiusM}m`}
          actions={
            canWrite ? (
              <button type="button" className="tb-btn" onClick={() => setSiteDlg(site)}>
                위치 · 반경 바꾸기
              </button>
            ) : null
          }
        >
          <p className="tb-att-site">
            {site.lat == null ? <TbTag tone="warn">위치 없음</TbTag> : <TbTag tone="accent">위치 있음</TbTag>}
            {site.custom ? <TbTag>출퇴근용으로 따로 정함</TbTag> : site.lat != null ? <TbTag>매장 정보 좌표</TbTag> : null}
            <TbTag tone={site.fivePlus ? 'info' : undefined}>{site.fivePlus ? '상시 5인 이상 (가산수당 계산)' : '5인 미만'}</TbTag>
            {site.lat != null ? (
              <a className="tb-btn tb-btn-text" href={`https://map.naver.com/p/search/${site.lat},${site.lng}`} target="_blank" rel="noreferrer">
                지도에서 보기
              </a>
            ) : null}
          </p>
        </TbPanel>
      ) : noLoc.length ? (
        <TbPanel title="출근 위치가 없는 매장" note="매장을 고르고 위치를 넣어야 그 매장 직원이 출퇴근을 찍을 수 있어요">
          <p className="tb-att-site">
            {noLoc.map((s) => (
              <button key={s.id} type="button" className="tb-btn" onClick={() => setStoreId(s.id)}>
                {s.short}
              </button>
            ))}
          </p>
        </TbPanel>
      ) : null}

      <TbPanel
        title={site ? `${site.short} 직원` : '모든 직원'}
        note={`재직 ${active.length}명${rows.length > active.length ? ` · 퇴사 ${rows.length - active.length}명` : ''}`}
        actions={
          rows.length > active.length ? (
            <button type="button" className="tb-btn tb-btn-text" onClick={() => setShowLeft((v) => !v)}>
              {showLeft ? '퇴사자 숨기기' : '퇴사자도 보기'}
            </button>
          ) : null
        }
      >
        {shown.length ? (
          <div className="tb-tw">
            <table className="tb-table">
              <thead>
                <tr>
                  <th className="l">이름</th>
                  <th className="l">휴대폰 (아이디)</th>
                  <th className="l">매장</th>
                  <th>시급</th>
                  <th className="l">공제</th>
                  <th className="l">입사</th>
                  <th className="l">마지막 로그인</th>
                  <th className="l">상태</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.id} className={canWrite ? 'is-pick' : undefined} onClick={canWrite ? () => setDlg({ s }) : undefined}>
                    <td className="l b">{s.name}</td>
                    <td className="l">{phoneL(s.phone)}</td>
                    <td className="l">{s.stores.map((x) => x.name).join(', ')}</td>
                    <td>{wonS(s.wage)}</td>
                    <td className="l">{taxLabel(s.tax)}</td>
                    <td className="l">{s.joinedOn ?? '—'}</td>
                    <td className="l">{s.lastLoginAt ? <span className="tb-cell-s">{`${kday(s.lastLoginAt)} ${khm(s.lastLoginAt)}`}</span> : <span className="tb-cell-s">아직 안 함</span>}</td>
                    <td className="l">
                      {!s.active ? <TbTag>퇴사 {s.leftOn ?? ''}</TbTag> : s.workingSince ? <TbTag tone="accent">{khm(s.workingSince)}부터 근무 중</TbTag> : <TbTag>재직</TbTag>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="tb-empty">아직 직원이 없어요. 직원 추가로 계정을 만들면 휴대폰 번호와 비밀번호(123456789a)로 직원 앱에 들어가요.</p>
        )}
      </TbPanel>
      <p className="tb-foot">
        직원 아이디는 휴대폰 번호, 처음 비밀번호는 123456789a 예요. 직원 앱 주소: {STAFF_URL} · 퇴사 처리하면 로그인이 막히고 기록은 남아요.
      </p>

      {dlg ? (
        <StaffDlg
          s={dlg.s}
          sites={sites}
          defStore={storeId}
          onClose={() => setDlg(null)}
          onSaved={(m) => {
            reload();
            if (m) setMade(m);
          }}
        />
      ) : null}
      {siteDlg ? (
        <SiteDlg
          site={siteDlg}
          onClose={() => setSiteDlg(null)}
          onSaved={() => {
            setSiteDlg(null);
            reload();
          }}
        />
      ) : null}
      {made ? (
        <ContractDialog
          title="직원 앱 안내"
          note={`${made.name}님에게 아래 내용을 보내 주세요`}
          size="s"
          onClose={() => setMade(null)}
          footer={
            <>
              <p className="tb-contract-dlg-hint" />
              <button type="button" className="tb-btn" onClick={() => setMade(null)}>
                닫기
              </button>
              <button type="button" className="tb-btn tb-btn-pri" onClick={() => copyText(guide(made.name, made.phone, made.password), () => toast('안내 문자를 복사했어요'))}>
                안내 문자 복사
              </button>
            </>
          }
        >
          <pre className="tb-att-guide">{guide(made.name, made.phone, made.password)}</pre>
        </ContractDialog>
      ) : null}
    </div>
  );
}

/* ---------- 직원 추가 · 고치기 ---------- */
function StaffDlg({
  s,
  sites,
  defStore,
  onClose,
  onSaved,
}: {
  s: Staff | null;
  sites: Site[];
  defStore: string;
  onClose: () => void;
  onSaved: (made?: { name: string; phone: string; password: string }) => void;
}) {
  const [name, setName] = useState(s?.name ?? '');
  const [phone, setPhone] = useState(s ? phoneL(s.phone) : '');
  const [stores, setStores] = useState<string[]>(s ? s.stores.map((x) => x.id) : defStore ? [defStore] : []);
  const [wage, setWage] = useState(s ? String(s.wage) : '10320');
  const [tax, setTax] = useState<Tax>(s?.tax ?? 'biz33');
  const [joinedOn, setJoinedOn] = useState(s?.joinedOn ?? kday());
  const [memo, setMemo] = useState(s?.memo ?? '');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<'reset' | 'leave' | null>(null);

  const body = () => ({ name: name.trim(), phone, storeIds: stores, wage: Number(wage || 0), tax, joinedOn: joinedOn || null, memo: memo.trim() || null });

  const save = async () => {
    if (!name.trim() || phone.replace(/[^0-9]/g, '').length < 10) return toast('이름과 휴대폰 번호를 넣어 주세요');
    if (!stores.length) return toast('일할 매장을 골라 주세요');
    setBusy(true);
    try {
      if (s) {
        await api(`attend/staff/${s.id}`, { method: 'PATCH', body: body() });
        toast('고쳤어요');
        onSaved();
      } else {
        const r = await api<{ login: string; password: string }>('attend/staff', { body: body() });
        onSaved({ name: name.trim(), phone: r.login, password: r.password });
      }
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!s) return;
    setBusy(true);
    try {
      const r = await api<{ password: string }>(`attend/staff/${s.id}/reset-password`, { method: 'POST' });
      onSaved({ name: s.name, phone: s.phone ?? '', password: r.password });
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  const leave = async (left: boolean) => {
    if (!s) return;
    setBusy(true);
    try {
      await api(`attend/staff/${s.id}/leave`, { body: { left } });
      toast(left ? '퇴사 처리했어요. 로그인이 막혀요' : '다시 재직으로 바꿨어요');
      onSaved();
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <ContractDialog
      title={s ? `${s.name} 직원` : '직원 추가'}
      note={s ? `아이디 ${phoneL(s.phone)}${s.active ? '' : ` · 퇴사 ${s.leftOn ?? ''}`}` : '아이디는 휴대폰 번호, 비밀번호는 123456789a 로 만들어져요'}
      size="m"
      onClose={onClose}
      footer={
        ask === 'reset' ? (
          <Ask text="비밀번호를 123456789a 로 되돌릴까요? 쓰던 휴대폰도 다시 로그인해야 해요." go="초기화" onGo={() => void reset()} onBack={() => setAsk(null)} busy={busy} />
        ) : ask === 'leave' ? (
          <Ask tone="risk" text={`${s?.name} 직원을 퇴사 처리할까요? 로그인이 막히고 기록은 남아요.`} go="퇴사 처리" onGo={() => void leave(true)} onBack={() => setAsk(null)} busy={busy} />
        ) : (
          <>
            {s ? (
              <>
                {s.active ? (
                  <button type="button" className="tb-btn tb-btn-text tb-contract-del" onClick={() => setAsk('leave')} disabled={busy}>
                    퇴사 처리
                  </button>
                ) : (
                  <button type="button" className="tb-btn tb-btn-text" onClick={() => void leave(false)} disabled={busy}>
                    퇴사 취소
                  </button>
                )}
                <button type="button" className="tb-btn tb-btn-text" onClick={() => setAsk('reset')} disabled={busy}>
                  비밀번호 초기화
                </button>
              </>
            ) : null}
            <p className="tb-contract-dlg-hint" />
            <button type="button" className="tb-btn" onClick={onClose}>
              닫기
            </button>
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => void save()} disabled={busy}>
              {busy ? '하는 중…' : s ? '저장' : '만들기'}
            </button>
          </>
        )
      }
    >
      <div className="tb-contract-fgrid">
        <label className="tb-contract-fl">
          <span>이름</span>
          <input className="tb-in" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 김알바" />
        </label>
        <label className="tb-contract-fl">
          <span>휴대폰 (아이디)</span>
          <input className="tb-in" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="010-0000-0000" />
        </label>
        <div className="tb-contract-fl is-wide">
          <span>일하는 매장 (여러 곳 가능)</span>
          <div className="tb-att-pick" role="group" aria-label="일하는 매장">
            {sites.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={stores.includes(x.id)}
                onClick={() => setStores((v) => (v.includes(x.id) ? v.filter((y) => y !== x.id) : [...v, x.id]))}
              >
                {x.short}
              </button>
            ))}
          </div>
        </div>
        <label className="tb-contract-fl">
          <span>시급 (원)</span>
          <input className="tb-in" inputMode="numeric" value={wage ? Number(wage).toLocaleString('ko-KR') : ''} onChange={(e) => setWage(e.target.value.replace(/[^\d]/g, ''))} />
        </label>
        <div className="tb-contract-fl">
          <span>공제</span>
          <TbSeg full label="공제" items={TAX_ITEMS} value={tax} onChange={setTax} />
        </div>
        <div className="tb-contract-fl">
          <span>입사일</span>
          <DateField value={joinedOn} ariaLabel="입사일" onChange={setJoinedOn} />
        </div>
        <label className="tb-contract-fl">
          <span>메모</span>
          <input className="tb-in" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예: 주말 오후 · 홀" />
        </label>
      </div>
    </ContractDialog>
  );
}

/* ---------- 출근 위치 · 반경 ---------- */
interface Hit {
  name?: string;
  address?: string;
  roadAddress?: string;
  lat: number;
  lng: number;
}
function SiteDlg({ site, onClose, onSaved }: { site: Site; onClose: () => void; onSaved: () => void }) {
  const [lat, setLat] = useState(site.lat);
  const [lng, setLng] = useState(site.lng);
  const [address, setAddress] = useState(site.address ?? '');
  const [radius, setRadius] = useState(String(site.radiusM));
  const [fivePlus, setFivePlus] = useState(site.fivePlus);
  const [q, setQ] = useState(site.address ?? '');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [post, setPost] = useState(false);
  const closePost = useCallback(() => setPost(false), []);
  const [pin, setPin] = useState(false);
  const closePin = useCallback(() => setPin(false), []);

  const search = async () => {
    if (!q.trim()) return;
    setBusy(true);
    try {
      setHits(await api<Hit[]>(`attend/geocode?q=${encodeURIComponent(q.trim())}`));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 다음 주소 검색에서 고른 주소 → 좌표 (도로명으로 못 찾으면 지번으로 한 번 더)
  const fromPostcode = async (r: PostcodeResult) => {
    setPost(false);
    setQ(r.address);
    setBusy(true);
    try {
      let L: Hit[] = [];
      for (const a of [r.roadAddress, r.jibunAddress].filter(Boolean)) {
        L = await api<Hit[]>(`attend/geocode?q=${encodeURIComponent(a)}`);
        if (L.length) break;
      }
      const h = L[0];
      setHits(h ? null : L);
      if (h) {
        setLat(h.lat);
        setLng(h.lng);
        setAddress(r.buildingName ? `${r.address} (${r.buildingName})` : r.address);
        toast('주소 위치로 맞췄어요. 저장을 눌러 주세요');
      } else toast('이 주소의 좌표를 찾지 못했어요. 지도에서 핀으로 골라 주세요');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 지도에서 핀으로 고른 자리 (내 위치에서 시작)
  const fromPin = (p: PinPick) => {
    setPin(false);
    setHits(null);
    setLat(p.lat);
    setLng(p.lng);
    setAddress(p.address ?? `지도에서 고른 위치 (${p.lat.toFixed(5)}, ${p.lng.toFixed(5)})`);
    toast('지도에서 고른 위치로 맞췄어요. 저장을 눌러 주세요');
  };
  const save = async () => {
    setBusy(true);
    try {
      await api(`attend/sites/${site.id}`, {
        method: 'PUT',
        body: { ...(lat != null && lng != null ? { lat, lng, address: address || null } : {}), radiusM: Number(radius), fivePlus },
      });
      toast('저장했어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <ContractDialog
      title={`${site.short} 출근 위치`}
      note="직원은 이 위치에서 반경 안에 있을 때만 출퇴근을 찍을 수 있어요"
      size="m"
      onClose={onClose}
      footer={
        <>
          <p className="tb-contract-dlg-hint">{lat != null ? `좌표 ${lat.toFixed(5)}, ${lng?.toFixed(5)}` : '위치를 골라 주세요'}</p>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="tb-btn tb-btn-pri" onClick={() => void save()} disabled={busy}>
            저장
          </button>
        </>
      }
    >
      <div className="tb-contract-fgrid">
        <div className="tb-contract-fl is-wide">
          <span>매장 주소</span>
          <button type="button" className="tb-att-addr" onClick={() => setPost(true)} disabled={busy}>
            <span className={address ? '' : 'is-ph'}>{busy ? '위치를 찾는 중…' : address || '주소를 검색해 주세요'}</span>
            <b>{address ? '다시 검색' : '주소 검색'}</b>
          </button>
          <span className="tb-att-alt">
            <button type="button" className="tb-link" onClick={() => setPin(true)} disabled={busy}>
              지도에서 핀으로 고르기
            </button>
            <span>내 위치에서 시작해요</span>
          </span>
          <details className="tb-att-more" open={!!hits && !post}>
            <summary>상호 · 키워드로 찾기</summary>
            <span className="tb-att-search">
              <input
                className="tb-in"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && void search()}
                placeholder="예: 안성깍두기 고덕점"
              />
              <button type="button" className="tb-btn" onClick={() => void search()} disabled={busy}>
                찾기
              </button>
            </span>
          </details>
          {post ? (
            <DaumPostcode
              q={postcodeHint(q)}
              onClose={closePost}
              onPick={(r) => void fromPostcode(r)}
              onError={(m) => {
                setPost(false);
                toast(m);
              }}
            />
          ) : null}
          {pin ? <PinMap start={lat != null && lng != null ? { lat, lng } : null} address={site.address} onPick={fromPin} onClose={closePin} /> : null}
          {hits ? (
            hits.length ? (
              <ul className="tb-att-hits">
                {hits.slice(0, 6).map((h, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      aria-pressed={lat === h.lat && lng === h.lng}
                      onClick={() => {
                        setLat(h.lat);
                        setLng(h.lng);
                        setAddress(h.roadAddress || h.address || h.name || q);
                      }}
                    >
                      <b>{h.name || h.roadAddress || h.address}</b>
                      <span>{h.roadAddress || h.address}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <em className="tb-contract-fmiss">찾은 곳이 없어요. 도로명 주소로 다시 찾아 주세요</em>
            )
          ) : null}
        </div>
        <div className="tb-contract-fl">
          <span>반경</span>
          <TbSeg full label="반경" items={RADII} value={(RADII.some((r) => r[0] === radius) ? radius : '100') as (typeof RADII)[number][0]} onChange={setRadius} />
        </div>
        <div className="tb-contract-fl">
          <span>상시 근로자</span>
          <TbSeg
            full
            label="상시 근로자"
            items={[
              ['u5', '5인 미만'],
              ['p5', '5인 이상'],
            ]}
            value={fivePlus ? 'p5' : 'u5'}
            onChange={(k) => setFivePlus(k === 'p5')}
          />
        </div>
        <p className="tb-contract-fl is-wide tb-cell-s">
          실내에서는 휴대폰 위치가 20~50m 틀려요. 50m 로 좁히면 매장 안에서도 안 찍힐 수 있어요. 5인 이상이면 연장 · 야간 가산수당(0.5배)을 계산해요.
        </p>
      </div>
    </ContractDialog>
  );
}
