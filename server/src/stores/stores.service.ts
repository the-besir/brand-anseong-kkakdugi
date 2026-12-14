import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, Store } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { decryptForView, encryptField, normalizePhone } from '../common/crypto';
import { byStoreCode } from '../common/sort';
import { PrismaService } from '../prisma/prisma.service';
import type { StoreDto } from './stores.dto';

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** 응답용: 점주 연락처를 풀고 날짜·금액을 화면에 맞게 바꾼다 */
function view(s: Store) {
  return {
    ...s,
    ownerPhone: decryptForView(s.ownerPhone),
    contractStart: ymd(s.contractStart),
    contractEnd: ymd(s.contractEnd),
    royaltyValue: s.royaltyValue == null ? null : Number(s.royaltyValue),
  };
}

@Injectable()
export class StoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const rows = await this.prisma.store.findMany();
    return rows.sort(byStoreCode).map(view);
  }

  async get(id: string) {
    const s = await this.prisma.store.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('매장을 찾을 수 없어요.');
    return view(s);
  }

  async create(actor: AuthUser, d: StoreDto) {
    if (!d.name) throw new BadRequestException('매장명을 넣어 주세요.');
    const codes = await this.prisma.store.findMany({ select: { code: true } });
    const next =
      Math.max(0, ...codes.map((c) => Number(c.code.replace(/\D/g, '')) || 0)) +
      1;
    const s = await this.prisma.store.create({
      data: {
        code: `s${next}`,
        name: d.name,
        type: d.type ?? 'FRANCHISE',
        status: d.status ?? 'PREPARING',
        ...this.fields(d),
      },
    });
    await this.audit.log({
      actor,
      action: 'store.create',
      target: 'Store',
      targetId: s.id,
      diff: { name: s.name },
    });
    return view(s);
  }

  async update(actor: AuthUser, id: string, d: StoreDto) {
    await this.get(id);
    const s = await this.prisma.store.update({
      where: { id },
      data: { name: d.name, type: d.type, status: d.status, ...this.fields(d) },
    });
    const changed = Object.keys(d).filter((k) => k !== 'ownerPhone');
    await this.audit.log({
      actor,
      action: 'store.update',
      target: 'Store',
      targetId: id,
      diff: {
        fields:
          d.ownerPhone !== undefined ? [...changed, 'ownerPhone'] : changed,
      },
    });
    return view(s);
  }

  private fields(
    d: StoreDto,
  ): Omit<Prisma.StoreCreateInput, 'code' | 'name' | 'type' | 'status'> {
    const date = (v: string | null | undefined) =>
      v === undefined
        ? undefined
        : v
          ? new Date(`${v.slice(0, 10)}T00:00:00.000Z`)
          : null;
    return {
      closeNote: d.closeNote,
      address: d.address,
      phone: d.phone,
      hours: d.hours,
      closedDays: d.closedDays,
      links: d.links,
      ownerName: d.ownerName,
      ownerPhone:
        d.ownerPhone === undefined
          ? undefined
          : d.ownerPhone
            ? encryptField(normalizePhone(d.ownerPhone))
            : null,
      ownerEmail: d.ownerEmail,
      contractStart: date(d.contractStart),
      contractEnd: date(d.contractEnd),
      royaltyType: d.royaltyType,
      royaltyValue: d.royaltyValue === undefined ? undefined : d.royaltyValue,
      posVendor: d.posVendor,
      posStoreId: d.posStoreId,
      note: d.note,
    };
  }
}
