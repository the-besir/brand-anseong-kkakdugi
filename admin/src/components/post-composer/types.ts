import type { ReactNode } from 'react';

/** 게시글 만들기 공용 화면(composer.tsx)이 쓰는 타입. 저장소마다 같은 내용이다 */

export type PcCh = 'ig' | 'reel' | 'story' | 'th';
export type PcIcon = 'image' | 'up' | 'x' | 'chevL' | 'chevR' | 'chevD' | 'check' | 'alert' | 'ai' | 'refresh' | 'clock' | 'heart' | 'reply' | 'send' | 'save' | 'plus';

/** 올릴 매장 (계정) */
export interface PcStore {
  id: string;
  name: string;
  /** 좁은 자리에 쓰는 이름 */
  short: string;
  /** 인스타 아이디 (@ 없이). 모르면 빈 글자 */
  handle: string;
  ig: boolean;
  th: boolean;
  /** 매장마다 바뀌는 말: { 매장, 지역, 영업시간 … } */
  vars: Record<string, string>;
}

/** 넣은 사진 · 영상 */
export interface PcMedia {
  key: string;
  type: 'image' | 'video';
  /** 화면에 보이는 주소 (기기 안 blob: 또는 저장소) */
  src: string;
  /** 저장소에 올라간 뒤에만 있다 */
  id?: string;
  url?: string;
  /** 제품마다 더 필요한 값 (임시 저장에 같이 들어간다) */
  extra?: Record<string, unknown>;
}

export interface PcDraftText {
  title: string;
  text: string;
  tags?: string[];
}

/** 화면에 쓰던 내용 전부. 이대로 기기에 임시 저장한다 */
export interface PcState {
  v: 1;
  savedAt: number;
  md: PcMedia[];
  sel: string[];
  ch: Record<PcCh, boolean>;
  memo: string;
  /** 공통 글 (인스타 · 스레드 같이) */
  txt: string;
  /** 스레드 글을 따로 고쳤을 때만 */
  th: string | null;
  /** 매장별로 따로 고친 글 */
  ov: Record<string, { ig?: string; th?: string }>;
  tags: string[];
  /** 해시태그를 손댔는지 (안 댔으면 저장된 것을 따라간다) */
  tagsTouched?: boolean;
  drafts: PcDraftText[] | null;
  pick: number;
  when: 'now' | 'lunch' | 'dinner' | 'at';
  /** YYYY-MM-DDTHH:mm (기기 시각) */
  at: string;
  title: string;
  /** 제품마다 더 두는 값 (템플릿 고른 것 등) */
  ext: Record<string, unknown>;
  /** 고치는 중인 게시물 */
  pid?: string | null;
  /** 쓰고 있던 AI 작업 */
  job?: string | null;
  /** 이미 올린 것 (매장:갈래). 다시 누를 때 두 번 올리지 않는다 */
  done?: string[];
}

export interface PcWriteCtx {
  /** 고른 매장 (앞이 대표) */
  stores: PcStore[];
  md: PcMedia[];
  memo: string;
  /** 지금 써 둔 공통 글 */
  text: string;
  channels: PcCh[];
  tags: string[];
}

export interface PcSubmitCtx {
  state: PcState;
  stores: PcStore[];
  channels: PcCh[];
  /** null 이면 지금 바로 */
  at: Date | null;
  text: (s: PcStore, c: 'ig' | 'th') => string;
  /** 매장에 맞게 채운 해시태그 (# 없이, 겹치는 것은 뺀다) */
  tags: (s: PcStore) => string[];
  /** 게시물을 서버에 만들면 바로 알린다. 다시 누를 때 새로 만들지 않고 고친다 */
  onPid: (id: string) => void;
  onStage: (t: string) => void;
  /** 하나 올릴 때마다 부른다. 바로 기기에 적어서 두 번 올라가지 않게 */
  onDone: (key: string) => void;
}
export interface PcResult {
  id: string;
  error?: string;
}

/** 제품마다 다른 것: 매장 · 저장 · AI · 올리기 */
export interface PcPreview {
  id: string;
  name: string;
  handle: string;
  posts: { ch: PcCh; text: string; media: { url: string; type: 'image' | 'video' }[] }[];
}
export interface PcAdapter {
  skin: 'lite' | 'kkak';
  /** 이 폭까지 휴대폰 화면 */
  phoneMax: number;
  /** 임시 저장 자리 */
  draftKey: string;
  /** 쓰던 글을 여러 개 두는 곳: 지금 글은 남기고 새 글을 연다. 없으면 지우고 새로 쓴다 */
  onNew?: () => void;
  stores: PcStore[];
  /** 처음 골라 둘 매장 */
  firstSel: string[];
  /** 끼워 넣을 수 있는 말 */
  vars: string[];
  fill: (t: string, s: PcStore) => string;
  defaultTags: string[];
  onTags?: (tags: string[]) => void;
  /** 스레드 글 끝에도 해시태그가 붙는지 */
  thTags: boolean;
  icon: (n: PcIcon, small?: boolean, cls?: string) => ReactNode;
  toast: (t: string, bad?: boolean) => void;
  upload: (f: File) => Promise<{ id: string; url: string; extra?: Record<string, unknown> }>;
  /** 지난 게시물의 사진 · 영상 */
  past: () => Promise<PcMedia[]>;
  /** 공통 글 AI. onJob: 나갔다 와도 이어 받을 작업 번호 */
  write: (c: PcWriteCtx, onJob: (id: string) => void) => Promise<PcDraftText[]>;
  resume?: (job: string, stores: PcStore[]) => Promise<PcDraftText[]>;
  /** 매장별로 새로 쓰기: { 매장 id: 글 } */
  rewrite: (c: PcWriteCtx) => Promise<Record<string, string>>;
  /** '매장마다 다르게' 옆에 적는 말 */
  rewriteNote?: (n: number) => string;
  writeNote: string;
  submit: (c: PcSubmitCtx) => Promise<PcResult[]>;
  /** 채널 연결 화면으로 */
  onConnect: (s: PcStore, c: 'ig' | 'th') => void;
  /** 게시물 목록으로 */
  onExit: () => void;
  /** 서버 임시 저장 (다른 사람 · 다른 기기에서도 보이게) */
  onServerSave?: (c: PcSubmitCtx) => Promise<string>;
  /** 사진 아래 도구 (라이트의 사진 꾸미기) */
  mediaTools?: (s: PcState, patchExt: (v: Record<string, unknown>) => void, store: PcStore) => ReactNode;
  /** 미리보기 대표 사진 (템플릿을 입힌 모양) */
  cover?: (s: PcState, store: PcStore) => ReactNode;
  /** 목록과 같은 미리보기를 쓰는 제품만. 없으면 기본 미리보기 */
  preview?: (accounts: PcPreview[], sel: { at: number; ch: PcCh }, onSel: (at: number, ch: PcCh | null) => void) => ReactNode;
  /** 초안을 골랐을 때 더 바꿀 값 */
  onPick?: (d: PcDraftText, ext: Record<string, unknown>) => Record<string, unknown>;
  /** 화면 맨 위 · 매장 아래 안내 */
  notice?: ReactNode;
  storeNote?: ReactNode;
}
