/**
 * 기존 구글 시트(안성깍두기 본사.xlsx)를 새 DB 로 옮긴다. 두 번 돌려도 같은 결과다.
 *   pnpm --filter server import:legacy -- <xlsx 경로> [--dry]
 *
 * - 매장: 이름(별칭 포함)으로 찾아 정보를 갱신, 없으면 만든다 (발주 이력에만 있는 폐업 매장·거래처 포함)
 * - 일매출·시간대·메뉴 매출, 제때 발주: 시트에서 온 것만 지우고 다시 넣는다
 *   (서버 수집이 시작되기 전, 전환일까지만 쓴다)
 * - 창업 문의 → 가맹 개설 리드, 본사 채널 계정 → 연동(비밀번호 암호화)
 * - 끝나면 월별 매출 합계를 시트 '매장 월 매출 현황'과 대조해 보여 준다
 *
 * 시트에는 개인정보·비밀번호가 있다. 파일은 레포에 넣지 말고, 값은 출력하지 않는다.
 */
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import type { Prisma, StoreStatus, StoreType } from '@prisma/client';
import { encryptField } from '../src/common/crypto';
import { connect } from './db';

type Row = unknown[];

const path = process.argv.find((a) => a.endsWith('.xlsx'));
const DRY = process.argv.includes('--dry');
if (!path) {
  console.error('사용법: import:legacy -- <xlsx 경로> [--dry]');
  process.exit(1);
}

/* ───────── 시트 읽기 ───────── */

function cellValue(v: ExcelJS.CellValue): unknown {
  if (v == null) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if ('result' in v) return cellValue(v.result);
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return (v as { text: unknown }).text;
    if ('error' in v) return null;
  }
  return v;
}

function rowsOf(wb: ExcelJS.Workbook, name: string): Row[] {
  const ws = wb.getWorksheet(name);
  if (!ws) throw new Error(`시트에 '${name}' 탭이 없다`);
  const out: Row[] = [];
  ws.eachRow({ includeEmpty: false }, (r) => {
    // 빈 칸은 배열 구멍으로 와서 map 이 건너뛴다. Array.from 으로 채워 열 위치를 지킨다
    const vals = Array.from(r.values as ExcelJS.CellValue[])
      .slice(1)
      .map(cellValue);
    if (vals.some((c) => c !== null && c !== '')) out.push(vals);
  });
  return out;
}

const str = (v: unknown) => (v == null ? '' : String(v).trim());
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(str(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};
/** 시트 날짜(문자열 또는 Date) → 'YYYY-MM-DD' */
function ymd(v: unknown): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = str(v);
  const m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
}
const dateOf = (d: string) => new Date(`${d}T00:00:00.000Z`);

/* ───────── 매장 이름 맞추기 ───────── */

/** 제때·시트마다 다른 매장 표기를 하나로: "(거래정지)안성깍두기 갈매점" → "구리갈매점" */
const ALIAS: Record<string, string> = {
  갈매점: '구리갈매점',
  진천혁신도시점: '충북혁신도시점',
  안성본점: '본점',
  // '매장 월 매출 현황' 탭의 줄인 이름
  동탄호수점: '동탄호수공원점',
  오창호수점: '오창호수공원점',
  전주혁신점: '전주혁신도시점',
};
/** 안성깍두기가 아닌 거래처 (본사 물류를 받는 다른 브랜드·업체) */
const PARTNER_KEYWORDS = [
  '청담쭈꾸미',
  '범골',
  '순돌이네',
  '옥토프라임',
  '홍림수산',
  '밀라노',
  '본사',
];

/** 이름 비교용 키: 띄어쓰기 차이(오창 호수공원점 / 오창호수공원점)를 무시한다 */
const key = (n: string) => n.replace(/\s+/g, '');

function canonical(raw: string): {
  name: string;
  partner: boolean;
  closedHint: boolean;
} {
  const closedHint = /\((종료|거래정지|거래종료)\)/.test(raw);
  const partner =
    PARTNER_KEYWORDS.some((k) => raw.includes(k)) && !raw.includes('안성깍');
  let n = raw
    .replace(/\((종료|거래정지|거래종료|직송)\)_?/g, '')
    .replace(/■/g, '')
    .replace(/안성깍[두뚜]기\s*/g, '')
    .trim();
  n = ALIAS[n] ?? n;
  return { name: n, partner, closedHint };
}

/* ───────── 가져오기 ───────── */

async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path!);
  const prisma = connect();
  const report: string[] = [];

  // 1) 매장 ------------------------------------------------------------
  const stores = await prisma.store.findMany();
  const byName = new Map<string, (typeof stores)[number]>();
  for (const s of stores) {
    byName.set(key(s.name), s);
    for (const a of s.aliases) byName.set(key(a), s);
  }
  let nextCode =
    Math.max(0, ...stores.map((s) => Number(s.code.replace(/\D/g, '')) || 0)) +
    1;

  async function ensureStore(raw: string): Promise<string> {
    const c = canonical(raw);
    const hit = byName.get(key(raw)) ?? byName.get(key(c.name));
    if (hit) {
      if (!hit.aliases.includes(raw) && raw !== hit.name && !DRY) {
        hit.aliases.push(raw);
        await prisma.store.update({
          where: { id: hit.id },
          data: { aliases: hit.aliases },
        });
      }
      byName.set(key(raw), hit);
      return hit.id;
    }
    const type: StoreType = c.partner ? 'PARTNER' : 'FRANCHISE';
    const status: StoreStatus = c.partner && !c.closedHint ? 'OPEN' : 'CLOSED';
    const data = {
      code: `s${nextCode++}`,
      name: c.name,
      type,
      status,
      aliases: [raw],
      closeNote: c.partner
        ? '본사 물류 거래처'
        : '제때 발주 이력으로 확인된 예전 매장',
    };
    const created = DRY
      ? { ...data, id: randomUUID() }
      : await prisma.store.create({ data });
    const s = created as (typeof stores)[number];
    byName.set(key(raw), s);
    byName.set(key(c.name), s);
    report.push(
      `매장 추가: ${c.name} (${type === 'PARTNER' ? '거래처' : '폐업 매장'})`,
    );
    return s.id;
  }

  const sheetStores = rowsOf(wb, '매장별 현황');
  const head = sheetStores.findIndex((r) => r[0] === 'NO' || r[1] === 'NO');
  let storeUpdates = 0;
  for (const r of sheetStores.slice(head + 1)) {
    const off = r[0] === null || r[0] === '' ? 1 : 0; // 첫 열이 비어 있는 탭
    const no = r[off];
    if (typeof no !== 'number') break; // 표가 끝나면 아래는 메모·다른 표
    const raw = str(r[off + 1]);
    const id = await ensureStore(raw);
    const [
      addr,
      phone,
      place,
      insta,
      ,
      sido,
      sigungu,
      ,
      openedAt,
      area,
      seats,
      staff,
      hours,
      holiday,
      delivery,
    ] = r.slice(off + 2);
    const link = (v: unknown) =>
      /^https?:\/\//.test(str(v)) ? str(v) : undefined;
    const data: Prisma.StoreUpdateInput = {
      address: str(addr) || undefined,
      phone: str(phone) || undefined,
      hours: str(hours) || undefined,
      links: { place: link(place), insta: link(insta) },
      profile: {
        sido: str(sido) || null,
        sigungu: str(sigungu) || null,
        holiday: str(holiday) || null,
        delivery: str(delivery) || null,
        openedAt: ymd(openedAt),
        area: str(area) || null,
        seats: str(seats) || null,
        staff: str(staff) || null,
      },
    };
    if (!DRY) await prisma.store.update({ where: { id }, data });
    storeUpdates++;
  }
  report.push(`매장 정보 갱신: ${storeUpdates}곳`);

  // 2) 일매출 (만원 → 원) + 일별상세(원, 채널별) -------------------------
  type Daily = {
    storeId: string;
    date: string;
    total: number;
    hall?: number;
    delivery?: number;
    takeout?: number;
    lunch?: number;
    source: string;
  };
  const daily = new Map<string, Daily>();
  for (const r of rowsOf(wb, '대표AI_일매출').slice(1)) {
    const d = ymd(r[0]);
    if (!d || !str(r[1])) continue;
    const storeId = await ensureStore(str(r[1]));
    const source = str(r[5]).includes('오케이')
      ? 'okpos'
      : str(r[5]).includes('키움')
        ? 'kiwoom'
        : 'sheet';
    daily.set(`${storeId}|${d}`, {
      storeId,
      date: d,
      total: Math.round(num(r[3]) * 10000),
      source,
    });
  }
  let detailed = 0;
  for (const r of rowsOf(wb, '대표AI_일별상세').slice(1)) {
    const d = ymd(r[0]);
    if (!d || !str(r[1])) continue;
    const storeId = await ensureStore(str(r[1]));
    const key = `${storeId}|${d}`;
    const prev = daily.get(key);
    daily.set(key, {
      storeId,
      date: d,
      total: Math.round(num(r[2])), // 원 단위라 더 정확하다
      hall: Math.round(num(r[3])),
      delivery: Math.round(num(r[4])),
      takeout: Math.round(num(r[5])),
      lunch: Math.round(num(r[6])),
      source: prev?.source ?? 'sheet',
    });
    detailed++;
  }

  // 3) 시간대 매출 --------------------------------------------------------
  const hourly: Prisma.HourlySalesCreateManyInput[] = [];
  for (const r of rowsOf(wb, '대표AI_시간대매출').slice(1)) {
    const d = ymd(r[0]);
    if (!d || !str(r[1])) continue;
    const storeId = await ensureStore(str(r[1]));
    const amounts = JSON.parse(str(r[3]) || '[]') as number[];
    const counts = JSON.parse(str(r[4]) || '[]') as number[];
    for (let h = 0; h < 24; h++) {
      if ((amounts[h] ?? 0) || (counts[h] ?? 0)) {
        hourly.push({
          storeId,
          date: dateOf(d),
          hour: h,
          amount: Math.round(amounts[h] ?? 0),
          orders: Math.round(counts[h] ?? 0),
        });
      }
    }
  }

  // 4) 메뉴 매출 (월 단위 → 그 달 1일자로 저장) -----------------------------
  const CH: Record<string, string> = {
    홀: 'hall',
    배달: 'delivery',
    포장: 'takeout',
    점심: 'lunch',
  };
  const menuGroups = new Map<string, string>();
  const menuAgg = new Map<
    string,
    {
      storeId: string;
      date: string;
      menu: string;
      channel: string;
      taste: string;
      qty: number;
      amount: number;
    }
  >();
  for (const r of rowsOf(wb, '메뉴판매_데이터').slice(1)) {
    const month = str(r[0]).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month) || !str(r[1])) continue;
    const storeId = await ensureStore(str(r[1]));
    const menu = str(r[3]) || str(r[6]);
    menuGroups.set(menu, str(r[2]) || '기타');
    const channel = CH[str(r[4])] ?? 'hall';
    const taste = str(r[5]);
    const key = `${storeId}|${month}|${menu}|${channel}|${taste}`;
    const a = menuAgg.get(key) ?? {
      storeId,
      date: `${month}-01`,
      menu,
      channel,
      taste,
      qty: 0,
      amount: 0,
    };
    a.qty += num(r[7]);
    a.amount += num(r[8]);
    menuAgg.set(key, a);
  }

  // 5) 제때 발주 ----------------------------------------------------------
  const orders: Prisma.OrderCreateManyInput[] = [];
  const items: Prisma.OrderItemCreateManyInput[] = [];
  const seenNo = new Set<string>();
  for (const r of rowsOf(wb, '대표AI_물류주문').slice(1)) {
    const no = str(r[4]);
    const orderDate = ymd(r[1]);
    if (!no || !orderDate || seenNo.has(no)) continue;
    seenNo.add(no);
    const storeId = await ensureStore(str(r[2]));
    const id = randomUUID();
    const supply = Math.round(num(r[9]) + num(r[10]));
    const vat = Math.round(num(r[11]));
    orders.push({
      id,
      no,
      source: 'JETTE',
      type: str(r[5]).includes('반품') ? 'RETURN' : 'NORMAL',
      storeId,
      orderDate: dateOf(orderDate),
      deliveryDate: ymd(r[0]) ? dateOf(ymd(r[0])!) : null,
      status: 'CONFIRMED',
      supply,
      vat,
      total: Math.round(num(r[12])) || supply + vat,
      qty: Math.round(num(r[7])),
      outQty: Math.round(num(r[8])),
      createdBy: 'jette',
    });
    // 품목: [이름, 수량, 금액, 단가, 단위, 분류]
    for (const it of JSON.parse(str(r[13]) || '[]') as [
      string,
      number,
      number,
      number,
      string,
      string,
    ][]) {
      items.push({
        orderId: id,
        name: str(it[0]),
        qty: Math.round(num(it[1])),
        amount: Math.round(num(it[2])),
        price: Math.round(num(it[3])),
        unit: str(it[4]) || null,
        category: str(it[5]) || null,
      });
    }
  }

  // 6) 창업 문의 → 리드 (테스트 제외) ----------------------------------------
  const leadRows = rowsOf(wb, '창업 문의');
  const lh = leadRows.findIndex((r) => r.includes('접수일시'));
  const leads = leadRows
    .slice(lh + 1)
    .map((r) => (r[0] === null || r[0] === '' ? r.slice(1) : r))
    .filter(
      (r) =>
        typeof r[0] === 'number' &&
        !str(r[3]).includes('테스트') &&
        !str(r[10]).includes('테스트'),
    )
    .map((r) => ({
      name: str(r[3]),
      phone: str(r[4]) ? encryptField(str(r[4]).replace(/[^0-9]/g, '')) : null,
      region: str(r[6]) || null,
      budget: str(r[9]) || null,
      source: `sheet:${str(r[2]) || '문의'}`,
      memo:
        [
          str(r[5]) && `이메일 ${str(r[5])}`,
          str(r[7]) && `형태 ${str(r[7])}`,
          str(r[8]) && `점포 ${str(r[8])}`,
          str(r[10]),
        ]
          .filter(Boolean)
          .join('\n') || null,
      createdAt: r[1] instanceof Date ? r[1] : new Date(),
    }));

  // 7) 본사 채널 계정 → 연동 (비밀번호 암호화, 값은 출력하지 않는다) ----------
  const KIND: [RegExp, string][] = [
    [/플레이스 관리자/, 'naver_place_admin'],
    [/플레이스/, 'naver_place'],
    [/블로그/, 'naver_blog'],
    [/^네이버/, 'naver'],
    [/인스타/, 'instagram'],
    [/쓰레드|스레드/, 'threads'],
    [/구글/, 'google'],
    [/리틀리/, 'littly'],
    [/물류|제때/, 'jette'],
    [/키움/, 'kiwoom_pos'],
    [/오케이/, 'okpos'],
    [/당근/, 'daangn'],
  ];
  const chRows = rowsOf(wb, '채널별 현황');
  const ch = chRows.findIndex((r) => r.includes('비밀번호'));
  const accounts: {
    kind: string;
    username: string;
    secret: string | null;
    message: string;
  }[] = [];
  for (const r of chRows.slice(ch + 1)) {
    const off = r[0] === null || r[0] === '' ? 1 : 0;
    if (typeof r[off] !== 'number') break;
    const [channel, , id, pw] = r.slice(off + 1).map(str);
    const kind = KIND.find(([re]) => re.test(channel))?.[1];
    if (!kind || !id) continue;
    accounts.push({
      kind,
      username: id,
      secret: pw ? encryptField(pw) : null,
      message: `시트 '채널별 현황'에서 옮김 (${channel})`,
    });
  }

  // ── 쓰기 ──────────────────────────────────────────────────────────────
  if (!DRY) {
    await prisma.$transaction(
      async (tx) => {
        await tx.dailySales.deleteMany({});
        await tx.dailySales.createMany({
          data: [...daily.values()].map((d) => ({
            ...d,
            date: dateOf(d.date),
            collectedAt: new Date(),
          })),
        });
        await tx.hourlySales.deleteMany({});
        await tx.hourlySales.createMany({ data: hourly });
      },
      { timeout: 120_000 },
    );

    for (const [name, group] of menuGroups) {
      await prisma.menuItem.upsert({
        where: { name },
        create: { name, group },
        update: { group },
      });
    }
    const menuIds = new Map(
      (await prisma.menuItem.findMany()).map((m) => [m.name, m.id]),
    );
    await prisma.menuSales.deleteMany({});
    const menuRows = [...menuAgg.values()].map((a) => ({
      storeId: a.storeId,
      date: dateOf(a.date),
      menuId: menuIds.get(a.menu)!,
      channel: a.channel,
      taste: a.taste,
      qty: Math.round(a.qty),
      amount: Math.round(a.amount),
    }));
    for (let i = 0; i < menuRows.length; i += 2000)
      await prisma.menuSales.createMany({ data: menuRows.slice(i, i + 2000) });

    // 제때 발주는 시트가 원본이라 통째로 바꾼다. 점주 포털에서 넣은 발주(DIRECT)는 건드리지 않는다
    await prisma.order.deleteMany({ where: { source: 'JETTE' } });
    for (let i = 0; i < orders.length; i += 2000)
      await prisma.order.createMany({ data: orders.slice(i, i + 2000) });
    for (let i = 0; i < items.length; i += 5000)
      await prisma.orderItem.createMany({ data: items.slice(i, i + 5000) });

    // 창업 문의는 본사가 단계 · 상담 기록을 이어 쓰므로 지우지 않고, 없는 것(이름 + 접수 경로 기준)만 더한다
    const had = await prisma.lead.findMany({
      where: { source: { startsWith: 'sheet:' } },
      select: { name: true, source: true },
    });
    const newLeads = leads.filter(
      (l) => !had.some((h) => h.name === l.name && h.source === l.source),
    );
    if (newLeads.length) await prisma.lead.createMany({ data: newLeads });

    for (const a of accounts) {
      await prisma.externalAccount.upsert({
        where: { kind_scope: { kind: a.kind, scope: 'hq' } },
        create: {
          kind: a.kind,
          scope: 'hq',
          username: a.username,
          secret: a.secret,
          status: 'unchecked',
          message: a.message,
        },
        update: { username: a.username, secret: a.secret, message: a.message },
      });
    }
    await prisma.auditLog.create({
      data: {
        action: 'import.legacy-sheet',
        diff: {
          daily: daily.size,
          hourly: hourly.length,
          menu: menuAgg.size,
          orders: orders.length,
          items: items.length,
          leads: leads.length,
          accounts: accounts.length,
        },
      },
    });
  }

  report.push(
    `일매출 ${daily.size}일·매장 (그중 채널별 상세 ${detailed})`,
    `시간대 매출 ${hourly.length}칸`,
    `메뉴 매출 ${menuAgg.size}줄 (메뉴 ${menuGroups.size}개, 월 단위)`,
    `제때 발주 ${orders.length}건, 품목 ${items.length}줄`,
    `창업 문의 ${leads.length}건`,
    `본사 채널 계정 ${accounts.length}개 (비밀번호 있는 것 ${accounts.filter((a) => a.secret).length}개, 암호화 저장)`,
  );

  // ── 월 매출 이력: '매장 월 매출 현황'(연도별 표 여러 개, 만원) ──────────────
  const monthlyRows = rowsOf(wb, '매장 월 매출 현황');
  const monthly = new Map<
    string,
    { storeId: string; name: string; month: string; amount: number }
  >();
  let year = '';
  let cols: string[] = [];
  for (const r of monthlyRows) {
    const text = r.map(str).join(' ');
    const y = text.match(/(\d{4})년 월 매출/)?.[1];
    if (y) {
      year = y;
      continue;
    }
    if (r.map(str).includes('매장명')) {
      cols = r.map(str);
      continue;
    }
    const nameIdx = cols.indexOf('매장명');
    if (!year || nameIdx < 0 || typeof r[nameIdx - 1] !== 'number') continue; // NO 가 숫자인 줄만 (합계 줄 제외)
    const storeId = await ensureStore(str(r[nameIdx]));
    const name = canonical(str(r[nameIdx])).name;
    cols.forEach((c, i) => {
      const mm = c.match(/^(\d{1,2})월$/)?.[1];
      if (!mm || typeof r[i] !== 'number') return; // '8/20 폐업' 같은 글은 건너뛴다
      const month = `${year}-${mm.padStart(2, '0')}`;
      monthly.set(`${storeId}|${month}`, {
        storeId,
        name,
        month,
        amount: Math.round(r[i] * 10000),
      });
    });
  }
  if (!DRY) {
    await prisma.monthlySales.deleteMany({
      where: { source: 'sheet-monthly' },
    });
    await prisma.monthlySales.createMany({
      data: [...monthly.values()].map((m) => ({
        storeId: m.storeId,
        month: dateOf(`${m.month}-01`),
        amount: m.amount,
        source: 'sheet-monthly',
      })),
    });
  }
  report.push(
    `월 매출 이력 ${monthly.size}칸 (${[...new Set([...monthly.values()].map((m) => m.month.slice(0, 4)))].sort().join('·')}년)`,
  );

  // ── 대조: 일매출이 그 달 대부분(20일 이상) 있는 경우만 월 합계와 비교 ─────────
  const dayCount = new Map<string, { days: number; sum: number }>();
  for (const d of daily.values()) {
    const k = `${d.storeId}|${d.date.slice(0, 7)}`;
    const c = dayCount.get(k) ?? { days: 0, sum: 0 };
    c.days++;
    c.sum += d.total;
    dayCount.set(k, c);
  }
  const diffs: string[] = [];
  let compared = 0;
  for (const [k, m] of monthly) {
    const c = dayCount.get(k);
    if (!c || c.days < 20) continue;
    compared++;
    const gap = (c.sum - m.amount) / Math.max(1, m.amount);
    if (Math.abs(gap) > 0.01)
      diffs.push(
        `${m.name} ${m.month}: 월 매출표 ${(m.amount / 10000).toFixed(1)}만 / 일매출 합계 ${(c.sum / 10000).toFixed(1)}만 (${c.days}일, ${(gap * 100).toFixed(1)}%)`,
      );
  }
  report.push(
    `\n[대조] 일매출이 20일 이상 있는 ${compared}개 달을 월 매출표와 비교: 1% 넘게 다른 달 ${diffs.length}개`,
  );
  report.push(...diffs.slice(0, 30).map((d) => `  ${d}`));

  console.log(
    `${DRY ? '[미리보기, DB 에 쓰지 않음]\n' : ''}${report.join('\n')}`,
  );
  await prisma.$disconnect();
}

main().catch((e: Error) => {
  console.error(e);
  process.exit(1);
});
