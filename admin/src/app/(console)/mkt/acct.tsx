'use client';

import { useState, type ReactNode } from 'react';
import { Modal } from '@the-besir/ui';
import { StPill, SyncBar, igHandle, openStores, soon, type Store } from './common';

/* 계정 · 로그인 (기존 mktAcct + acAllCard + 점주 미팅 모드 + acctBulk 동의서). 자격 증명 API 가 없어 저장된 계정은 없다. */

const HQ_IG = 'ggagdugi.official';
const shared = (s?: Store) => !!s && igHandle(s.links?.insta) === HQ_IG;

/** 기존 aaSt(): 저장된 계정 · 상태가 없을 때의 문구 */
function AaSt({ kind, s }: { kind: 'naver' | 'ig'; s?: Store }) {
  if (kind === 'ig' && s && shared(s))
    return (
      <>
        <span className="tag">본사 인스타</span>
        <span className="m">@ggagdugi.official로 같이 관리</span>
      </>
    );
  return <span className="m">{kind === 'ig' && s && !s.links?.insta ? '매장 인스타 없음 · 새로 만들면 넣어 주세요' : '아직 안 넣었어요'}</span>;
}

/** 가맹점 한번에 로그인 (네이버 플레이스 · 인스타) */
function AllCard({ S }: { S: Store[] }) {
  type Row = { id: string; name: string; sub?: string; s?: Store };
  const rows: Row[] = [{ id: 'hq', name: '본사', sub: '먼저 넣어 주세요 · 매장 확인 뒤 돌아올 계정' } as Row].concat(S.map((s) => ({ id: s.id, name: s.name, s })));
  const cell = (k: 'naver' | 'ig', r: Row) => {
    const hd = r.s ? igHandle(r.s.links?.insta) : '';
    const def = k === 'ig' ? (r.id === 'hq' ? HQ_IG : hd && hd !== HQ_IG ? hd : '') : '';
    const ph = k === 'naver' ? (r.id === 'hq' ? '본사 네이버 아이디' : '네이버 아이디') : shared(r.s) ? '본사 인스타 사용 중' : '인스타 아이디 (@ 없이)';
    return (
      <div>
        <div className="aa-lb">
          <span className={`aa-lg ${k === 'naver' ? 'nv' : 'ig'}`}>{k === 'naver' ? 'N' : 'IG'}</span>
          {k === 'naver' ? '네이버 플레이스' : '인스타그램'}
        </div>
        <div className="aa-in">
          <input defaultValue={def} placeholder={ph} autoComplete="off" autoCapitalize="off" spellCheck={false} />
          <input type="password" placeholder="비밀번호" autoComplete="new-password" onKeyDown={(e) => e.key === 'Enter' && soon()} />
        </div>
        <div className="aa-st">
          <AaSt kind={k} s={r.s} />
        </div>
      </div>
    );
  };
  const nIg = S.filter((s) => s.links?.insta).length;
  return (
    <div className="card aa" id="acAll">
      <h3>
        가맹점 한번에 로그인{' '}
        <span className="xs mut" style={{ fontWeight: 500 }}>
          네이버 플레이스 · 인스타
        </span>
      </h3>
      <div className="xs mut" style={{ margin: '-2px 0 12px' }}>
        매장마다 아이디 · 비밀번호를 넣고 맨 아래 <b>모두 로그인</b>을 한 번만 누르세요. 저장된 비밀번호는 다시 안 넣어도 돼요.
      </div>
      <div className="aa-h">
        <span>매장</span>
        <span>
          <span className="aa-lg nv">N</span>네이버 플레이스
        </span>
        <span>
          <span className="aa-lg ig">IG</span>인스타그램
        </span>
      </div>
      {rows.map((r) => (
        <div key={r.id} className={`aa-r${r.id === 'hq' ? ' hq' : ''}`}>
          <div className="aa-n">
            <b>{r.name}</b>
            {r.sub && <div className="xs mut">{r.sub}</div>}
          </div>
          {cell('naver', r)}
          {cell('ig', r)}
        </div>
      ))}
      <div className="aa-f">
        <button className="btn acc" onClick={soon}>
          모두 로그인
        </button>
        <span className="aa-cnt">
          네이버 <b>0</b>/{S.length} · 인스타 <b>0</b>/{nIg} 연결
        </span>
      </div>
      <div className="xs mut" style={{ marginTop: 10, lineHeight: 1.5 }}>
        🔒 비밀번호는 대표님 맥만 풀 수 있게 잠가서 저장해요. 네이버는 한 번에 한 계정만 로그인돼서, Aside가 매장마다 차례로 바꿔 확인하고 본사 계정으로 되돌려요. 처음엔 점주님
        휴대폰에 로그인 승인 알림이 갈 수 있어요.
      </div>
    </div>
  );
}

const KINDS = [
  ['naver', '네이버', 'nv', 'N', '네이버 아이디', '스마트플레이스 리뷰 답글'],
  ['ig', '인스타그램', 'ig', 'IG', '인스타 아이디', '댓글 · 답글 · 팔로워'],
  ['th', '스레드', 'th', '@', '인스타 아이디', '인스타 계정으로 로그인돼요'],
  ['kakao', '카카오톡 채널', 'kk', 'K', '카카오 아이디 (이메일/전화)', '채널 친구 수 · 관리자센터'],
] as const;

/** 매장 계정 로그인 창 (기존 acctBulk): 매장마다 네이버 · 인스타 · 제때 + 동의서 서명 상태 */
function BulkModal({ S, onClose }: { S: Store[]; onClose: () => void }) {
  const inp = (ph: string, pw?: boolean) =>
    pw ? <input type="password" autoComplete="new-password" placeholder={ph} /> : <input autoComplete="off" autoCapitalize="off" placeholder={ph} />;
  const box = (title: string, ph: string, off?: string) => (
    <div className="bk-f">
      <div className="xs b" style={{ marginBottom: 4 }}>
        {title}
      </div>
      {off ? (
        <div className="xs mut" style={{ padding: '10px 0' }}>
          {off}
        </div>
      ) : (
        <>
          {inp(ph)}
          {inp('비밀번호', true)}
        </>
      )}
    </div>
  );
  const card = (sid: string, name: string, sub: string, fields: ReactNode, consent: boolean) => (
    <div key={sid} className={`card bk-c${sid === 'hq' ? ' bk-hq' : ''}`}>
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        <b style={{ fontSize: 15.5 }}>{name}</b>
        {sub && <span className="xs mut">{sub}</span>}
        <span className="grow" />
        {consent && (
          <span>
            <button className="btn sm" onClick={soon}>
              점주 앱으로 서명 받기
            </button>
          </span>
        )}
        <button className="btn sm acc" onClick={soon}>
          저장 · 확인
        </button>
      </div>
      <div className="bk-g">{fields}</div>
      <div className="bk-st">
        <span className="xs mut">계정 없음</span>
      </div>
    </div>
  );
  return (
    <Modal
      title="매장 계정 로그인"
      wide
      onClose={onClose}
      footer={
        <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={soon}>
            동의서 서명 전체 요청
          </button>
          <button className="btn" onClick={soon}>
            저장된 계정 모두 다시 확인
          </button>
          <button className="btn" onClick={onClose}>
            닫기
          </button>
          <button className="btn acc" onClick={soon}>
            입력한 것 모두 저장 · 확인
          </button>
        </div>
      }
    >
      <div className="note" style={{ margin: '6px 0 12px' }}>
        <b>점주와 통화하면서 한 곳씩:</b> 매장 카드에 아이디 · 비밀번호를 넣고 <b>저장 · 확인</b>을 누르세요. Aside가 다음 실시간 수집(10분마다, 08~23시) 때 바로 로그인해 보고, 결과가
        카드 아래에 자동으로 떠요(창을 열어 두면 20초마다 새로 고침). <b>승인 대기</b>가 뜨면 점주에게 휴대폰 로그인 알림을 승인해 달라고 하세요(2분 기다려요). 더 빨리 보려면 Aside
        채팅에 &quot;○○점 로그인 확인해줘&quot;라고 하셔도 돼요.
      </div>
      <div style={{ padding: 2 }}>
        {card(
          'hq',
          '본사 (통합)',
          '매장 계정과 오갈 때 필요 · 먼저 넣어 주세요',
          <>
            {box('네이버', '본사 네이버 (예: yj7098)')}
            {box('인스타', '본사 인스타')}
            {box('제때', '', '본사 제때는 맥에 저장돼 있어요')}
          </>,
          false,
        )}
        {S.map((s) =>
          card(
            s.id,
            s.name,
            '',
            <>
              {box('네이버 스마트플레이스', '네이버 아이디')}
              {box(`인스타${s.links?.insta ? ` @${igHandle(s.links.insta)}` : ''}`, '인스타 아이디', s.links?.insta ? '' : '매장 인스타 없음')}
              {box('제때 (발주 자동 입력)', '제때 아이디')}
            </>,
            true,
          ),
        )}
      </div>
      <div className="xs mut" style={{ marginTop: 8 }}>
        비밀번호는 바로 암호화되고 이 맥에서만 풀려요. 저장된 비밀번호는 다시 넣지 않아도 돼요. 네이버 = 리뷰 답글 · 인스타 = 댓글 · 제때 = 점주 앱 발주 자동 입력.
      </div>
    </Modal>
  );
}

export function AcctTab({ rows, bulk, onBulk }: { rows: Store[] | null; bulk: boolean; onBulk: (on: boolean) => void }) {
  const S = openStores(rows);
  const [sc, setSc] = useState('hq');
  const st = sc === 'hq' ? undefined : S.find((s) => s.id === sc);

  return (
    <>
      <SyncBar />
      <AllCard S={S} />
      <div className="card meetc">
        <div className="row wrap" style={{ gap: 12 }}>
          <div className="mi">🤝</div>
          <div className="grow" style={{ minWidth: 200 }}>
            <b>점주 미팅 모드</b> <span className="tag">꺼짐</span>
            <div className="xs mut" style={{ marginTop: 3 }}>
              켜 두면 점주와 미팅하며 넣은 계정을 몇 초 만에 바로 확인해요 (끄면 10분 간격) · 이 맥이 켜져 있어야 해요
            </div>
          </div>
          <button className="btn acc" onClick={soon}>
            미팅 모드 켜기 (2시간)
          </button>
        </div>
      </div>
      <div className="dxh" style={{ marginTop: 22 }}>
        계정 하나씩 · 스레드 · 카카오톡
      </div>
      <div className="acs">
        <span className="xs mut" style={{ marginRight: 4 }}>
          누구 계정?
        </span>
        {([['hq', '본사']] as [string, string][]).concat(S.map((s) => [s.id, s.name.length > 2 ? s.name.replace(/점$/, '') : s.name])).map(([v, n]) => (
          <button key={v} className={sc === v ? 'on' : ''} onClick={() => setSc(v)}>
            {n}
          </button>
        ))}
      </div>
      <div className="acg acg4">
        {KINDS.map(([kind, title, cls, lg, ph, desc]) => {
          const real = kind === 'th' ? 'ig' : kind;
          const nw = st && ((real === 'ig' && !st.links?.insta) || kind === 'kakao') ? (kind === 'kakao' ? '매장 카카오 채널을 새로 만들었다면 그 계정을 넣어 주세요' : '아직 매장 인스타가 없어요 · 새로 만든 계정을 넣고 로그인하면 연결돼요') : '';
          return (
            <div key={`${sc}-${kind}`} className={`card acc-card ${cls}C`}>
              <div className="pf">
                <div className={`lg ${cls}`}>{lg}</div>
                <div className="grow">
                  <b style={{ fontSize: 16 }}>{title}</b>
                  <div className="xs mut">{desc}</div>
                </div>
              </div>
              {nw && (
                <div className="xs" style={{ margin: '-4px 0 10px', padding: '8px 10px', borderRadius: 10, background: 'rgba(255,138,61,.12)', color: '#c2410c' }}>
                  ✨ {nw}
                </div>
              )}
              <div className="row" style={{ gap: 8, marginBottom: 12, alignItems: 'flex-start' }}>
                <StPill big />
                <div className="grow">
                  <div className="sm mut">아직 저장된 계정이 없어요</div>
                </div>
              </div>
              <label className="xs mut">아이디</label>
              <input placeholder={ph} autoComplete="off" autoCapitalize="off" style={{ width: '100%', margin: '4px 0 10px' }} />
              <label className="xs mut">비밀번호</label>
              <input
                type="password"
                placeholder="비밀번호"
                autoComplete="new-password"
                style={{ width: '100%', margin: '4px 0 12px' }}
                onKeyDown={(e) => e.key === 'Enter' && soon()}
              />
              <button className="btn acc" style={{ width: '100%', justifyContent: 'center', padding: 12 }} onClick={soon}>
                로그인
              </button>
            </div>
          );
        })}
      </div>
      <div className="note" style={{ marginTop: 14 }}>
        <span className="lock">🔒</span> 아이디 · 비밀번호를 넣고 <b>로그인</b>만 누르세요. 비밀번호는 대표님 맥만 풀 수 있게 잠가서 저장하고, Aside가 10분 안에 로그인해서 결과(
        <b>로그인됨</b> / <b>실패</b> / <b>휴대폰 인증 필요</b>)를 여기에 보여드려요. 휴대폰 인증이 뜨면 승인하고 다시 <b>로그인</b>을 눌러 주세요.
      </div>
      {bulk && <BulkModal S={S} onClose={() => onBulk(false)} />}
    </>
  );
}
