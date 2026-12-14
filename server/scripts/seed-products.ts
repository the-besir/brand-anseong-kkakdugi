/**
 * 물류 품목 초안을 제때 발주 기록에서 만든다. 최근 1년 동안 실제로 시킨 품목 이름 · 단가 · 분류 · 과세 여부를 쓴다.
 *   pnpm --filter server db:seed-products           # 없는 품목만 추가 (본사가 고친 품목은 건드리지 않음)
 *   pnpm --filter server db:seed-products -- --dry  # 무엇이 들어갈지 보기만
 * - 단가는 가장 최근 발주의 공급가(부가세 별도). 과세 여부는 그 줄의 금액에 부가세가 붙었는지로 본다.
 * - 거래처만 시킨 품목, 120일 넘게 아무도 안 시킨 품목은 "판매 중지"로 넣는다.
 * - 쭈꾸미 · 양념(다대기) · 원팩은 구입강제, 나머지는 부재료.
 */
import { cleanProductName, addDays } from '../src/orders/order-rules';
import { kstDate, dbDate, ymdOf } from '../src/common/kst';
import { connect } from './db';

const dry = process.argv.includes('--dry');

async function main() {
  const prisma = connect();
  const today = kstDate();
  const items = await prisma.orderItem.findMany({
    where: {
      price: { gt: 0 },
      qty: { gt: 0 },
      order: {
        source: 'JETTE',
        orderDate: { gte: dbDate(addDays(today, -365)) },
      },
    },
    select: {
      name: true,
      category: true,
      unit: true,
      qty: true,
      price: true,
      amount: true,
      order: { select: { orderDate: true, store: { select: { type: true } } } },
    },
  });

  const by = new Map<string, typeof items>();
  for (const i of items) by.set(i.name, [...(by.get(i.name) ?? []), i]);

  const drafts = [...by.entries()]
    .map(([raw, rows]) => {
      rows.sort(
        (a, b) => b.order.orderDate.getTime() - a.order.orderDate.getTime(),
      );
      const last = rows[0];
      const lastYmd = ymdOf(last.order.orderDate);
      const brandOrdered = rows.some((r) => r.order.store.type !== 'PARTNER');
      return {
        raw,
        name: cleanProductName(raw),
        unit: last.unit ?? '',
        group: last.category,
        price: last.price,
        taxable: last.amount > last.qty * last.price,
        category:
          /주꾸미|쭈꾸미|다대기/.test(raw) && brandOrdered
            ? ('REQUIRED' as const)
            : ('SUPPLY' as const),
        active: brandOrdered && lastYmd >= addDays(today, -120),
        count: rows.length,
        lastYmd,
      };
    })
    .sort((a, b) => b.count - a.count);

  const existing = new Set(
    (await prisma.product.findMany({ select: { jetteName: true } })).map(
      (p) => p.jetteName,
    ),
  );
  let added = 0;
  for (const [i, d] of drafts.entries()) {
    const skip = existing.has(d.raw);
    console.log(
      `${skip ? '있음' : dry ? '추가 예정' : '추가'} · ${d.active ? '판매' : '중지'} · ${d.category === 'REQUIRED' ? '구입강제' : '부재료'} · ${d.name} · ${d.price.toLocaleString('ko-KR')}원${d.taxable ? '+부가세' : ' 면세'} · ${d.count}회 · 최근 ${d.lastYmd}`,
    );
    if (skip || dry) continue;
    await prisma.product.create({
      data: {
        name: d.name,
        unit: d.unit,
        category: d.category,
        group: d.group,
        price: d.price,
        vatIncluded: false,
        taxable: d.taxable,
        jetteName: d.raw,
        active: d.active,
        sort: i,
        note: null,
      },
    });
    added++;
  }
  console.log(
    `\n품목 ${drafts.length}개 중 ${dry ? '추가 예정' : '추가'} ${dry ? drafts.filter((d) => !existing.has(d.raw)).length : added}개`,
  );
  await prisma.$disconnect();
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
