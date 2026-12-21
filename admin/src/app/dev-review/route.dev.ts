import { NextResponse } from 'next/server';
import { promises as fs } from 'node:fs';
import path from 'node:path';

/**
 * 시안 검토 막대(design/review.tsx)가 남긴 확인 · 메모를 파일로 저장한다. 개발 서버 전용.
 *   design-references/krea-mood/검토/review.json  막대가 다시 읽는 원본
 *   design-references/krea-mood/검토/검토.md      사람이 읽는 요약 (Claude 도 이걸 읽고 고친다)
 * 파일 이름이 route.dev.ts 라 next.config 의 pageExtensions 가 개발 서버에서만 이 주소를 연다.
 */
const DIR = path.join(process.cwd(), '..', 'design-references', 'krea-mood', '검토');
const FILE = path.join(DIR, 'review.json');

type Spot = { sel: string; text: string };
type Memo = { id: string; text: string; tab: string; tabLabel?: string; spot?: Spot; opts: Record<string, string>; at: string; fix?: string };
type PageRec = { label: string; status: '' | 'ok' | 'fix'; memos: Memo[]; at?: string; prev?: Memo[] };
type Data = { updated?: string; order?: string[]; round?: number; pages: Record<string, PageRec> };

const STATUS = { ok: '괜찮음', fix: '고칠 것 있음', '': '아직 안 봄' } as const;

function toMd(d: Data): string {
  const order = d.order ?? Object.keys(d.pages);
  const recs = order.map((p) => [p, d.pages[p]] as const).filter(([, r]) => r);
  const done = recs.filter(([, r]) => r.status).length;
  const out = [
    `# 화면 검토${d.round && d.round > 1 ? ` ${d.round}차` : ''}`,
    '',
    `검토 막대가 자동으로 저장한 파일이에요. 마지막 저장 ${d.updated ?? '-'} · 본 화면 ${done} / ${order.length}`,
    '',
  ];
  for (const p of order) {
    const r = d.pages[p];
    if (!r) continue;
    out.push(`## ${r.label} \`${p}\` — ${STATUS[r.status]}${r.memos.length ? ` · 메모 ${r.memos.length}` : ''}`, '');
    r.memos.forEach((m, i) => {
      const where = [m.tabLabel || m.tab ? `탭 ${m.tabLabel || m.tab}` : '', m.spot ? `위치 "${m.spot.text}" (${m.spot.sel})` : '']
        .filter(Boolean)
        .join(' · ');
      out.push(`${i + 1}. ${m.text}${where ? `  \n   ${where}` : ''}`);
      const o = Object.entries(m.opts);
      if (o.length) out.push(`   선택지: ${o.map(([k, v]) => `${k}=${v}`).join(', ')}`);
    });
    if (r.memos.length) out.push('');
    if (r.prev?.length) {
      out.push('<details><summary>지난 메모 · 고친 것</summary>', '');
      r.prev.forEach((m, i) => out.push(`${i + 1}. ${m.text}${m.fix ? `  \n   → ${m.fix}` : ''}`));
      out.push('', '</details>', '');
    }
  }
  return out.join('\n') + '\n';
}

export async function GET() {
  try {
    return NextResponse.json(JSON.parse(await fs.readFile(FILE, 'utf8')));
  } catch {
    return NextResponse.json({ pages: {} });
  }
}

export async function POST(req: Request) {
  const { base, ...d } = (await req.json()) as Data & { base?: string };
  if (!d || typeof d !== 'object' || !d.pages) return NextResponse.json({ ok: false }, { status: 400 });
  // 막대가 읽은 뒤에 파일이 바뀌었으면(다음 차례 준비 등) 덮어쓰지 않고 지금 파일을 돌려준다. 막대가 합쳐서 다시 보낸다
  try {
    const cur = JSON.parse(await fs.readFile(FILE, 'utf8')) as Data;
    if (base !== undefined && cur.updated && cur.updated !== base) return NextResponse.json(cur, { status: 409 });
  } catch {}
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(d, null, 2));
  await fs.writeFile(path.join(DIR, '검토.md'), toMd(d));
  return NextResponse.json({ ok: true });
}
