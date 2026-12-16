import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, Store } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { decryptForView, encryptField, normalizePhone } from '../common/crypto';
import { formatBizNo, normalizeBizNo, validBizNo } from '../common/biz';
import { byStoreCode } from '../common/sort';
import { PrismaService } from '../prisma/prisma.service';
import { canSeeOwnerInfo, maskOwnerInfo } from './store-view';
import type { StoreDto } from './stores.dto';

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** 응답용: 점주 연락처를 풀고 날짜·금액을 화면에 맞게 바꾼다 */
function view(s: Store) {
  return {
    ...s,
    ownerPhone: decryptForView(s.ownerPhone),
    bizNo: s.bizNo ? formatBizNo(s.bizNo) : null,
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

  /** actor 가 매장 메뉴 수정 권한이 없으면 점주 연락처 · 사업자 정보를 비운다 */
  async list(actor: AuthUser) {
    const rows = await this.prisma.store.findMany();
    const full = canSeeOwnerInfo(actor);
    return rows
      .sort(byStoreCode)
      .map((s) => (full ? view(s) : maskOwnerInfo(view(s))));
  }

  async get(id: string, actor: AuthUser) {
    const s = await this.prisma.store.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('매장을 찾을 수 없어요.');
    return canSeeOwnerInfo(actor) ? view(s) : maskOwnerInfo(view(s));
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
    const exists = await this.prisma.store.findUnique({ where: { id } });
    if (!exists) throw new NotFoundException('매장을 찾을 수 없어요.');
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

  /** 빈 값은 지우기, 있으면 숫자 10자리 + 검증 규칙 */
  private bizNo(v: string | undefined) {
    if (v === undefined) return undefined;
    if (!v.trim()) return null;
    if (!validBizNo(v))
      throw new BadRequestException(
        '사업자등록번호를 확인해 주세요. (숫자 10자리, 예: 644-86-01384)',
      );
    return normalizeBizNo(v);
  }

  private taxEmail(v: string | undefined) {
    if (v === undefined) return undefined;
    if (!v.trim()) return null;
    if (!/^\S+@\S+\.\S+$/.test(v.trim()))
      throw new BadRequestException('세금계산서 이메일을 확인해 주세요.');
    return v.trim();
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
      bizNo: this.bizNo(d.bizNo),
      bizName: d.bizName,
      bizOwner: d.bizOwner,
      bizType: d.bizType,
      bizItem: d.bizItem,
      bizAddress: d.bizAddress,
      taxEmail: this.taxEmail(d.taxEmail),
    };
  }
}
