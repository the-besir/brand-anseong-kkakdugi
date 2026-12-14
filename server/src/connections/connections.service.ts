import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ExternalAccount, Prisma } from '@prisma/client';
import { CONN_KINDS } from '@the-besir/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { encryptField } from '../common/crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { ConnectionDto } from './connections.dto';

/** 응답용. 비밀번호(secret)·OAuth 토큰은 절대 내보내지 않고 저장 여부만 알린다 */
function view(a: ExternalAccount, stores: Map<string, string>) {
  return {
    id: a.id,
    kind: a.kind,
    scope: a.scope,
    storeName: a.scope === 'hq' ? null : (stores.get(a.scope) ?? '(없는 매장)'),
    username: a.username,
    hasPassword: !!a.secret,
    config: (a.config ?? {}) as Record<string, string>,
    status: a.status,
    message: a.message,
    checkedAt: a.checkedAt,
    updatedAt: a.updatedAt,
  };
}

/** 외부 계정 연동 정보 (DESIGN.md 7.4). 비밀번호는 encryptField 로 암호화해 둔다 */
@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async storeNames() {
    const s = await this.prisma.store.findMany({
      select: { id: true, name: true },
    });
    return new Map(s.map((x) => [x.id, x.name]));
  }

  async list() {
    const [rows, stores] = await Promise.all([
      this.prisma.externalAccount.findMany({
        orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }],
      }),
      this.storeNames(),
    ]);
    return rows.map((a) => view(a, stores));
  }

  async save(actor: AuthUser, d: ConnectionDto) {
    const def = CONN_KINDS[d.kind];
    if (def.scope === 'hq' && d.scope !== 'hq') {
      throw new BadRequestException(`${def.label}는 본사 계정 하나만 둬요.`);
    }
    if (def.scope === 'store') {
      const s = await this.prisma.store.findUnique({ where: { id: d.scope } });
      if (!s) throw new BadRequestException('매장을 골라 주세요.');
    }
    // 정의된 칸만 남긴다
    const config: Record<string, string> = {};
    for (const f of def.fields) {
      const v = d.config?.[f.key]?.trim();
      if (!v) throw new BadRequestException(`${f.label}을(를) 넣어 주세요.`);
      if ('options' in f && !f.options.some((o) => o.value === v)) {
        throw new BadRequestException(`${f.label}을(를) 확인해 주세요.`);
      }
      config[f.key] = v;
    }
    const password = d.password?.trim() ? d.password : undefined;
    const prev = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind: d.kind, scope: d.scope } },
    });
    if (!prev?.secret && !password) {
      throw new BadRequestException('비밀번호를 넣어 주세요.');
    }
    const data = {
      username: d.username.trim(),
      config: config as Prisma.InputJsonValue,
      ...(password ? { secret: encryptField(password) } : {}),
      // 바뀌었으니 다시 확인해야 한다
      status: 'unchecked',
      message: null,
      checkedAt: null,
    };
    const a = await this.prisma.externalAccount.upsert({
      where: { kind_scope: { kind: d.kind, scope: d.scope } },
      create: { kind: d.kind, scope: d.scope, ...data },
      update: data,
    });
    await this.audit.log({
      actor,
      action: prev ? 'connection.update' : 'connection.create',
      target: 'ExternalAccount',
      targetId: a.id,
      // 비밀번호는 값 없이 바뀌었는지만 남긴다
      diff: {
        kind: a.kind,
        scope: a.scope,
        username: a.username,
        config,
        passwordChanged: !!password,
      },
    });
    return view(a, await this.storeNames());
  }

  async remove(actor: AuthUser, id: string) {
    const a = await this.prisma.externalAccount.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('연동 정보를 찾을 수 없어요.');
    await this.prisma.externalAccount.delete({ where: { id } });
    await this.audit.log({
      actor,
      action: 'connection.delete',
      target: 'ExternalAccount',
      targetId: id,
      diff: { kind: a.kind, scope: a.scope, username: a.username },
    });
    return { ok: true };
  }
}
