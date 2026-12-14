'use client';

import { useState } from 'react';
import { IG_HQ, KpiBox, SNS_MODES, Stacking, StoreSeg, SyncBar, TrendCard, nUrl, openStores, type Store } from './common';

/* 인스타 · 스레드 · 카카오톡 분석 (기존 mktInsta2 · mktThreads · mktKakao2). 수집 API 가 없어 숫자는 비어 있다. */

type Mode = 'day' | 'week' | 'year';
interface Ent {
  sid: string;
  name: string;
  url: string;
  shares: string[];
}
const short = (n: string) => n.replace(/ \(.*\)/, '');
const dash = <span className="mut">—</span>;

/** 기존 igEntities(): 본사 공식 + 매장 인스타 (같은 계정을 쓰는 매장은 묶음) */
function igEntities(open: Store[]): Ent[] {
  const L: Ent[] = [{ sid: 'hq', name: '본사 공식 (ggagdugi.official)', url: IG_HQ, shares: [] }];
  open.forEach((s) => {
    const u = s.links?.insta;
    if (!u) return;
    if (nUrl(u) === nUrl(IG_HQ)) return void L[0].shares.push(s.name);
    const ex = L.find((e) => nUrl(e.url) === nUrl(u));
    if (ex) ex.shares.push(s.name);
    else L.push({ sid: s.id, name: s.name, url: u, shares: [] });
  });
  return L;
}

export function InstaTab({ rows }: { rows: Store[] | null }) {
  const [sel, setSel] = useState('');
  const [mode, setMode] = useState<Mode>('day');
  const open = openStores(rows);
  const E = igEntities(open);
  const dd = (
    <>
      <Stacking />
    </>
  );
  return (
    <>
      <SyncBar />
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <StoreSeg list={E.map((e) => [e.sid, short(e.name)])} cur={sel} onPick={setSel} />
      </div>
      <div className="grid g4">
        <KpiBox l="팔로워" v="—" s={<>오늘 {dd} · 7일 {dd}</>} />
        <KpiBox l="팔로잉 · 게시물" v="— · —" s="팔로잉 · 게시물 수" />
        <KpiBox l="하트 (최근 게시물 0개)" v="0개" />
        <KpiBox l="댓글 · 리포스트 · 공유" v="0 · — · —" s="리포스트 · 공유는 계정 주인 로그인 필요" />
      </div>
      <TrendCard
        title="팔로워 · 팔로잉 추이"
        mode={mode}
        modes={SNS_MODES}
        onMode={setMode}
        series={[
          { name: '팔로워', color: '#e5432f' },
          { name: '팔로잉', color: '#5aa9ff' },
        ]}
        unit="명"
      />
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          계정별 <span className="r mut sm">하트 · 댓글은 최근 게시물 12개 합계</span>
        </h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>계정</th>
                <th className="n">팔로워</th>
                <th className="n">팔로잉</th>
                <th className="n">게시물</th>
                <th className="n">하트</th>
                <th className="n">댓글</th>
                <th className="n">평균 하트</th>
                <th className="n">7일 팔로워</th>
                <th>14일</th>
                <th></th>
              </tr>
              {E.map((e) => (
                <tr key={e.sid}>
                  <td>
                    <a href="#" className="blu" onClick={(ev) => (ev.preventDefault(), setSel(e.sid))}>
                      {e.name}
                    </a>
                    {e.shares.length > 0 && <div className="xs mut">같이 쓰는 매장: {e.shares.join(', ')}</div>}
                  </td>
                  <td className="n b">—</td>
                  <td className="n">—</td>
                  <td className="n">—</td>
                  <td className="n">—</td>
                  <td className="n">—</td>
                  <td className="n">—</td>
                  <td className="n">{dash}</td>
                  <td></td>
                  <td>
                    <a className="xs blu" href={e.url} target="_blank" rel="noreferrer">
                      열기 ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          인스타가 없는 매장: {open.filter((s) => !s.links?.insta).map((s) => s.name).join(', ') || '없음'} · 매장 링크 탭에서 추가하면 다음 동기화부터 들어와요.
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>최근 게시물 반응</h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>날짜</th>
                <th>계정</th>
                <th>내용</th>
                <th className="n">하트</th>
                <th className="n">댓글</th>
                <th className="n">리포스트</th>
                <th className="n">공유</th>
                <th></th>
              </tr>
              <tr>
                <td colSpan={8} className="empty">
                  게시물 데이터가 아직 없어요. 지금 동기화를 눌러 주세요.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="note" style={{ marginTop: 10 }}>
          팔로워 · 팔로잉 · 게시물 · 하트 · 댓글 수는 로그인 없이 공개 페이지에서 읽어요. <b>리포스트 · 공유 수와 댓글 본문(AI 답글용)</b>은 인스타그램이 계정 주인에게만
          보여줘서, 이 컴퓨터 브라우저에서 각 계정에 한 번 로그인해 두면 다음 동기화부터 채워집니다.
        </div>
      </div>
    </>
  );
}

/** 스레드 분석: 본사 공식 계정 + 매장 스레드 (매장 스레드 주소는 아직 매장 정보에 없음) */
export function ThreadsTab({ rows, onTab }: { rows: Store[] | null; onTab: (t: string) => void }) {
  const [sel, setSel] = useState('');
  const [mode, setMode] = useState<Mode>('day');
  const E: Ent[] = [{ sid: 'hq', name: '본사 공식 (@ggagdugi.official)', url: 'https://www.threads.com/@ggagdugi.official', shares: [] }];
  openStores(rows).forEach((s) => {
    const u = s.links?.threads;
    if (u && !E.some((e) => nUrl(e.url) === nUrl(u))) E.push({ sid: s.id, name: s.name, url: u, shares: [] });
  });
  return (
    <>
      <SyncBar />
      {E.length > 1 && (
        <div className="row wrap" style={{ marginBottom: 12 }}>
          <StoreSeg list={E.map((e) => [e.sid, short(e.name)])} cur={sel} onPick={setSel} />
        </div>
      )}
      <div className="grid g4">
        <KpiBox l="팔로워" v="—" s={<>오늘 <Stacking /> · 7일 <Stacking /></>} />
        <KpiBox l="스레드 · 조회수" v="— · 0" s="게시물 수 · 최근 게시물 조회 합계" />
        <KpiBox l="좋아요 · 댓글" v="0 · 0" />
        <KpiBox l="리포스트 · 공유" v="0 · 0" s="퍼진 정도" />
      </div>
      <TrendCard
        title="팔로워 · 반응 추이"
        mode={mode}
        modes={SNS_MODES}
        onMode={setMode}
        series={[
          { name: '팔로워', color: '#e5432f' },
          { name: '좋아요(최근 게시물)', color: '#5aa9ff' },
          { name: '댓글', color: '#2fbf71' },
        ]}
      />
      <div className="card" style={{ marginTop: 14 }}>
        <h3>게시물별 반응</h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>날짜</th>
                <th>내용</th>
                <th className="n">조회</th>
                <th className="n">좋아요</th>
                <th className="n">댓글</th>
                <th className="n">리포스트</th>
                <th className="n">공유</th>
                <th></th>
              </tr>
              <tr>
                <td colSpan={8} className="empty">
                  게시물 데이터가 아직 없어요. 지금 동기화를 눌러 주세요.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          댓글 응대{' '}
          <span className="r">
            <a href="#" className="sm blu" onClick={(e) => (e.preventDefault(), onTab('reply'))}>
              AI 댓글 관리로 →
            </a>
          </span>
        </h3>
        <div className="row wrap" style={{ gap: 18, marginBottom: 8 }}>
          <span className="sm">
            읽은 댓글 <b>0</b>
          </span>
          <span className="sm grn">
            답글 단 댓글 <b>0</b>
          </span>
          <span className="sm ">
            답글 필요 <b>0</b>
          </span>
          <span className="sm">
            응답률 <b>—</b>
          </span>
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          로그아웃 상태에서는 스레드가 보여주는 댓글(게시물당 약 10개)만 읽어요. 계정에 로그인해 두면 전체 댓글을 읽고 승인한 답글을 자동 등록해요.
        </div>
      </div>
    </>
  );
}

/** 카카오톡 채널: 본사 채널 + 매장 채널 (채널 주소는 아직 매장 정보에 없음) */
export function KakaoTab({ rows, onTab }: { rows: Store[] | null; onTab: (t: string) => void }) {
  const [mode, setMode] = useState<Mode>('day');
  const open = openStores(rows);
  const E = open.filter((s) => s.links?.kakao).map((s) => ({ sid: s.id, name: s.name, url: s.links!.kakao! }));
  const none = open.filter((s) => !s.links?.kakao);
  return (
    <>
      <SyncBar />
      <div className="grid g4">
        <KpiBox l="전체 친구 수" v="—" s={`채널 ${E.length}개 합계`} />
        <KpiBox l="일간 증가" v={<Stacking />} s="어제 대비" />
        <KpiBox l="주간 증가" v={<Stacking />} s="7일 전 대비" />
        <KpiBox l="운영 중인 채널" v={`0 / ${E.length}`} s="친구 1명 이상" />
      </div>
      <TrendCard title="친구 수 추이" mode={mode} modes={SNS_MODES} onMode={setMode} series={[{ name: '전체 친구', color: '#f5c400' }]} unit="명" />
      <div className="card" style={{ marginTop: 14 }}>
        <h3>매장별 카카오톡 채널</h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>매장</th>
                <th>채널</th>
                <th className="n">친구</th>
                <th className="n">일간</th>
                <th className="n">주간</th>
                <th className="n">30일</th>
                <th>14일</th>
              </tr>
              {E.map((e) => (
                <tr key={e.sid}>
                  <td>{e.name}</td>
                  <td>
                    <a className="sm blu" href={e.url} target="_blank" rel="noreferrer">
                      {e.url.replace(/^https?:\/\//, '')} ↗
                    </a>
                  </td>
                  <td className="n b">—</td>
                  <td className="n">{dash}</td>
                  <td className="n">{dash}</td>
                  <td className="n">{dash}</td>
                  <td></td>
                </tr>
              ))}
              {none.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td colSpan={6} className="xs mut">
                    채널 없음 ·{' '}
                    <a href="#" className="blu" onClick={(e) => (e.preventDefault(), onTab('links'))}>
                      매장 링크에서 추가
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="note" style={{ marginTop: 10 }}>
          친구 0명 채널(경기광주 · 청주지웰시티 · 동탄)은 카카오맵 매장 등록 때 자동으로 만들어진 채널로 보여요. 점주님이 카카오톡 채널 관리자센터에서 운영을 시작하면 친구 수가
          쌓입니다. 본사 채널 주소는 매장 링크 탭의 &apos;본사 카카오톡 채널&apos;에 넣어 주세요.
        </div>
      </div>
    </>
  );
}
