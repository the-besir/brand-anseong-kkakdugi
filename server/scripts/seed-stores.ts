/**
 * 기존 본사앱의 매장 11곳(s1~s11)을 넣는다. 두 번 돌려도 같은 결과다(code 기준 upsert).
 * 주소·연락처·계약·로열티 같은 나머지 정보는 데이터 이전 단계에서 채운다.
 *   pnpm --filter server db:seed-stores
 */
import { connect } from './db';

type Seed = {
  code: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE';
  status: 'OPEN' | 'CLOSED';
  closedDays?: number[]; // 정기 휴무 요일, 0=일
};

const STORES: Seed[] = [
  { code: 's1', name: '본점', type: 'DIRECT', status: 'OPEN' },
  { code: 's2', name: '경기광주점', type: 'FRANCHISE', status: 'OPEN' },
  {
    code: 's3',
    name: '오창점',
    type: 'FRANCHISE',
    status: 'OPEN',
    closedDays: [0],
  },
  { code: 's4', name: '청주지웰시티점', type: 'FRANCHISE', status: 'OPEN' },
  {
    code: 's5',
    name: '구리갈매점',
    type: 'FRANCHISE',
    status: 'OPEN',
    closedDays: [1],
  },
  { code: 's6', name: '박달점', type: 'FRANCHISE', status: 'OPEN' },
  { code: 's7', name: '충북혁신도시점', type: 'FRANCHISE', status: 'CLOSED' },
  { code: 's8', name: '광혜원점', type: 'FRANCHISE', status: 'CLOSED' },
  { code: 's9', name: '동탄점', type: 'FRANCHISE', status: 'OPEN' },
  {
    code: 's10',
    name: '진사리점',
    type: 'FRANCHISE',
    status: 'OPEN',
    closedDays: [1],
  },
  { code: 's11', name: '금정역점', type: 'FRANCHISE', status: 'CLOSED' },
];

async function main() {
  const prisma = connect();
  for (const s of STORES) {
    const data = {
      name: s.name,
      type: s.type,
      status: s.status,
      closedDays: s.closedDays ?? [],
      royaltyType:
        s.type === 'FRANCHISE' ? ('RATE' as const) : ('NONE' as const),
      royaltyValue: s.type === 'FRANCHISE' ? 2.2 : null,
      royaltySource: s.type === 'FRANCHISE' ? '계약서' : null,
    };
    await prisma.store.upsert({
      where: { code: s.code },
      create: { code: s.code, ...data },
      update: {},
    });
  }
  console.log(`매장 ${STORES.length}곳 확인 완료 (이미 있는 매장은 그대로 둠)`);
  await prisma.$disconnect();
}

void main();
