'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon, TbPanel, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { PORTAL_URL, copyText } from '@/lib/urls';
import { brandStores, hourL, type Store } from './data';

/* =====================================================================
 * 점주 포털 2차 (옛 PortalTab 과 같은 API: orders/settings 의 notice · PUT orders/settings)
 *   ① 윗부분 왼쪽: 점주 포털 주소(복사 · 열어보기) + 로그인 방법 · 점주가 할 수 있는 일
 *      윗부분 오른쪽: 매장별 점주 계정 (users?kind=OWNER 를 읽기만. 계정 만들기 · 바꾸기는 설정 → 점주 계정)
 *   ② 점주 공지: 왼쪽 쓰는 칸, 오른쪽 점주 화면에 보이는 모양 미리 보기
 * ===================================================================== */

interface Owner {
  id: string;
  name: string;
  active: boolean;
  lastLoginAt: string | null;
  stores: { id: string }[];
}
const DAY = 86_400_000;
const ago = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / DAY);
  return d <= 0 ? '오늘' : d === 1 ? '어제' : `${d}일 전`;
};

/* ---------- 윗부분 ---------- */
function PortalHero({
  stores,
  cutoffHour,
}: {
  stores: Store[] | null;
  cutoffHour: number;
}) {
  const [owners, setOwners] = useState<Owner[] | null | 'err'>(null);
  // 휴대폰에서는 앞의 6곳만 보이고 '모두 보기'로 편다 (PC 는 두 칸이라 다 보인다)
  const [all, setAll] = useState(false);
  useEffect(() => {
    api<Owner[]>('users?kind=OWNER')
      .then(setOwners)
      .catch(() => setOwners('err'));
  }, []);
  const list = brandStores(stores ?? []);
  const rows = Array.isArray(owners)
    ? list
        .map((s) => {
          const os = owners.filter((u) => u.stores.some((x) => x.id === s.id));
          const o = os.find((u) => u.active) ?? os[0] ?? null;
          const tone: '' | 'ok' | 'warn' = !o
            ? 'warn'
            : !o.active
              ? ''
              : o.lastLoginAt &&
                  Date.now() - new Date(o.lastLoginAt).getTime() < 7 * DAY
                ? 'ok'
                : 'warn';
          const st = !o
            ? '계정 없음'
            : !o.active
              ? '중지됨'
              : o.lastLoginAt
                ? `${ago(o.lastLoginAt)} 로그인`
                : '로그인 전';
          return { s, o, tone, st, miss: !o };
        })
        // 손볼 곳 먼저: 계정 없음 → 로그인 전 · 7일 넘게 안 들어옴 → 나머지
        .sort(
          (a, b) =>
            Number(b.miss) - Number(a.miss) ||
            Number(b.tone === 'warn') - Number(a.tone === 'warn'),
        )
    : [];
  const has = rows.filter((r) => r.o?.active).length;
  const miss = rows.filter((r) => r.miss).length;
  return (
    <TbPanel className="tb-hero tb-logi-hero tb-logi-pth">
      <div className="tb-hero-k">
        <p className="tb-hero-l">점주 포털 주소</p>
        <p className="tb-logi-url">{PORTAL_URL}</p>
        <div className="tb-logi-url-a">
          <button
            type="button"
            className="tb-btn tb-btn-pri"
            onClick={() =>
              copyText(PORTAL_URL, () => toast('주소를 복사했어요'))
            }
          >
            <Icon name="copy" size={16} />
            주소 복사
          </button>
          <a
            className="tb-btn"
            href={PORTAL_URL}
            target="_blank"
            rel="noreferrer"
          >
            열어보기
          </a>
        </div>
        <p className="tb-hero-d">
          <span>폰에서 열고 &apos;홈 화면에 추가&apos;하면 앱처럼 써요</span>
        </p>
        <dl className="tb-kv">
          <div>
            <dt>로그인</dt>
            <dd>매장별 아이디 · 비밀번호</dd>
          </div>
          <div>
            <dt>점주가 하는 일</dt>
            <dd>
              자기 매장 발주 ·{' '}
              {hourL(cutoffHour).replace('오후 ', '').replace('오전 ', '')} 전
              취소
            </dd>
          </div>
          <div>
            <dt>비밀번호를 바꾸면</dt>
            <dd>기존 로그인이 풀려요</dd>
          </div>
        </dl>
      </div>
      <div className="tb-hero-c">
        <header className="tb-sec-h">
          <h2>매장별 점주 계정</h2>
          <p>
            {Array.isArray(owners) && list.length
              ? `${list.length}곳 중 ${has}곳 사용 중${miss ? ` · ${miss}곳 계정 없음` : ''}`
              : '매장마다 만들어 전달해요'}
          </p>
          <div className="tb-sec-a">
            <Link className="tb-btn" href="/settings?tab=owner">
              점주 계정 관리
            </Link>
          </div>
        </header>
        {owners === 'err' ? (
          <p className="tb-empty">
            계정 목록을 볼 권한이 없어요. 계정 만들기 · 비밀번호 바꾸기는 설정의
            점주 계정에서 해요.
          </p>
        ) : !owners || !stores ? (
          <p className="tb-empty">계정을 불러오는 중이에요</p>
        ) : rows.length ? (
          <>
            <ul className={`tb-logi-ow ${all ? 'is-all' : ''}`}>
              {rows.map((r) => (
                <li key={r.s.id} className={r.miss ? 'is-miss' : ''}>
                  <b>{storeShort(r.s.name)}</b>
                  <span className="w">
                    {r.o
                      ? `${r.o.name} 점주`
                      : r.s.status === 'PREPARING'
                        ? '오픈 준비'
                        : '–'}
                  </span>
                  <span className={`tb-lv ${r.tone ? `is-${r.tone}` : ''}`}>
                    {r.st}
                  </span>
                </li>
              ))}
            </ul>
            {rows.length > 6 && !all ? (
              <button
                type="button"
                className="tb-btn tb-logi-ow-more"
                onClick={() => setAll(true)}
              >
                {rows.length}곳 모두 보기
              </button>
            ) : null}
          </>
        ) : (
          <p className="tb-empty">발주를 받는 매장이 없어요</p>
        )}
      </div>
    </TbPanel>
  );
}

/* ---------- 점주 공지 ---------- */
function NoticePanel({
  canWrite,
  cutoffHour,
}: {
  canWrite: boolean;
  cutoffHour: number;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ notice?: string }>('orders/settings')
      .then((s) => {
        setNotice(s.notice ?? '');
        setSaved(s.notice ?? '');
      })
      .catch((e: Error) => toast(e.message));
  }, []);
  const dirty = notice != null && notice !== saved;
  const save = async () => {
    setBusy(true);
    try {
      await api('orders/settings', { method: 'PUT', body: { notice } });
      setSaved(notice);
      toast('저장했어요');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <TbPanel title="점주 공지" note="점주 포털 발주 화면 맨 위에 보여요">
      <div className="tb-logi-nt">
        <div className="tb-logi-nt-w">
          <textarea
            className="tb-in tb-logi-ta tb-logi-nt-ta"
            aria-label="점주 공지"
            value={notice ?? ''}
            readOnly={!canWrite}
            disabled={notice == null}
            placeholder={
              notice == null
                ? '불러오는 중이에요'
                : '마감 시간 변경 · 가격 변경 · 담당자 연락처처럼 점주가 알아야 할 것을 적어 주세요'
            }
            onChange={(e) => setNotice(e.target.value)}
          />
          <div className="tb-logi-nt-f">
            <span>
              {notice == null
                ? ''
                : dirty
                  ? '저장하지 않은 내용이 있어요'
                  : notice
                    ? `${notice.length}자 · 저장됨`
                    : '공지가 없어요'}
            </span>
            {canWrite ? (
              <>
                {dirty ? (
                  <button
                    type="button"
                    className="tb-btn"
                    onClick={() => setNotice(saved)}
                  >
                    되돌리기
                  </button>
                ) : null}
                <button
                  type="button"
                  className="tb-btn tb-btn-pri"
                  onClick={() => void save()}
                  disabled={notice == null || busy || !dirty}
                >
                  저장
                </button>
              </>
            ) : (
              <span>보기만 할 수 있어요</span>
            )}
          </div>
        </div>
        <figure className="tb-logi-nt-p" aria-label="점주 화면 미리 보기">
          <figcaption>점주 화면 미리 보기</figcaption>
          <div className="sc">
            <p className="bn">
              <b>발주 가능</b>
              <span>{hourL(cutoffHour)}까지 · 배송 내일</span>
            </p>
            {notice ? (
              <p className="nt">{notice}</p>
            ) : (
              <p className="nt is-none">공지를 쓰면 여기에 보여요</p>
            )}
            <p className="ph">발주하기</p>
            <i />
            <i />
          </div>
        </figure>
      </div>
    </TbPanel>
  );
}

export function PortalN({
  canWrite,
  stores,
  cutoffHour,
}: {
  canWrite: boolean;
  stores: Store[] | null;
  cutoffHour: number;
}) {
  return (
    <div className="tb-stack tb-logi-portal">
      <PortalHero stores={stores} cutoffHour={cutoffHour} />
      <NoticePanel canWrite={canWrite} cutoffHour={cutoffHour} />
    </div>
  );
}
