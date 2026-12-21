'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CONSULT_MAX_BYTES,
  CONSULT_MAX_FILES,
  CONSULT_TOPICS,
  type ConsultItem,
} from '@the-besir/shared';
import { toast, SkChat, ChipBar, Icon } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { useSkin } from '@/design/skin';
import { useOption } from '@/design/options';
import { wakeNow } from './wake';
import './consult-n.css';

/** 어디서든 깍두기 상담 패널 열기 (사이드바 · AI 비서 화면). q 를 주면 입력창에 넣어 둔다 */
export function openConsult(q?: string) {
  window.dispatchEvent(new CustomEvent('kk:consult', { detail: q ?? '' }));
}

interface Pending {
  blob: Blob;
  name: string;
  mime: string;
  size: number;
  thumb: string | null;
}

const Cube = () => (
  <div className="kcube mini">
    <div className="kc">
      <i className="f1" />
      <i className="f2" />
      <i className="f3" />
      <i className="f4" />
      <i className="f5" />
      <i className="f6" />
    </div>
  </div>
);

/** 2차 시안 전용 선 아이콘 (Icon 묶음에 없는 클립 · 닫기). Icon 과 같은 굵기 */
const Line = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const CLIP = 'M20 11.5l-8.1 8.1a5 5 0 01-7.1-7.1l8.5-8.5a3.3 3.3 0 014.7 4.7l-8.5 8.5a1.7 1.7 0 01-2.4-2.4l7.8-7.8';
const XMARK = 'M6 6l12 12M18 6L6 18';

const fmtSize = (n: number) => (n / 1024 / 1024 < 1 ? `${Math.round(n / 1024)}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);

/**
 * 깍두기 상담: 프랜차이즈 실무 · 법률 자문 AI (기존 본사앱 openConsult · csRender).
 * 오른쪽에서 열리는 패널. 주제마다 대화가 따로 쌓이고, 사진 · PDF · 텍스트를 붙일 수 있다.
 * 답은 서버가 뒤에서 쓴다. 패널을 닫아도 기다렸다가 답이 오면 알려 준다.
 */
export function ConsultPanel() {
  const { me } = useMe();
  // 2차 시안: 아이콘 · 탭 글자만 바꾸고, 모양은 consult-n.css 가 html[data-tb='n'] 아래에서만 건다
  const n = useSkin() === 'n';
  const meLook = useOption('cs_me');
  const can = !!me && (me.access.ai ?? 'NONE') !== 'NONE';
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState(false);
  const [topic, setTopic] = useState<string>('일반');
  const [items, setItems] = useState<ConsultItem[] | null>(null);
  const [files, setFiles] = useState<Pending[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const wantFile = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);
  openRef.current = open;

  const load = useCallback(() => api<ConsultItem[]>('ai/consult').then(setItems), []);

  // 열기 · 닫기 (기존 앱처럼 살짝 밀려 들어온다)
  useEffect(() => {
    const on = (e: Event) => {
      const q = (e as CustomEvent<string>).detail;
      setOpen(true);
      requestAnimationFrame(() => setShow(true));
      if (q) setText(q);
      setTimeout(() => taRef.current?.focus(), 120);
    };
    window.addEventListener('kk:consult', on);
    return () => window.removeEventListener('kk:consult', on);
  }, []);
  const close = useCallback(() => {
    setShow(false);
    setTimeout(() => setOpen(false), 260);
  }, []);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, close]);

  useEffect(() => {
    if (open && can && !items) load().catch((e: Error) => toast(e.message));
  }, [open, can, items, load]);

  // 답을 쓰는 중이면 2초마다. 닫혀 있을 때 답이 오면 알린다
  const running = !!items?.some((t) => t.status === 'RUNNING');
  useEffect(() => {
    if (!running) return;
    const h = setInterval(() => {
      const before = new Set((items ?? []).filter((t) => t.status === 'RUNNING').map((t) => t.id));
      api<ConsultItem[]>('ai/consult')
        .then((L) => {
          setItems(L);
          const done = L.find((t) => before.has(t.id) && t.status === 'DONE');
          if (done && !openRef.current) toast('깍두기 상담 답변이 도착했어요', 3000);
        })
        .catch(() => {});
    }, 2000);
    return () => clearInterval(h);
  }, [running, items]);

  const thread = (items ?? []).filter((t) => t.topic === topic);
  const T = CONSULT_TOPICS.find((t) => t.key === topic) ?? CONSULT_TOPICS[0];
  const busyHere = thread.some((t) => t.status === 'RUNNING');

  // 새 말 · 답이 오면 맨 아래로
  useEffect(() => {
    const b = bodyRef.current;
    if (b) b.scrollTop = b.scrollHeight;
  }, [thread.length, thread.map((t) => t.status).join(), sending, open, topic]);

  // ── 첨부 (기존 csAdd: 큰 사진은 줄이고, 썸네일을 만든다)
  const add = async (list: FileList | File[] | null) => {
    const arr = [...(list ?? [])];
    const next = [...files];
    for (const f of arr) {
      if (next.length >= CONSULT_MAX_FILES) {
        toast(`첨부는 최대 ${CONSULT_MAX_FILES}개까지예요`);
        break;
      }
      const mime = f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : /\.txt$/i.test(f.name) ? 'text/plain' : /\.hei[cf]$/i.test(f.name) ? 'image/heic' : '');
      if (!/^(image\/|application\/pdf|text\/plain)/.test(mime)) {
        toast(`${f.name}: 사진 · PDF · 텍스트 파일만 올릴 수 있어요`);
        continue;
      }
      if (f.size > CONSULT_MAX_BYTES) {
        toast(`${f.name}: 18MB 이하만 가능해요`);
        continue;
      }
      if (mime.startsWith('image/')) {
        const plain = /^image\/(png|jpe?g|webp|gif)$/.test(mime);
        let blob: Blob = f;
        let m = mime.replace('image/jpg', 'image/jpeg');
        if (!plain || f.size > 1.2 * 1024 * 1024) {
          const s = await shrink(f, 2000);
          if (!s) {
            toast(`${f.name}: 이 사진 형식은 읽지 못했어요. JPG · PNG 로 올려 주세요`);
            continue;
          }
          blob = s;
          m = 'image/jpeg';
        }
        next.push({ blob, name: f.name, mime: m, size: blob.size, thumb: await thumb(blob) });
      } else next.push({ blob: f, name: f.name, mime, size: f.size, thumb: null });
    }
    if (next.reduce((a, f) => a + f.size, 0) > CONSULT_MAX_BYTES) toast('첨부 합계가 18MB를 넘어요. 일부를 빼 주세요', 3000);
    setFiles(next);
    if (next.some((f) => f.mime === 'application/pdf') && topic === '일반') setTopic('계약서 검토');
    if (wantFile.current && next.length) {
      wantFile.current = false;
      void send(undefined, next);
    }
  };

  const pick = () => fileRef.current?.click();

  // ── 보내기 (기존 csSend)
  const send = async (raw?: string, withFiles?: Pending[]) => {
    if (sending || busyHere) {
      if (busyHere) toast('앞 질문의 답을 쓰는 중이에요');
      return;
    }
    const q = (raw ?? text).trim();
    const F = withFiles ?? files;
    if (!q && !F.length) {
      toast('질문을 입력하거나 파일을 올려 주세요');
      return;
    }
    if (F.reduce((a, f) => a + f.size, 0) > CONSULT_MAX_BYTES) {
      toast('첨부 합계가 18MB를 넘어요');
      return;
    }
    if (!F.length && /(첨부|올린|올려\s?준|이\s?계약서|위\s?계약서|이\s?문서|이\s?사진|이\s?파일)/.test(q) && !thread.some((t) => t.files.length)) {
      wantFile.current = true;
      toast('검토할 파일(PDF · 사진)을 먼저 올려 주세요', 3000);
      pick();
      return;
    }
    setSending(F.length ? '파일을 올리고 있어요' : '보내는 중');
    try {
      const ids: string[] = [];
      for (const f of F) {
        const r = await api<{ id: string; uploadUrl: string }>('ai/consult/files', { body: { name: f.name, mime: f.mime, size: f.size } });
        const fd = new FormData();
        fd.append('cacheControl', '3600');
        fd.append('', f.blob, f.name);
        const up = await fetch(r.uploadUrl, { method: 'PUT', body: fd });
        if (!up.ok) throw new Error(`${f.name}: 저장소에 올리지 못했어요 (${up.status})`);
        ids.push(r.id);
      }
      const it = await api<ConsultItem>('ai/consult', { body: { topic, text: q, files: ids } });
      setItems((p) => [...(p ?? []), it]);
      setText('');
      setFiles([]);
      if (taRef.current) taRef.current.style.height = 'auto';
    } catch (e) {
      toast((e as Error).message, 4000);
    } finally {
      setSending(null);
    }
  };

  // 예시 질문 (📎 로 시작하면 파일부터 고르게 한다)
  const ask = (q: string) => {
    if (/^📎/.test(q)) {
      const qq = q
        .replace(/^📎\s*/, '')
        .replace(/^.*?올리고\s*/, '첨부한 계약서에서 ')
        .replace(/찾기$/, ' 찾아줘');
      setText(qq);
      wantFile.current = true;
      toast('계약서 파일(PDF · 사진)을 골라 주세요. 올리면 바로 검토할게요', 3000);
      pick();
      return;
    }
    void send(q);
  };

  const retry = async (id: string) => {
    try {
      const it = await api<ConsultItem>(`ai/consult/${id}/retry`, { method: 'POST' });
      setItems((p) => p?.map((x) => (x.id === id ? it : x)) ?? null);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const clear = async () => {
    if (!confirm(`${topic} 상담 내용을 지울까요?`)) return;
    try {
      await api(`ai/consult?topic=${encodeURIComponent(topic)}`, { method: 'DELETE' });
      await load();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const copy = (s: string) =>
    navigator.clipboard.writeText(s).then(
      () => toast('복사했어요'),
      () => toast('복사하지 못했어요'),
    );

  if (!open || !can) return null;

  const cnt: Record<string, number> = {};
  for (const t of items ?? []) cnt[t.topic] = (cnt[t.topic] ?? 0) + 1;
  const pdfish = files.some((f) => f.mime === 'application/pdf') || topic === '계약서 검토';
  const busyMsg = sending ?? (pdfish ? '문서를 꼼꼼히 읽고 있어요 · 30~90초' : thread.some((t) => t.status === 'RUNNING' && t.files.length) ? '사진을 살펴보고 있어요 · 10초 정도' : topic !== '일반' ? '관련 법령과 최신 기준을 확인하고 있어요 · 10초 정도' : '생각하고 있어요');

  return (
    <div id="kcon" className={show ? 'show' : ''} data-me={n ? meLook : undefined}>
      <div className="cs-dim" onClick={close} />
      <aside
        className={`cs-pan ${drag ? 'drag' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void add(e.dataTransfer.files);
        }}
      >
        <div className="cs-hd">
          <span className="cs-hav">
            <Cube />
          </span>
          <div className="grow">
            <b>깍두기 상담</b>
            <div className="xs mut">프랜차이즈 실무 · 법률 자문 AI</div>
          </div>
          {thread.length > 0 && (
            <button className="cs-ib" title="새 상담" onClick={clear}>
              새 상담
            </button>
          )}
          <button className="cs-ib x" onClick={close} aria-label="닫기">
            {n ? <Line d={XMARK} /> : '×'}
          </button>
        </div>
        <ChipBar
          label="상담 주제"
          className={n ? 'cs-tabs' : undefined}
          style={n ? undefined : { padding: '10px 14px', flex: 'none' }}
          items={CONSULT_TOPICS.map(
            (t) =>
              [
                t.key,
                n ? (
                  <>
                    {t.key}
                    {cnt[t.key] ? <span className="cs-cn">{cnt[t.key]}</span> : null}
                  </>
                ) : (
                  <>
                    {t.icon} {t.key}
                    {cnt[t.key] ? <sup className="cs-cn">{cnt[t.key]}</sup> : null}
                  </>
                ),
              ] as const,
          )}
          value={topic}
          onChange={setTopic}
        />
        <div className="cs-body" ref={bodyRef}>
          {!items ? (
            <SkChat n={2} label="상담 기록을 불러오는 중" />
          ) : thread.length ? (
            thread.map((t) => (
              <div key={t.id} className="col" style={{ gap: 14 }}>
                <div className="cs-m me">
                  <div className="cs-b">
                    {t.topic !== '일반' && <span className="cs-tg">{t.topic}</span>}
                    {t.files.length > 0 && (
                      <div className="cs-fl">
                        {t.files.map((f) => (
                          <span key={f.id}>
                            {n ? <Icon name={/image/.test(f.mime) ? 'image' : 'contract'} size={14} /> : /pdf/.test(f.mime) ? '📄' : /text/.test(f.mime) ? '📝' : '🖼'} {f.name}
                          </span>
                        ))}
                      </div>
                    )}
                    <span style={{ whiteSpace: 'pre-wrap' }}>{t.text}</span>
                  </div>
                </div>
                <div className="cs-m ai">
                  <span className="cs-av">
                    <Cube />
                  </span>
                  {t.status === 'RUNNING' ? (
                    <div className="cs-b">
                      <div className="cs-typing">
                        <i />
                        <i />
                        <i />
                      </div>
                      <div className="xs mut" style={{ marginTop: 6 }}>
                        {busyMsg}
                      </div>
                    </div>
                  ) : t.status === 'FAILED' ? (
                    <div className="cs-b err">
                      {t.answer}
                      <div className="cs-act">
                        <button onClick={() => retry(t.id)}>다시 시도</button>
                      </div>
                    </div>
                  ) : (
                    <div className="cs-b">
                      <div dangerouslySetInnerHTML={{ __html: csMd(t.answer ?? '') }} />
                      {t.sources.length > 0 && (
                        <div className="cs-src">
                          참고:
                          {t.sources.map((s, i) => (
                            <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">
                              {(s.title || `출처 ${i + 1}`).slice(0, 30)}
                            </a>
                          ))}
                        </div>
                      )}
                      <div className="cs-act">
                        <button onClick={() => copy(t.answer ?? '')}>
                          {n && <Icon name="copy" size={14} />}
                          복사
                        </button>
                        <span className="xs mut">{kst(t.doneAt ?? t.createdAt)}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="cs-wel">
              <Cube />
              <h3>{topic === '일반' && me ? `무엇이든 물어보세요, ${me.user.name}님` : T.title}</h3>
              <p style={{ whiteSpace: 'pre-line' }}>{n ? T.desc.replace(/📎\s?로/g, '첨부 버튼으로') : T.desc}</p>
              <div className="cs-ex">
                {T.ex.map((q) => (
                  <button key={q} onClick={() => ask(q)}>
                    {n && /^📎/.test(q) ? (
                      <>
                        <Line d={CLIP} size={16} />
                        {q.replace(/^📎\s*/, '')}
                      </>
                    ) : (
                      q
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
          {sending && (
            <div className="cs-m ai">
              <span className="cs-av">
                <Cube />
              </span>
              <div className="cs-b">
                <div className="cs-typing">
                  <i />
                  <i />
                  <i />
                </div>
                <div className="xs mut" style={{ marginTop: 6 }}>
                  {sending}
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="cs-in">
          {files.length > 0 && (
            <div className="cs-files">
              {files.map((f, i) => (
                <span key={`${f.name}${i}`} className="cs-fc">
                  {f.thumb ? <img src={f.thumb} alt="" /> : <b>{f.mime === 'application/pdf' ? 'PDF' : 'TXT'}</b>}
                  <em>
                    {f.name}
                    <small>{fmtSize(f.size)}</small>
                  </em>
                  <button onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label="삭제">
                    {n ? <Line d={XMARK} size={14} /> : '×'}
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="cs-row">
            <label className="cs-ib clip" title="사진 · PDF 첨부">
              {n ? <Line d={CLIP} /> : '📎'}
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="image/*,application/pdf,text/plain,.pdf,.txt"
                hidden
                onChange={(e) => {
                  void add(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            <textarea
              ref={taRef}
              rows={1}
              value={text}
              placeholder={topic === '계약서 검토' ? '계약서 PDF나 사진을 올리고 궁금한 점을 적어 주세요' : '깍두기에게 물어보세요 (Shift+Enter 줄바꿈)'}
              onChange={(e) => {
                setText(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(140, e.target.scrollHeight)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              onPaste={(e) => {
                if (e.clipboardData.files.length) {
                  e.preventDefault();
                  void add(e.clipboardData.files);
                }
              }}
            />
            <button
              className="cs-ib mic"
              title="음성으로 부르기"
              onClick={() => {
                close();
                wakeNow();
              }}
            >
              {n ? <Icon name="mic" /> : '🎙'}
            </button>
            <button className="cs-send" title="보내기" disabled={!!sending || busyHere} onClick={() => send()}>
              {n ? <Icon name="up" /> : '↑'}
            </button>
          </div>
          <div className="cs-note xs mut">AI 답변은 참고용이에요. 중요한 법률 · 계약 판단은 전문가와 확인하세요.</div>
        </div>
      </aside>
    </div>
  );
}

const kst = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' });

/** 사진 줄이기 (긴 변 max px, JPEG). 읽지 못하는 형식이면 null */
function shrink(b: Blob, max: number): Promise<Blob | null> {
  return new Promise((ok) => {
    const url = URL.createObjectURL(b);
    const im = new Image();
    im.onload = () => {
      const s = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = Math.round(im.width * s);
      c.height = Math.round(im.height * s);
      c.getContext('2d')?.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((x) => ok(x), 'image/jpeg', 0.86);
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      ok(null);
    };
    im.src = url;
  });
}

async function thumb(b: Blob): Promise<string | null> {
  const s = await shrink(b, 120);
  if (!s) return null;
  return new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => ok(null);
    r.readAsDataURL(s);
  });
}

/** 상담 답 마크다운 → HTML (기존 앱 csMd 그대로: 제목 · 목록 · 체크리스트 · 표(위험도 색) · ※ 안내 · 링크). 글은 모두 이스케이프한다 */
function csMd(s: string): string {
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inl = (x: string) =>
    esc(x)
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/(^|\s)(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">링크</a>');
  const L = String(s || '').replace(/\r/g, '').split('\n');
  let o = '';
  let i = 0;
  let inList = '';
  const close = () => {
    if (inList) {
      o += `</${inList}>`;
      inList = '';
    }
  };
  while (i < L.length) {
    const l = L[i]!;
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < L.length && /^\s*\|[\s:|-]+\|\s*$/.test(L[i + 1]!)) {
      close();
      const row = (x: string) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const hd = row(l);
      i += 2;
      let t = '<div class="cs-tw"><table><tr>' + hd.map((c) => `<th>${inl(c)}</th>`).join('') + '</tr>';
      while (i < L.length && /^\s*\|.*\|\s*$/.test(L[i]!)) {
        t +=
          '<tr>' +
          row(L[i]!)
            .map((c) => {
              const r = /^(상|높음)$/.test(c) ? ' class="rk3"' : /^(중|보통)$/.test(c) ? ' class="rk2"' : /^(하|낮음)$/.test(c) ? ' class="rk1"' : '';
              return `<td${r}>${inl(c).replace(/&lt;br\s*\/?&gt;/g, '<br>')}</td>`;
            })
            .join('') +
          '</tr>';
        i++;
      }
      o += t + '</table></div>';
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = l.match(/^\s*(#{1,4})\s+(.*)/))) {
      close();
      const h = m[1]!.length <= 2 ? 4 : 5;
      o += `<h${h}>${inl(m[2]!)}</h${h}>`;
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) {
      close();
      o += '<hr>';
    } else if ((m = l.match(/^\s*[-*•]\s+\[( |x|X)\]\s+(.*)/))) {
      if (inList !== 'ul') {
        close();
        o += '<ul class="ck">';
        inList = 'ul';
      }
      o += `<li class="${m[1]!.trim() ? 'on' : ''}">${inl(m[2]!)}</li>`;
    } else if ((m = l.match(/^\s*[-*•]\s+(.*)/))) {
      if (inList !== 'ul') {
        close();
        o += '<ul>';
        inList = 'ul';
      }
      o += `<li>${inl(m[1]!)}</li>`;
    } else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) {
      if (inList !== 'ol') {
        close();
        o += '<ol>';
        inList = 'ol';
      }
      o += `<li>${inl(m[1]!)}</li>`;
    } else if (!l.trim()) close();
    else if (/^※/.test(l.trim())) {
      close();
      o += `<p class="cs-disc">${inl(l)}</p>`;
    } else {
      close();
      o += `<p>${inl(l)}</p>`;
    }
    i++;
  }
  close();
  return o;
}
