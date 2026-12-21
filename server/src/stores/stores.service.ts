import {
  BadRequestException,
  ForbiddenException,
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

  /**
   * 매장 지우기 (시험 매장 정리용): 매장과 그 매장의 매출 · 리뷰 · 발주 · 청구 · 점검 · 공지 확인 · 요청 · 계약서 ·
   * 연동 계정 · 수집 작업을 모두 지운다. 상권 · 창업 문의 · 승인 기록은 남기고 매장 연결만 끊는다.
   * 대표(ADMIN) · 운영사만, 매장 이름을 똑같이 적어야 지운다. 점주 계정은 남는다(매장 연결만 빠짐).
   */
  async remove(actor: AuthUser, id: string, confirmName: string) {
    if (!(actor.full || actor.kind === 'OPERATOR' || actor.hqRole === 'ADMIN'))
      throw new ForbiddenException(
        '매장 삭제는 대표 · 운영사 계정만 할 수 있어요.',
      );
    const st = await this.prisma.store.findUnique({ where: { id } });
    if (!st) throw new NotFoundException('매장을 찾을 수 없어요.');
    // 화면은 브랜드명을 뗀 이름('테스트점(시험용)')을 보여 주므로 그 이름도 받는다
    const typed = (confirmName ?? '').trim();
    if (!typed || (typed !== st.name && !st.name.endsWith(` ${typed}`)))
      throw new BadRequestException('매장 이름을 똑같이 적어 주세요.');
    const where = { storeId: id };
    const counts = await this.prisma.$transaction(
      async (tx) => {
        const n: Record<string, number> = {};
        const del = async (k: string, p: Promise<{ count: number }>) => {
          n[k] = (await p).count;
        };
        await del('dailySales', tx.dailySales.deleteMany({ where }));
        await del('receiptDaily', tx.receiptDaily.deleteMany({ where }));
        await del('hourlySales', tx.hourlySales.deleteMany({ where }));
        await del('menuSales', tx.menuSales.deleteMany({ where }));
        await del('liveSales', tx.liveSales.deleteMany({ where }));
        await del('monthlySales', tx.monthlySales.deleteMany({ where }));
        await del('reviews', tx.review.deleteMany({ where }));
        await del('competitorScans', tx.competitorScan.deleteMany({ where }));
        await del('socialMetrics', tx.socialMetricDaily.deleteMany({ where }));
        await del(
          'inspectionActions',
          tx.inspectionAction.deleteMany({ where }),
        );
        await del('inspections', tx.inspection.deleteMany({ where }));
        await del('orders', tx.order.deleteMany({ where }));
        await del('billings', tx.billing.deleteMany({ where }));
        await del('noticeTargets', tx.noticeTarget.deleteMany({ where }));
        await del('noticeAcks', tx.noticeAck.deleteMany({ where }));
        await del('ownerRequests', tx.ownerRequest.deleteMany({ where }));
        await del('accountRequests', tx.accountRequest.deleteMany({ where }));
        await del('contracts', tx.contract.deleteMany({ where }));
        await del(
          'accounts',
          tx.externalAccount.deleteMany({ where: { scope: id } }),
        );
        await del('jobs', tx.job.deleteMany({ where: { scope: id } }));
        // 기록은 남기고 매장 연결만 끊는다
        await tx.area.updateMany({ where, data: { storeId: null } });
        await tx.lead.updateMany({ where, data: { storeId: null } });
        await tx.approval.updateMany({ where, data: { storeId: null } });
        const socials = await tx.socialAccount.findMany({
          where: { storeIds: { has: id } },
          select: { id: true, storeIds: true },
        });
        for (const a of socials)
          await tx.socialAccount.update({
            where: { id: a.id },
            data: { storeIds: a.storeIds.filter((x) => x !== id) },
          });
        n.socialAccountsUnlinked = socials.length;
        // 점주 연결(StoreMember)은 매장과 같이 지워진다 (onDelete Cascade)
        await tx.store.delete({ where: { id } });
        return n;
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
    await this.audit.log({
      actor,
      action: 'store.delete',
      target: 'Store',
      targetId: id,
      diff: { name: st.name, type: st.type, status: st.status, ...counts },
    });
    return { ok: true, name: st.name, deleted: counts };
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
