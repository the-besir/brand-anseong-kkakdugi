import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Inspection, InspectionAction, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { dbDate, kstDate, ymdOf } from '../common/kst';
import { byStoreCode } from '../common/sort';
import { NotificationsService } from '../notifications/notifications.service';
import { addDays } from '../orders/order-rules';
import { PrismaService } from '../prisma/prisma.service';
import type { InspectionDto } from './inspections.dto';
import {
  cleanScores,
  parsePhoto,
  QSC,
  QSC_ITEMS,
  qscScore,
  type Score,
} from './qsc';

/** 방문할 때가 된 매장: 마지막 점검 후 45일 넘게 지남(기존 본사앱 기준) */
const DUE_DAYS = 45;
const ACTION_DAYS = 7;
const daysBetween = (a: string, b: string) =>
  Math.round(
    (new Date(`${b}T00:00:00Z`).getTime() -
      new Date(`${a}T00:00:00Z`).getTime()) /
      86_400_000,
  );

type Full = Inspection & {
  actions: InspectionAction[];
  photos: { id: string; itemKey: string }[];
};

@Injectable()
export class InspectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  template() {
    return QSC.map((g) => ({
      cat: g.cat,
      name: g.name,
      items: g.items.map(([key, label]) => ({ key, label })),
    }));
  }

  /** 점검 첫 화면: 요약 숫자, 매장별 최근 점검 · 점수 흐름, 진행 중인 개선 요청 */
  async overview() {
    const today = kstDate();
    const [stores, allRows, openRows] = await Promise.all([
      this.prisma.store.findMany({
        where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
        select: { id: true, code: true, name: true, type: true },
      }),
      this.prisma.inspection.findMany({
        orderBy: { visitedAt: 'desc' },
        select: {
          id: true,
          storeId: true,
          visitedAt: true,
          score: true,
          scores: true,
          inspector: true,
        },
      }),
      this.prisma.inspectionAction.findMany({
        where: { doneAt: null },
        orderBy: { dueAt: 'asc' },
      }),
    ]);
    const names = new Map(stores.map((s) => [s.id, s.name]));
    // 폐업 매장의 점검 · 개선 요청은 매장 메뉴에서만 (요약 숫자에도 넣지 않는다)
    const all = allRows.filter((r) => names.has(r.storeId));
    const open = openRows.filter((r) => names.has(r.storeId));
    const rows = stores.sort(byStoreCode).map((s) => {
      const mine = all.filter((r) => r.storeId === s.id);
      const last = mine[0];
      const lastYmd = last ? ymdOf(last.visitedAt) : null;
      const sc = (last?.scores ?? {}) as Record<string, Score>;
      return {
        storeId: s.id,
        name: s.name,
        type: s.type,
        last: last
          ? {
              id: last.id,
              visitedAt: lastYmd,
              daysAgo: daysBetween(lastYmd!, today),
              score: last.score,
              cat: Object.fromEntries(
                QSC.map((g) => [g.cat, qscScore(sc, g.cat)]),
              ),
            }
          : null,
        trend: mine
          .slice(0, 6)
          .reverse()
          .map((r) => r.score),
        recent: mine
          .slice(0, 4)
          .map((r) => ({ id: r.id, visitedAt: ymdOf(r.visitedAt) })),
        openActions: open.filter((a) => a.storeId === s.id).length,
        due: !lastYmd || daysBetween(lastYmd, today) > DUE_DAYS,
      };
    });
    const latest = rows
      .map((r) => r.last?.score)
      .filter((x): x is number => x != null);
    return {
      kpi: {
        thisMonth: all.filter((r) =>
          ymdOf(r.visitedAt).startsWith(today.slice(0, 7)),
        ).length,
        openActions: open.length,
        overdueActions: open.filter((a) => ymdOf(a.dueAt) < today).length,
        dueStores: rows.filter((r) => r.due).length,
        avgScore: latest.length
          ? Math.round(latest.reduce((a, x) => a + x, 0) / latest.length)
          : null,
      },
      stores: rows,
      actions: open.map((a) => ({
        ...this.actionView(a),
        storeName: names.get(a.storeId) ?? '',
      })),
    };
  }

  async list(storeId?: string) {
    const rows = await this.prisma.inspection.findMany({
      where: storeId ? { storeId } : {},
      orderBy: { visitedAt: 'desc' },
      take: 200,
      include: {
        actions: true,
        photos: { select: { id: true, itemKey: true } },
      },
    });
    return rows.map((r) => this.view(r));
  }

  async detail(id: string) {
    return this.view(await this.find(id));
  }

  async create(actor: AuthUser, d: InspectionDto) {
    if (!d.storeId) throw new BadRequestException('매장을 골라 주세요.');
    const store = await this.prisma.store.findUnique({
      where: { id: d.storeId },
    });
    if (!store) throw new BadRequestException('없는 매장이에요.');
    const scores = cleanScores(d.scores ?? {});
    if (!Object.keys(scores).length)
      throw new BadRequestException('한 항목 이상 매겨 주세요.');
    const memos = this.cleanMemos(d.memos);
    const visited = (d.visitedAt ?? kstDate()).slice(0, 10);
    const r = await this.prisma.inspection.create({
      data: {
        storeId: d.storeId,
        visitedAt: dbDate(visited),
        inspector: d.inspector?.trim() || actor.name,
        scores,
        memos,
        score: qscScore(scores),
        summary: d.summary?.trim() || null,
        createdBy: actor.id,
      },
    });
    await this.syncActions(r.id, d.storeId, visited, scores, memos);
    await this.audit.log({
      actor,
      action: 'inspection.create',
      target: 'Inspection',
      targetId: r.id,
      diff: { storeId: d.storeId, score: r.score },
    });
    return this.detail(r.id);
  }

  async update(actor: AuthUser, id: string, d: InspectionDto) {
    const r = await this.find(id);
    const scores = d.scores
      ? cleanScores(d.scores)
      : (r.scores as Record<string, Score>);
    if (!Object.keys(scores).length)
      throw new BadRequestException('한 항목 이상 매겨 주세요.');
    const memos = d.memos
      ? this.cleanMemos(d.memos)
      : (r.memos as Record<string, string>);
    const visited = (d.visitedAt ?? ymdOf(r.visitedAt)).slice(0, 10);
    await this.prisma.inspection.update({
      where: { id },
      data: {
        visitedAt: dbDate(visited),
        inspector: d.inspector?.trim() || undefined,
        scores,
        memos,
        score: qscScore(scores),
        summary: d.summary === undefined ? undefined : d.summary.trim() || null,
      },
    });
    await this.syncActions(id, r.storeId, visited, scores, memos);
    await this.audit.log({
      actor,
      action: 'inspection.update',
      target: 'Inspection',
      targetId: id,
      diff: { score: qscScore(scores) },
    });
    return this.detail(id);
  }

  async remove(actor: AuthUser, id: string) {
    const r = await this.find(id);
    await this.prisma.inspection.delete({ where: { id } });
    await this.audit.log({
      actor,
      action: 'inspection.delete',
      target: 'Inspection',
      targetId: id,
      diff: { storeId: r.storeId, visitedAt: ymdOf(r.visitedAt) },
    });
  }

  async addPhoto(actor: AuthUser, id: string, itemKey: string, data: string) {
    await this.find(id);
    if (!QSC_ITEMS.has(itemKey) && itemKey !== 'general')
      throw new BadRequestException('점검 항목을 확인해 주세요.');
    const p = parsePhoto(data);
    if (!p)
      throw new BadRequestException(
        '사진을 읽지 못했어요. 1.5MB 이하 JPEG · PNG 로 올려 주세요.',
      );
    const photo = await this.prisma.inspectionPhoto.create({
      data: { inspectionId: id, itemKey, mime: p.mime, data: p.buf },
      select: { id: true, itemKey: true },
    });
    await this.audit.log({
      actor,
      action: 'inspection.photo',
      target: 'Inspection',
      targetId: id,
      diff: { itemKey, bytes: p.buf.length },
    });
    return photo;
  }

  /** 사진은 data URL 로 돌려준다(BFF 가 JSON 만 다룬다) */
  async photo(photoId: string) {
    const p = await this.prisma.inspectionPhoto.findUnique({
      where: { id: photoId },
    });
    if (!p) throw new NotFoundException('사진을 찾을 수 없어요.');
    return {
      id: p.id,
      itemKey: p.itemKey,
      data: `data:${p.mime};base64,${Buffer.from(p.data).toString('base64')}`,
    };
  }

  async removePhoto(actor: AuthUser, photoId: string) {
    const p = await this.prisma.inspectionPhoto.findUnique({
      where: { id: photoId },
      select: { inspectionId: true },
    });
    if (!p) throw new NotFoundException('사진을 찾을 수 없어요.');
    await this.prisma.inspectionPhoto.delete({ where: { id: photoId } });
    await this.audit.log({
      actor,
      action: 'inspection.photo-delete',
      target: 'Inspection',
      targetId: p.inspectionId,
    });
  }

  async setAction(actor: AuthUser, actionId: string, done: boolean) {
    const a = await this.prisma.inspectionAction.findUnique({
      where: { id: actionId },
    });
    if (!a) throw new NotFoundException('개선 요청을 찾을 수 없어요.');
    const saved = await this.prisma.inspectionAction.update({
      where: { id: actionId },
      data: done
        ? { doneAt: new Date(), doneBy: actor.id }
        : { doneAt: null, doneBy: null },
    });
    await this.audit.log({
      actor,
      action: done ? 'inspection.action-done' : 'inspection.action-reopen',
      target: 'InspectionAction',
      targetId: actionId,
    });
    return this.actionView(saved);
  }

  /** 점주에게 결과 보내기: 그 매장에만 공지로 올리고 알린다(기존 본사앱 svSend) */
  async share(actor: AuthUser, id: string) {
    const r = await this.find(id);
    const store = await this.prisma.store.findUniqueOrThrow({
      where: { id: r.storeId },
      select: { name: true },
    });
    const visited = ymdOf(r.visitedAt);
    const open = r.actions.filter((a) => !a.doneAt);
    const md = (ymd: string) =>
      `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}`;
    const body = [
      `${md(visited)} 매장 점검 결과 ${r.score ?? '–'}점입니다.`,
      '',
      open.length
        ? `개선 요청 (${md(addDays(visited, ACTION_DAYS))}까지)\n${open.map((a, i) => `${i + 1}. ${a.text}`).join('\n')}`
        : '개선이 필요한 항목은 없었어요. 수고 많으셨습니다.',
      r.summary ? `\n총평: ${r.summary}` : '',
      '\n개선하신 뒤 사진을 보내 주시거나 요청 탭으로 알려 주세요.',
    ].join('\n');
    const notice = await this.prisma.notice.create({
      data: {
        type: 'GENERAL',
        title: `${store.name} 매장 점검 결과${open.length ? ' · 개선 요청' : ''}`,
        body,
        allStores: false,
        createdBy: actor.id,
        targets: { create: [{ storeId: r.storeId }] },
      },
    });
    await this.prisma.inspection.update({
      where: { id },
      data: { sharedAt: new Date() },
    });
    await this.notifications.notifyStoreOwners([r.storeId], {
      kind: 'notice.new',
      title: `공지: ${store.name} 매장 점검 결과`,
      link: '/notice',
    });
    await this.audit.log({
      actor,
      action: 'inspection.share',
      target: 'Inspection',
      targetId: id,
      diff: { noticeId: notice.id, actions: open.length },
    });
    return { noticeId: notice.id };
  }

  // ───────── 내부

  private async find(id: string): Promise<Full> {
    const r = await this.prisma.inspection.findUnique({
      where: { id },
      include: {
        actions: { orderBy: { createdAt: 'asc' } },
        photos: { select: { id: true, itemKey: true } },
      },
    });
    if (!r) throw new NotFoundException('점검 기록을 찾을 수 없어요.');
    return r;
  }

  private cleanMemos(raw: Record<string, unknown> | undefined) {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw ?? {}))
      if (QSC_ITEMS.has(k) && typeof v === 'string' && v.trim())
        out[k] = v.trim().slice(0, 300);
    return out;
  }

  /**
   * 미흡(0) 항목마다 개선 요청 하나. 이미 있는 항목은 문구만 맞추고,
   * 미흡이 아니게 고쳐진 항목의 미완료 요청은 지운다(완료된 기록은 남긴다).
   */
  private async syncActions(
    inspectionId: string,
    storeId: string,
    visited: string,
    scores: Record<string, Score>,
    memos: Record<string, string>,
  ) {
    const existing = await this.prisma.inspectionAction.findMany({
      where: { inspectionId },
    });
    const bad = Object.entries(scores)
      .filter(([, v]) => v === 0)
      .map(([k]) => k);
    const text = (k: string) =>
      `${QSC_ITEMS.get(k)!.label}${memos[k] ? ` · ${memos[k]}` : ''}`;
    const ops: Prisma.PrismaPromise<unknown>[] = [];
    for (const k of bad) {
      const e = existing.find((a) => a.itemKey === k);
      if (!e)
        ops.push(
          this.prisma.inspectionAction.create({
            data: {
              inspectionId,
              storeId,
              itemKey: k,
              text: text(k),
              dueAt: dbDate(addDays(visited, ACTION_DAYS)),
            },
          }),
        );
      else if (e.text !== text(k))
        ops.push(
          this.prisma.inspectionAction.update({
            where: { id: e.id },
            data: { text: text(k) },
          }),
        );
    }
    const gone = existing.filter((a) => !bad.includes(a.itemKey) && !a.doneAt);
    if (gone.length)
      ops.push(
        this.prisma.inspectionAction.deleteMany({
          where: { id: { in: gone.map((a) => a.id) } },
        }),
      );
    if (ops.length) await this.prisma.$transaction(ops);
  }

  private actionView(a: InspectionAction) {
    return {
      id: a.id,
      inspectionId: a.inspectionId,
      storeId: a.storeId,
      itemKey: a.itemKey,
      text: a.text,
      dueAt: ymdOf(a.dueAt),
      doneAt: a.doneAt,
      overdue: !a.doneAt && ymdOf(a.dueAt) < kstDate(),
    };
  }

  private view(r: Full) {
    const scores = r.scores as Record<string, Score>;
    return {
      id: r.id,
      storeId: r.storeId,
      visitedAt: ymdOf(r.visitedAt),
      inspector: r.inspector,
      score: r.score,
      cat: Object.fromEntries(QSC.map((g) => [g.cat, qscScore(scores, g.cat)])),
      scores,
      memos: r.memos as Record<string, string>,
      summary: r.summary,
      sharedAt: r.sharedAt,
      createdAt: r.createdAt,
      actions: r.actions.map((a) => this.actionView(a)),
      photos: r.photos,
    };
  }
}
