'use client';

import { useCallback, useEffect, useState } from 'react';
import { TbPanel, TbSelect, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { ChannelMark } from '@/components/channel-mark';
import { useChipSort } from '@/components/post-composer/use-chip-sort';
import { storeShort } from '@/design/brand';
import { PST_TAGS, pstTagList } from '../post';
import { openStores, type MktSummary, type Store } from '../common';
import { MktSkN, n0 } from './mkt-ui';
import { AUTO_TIMING, COMMENT_TARGETS, NvLinkTag, NvSwitch, REVIEW_TARGETS, type NvLink } from './reply-n';
import './reply-n.css';
import './set-n.css';

type St = MktSummary['settings'] & { postTags?: string[] | null } & Partial<ReplyExtra>;
const MAX_TAGS = 5;
/** 고르면 말투 칸에 그대로 들어간다. 서버에는 지금처럼 글 한 줄로 저장한다 */
const TONES = [
  { name: '다정하게', tone: '따뜻하고 짧게, 매장 이름을 넣어서 · 이모지는 한 개까지', ex: '안성본점을 찾아 주셔서 감사해요! 다음에도 맛있게 준비할게요 😊' },
  { name: '정중하게', tone: '정중하고 예의 바르게, 매장 이름을 넣어서', ex: '안성본점을 찾아 주셔서 감사합니다. 다음에도 정성껏 준비하겠습니다.' },
  { name: '밝게', tone: '밝고 활기차게, 매장 이름을 넣어서', ex: '와, 맛있게 드셨다니 힘이 나요! 안성본점에서 또 만나요!' },
  { name: '담백하게', tone: '짧고 담백하게', ex: '찾아 주셔서 감사합니다. 늘 같은 맛으로 준비하겠습니다.' },
];

function Sw({ on, label, disabled, onClick }: { on: boolean; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`tb-mkt-rp-sw ${on ? 'is-on' : ''}`} onClick={onClick}>
      <i />
    </button>
  );
}

/** 답글 예시 · 맺음말 · 넣지 않을 말 (더비서 라이트와 같은 이름 · 한도).
 *  서버가 mkt/settings 에 samples 를 내려주기 전에는 '준비 중'으로 잠근다 (모르는 항목은 서버가 조용히 버려서 저장된 것처럼 보인다). 내려주면 저절로 열린다 */
export interface ReplyExtra {
  samples: string[];
  signature: string;
  bannedWords: string[];
}
const MAX_SAMPLES = 5;
const MAX_BANNED = 30;

function ReplyMore({ v, disabled, save }: { v: ReplyExtra; disabled: boolean; save: (body: Partial<ReplyExtra>, msg: string) => Promise<boolean> }) {
  const [ex, setEx] = useState('');
  const [sig, setSig] = useState(v.signature);
  const [ban, setBan] = useState('');
  const fullEx = v.samples.length >= MAX_SAMPLES;
  const fullBan = v.bannedWords.length >= MAX_BANNED;
  const addEx = async () => {
    const t = ex.trim();
    if (!t || fullEx) return;
    if (v.samples.includes(t) || (await save({ samples: [...v.samples, t] }, '답글 예시를 넣었어요'))) setEx('');
  };
  const addBan = async () => {
    const t = ban.trim();
    if (!t || fullBan) return;
    if (v.bannedWords.includes(t) || (await save({ bannedWords: [...v.bannedWords, t] }, '넣지 않을 말에 넣었어요'))) setBan('');
  };
  return (
    <div className="tb-mset-more">
      <div>
        <b>답글 예시</b>
        <p>직접 단 답글을 2~3개 넣으면 비슷하게 써요. {MAX_SAMPLES}개까지 넣어요.</p>
        <div className="tb-mset-tagin">
          <textarea className="tb-in" aria-label="답글 예시" rows={2} maxLength={200} value={ex} disabled={disabled || fullEx} onChange={(e) => setEx(e.target.value)} placeholder={fullEx ? '5개를 다 넣었어요' : '예: 또 찾아 주셔서 감사해요! 다음에도 맛있게 준비할게요.'} />
          <button type="button" className="tb-btn" disabled={disabled || fullEx || !ex.trim()} onClick={() => void addEx()}>
            넣기
          </button>
        </div>
        {v.samples.length > 0 && (
          <ul className="tb-mset-ex" aria-label="넣은 답글 예시">
            {v.samples.map((x, i) => (
              <li key={x}>
                <span>{x}</span>
                <button type="button" aria-label={`답글 예시 ${i + 1} 빼기`} disabled={disabled} onClick={() => void save({ samples: v.samples.filter((y) => y !== x) }, '답글 예시를 뺐어요')}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <b>맺음말</b>
        <p>답글 끝에 붙여요. 비우면 붙이지 않아요.</p>
        <div className="tb-mset-tagin">
          <input className="tb-in" aria-label="맺음말" maxLength={60} value={sig} disabled={disabled} onChange={(e) => setSig(e.target.value)} placeholder="예: 안성깍두기 드림" />
          <button type="button" className="tb-btn" disabled={disabled || sig.trim() === v.signature} onClick={() => void save({ signature: sig.trim() }, sig.trim() ? '맺음말을 저장했어요' : '맺음말을 뺐어요')}>
            저장
          </button>
        </div>
      </div>
      <div>
        <b>답글에 넣지 않을 말</b>
        <p>AI가 답글을 쓸 때 빼고 써요. 약속하기 어려운 말을 넣어 두세요.</p>
        <div className="tb-mset-tagin">
          <input
            className="tb-in"
            aria-label="답글에 넣지 않을 말"
            maxLength={20}
            value={ban}
            disabled={disabled || fullBan}
            onChange={(e) => setBan(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void addBan();
            }}
            placeholder={fullBan ? '30개를 다 넣었어요' : '예: 서비스'}
          />
          <button type="button" className="tb-btn" disabled={disabled || fullBan || !ban.trim()} onClick={() => void addBan()}>
            넣기
          </button>
        </div>
        {v.bannedWords.length > 0 && (
          <ul className="tb-mset-tags" aria-label="넣은 말">
            {v.bannedWords.map((x) => (
              <li key={x}>
                {x}
                <button type="button" aria-label={`${x} 빼기`} disabled={disabled} onClick={() => void save({ bannedWords: v.bannedWords.filter((y) => y !== x) }, '넣지 않을 말에서 뺐어요')}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function ReplySetN({ rows }: { rows: Store[] }) {
  const S = openStores(rows);
  const [st, setSt] = useState<St | null>(null);
  const [tone, setTone] = useState('');
  const [tagIn, setTagIn] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<Record<string, NvLink> | null>(null);

  const load = useCallback(async () => {
    const r = await api<St>('mkt/settings');
    setSt(r);
    return r;
  }, []);
  useEffect(() => {
    load()
      .then((r) => setTone(r.tone))
      .catch((e: Error) => toast(e.message));
    api<NvLink[]>('mkt/nv-auto/stores')
      .then((L) => setLink(Object.fromEntries(L.map((x) => [x.storeId, x]))))
      .catch(() => setLink({}));
  }, [load]);

  const tagList = st?.postTags ?? pstTagList(PST_TAGS);
  const { bind } = useChipSort(tagList, (v) => void save({ postTags: v }, '해시태그 순서를 바꿨어요'));
  const save = async (body: object, msg: string) => {
    setBusy(true);
    try {
      await api('mkt/settings', { method: 'PUT', body });
      await load();
      toast(msg);
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!st) return <MktSkN label="설정을 불러오는 중" rows={6} />;
  const sns = st.snsAuto ?? {};
  const nv = st.nvAuto ?? {};
  const nvOn = S.filter((s) => nv[s.id]).length;
  const tags = tagList;
  const h = AUTO_TIMING.collectMin / 60;
  const addTag = () => {
    const v = tagIn.replace(/^#+/, '').replace(/\s+/g, '');
    if (!v || tags.length >= MAX_TAGS) return;
    if (!tags.includes(v)) void save({ postTags: [...tags, v] }, '해시태그를 넣었어요');
    setTagIn('');
  };

  return (
    <div className="tb-mset">
      <TbPanel title="답글 말투">
        <p className="tb-mset-p">AI 초안과 자동 답글에 함께 쓰여요. 모든 매장에 똑같이 적용돼요.</p>
        <div className="tb-mset-tones" role="radiogroup" aria-label="말투 고르기">
          {TONES.map((x) => (
            <button key={x.name} type="button" role="radio" aria-checked={tone.trim() === x.tone} onClick={() => setTone(x.tone)}>
              <b>{x.name}</b>
              <span>“{x.ex}”</span>
            </button>
          ))}
        </div>
        <label className="tb-mset-f">
          <span>직접 고쳐 쓰기</span>
          <input className="tb-in" value={tone} onChange={(e) => setTone(e.target.value)} placeholder="예: 따뜻하고 짧게, 매장 이름을 넣어서" />
        </label>
        {tone.trim() !== st.tone ? (
          <div className="tb-mset-save">
            <button type="button" className="tb-btn" onClick={() => setTone(st.tone)}>
              되돌리기
            </button>
            <button type="button" className="tb-btn tb-btn-pri" disabled={busy || !tone.trim()} onClick={() => void save({ tone: tone.trim() }, '답글 말투를 저장했어요')}>
              말투 저장
            </button>
          </div>
        ) : null}
      </TbPanel>

      <TbPanel title="답글 더 맞추기" actions={st.samples ? undefined : <span className="tb-tag">준비 중</span>}>
        <p className="tb-mset-p">{st.samples ? '고른 말투에 더해 AI가 답글을 쓸 때 참고해요. 모든 매장에 똑같이 적용돼요.' : '아직 준비하고 있어요. 준비되면 바로 쓸 수 있어요.'}</p>
        <ReplyMore v={{ samples: st.samples ?? [], signature: st.signature ?? '', bannedWords: st.bannedWords ?? [] }} disabled={busy || !st.samples} save={save} />
      </TbPanel>

      <TbPanel title="자동 답글">
        <p className="tb-mset-p">2027년 1월 1일 이후에 쓰인 리뷰 · 댓글에만 승인 없이 바로 달아요. 안 좋은 리뷰에는 사과하는 친절한 답글을 달고, 질문에는 달지 않으니 직접 답해 주세요.</p>
        <ul className="tb-mset-rows">
          <li>
            <ChannelMark ch="nv" />
            <span className="nm">
              <b>네이버 플레이스</b>
              <small>매장마다 켜요</small>
            </span>
            <span className="r">
              <span>
                {n0(nvOn)} / {n0(S.length)}곳 켜짐
              </span>
              <button type="button" className="tb-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                {open ? '접기' : '매장 고르기'}
              </button>
            </span>
          </li>
          {open ? (
            <li className="is-stores">
              <p>2027년 1월 1일 이후에 쓰인 30일 안 리뷰에만 달아요. 연동이 안 된 매장은 연동한 뒤 켤 수 있어요.</p>
              <ul>
                {S.map((s) => (
                  <li key={s.id}>
                    <span>
                      <b>
                        {storeShort(s.name)}
                        {s.type === 'DIRECT' ? <small> 직영</small> : null}
                      </b>
                      <NvLinkTag x={link?.[s.id]} loading={!link} storeId={s.id} />
                    </span>
                    <NvSwitch
                      on={!!nv[s.id]}
                      name={storeShort(s.name)}
                      disabled={busy || (!nv[s.id] && !link?.[s.id]?.ok)}
                      onChange={(v) => void save({ nvStoreId: s.id, nvAuto: v }, `${storeShort(s.name)} 자동 답글을 ${v ? '켰어요' : '껐어요'}`)}
                    />
                  </li>
                ))}
              </ul>
            </li>
          ) : null}
          {(['ig', 'th'] as const).map((ch) => {
            const nm = ch === 'ig' ? '인스타그램' : '스레드';
            return (
              <li key={ch}>
                <ChannelMark ch={ch} />
                <span className="nm">
                  <b>{nm}</b>
                  <small>댓글에 달아요</small>
                </span>
                <span className="r">
                  <span>{sns[ch] ? '켜짐' : '꺼짐'}</span>
                  <Sw on={!!sns[ch]} label={`${nm} 자동 답글`} disabled={busy} onClick={() => void save({ snsCh: ch, snsAuto: !sns[ch] }, `${nm} 자동 답글을 ${sns[ch] ? '껐어요' : '켰어요'}`)} />
                </span>
              </li>
            );
          })}
        </ul>
        <div className="tb-mset-tgt">
          <TbSelect label="리뷰" value={String(st.reviewTarget ?? 4)} options={REVIEW_TARGETS} onChange={(v) => void save({ reviewTarget: Number(v) }, '리뷰 대상을 바꿨어요')} />
          <TbSelect label="댓글" value={st.commentTarget ?? 'all'} options={COMMENT_TARGETS} onChange={(v) => void save({ commentTarget: v }, '댓글 대상을 바꿨어요')} />
        </div>
        <dl className="tb-mset-time">
          <dt>가져오기</dt>
          <dd>{h}시간마다</dd>
          <dt>답글 달기</dt>
          <dd>
            가져오고 {AUTO_TIMING.replyAfterMin}분 뒤, {AUTO_TIMING.checkEveryMin}분마다 확인할 때
          </dd>
          <dt>실제로 달리는 때</dt>
          <dd>
            리뷰 · 댓글이 쓰이고 {h}시간 ~ {h}시간 {AUTO_TIMING.replyAfterMin + AUTO_TIMING.checkEveryMin}분 뒤쯤
          </dd>
          <dt>밀린 리뷰 · 댓글</dt>
          <dd>늦어져도 달아요. 가져온 지 {AUTO_TIMING.maxDays}일 넘은 것만 빼요</dd>
        </dl>
      </TbPanel>

      <TbPanel title="승인한 답글 등록">
        <ul className="tb-mset-rows">
          <li>
            <span>
              <b>승인하면 바로 등록</b>
              <small>승인함에서 승인한 답글을 네이버 · 인스타 · 스레드에 바로 달아요</small>
            </span>
            <span className="r">
              <span>{st.autoPost ? '켜짐' : '꺼짐'}</span>
              <Sw on={st.autoPost} label="승인한 답글 자동 등록" disabled={busy} onClick={() => void save({ autoPost: !st.autoPost }, st.autoPost ? '자동 등록을 껐어요' : '승인한 답글을 바로 등록해요')} />
            </span>
          </li>
        </ul>
      </TbPanel>

      <TbPanel title="게시글 해시태그">
        <p className="tb-mset-p">새 게시글을 만들 때 자동으로 들어가요. 인스타그램 제한에 맞춰 {MAX_TAGS}개까지 넣고, 끌어서 순서를 바꿔요.</p>
        <div className="tb-mset-tagin">
          <input
            className="tb-in"
            aria-label="해시태그"
            value={tagIn}
            disabled={tags.length >= MAX_TAGS}
            onChange={(e) => setTagIn(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) addTag();
            }}
            placeholder={tags.length >= MAX_TAGS ? '5개를 다 넣었어요' : '예: 안성맛집'}
          />
          <button type="button" className="tb-btn" disabled={!tagIn.trim() || busy} onClick={addTag}>
            넣기
          </button>
        </div>
        <ul className="tb-mset-tags">
          {tags.map((x, i) => (
            <li key={x} tabIndex={0} {...bind(i)}>
              #{x}
              <button type="button" data-chip-x aria-label={`#${x} 빼기`} disabled={busy} onClick={() => void save({ postTags: tags.filter((y) => y !== x) }, '해시태그를 뺐어요')}>
                ×
              </button>
            </li>
          ))}
        </ul>
      </TbPanel>
    </div>
  );
}
