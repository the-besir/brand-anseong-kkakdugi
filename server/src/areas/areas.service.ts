import { Injectable, NotFoundException } from '@nestjs/common';
import type { Area, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { centerOf, parseShape } from './area-rules';
import type { AreaDto } from './areas.dto';
import { closedStoreIds } from '../common/closed-stores';

const view = (a: Area) => ({
  id: a.id,
  name: a.name,
  status: a.status,
  shape: a.shape,
  center:
    a.centerLat != null && a.centerLng != null
      ? [a.centerLat, a.centerLng]
      : null,
  storeId: a.storeId,
  hidden: a.hidden,
  color: a.color,
  tags: a.tags,
  memo: a.memo,
  address: a.address,
  createdAt: a.createdAt,
  updatedAt: a.updatedAt,
});

/** 상권 분석 · 저장한 상권 (기존 본사앱 viewArea · viewAreaManage) */
@Injectable()
export class AreasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const rows = await this.prisma.area.findMany({
      orderBy: { updatedAt: 'desc' },
    });
    // 폐업 매장은 매장 메뉴에서만 보인다: 그 매장 영업지역이던 상권은 매장 없는 상권으로 보인다
    const closed = new Set(await closedStoreIds(this.prisma));
    return rows.map((a) =>
      view(a.storeId && closed.has(a.storeId) ? { ...a, storeId: null } : a),
    );
  }

  async create(actor: AuthUser, d: AreaDto) {
    const shape = parseShape(d.shape);
    const [lat, lng] = centerOf(shape);
    await this.checkStore(d.storeId);
    const a = await this.prisma.area.create({
      data: {
        name: d.name?.trim() || '새 상권',
        status: d.status ?? 'CANDIDATE',
        shape: shape as unknown as Prisma.InputJsonValue,
        centerLat: lat,
        centerLng: lng,
        storeId: d.storeId || null,
        hidden: d.hidden ?? false,
        color: d.color,
        tags: this.tags(d.tags) ?? [],
        memo: d.memo?.trim() || null,
        address: d.address?.trim() || null,
        createdBy: actor.id,
      },
    });
    await this.audit.log({
      actor,
      action: 'area.create',
      target: 'Area',
      targetId: a.id,
    });
    return view(a);
  }

  async update(actor: AuthUser, id: string, d: AreaDto) {
    const before = await this.prisma.area.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('상권을 찾을 수 없어요.');
    await this.checkStore(d.storeId);
    const data: Prisma.AreaUpdateInput = {
      name: d.name?.trim() || undefined,
      status: d.status,
      storeId: d.storeId === undefined ? undefined : d.storeId || null,
      hidden: d.hidden,
      color: d.color,
      tags: this.tags(d.tags),
      memo: d.memo === undefined ? undefined : d.memo.trim() || null,
      address: d.address === undefined ? undefined : d.address.trim() || null,
    };
    if (d.shape) {
      const shape = parseShape(d.shape);
      const [lat, lng] = centerOf(shape);
      Object.assign(data, {
        shape: shape as unknown as Prisma.InputJsonValue,
        centerLat: lat,
        centerLng: lng,
      });
    }
    const a = await this.prisma.area.update({ where: { id }, data });
    await this.audit.log({
      actor,
      action: 'area.update',
      target: 'Area',
      targetId: id,
      diff: Object.keys(d),
    });
    return view(a);
  }

  async remove(actor: AuthUser, id: string) {
    const a = await this.prisma.area.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('상권을 찾을 수 없어요.');
    await this.prisma.area.delete({ where: { id } });
    await this.audit.log({
      actor,
      action: 'area.delete',
      target: 'Area',
      targetId: id,
      diff: { name: a.name },
    });
  }

  private tags(t?: string[]) {
    if (!t) return undefined;
    return [...new Set(t.map((x) => x.trim()).filter(Boolean))];
  }

  private async checkStore(storeId?: string | null) {
    if (!storeId) return;
    const s = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { id: true },
    });
    if (!s) throw new NotFoundException('매장을 찾을 수 없어요.');
  }
}
