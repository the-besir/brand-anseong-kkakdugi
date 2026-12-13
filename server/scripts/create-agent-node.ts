/**
 * 맥미니 실행기를 등록하고 토큰을 한 번만 보여 준다.
 *   pnpm --filter server agent:create -- <이름> <작업종류,작업종류…>
 * 토큰은 맥미니 agent/.env 의 AGENT_TOKEN 에 넣는다. 서버에는 해시만 남는다.
 */
import 'dotenv/config';
import { randomBytes, createHash } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { AGENT_JOB_KINDS } from '@the-besir/shared';

async function main() {
  const [name = 'mac-mini', kinds] = process.argv.slice(2);
  const capabilities = kinds ? kinds.split(',') : [...AGENT_JOB_KINDS];
  const token = randomBytes(32).toString('base64url');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  await prisma.agentNode.upsert({
    where: { name },
    create: {
      name,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      capabilities,
    },
    update: { tokenHash: createHash('sha256').update(token).digest('hex') },
  });
  await prisma.$disconnect();
  console.log(
    `실행기 "${name}" 등록 완료. 아래 토큰은 다시 볼 수 없다.\n${token}`,
  );
}

void main();
