'use client';

import { useState } from 'react';
import { KpiBox, Seg, StPill, StoreSeg, SyncBar, openStores, soon, type Store } from './common';

/* AI 댓글 관리 (기존 mktReply2 + acctMini). 리뷰 · 댓글 수집 API 가 없어 목록은 비어 있다. */

export function ReplyTab({ rows, onTab }: { rows: Store[] | null; onTab: (t: string) => void }) {
  const S = openStores(rows);
  const [sel, setSel] = useState('');
  const [ch, setCh] = useState<'all' | 'nv' | 'ig' | 'th'>('all');
  const [f, setF] = useState<'todo' | 'ok' | 'done' | 'all'>('todo');
  const [apOn, setApOn] = useState(true);
  const tone = '따뜻하고 짧게, 매장 이름을 넣어서';

  return (
    <>
      <SyncBar />
      <div className="grid g4">
        <KpiBox l="새 리뷰 · 댓글 (7일)" v="0건" s="네이버 0 · 인스타 0 · 스레드 0" />
        <KpiBox l="답글 필요" v={<span className="">0건</span>} s="초안 없음 0건" />
        <KpiBox l="AI 초안 · 승인 대기" v="0 · 0" s="초안은 Aside가 30분마다 작성" />
        <KpiBox l="응답률 (30일)" v="—" s="네이버 답글 게시 0 / 0" />
      </div>
      <div className="card" style={{ marginTop: 14, padding: '12px 16px' }}>
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="sw">
            <input
              type="checkbox"
              checked={apOn}
              onChange={(e) => {
                setApOn(e.target.checked);
                soon();
              }}
            />
            <span className="sl" />
          </label>
          <div className="grow">
            <b>승인한 답글 자동 등록 {apOn ? <span className="grn">ON</span> : <span className="mut">OFF</span>}</b>
            <div className="xs mut">
              승인을 누르면 Aside가 다음 동기화(최대 30분) 때 네이버 스마트플레이스 · 인스타에 그대로 등록하고 &apos;게시됨&apos;으로 바꿔요. 매장 관리 권한이 있는 계정이 이 컴퓨터
              브라우저에 로그인돼 있어야 해요. 권한이 없는 매장은 등록하지 않고 &apos;등록 대기&apos;로 남겨요.
            </div>
          </div>
          <span className="tag ">등록 대기 0건</span>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14, padding: '14px 18px' }}>
        <div className="row wrap" style={{ gap: 12 }}>
          <b className="sm">계정 연결</b>
          <span className="sm">
            스마트플레이스 <StPill /> <span className="xs mut">권한 매장 0/{S.length}</span>
          </span>
          <span className="sm">
            인스타 <StPill />
          </span>
          <span className="sm">
            카카오 <StPill />
          </span>
          <span className="grow" />
          <button className="btn sm pri" onClick={() => onTab('acct')}>
            계정 · 로그인 관리 →
          </button>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          매장별 답글 현황 <span className="r mut sm">네이버 최근 30일 · 인스타 댓글</span>
        </h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>매장</th>
                <th className="n">네이버 리뷰</th>
                <th className="n">답글 필요</th>
                <th className="n">AI 초안</th>
                <th className="n">승인</th>
                <th className="n">게시됨</th>
                <th className="n">응답률</th>
                <th className="n">인스타·스레드 미답변</th>
              </tr>
              {S.map((s) => (
                <tr key={s.id}>
                  <td>
                    <a href="#" className="blu" onClick={(e) => (e.preventDefault(), setSel(s.id))}>
                      {s.name}
                    </a>
                  </td>
                  <td className="n">0</td>
                  <td className="n ">0</td>
                  <td className="n">0</td>
                  <td className="n">0</td>
                  <td className="n grn">0</td>
                  <td className="n">—</td>
                  <td className="n">—</td>
                </tr>
              ))}
              <tr>
                <td>본사 공식 인스타 · 스레드</td>
                <td colSpan={6}></td>
                <td className="n">—</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div className="row wrap" style={{ margin: '14px 0 12px' }}>
        <StoreSeg list={S.map((s) => [s.id, s.name])} cur={sel} onPick={setSel} />
      </div>
      <div className="row wrap" style={{ marginBottom: 12, gap: 8 }}>
        <Seg
          items={[
            ['all', '전체'],
            ['nv', '네이버 리뷰'],
            ['ig', '인스타 댓글'],
            ['th', '스레드 댓글'],
          ]}
          cur={ch}
          onPick={setCh}
        />
        <Seg
          items={[
            ['todo', '답글 필요'],
            ['ok', '승인됨'],
            ['done', '게시됨'],
            ['all', '전체'],
          ]}
          cur={f}
          onPick={setF}
        />
        <span className="grow" />
        <span className="sm mut">말투: {tone}</span>
        <button className="btn sm" onClick={soon}>
          말투
        </button>
      </div>
      <div className="card empty">해당하는 리뷰 · 댓글이 없어요</div>
      <div className="note" style={{ marginTop: 12 }}>
        흐름: Aside가 30분마다 네이버 새 리뷰와 인스타 댓글을 읽고 말투에 맞춰 AI 답글 초안을 씁니다 → 본사가 고치고 승인 →{' '}
        <b>자동 등록이 켜져 있으면 Aside가 다음 동기화 때 그대로 등록</b> (꺼져 있거나 권한이 없으면 &apos;복사 후 스마트플레이스/인스타&apos;로 직접). 네이버에서 직접 단 답글도 다음 동기화
        때 자동으로 &apos;게시됨&apos;이 돼요. 승인하지 않은 초안은 절대 올리지 않아요. 인스타 댓글은 계정 주인이 이 컴퓨터 브라우저에 로그인해 두어야 읽을 수 있어요.
      </div>
    </>
  );
}
