'use client';

import { useCallback, useEffect, useState } from 'react';
import { Modal, SkKpis, SkList, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { KpiBox, Seg, StPill, StoreSeg, SyncBar, openStores, placeUrl, useMktSummary, type InboxItem, type Store } from './common';

/* 댓글 관리 (기존 mktReply2 + acctMini). 네이버 리뷰 · 인스타 · 스레드 댓글 수신함 → 답글 쓰기 → 승인 → 등록 */

const CH: Record<InboxItem['ch'], string> = { nv: '네이버', ig: '인스타', th: '스레드' };
const ST: Record<string, [string, string]> = {
  none: ['답글 필요', ''],
  drafting: ['초안', 'blu'],
  failed: ['등록 실패', 'red'],
  pending: ['승인 대기', 'yel'],
  approved: ['승인됨 · 등록 대기', 'yel'],
  posted: ['게시됨', 'grn'],
};

function Item({ x, store, onChanged }: { x: InboxItem; store?: Store; onChanged: () => void }) {
  const [v, setV] = useState(x.replyBody ?? '');
  const [busy, setBusy] = useState(false);
  // 자동 등록이 실패한 뒤 '직접 등록함'으로 게시됨이 된 것: 실제로 안 올라갔을 수 있어 다시 요청할 수 있게 연다
  const retry = x.replyStatus === 'posted' && !!x.note?.startsWith('실패');
  const locked = !retry && (x.replyStatus === 'pending' || x.replyStatus === 'posted');
  const call = async (path: string, body?: unknown, msg?: string) => {
    setBusy(true);
    try {
      await api(`mkt/inbox/${encodeURIComponent(x.id)}/${path}`, { method: path === 'reply' ? 'PUT' : 'POST', body });
      if (msg) toast(msg);
      onChanged();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // AI 초안: 서버가 매장 말투대로 Claude 로 쓰고 초안으로 저장한다 (올리지는 않음)
  const [drafting, setDrafting] = useState(false);
  const aiDraft = async () => {
    if (v.trim() && !confirm('쓰던 답글을 AI 초안으로 바꿀까요?')) return;
    setDrafting(true);
    try {
      const r = await api<{ body: string }>(`mkt/inbox/${encodeURIComponent(x.id)}/draft`, { method: 'POST', body: {} });
      setV(r.body);
      toast('AI 초안을 넣었어요. 고친 뒤 승인 요청하세요');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setDrafting(false);
    }
  };
  const [l, c] = ST[x.replyStatus] ?? [x.replyStatus, ''];
  return (
    <div className="card" style={{ marginBottom: 10 }}>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="tag">{CH[x.ch]}</span>
        <b className="sm">{store?.name ?? '본사'}</b>
        <span className="xs mut">
          {x.author ?? '익명'}
          {x.rating ? ` · ★${x.rating}` : ''} · {x.at ? new Date(x.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
        </span>
        {x.sent === 'neg' && <span className="tag red" title={x.aiNote ?? undefined}>부정{x.aiNote ? ` · ${x.aiNote}` : ''}</span>}
        {x.ai === 'mix' && <span className="tag yel" title="만족했지만 아쉬운 점이 있는 리뷰 (AI 분류)">아쉬움{x.aiNote ? ` · ${x.aiNote}` : ''}</span>}
        {x.needsHq && <span className="tag yel">본사 확인 필요</span>}
        <span className="grow" />
        <span className={`tag ${c}`}>{l}</span>
      </div>
      <div className="sm" style={{ margin: '8px 0', whiteSpace: 'pre-wrap' }}>
        {x.body}
      </div>
      {x.note && <div className="xs red" style={{ marginBottom: 6 }}>{x.note}</div>}
      <textarea
        rows={3}
        value={v}
        disabled={locked || busy || drafting}
        placeholder={drafting ? 'AI 가 초안을 쓰는 중…' : '답글을 써 주세요 · AI 초안을 눌러도 돼요'}
        onChange={(e) => setV(e.target.value)}
      />
      <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
        {retry && (
          <button
            className="btn sm pri"
            disabled={busy || !v.trim()}
            onClick={() =>
              confirm('자동 등록이 실패했던 답글이에요. 직접 올리지 않았다면 다시 승인 요청할까요? (이미 직접 올렸다면 두 번 달려요)') &&
              call('approve', { body: v }, '승인함에 다시 올렸어요')
            }
          >
            다시 승인 요청
          </button>
        )}
        {!locked && !retry && (
          <>
            <button className="btn sm" disabled={busy || drafting} onClick={() => void aiDraft()}>
              {drafting ? 'AI 쓰는 중…' : v.trim() ? 'AI 다시 쓰기' : 'AI 초안'}
            </button>
            <button className="btn sm ghost" disabled={busy || drafting || v === (x.replyBody ?? '')} onClick={() => call('reply', { body: v }, '초안을 저장했어요')}>
              초안 저장
            </button>
            <button className="btn sm pri" disabled={busy || drafting || !v.trim()} onClick={() => call('approve', { body: v }, '승인함에 올렸어요')}>
              승인 요청
            </button>
          </>
        )}
        <span className="grow" />
        {v.trim() && (
          <button
            className="btn sm ghost"
            onClick={() => {
              void navigator.clipboard.writeText(v).then(() => toast('답글을 복사했어요'));
            }}
          >
            복사
          </button>
        )}
        {x.ch === 'nv' && store && placeUrl(store) && (
          <a className="btn sm ghost" href={placeUrl(store)} target="_blank" rel="noreferrer">
            플레이스 ↗
          </a>
        )}
        {x.url && (
          <a className="btn sm ghost" href={x.url} target="_blank" rel="noreferrer">
            원문 ↗
          </a>
        )}
        {x.replyStatus !== 'posted' && (
          <button className="btn sm ghost" disabled={busy} onClick={() => confirm('직접 등록했나요? 게시됨으로 바꿔요.') && call('posted', undefined, '게시됨으로 바꿨어요')}>
            직접 등록함
          </button>
        )}
      </div>
    </div>
  );
}

export function ReplyTab({ rows, onTab }: { rows: Store[] | null; onTab: (t: string) => void }) {
  const S = openStores(rows);
  const [sel, setSel] = useState('');
  const [ch, setCh] = useState<'all' | 'nv' | 'ig' | 'th'>('all');
  const [f, setF] = useState<'todo' | 'ok' | 'done' | 'all'>('todo');
  const [toneEdit, setToneEdit] = useState(false);
  const { d, ready, reload } = useMktSummary();
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const k = d?.kpi;
  const st = d?.settings;

  const load = useCallback(() => {
    setItems(null);
    api<InboxItem[]>(`mkt/inbox?ch=${ch}&f=${f}&limit=200${sel ? `&storeId=${sel}` : ''}`)
      .then(setItems)
      .catch((e: Error) => {
        setItems([]);
        toast(e.message);
      });
  }, [ch, f, sel]);
  useEffect(load, [load]);
  const changed = () => {
    load();
    reload();
  };
  // 새로고침: 서버가 인스타 · 스레드 댓글을 지금 가져온 뒤 목록을 다시 읽는다 (네이버 리뷰는 수집기 주기대로)
  const [syncing, setSyncing] = useState(false);
  const syncNow = async () => {
    setSyncing(true);
    try {
      const r = await api<{ newComments?: number }>('mkt/sns/sync', { method: 'POST', body: {} });
      toast(r.newComments ? `새 댓글 ${r.newComments}건을 가져왔어요` : '새 댓글이 없어요');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setSyncing(false);
      changed();
    }
  };
  // 화면의 '답글 필요' 중 초안이 없는 것을 차례로 AI 초안 (한 번에 10건까지, 하나씩 순서대로)
  const [bulk, setBulk] = useState<{ n: number; done: number } | null>(null);
  const draftAll = async () => {
    const L = (items ?? []).filter((x) => x.replyStatus === 'none').slice(0, 10);
    if (!L.length || !confirm(`초안이 없는 ${L.length}건에 AI 초안을 넣을까요? (올리지는 않아요)`)) return;
    let ok = 0;
    setBulk({ n: L.length, done: 0 });
    for (const [i, x] of L.entries()) {
      try {
        await api(`mkt/inbox/${encodeURIComponent(x.id)}/draft`, { method: 'POST', body: {} });
        ok++;
      } catch {
        // 실패한 건 건너뛰고 계속
      }
      setBulk({ n: L.length, done: i + 1 });
    }
    setBulk(null);
    toast(ok === L.length ? `AI 초안 ${ok}건을 넣었어요` : `AI 초안 ${ok}건 · 실패 ${L.length - ok}건`);
    changed();
  };
  const saveSettings = async (b: { tone?: string; autoPost?: boolean }) => {
    try {
      await api('mkt/settings', { method: 'PUT', body: b });
      reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <>
      <SyncBar
        sync={d?.lastSync}
        onReload={syncNow}
        busy={syncing}
        note="인스타 · 스레드 댓글은 07 · 13 · 19시에 자동으로 가져오고, 새로고침을 누르면 지금 가져와요. 네이버 리뷰는 수집기 주기대로 들어와요."
      />
      {!ready ? (
        <SkKpis n={4} />
      ) : (
        <div className="grid g4">
          <KpiBox l="새 리뷰 · 댓글 (7일)" v={`${(k?.new7.nv ?? 0) + (k?.new7.ig ?? 0) + (k?.new7.th ?? 0)}건`} s={`네이버 ${k?.new7.nv ?? 0} · 인스타 ${k?.new7.ig ?? 0} · 스레드 ${k?.new7.th ?? 0}`} />
          <KpiBox l="답글 필요" v={<span className={k?.todo ? 'red' : ''}>{k?.todo ?? 0}건</span>} s={`초안 없음 ${k?.noDraft ?? 0}건`} />
          <KpiBox l="초안 · 승인 대기" v={`${k?.drafts ?? 0} · ${k?.waiting ?? 0}`} s={`등록 대기 ${k?.queued ?? 0}건`} />
          <KpiBox l="응답률 (30일)" v={k?.total30 ? `${Math.round((k.posted30 / k.total30) * 100)}%` : '—'} s={`네이버 답글 게시 ${k?.posted30 ?? 0} / ${k?.total30 ?? 0}`} />
        </div>
      )}
      <div className="card" style={{ marginTop: 14, padding: '12px 16px' }}>
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="sw">
            <input type="checkbox" checked={st?.autoPost ?? true} onChange={(e) => void saveSettings({ autoPost: e.target.checked })} />
            <span className="sl" />
          </label>
          <div className="grow">
            <b>승인한 답글 자동 등록 {st?.autoPost ?? true ? <span className="grn">ON</span> : <span className="mut">OFF</span>}</b>
            <div className="xs mut">
              승인함에서 승인하면 인스타 · 스레드 답글은 Meta 공식 API 로 바로 달고, 네이버 답글은 서버 작업 처리기가 스마트플레이스에 등록해요(브라우저 처리기가 붙기 전에는 &apos;등록
              대기&apos;로 남아요). 꺼 두면 승인한 답글을 복사해 직접 등록한 뒤 &apos;직접 등록함&apos;을 누르세요.
            </div>
          </div>
          <span className="tag ">등록 대기 {k?.queued ?? 0}건</span>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14, padding: '14px 18px' }}>
        <div className="row wrap" style={{ gap: 12 }}>
          <b className="sm">계정 연결</b>
          <span className="sm">
            스마트플레이스 <StPill />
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
                <th className="n">초안</th>
                <th className="n">승인</th>
                <th className="n">게시됨</th>
                <th className="n">응답률</th>
                <th className="n">인스타·스레드 미답변</th>
              </tr>
              {S.map((s) => {
                const p = d?.stores.find((x) => x.storeId === s.id);
                return (
                  <tr key={s.id}>
                    <td>
                      <a href="#" className="blu" onClick={(e) => (e.preventDefault(), setSel(s.id))}>
                        {s.name}
                      </a>
                    </td>
                    <td className="n">{p?.new30 ?? 0}</td>
                    <td className={`n ${p?.todo ? 'red' : ''}`}>{p?.todo ?? 0}</td>
                    <td className="n">{p?.drafts ?? 0}</td>
                    <td className="n">{p?.approved ?? 0}</td>
                    <td className="n grn">{p?.posted ?? 0}</td>
                    <td className="n">{p?.replyRate == null ? '—' : `${p.replyRate}%`}</td>
                    <td className="n">{p?.igUnanswered ?? 0}</td>
                  </tr>
                );
              })}
              <tr>
                <td>본사 공식 인스타 · 스레드</td>
                <td colSpan={6}></td>
                <td className="n">{k?.hqUnanswered ?? 0}</td>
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
        {f === 'todo' && !!items?.some((x) => x.replyStatus === 'none') && (
          <button className="btn sm" disabled={bulk != null} onClick={() => void draftAll()}>
            {bulk ? `AI 초안 ${bulk.done} / ${bulk.n}…` : '초안 없는 것 AI 초안 (최대 10건)'}
          </button>
        )}
        <span className="sm mut">말투: {st?.tone ?? ''}</span>
        <button className="btn sm" onClick={() => setToneEdit(true)}>
          말투
        </button>
      </div>
      {!items ? (
        <SkList rows={5} />
      ) : !items.length ? (
        <div className="card empty">해당하는 리뷰 · 댓글이 없어요</div>
      ) : (
        items.map((x) => <Item key={`${x.id}:${x.replyStatus}:${x.replyBody ?? ''}`} x={x} store={S.find((s) => s.id === x.storeId)} onChanged={changed} />)
      )}
      <div className="note" style={{ marginTop: 12 }}>
        흐름: 새 리뷰 · 댓글이 들어오면 여기서 답글을 쓰고 승인 요청 → 승인함에서 승인 → <b>자동 등록이 켜져 있으면 그대로 등록</b> (꺼져 있거나 등록하지 못하면 복사해서 직접 붙여넣고
        &apos;직접 등록함&apos;). 승인하지 않은 답글은 절대 올리지 않아요. [AI 초안]은 말투 설정대로 초안만 넣고, 고친 뒤 승인 요청은 직접 해요.
      </div>
      {toneEdit && st && (
        <ToneEdit
          tone={st.tone}
          onClose={() => setToneEdit(false)}
          onSave={async (t) => {
            await saveSettings({ tone: t });
            setToneEdit(false);
          }}
        />
      )}
    </>
  );
}

function ToneEdit({ tone, onClose, onSave }: { tone: string; onClose: () => void; onSave: (t: string) => void }) {
  const [v, setV] = useState(tone);
  return (
    <Modal onClose={onClose}>
      <h2>답글 말투</h2>
      <div className="fg">
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="예: 따뜻하고 짧게, 매장 이름을 넣어서" />
        <div className="xs mut">답글을 쓸 때 참고하는 말투예요. AI 초안도 이 말투를 따라요.</div>
      </div>
      <div className="row" style={{ marginTop: 16, gap: 8 }}>
        <span className="grow" />
        <button className="btn" onClick={onClose}>
          취소
        </button>
        <button className="btn pri" onClick={() => onSave(v.trim())}>
          저장
        </button>
      </div>
    </Modal>
  );
}
