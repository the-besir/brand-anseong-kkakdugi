import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Notice, NoticeAck, NoticeTarget, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { decryptForView, encryptField, normalizePhone } from '../common/crypto';
import { byStoreCode } from '../common/sort';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { consentStat, validBirth, validSignature } from './notice-rules';
import type {
  AnswerDto,
  NoticeDto,
  NoticeResultDto,
  OwnerRequestDto,
  SignDto,
} from './notices.dto';

type FullNotice = Notice & { targets: NoticeTarget[]; acks: NoticeAck[] };
interface StoreLite {
  id: string;
  code: string;
  name: string;
  type: string;
  status: string;
}

const TYPE_KO = {
  GENERAL: '공지',
  NEGOTIATION: '필수품목 협의',
  CONSENT: '동의서',
};
const REQ_KO: Record<string, string> = {
  open: '접수',
  doing: '처리중',
  done: '완료',
};

/** 확인했는지: 동의서는 동의 · 미동의 응답, 나머지는 확인 버튼 */
const responded = (n: Notice, a?: NoticeAck) =>
  !!a && (n.type === 'CONSENT' ? !!(a.agreedAt || a.disagreedAt) : !!a.readAt);

@Injectable()
export class NoticesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────── 본사

  async list() {
    const [rows, stores] = await Promise.all([
      this.prisma.notice.findMany({
        include: { targets: true, acks: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.brandStores(),
    ]);
    const franchise = stores.filter((s) => s.type === 'FRANCHISE');
    return rows.map((n) => {
      const ids = this.targetIds(n, stores);
      const acks = n.acks.filter((a) => ids.includes(a.storeId));
      const agreed = n.acks.filter(
        (a) => a.agreedAt && franchise.some((s) => s.id === a.storeId),
      ).length;
      return {
        ...this.noticeView(n),
        targetCount: ids.length,
        responded: acks.filter((a) => responded(n, a)).length,
        opinions: acks.filter((a) => a.opinion).length,
        agreed: acks.filter((a) => a.agreedAt).length,
        disagreed: acks.filter((a) => a.disagreedAt).length,
        consent:
          n.type === 'CONSENT'
            ? {
                ...consentStat(n.consentKind, franchise.length, agreed),
                franchise: franchise.length,
                agreed,
              }
            : null,
      };
    });
  }

  async detail(id: string) {
    const n = await this.find(id);
    const stores = await this.brandStores();
    const ids = this.targetIds(n, stores);
    const all = await this.prisma.store.findMany({
      where: {
        id: { in: [...new Set([...ids, ...n.acks.map((a) => a.storeId)])] },
        status: { not: 'CLOSED' },
      },
      select: { id: true, code: true, name: true, type: true, status: true },
    });
    const franchise = stores.filter((s) => s.type === 'FRANCHISE');
    const agreed = n.acks.filter(
      (a) => a.agreedAt && franchise.some((s) => s.id === a.storeId),
    ).length;
    return {
      ...this.noticeView(n),
      consent:
        n.type === 'CONSENT'
          ? {
              ...consentStat(n.consentKind, franchise.length, agreed),
              franchise: franchise.length,
              agreed,
            }
          : null,
      storeIds: n.allStores ? [] : n.targets.map((t) => t.storeId),
      stores: all.sort(byStoreCode).map((s) => {
        const a = n.acks.find((x) => x.storeId === s.id);
        return {
          id: s.id,
          name: s.name,
          type: s.type,
          target: ids.includes(s.id),
          readAt: a?.readAt ?? null,
          opinion: a?.opinion ?? null,
          opinionAt: a?.opinionAt ?? null,
          agreedAt: a?.agreedAt ?? null,
          disagreedAt: a?.disagreedAt ?? null,
          disagreeReason: a?.disagreeReason ?? null,
          signerName: a?.signerName ?? null,
          signerBirth: decryptForView(a?.signerBirth ?? null),
          signerPhone: decryptForView(a?.signerPhone ?? null),
          signature: a?.signature ?? null,
        };
      }),
    };
  }

  async create(actor: AuthUser, d: NoticeDto) {
    if (!d.type || !d.title?.trim() || !d.body?.trim())
      throw new BadRequestException('종류 · 제목 · 내용을 넣어 주세요.');
    if (d.type === 'CONSENT' && !d.consentKind)
      throw new BadRequestException('동의서 종류를 골라 주세요.');
    const storeIds = await this.checkTargets(d);
    const n = await this.prisma.notice.create({
      data: {
        type: d.type,
        title: d.title.trim(),
        body: d.body,
        allStores: !!d.allStores,
        startsAt: d.startsAt ? new Date(d.startsAt) : null,
        endsAt: d.endsAt ? new Date(d.endsAt) : null,
        consentKind: d.type === 'CONSENT' ? d.consentKind : null,
        meta: (d.meta ?? undefined) as Prisma.InputJsonValue | undefined,
        createdBy: actor.id,
        targets: d.allStores
          ? undefined
          : { create: storeIds.map((storeId) => ({ storeId })) },
      },
      include: { targets: true, acks: true },
    });
    await this.audit.log({
      actor,
      action: 'notice.create',
      target: 'Notice',
      targetId: n.id,
      diff: { type: n.type, title: n.title, allStores: n.allStores, storeIds },
    });
    await this.notifyTargets(n, `${TYPE_KO[n.type]}: ${n.title}`);
    return this.noticeView(n);
  }

  async update(actor: AuthUser, id: string, d: NoticeDto) {
    const n = await this.find(id);
    if (n.status === 'void')
      throw new BadRequestException('무효 처리된 공지예요.');
    if (
      n.type === 'CONSENT' &&
      n.acks.some((a) => a.agreedAt) &&
      (d.body !== undefined || d.meta !== undefined)
    )
      throw new BadRequestException(
        '이미 서명한 매장이 있어 내용을 고칠 수 없어요. 무효 처리하고 새로 만들어 주세요.',
      );
    const storeIds =
      d.allStores !== undefined || d.storeIds
        ? await this.checkTargets(d)
        : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.notice.update({
        where: { id },
        data: {
          title: d.title?.trim(),
          body: d.body,
          startsAt:
            d.startsAt === undefined
              ? undefined
              : d.startsAt
                ? new Date(d.startsAt)
                : null,
          endsAt:
            d.endsAt === undefined
              ? undefined
              : d.endsAt
                ? new Date(d.endsAt)
                : null,
          meta: (d.meta ?? undefined) as Prisma.InputJsonValue | undefined,
          ...(storeIds ? { allStores: !!d.allStores } : {}),
        },
      });
      if (storeIds) {
        await tx.noticeTarget.deleteMany({ where: { noticeId: id } });
        if (!d.allStores)
          await tx.noticeTarget.createMany({
            data: storeIds.map((storeId) => ({ noticeId: id, storeId })),
          });
      }
    });
    await this.audit.log({
      actor,
      action: 'notice.update',
      target: 'Notice',
      targetId: id,
      diff: { fields: Object.keys(d) },
    });
    return this.detail(id);
  }

  /** 협의 결과 통지: 회의록 · 결과를 저장하고 처음이면 같은 매장에 결과 공지를 보낸다 */
  async result(actor: AuthUser, id: string, d: NoticeResultDto) {
    const n = await this.find(id);
    if (n.type !== 'NEGOTIATION')
      throw new BadRequestException('필수품목 협의만 결과를 통지해요.');
    const first = n.status !== 'closed';
    await this.prisma.notice.update({
      where: { id },
      data: {
        meeting: d.meeting ?? n.meeting,
        result: d.result,
        status: 'closed',
        resultAt: first ? new Date() : n.resultAt,
      },
    });
    if (first) {
      const period = `${n.startsAt ? ymd(n.startsAt) : ymd(n.createdAt)} ~ ${n.endsAt ? ymd(n.endsAt) : ymd(new Date())}`;
      await this.create(actor, {
        type: 'GENERAL',
        title: `[협의 결과] ${n.title}`,
        body: `협의 결과를 알려 드립니다.\n\n${d.result}\n\n협의 기간: ${period}`,
        allStores: n.allStores,
        storeIds: n.targets.map((t) => t.storeId),
      });
    }
    await this.audit.log({
      actor,
      action: 'notice.result',
      target: 'Notice',
      targetId: id,
      diff: { first },
    });
    return this.detail(id);
  }

  /** 아직 확인 · 응답 안 한 매장 점주에게 다시 알린다 */
  async remind(actor: AuthUser, id: string) {
    const n = await this.find(id);
    const ids = this.targetIds(n, await this.brandStores()).filter(
      (sid) =>
        !responded(
          n,
          n.acks.find((a) => a.storeId === sid),
        ),
    );
    await this.notifications.notifyStoreOwners(ids, {
      kind: 'notice.remind',
      title: `확인 요청 · ${TYPE_KO[n.type]}: ${n.title}`,
      link: '/notice',
    });
    await this.audit.log({
      actor,
      action: 'notice.remind',
      target: 'Notice',
      targetId: id,
      diff: { stores: ids.length },
    });
    return { stores: ids.length };
  }

  /** 응답이 있으면 기록을 남기려고 무효 처리, 없으면 지운다 */
  async remove(actor: AuthUser, id: string) {
    const n = await this.find(id);
    if (n.acks.length) {
      await this.prisma.notice.update({
        where: { id },
        data: { status: 'void' },
      });
    } else {
      await this.prisma.notice.delete({ where: { id } });
    }
    await this.audit.log({
      actor,
      action: n.acks.length ? 'notice.void' : 'notice.delete',
      target: 'Notice',
      targetId: id,
      diff: { title: n.title },
    });
    return { voided: n.acks.length > 0 };
  }

  async requests() {
    const rows = await this.prisma.ownerRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    const [stores, users] = await Promise.all([
      this.prisma.store.findMany({
        where: { id: { in: [...new Set(rows.map((r) => r.storeId))] } },
        select: { id: true, name: true },
      }),
      this.prisma.user.findMany({
        where: { id: { in: [...new Set(rows.map((r) => r.userId))] } },
        select: { id: true, name: true },
      }),
    ]);
    return rows.map((r) => ({
      ...this.requestView(r),
      storeId: r.storeId,
      storeName: stores.find((s) => s.id === r.storeId)?.name ?? '–',
      userName: users.find((u) => u.id === r.userId)?.name ?? '',
    }));
  }

  async answer(actor: AuthUser, id: string, d: AnswerDto) {
    const r = await this.prisma.ownerRequest.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('요청을 찾을 수 없어요.');
    const answer = d.answer?.trim();
    const saved = await this.prisma.ownerRequest.update({
      where: { id },
      data: {
        status: d.status ?? (answer ? 'doing' : r.status),
        ...(answer
          ? { answer, answeredBy: actor.id, answeredAt: new Date() }
          : {}),
      },
    });
    await this.audit.log({
      actor,
      action: 'owner-request.answer',
      target: 'OwnerRequest',
      targetId: id,
      diff: { status: saved.status, answered: !!answer },
    });
    if (answer || saved.status !== r.status)
      await this.notifications.notifyStoreOwners([r.storeId], {
        kind: 'request.answer',
        title: `요청 ${REQ_KO[saved.status]}: ${r.kind}`,
        body: answer,
        link: '/request',
      });
    return this.requestView(saved);
  }

  // ───────── 점주

  async ownerList(storeId: string) {
    const [all, requests] = await Promise.all([
      this.prisma.notice.findMany({
        where: this.visibleTo(storeId),
        include: { acks: { where: { storeId } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.ownerRequest.findMany({
        where: { storeId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);
    const notices = all.map((n) => {
      const a = n.acks[0];
      return {
        ...this.noticeView(n),
        unread: n.status === 'active' && !responded(n, a),
        ack: a
          ? {
              readAt: a.readAt,
              opinion: a.opinion,
              opinionAt: a.opinionAt,
              agreedAt: a.agreedAt,
              disagreedAt: a.disagreedAt,
              disagreeReason: a.disagreeReason,
              signerName: a.signerName,
              signature: a.signature,
            }
          : null,
      };
    });
    return {
      unread: notices.filter((n) => n.unread).length,
      notices,
      requests: requests.map((r) => this.requestView(r)),
    };
  }

  async unread(storeId: string) {
    return { unread: (await this.ownerList(storeId)).unread };
  }

  /** 공지 확인 · 협의 의견 */
  async ack(actor: AuthUser, storeId: string, id: string, opinion?: string) {
    const n = await this.ownerNotice(storeId, id);
    if (n.type === 'CONSENT')
      throw new BadRequestException(
        '동의서는 서명하거나 동의하지 않음을 골라 주세요.',
      );
    const withOpinion =
      n.type === 'NEGOTIATION' &&
      n.status === 'active' &&
      opinion !== undefined;
    const now = new Date();
    await this.prisma.noticeAck.upsert({
      where: { noticeId_storeId: { noticeId: id, storeId } },
      create: {
        noticeId: id,
        storeId,
        userId: actor.id,
        readAt: now,
        ...(withOpinion
          ? { opinion: opinion.trim() || null, opinionAt: now }
          : {}),
      },
      update: {
        userId: actor.id,
        ...(withOpinion
          ? { opinion: opinion.trim() || null, opinionAt: now }
          : {}),
      },
    });
    // 첫 확인 시각은 그대로 둔다
    await this.prisma.noticeAck.updateMany({
      where: { noticeId: id, storeId, readAt: null },
      data: { readAt: now },
    });
    if (withOpinion && opinion.trim())
      await this.notifications.notifyHqAdmins({
        kind: 'notice.opinion',
        title: `${await this.storeName(storeId)} 협의 의견: ${n.title}`,
        body: opinion.trim().slice(0, 200),
        link: '/notice',
      });
    await this.audit.log({
      actor,
      action: withOpinion ? 'notice.opinion' : 'notice.read',
      target: 'Notice',
      targetId: id,
      diff: { storeId },
    });
  }

  async sign(actor: AuthUser, storeId: string, id: string, d: SignDto) {
    const n = await this.ownerNotice(storeId, id);
    if (n.type !== 'CONSENT')
      throw new BadRequestException('동의서가 아니에요.');
    if (n.status !== 'active')
      throw new BadRequestException('지금은 서명할 수 없는 동의서예요.');
    if (n.acks[0]?.agreedAt) throw new BadRequestException('이미 서명했어요.');
    if (!validBirth(d.birth.trim()))
      throw new BadRequestException(
        '생년월일을 예: 1980-05-17 처럼 적어 주세요.',
      );
    const phone = normalizePhone(d.phone);
    if (!/^0\d{9,10}$/.test(phone))
      throw new BadRequestException('연락처를 확인해 주세요.');
    if (!validSignature(d.signature))
      throw new BadRequestException('서명을 다시 해 주세요.');
    const now = new Date();
    const data = {
      userId: actor.id,
      readAt: now,
      agreedAt: now,
      disagreedAt: null,
      disagreeReason: null,
      signature: d.signature,
      signerName: d.name.trim(),
      signerBirth: encryptField(d.birth.trim()),
      signerPhone: encryptField(phone),
    };
    await this.prisma.noticeAck.upsert({
      where: { noticeId_storeId: { noticeId: id, storeId } },
      create: { noticeId: id, storeId, ...data },
      update: data,
    });
    await this.audit.log({
      actor,
      action: 'notice.sign',
      target: 'Notice',
      targetId: id,
      diff: { storeId },
    });
    await this.notifications.notifyHqAdmins({
      kind: 'notice.sign',
      title: `${await this.storeName(storeId)} 동의 서명: ${n.title}`,
      link: '/notice',
    });
  }

  async disagree(
    actor: AuthUser,
    storeId: string,
    id: string,
    reason?: string,
  ) {
    const n = await this.ownerNotice(storeId, id);
    if (n.type !== 'CONSENT' || n.status !== 'active')
      throw new BadRequestException('응답할 수 없는 동의서예요.');
    if (n.acks[0]?.agreedAt)
      throw new BadRequestException(
        '이미 서명했어요. 철회하려면 요청 탭에서 "동의 철회"로 보내 주세요.',
      );
    const now = new Date();
    const data = {
      userId: actor.id,
      readAt: now,
      disagreedAt: now,
      disagreeReason: reason?.trim() || null,
    };
    await this.prisma.noticeAck.upsert({
      where: { noticeId_storeId: { noticeId: id, storeId } },
      create: { noticeId: id, storeId, ...data },
      update: data,
    });
    await this.audit.log({
      actor,
      action: 'notice.disagree',
      target: 'Notice',
      targetId: id,
      diff: { storeId },
    });
    await this.notifications.notifyHqAdmins({
      kind: 'notice.disagree',
      title: `${await this.storeName(storeId)} 동의하지 않음: ${n.title}`,
      body: data.disagreeReason ?? undefined,
      link: '/notice',
    });
  }

  async createRequest(actor: AuthUser, storeId: string, d: OwnerRequestDto) {
    const r = await this.prisma.ownerRequest.create({
      data: { storeId, userId: actor.id, kind: d.kind, body: d.body.trim() },
    });
    await this.audit.log({
      actor,
      action: 'owner-request.create',
      target: 'OwnerRequest',
      targetId: r.id,
      diff: { storeId, kind: d.kind },
    });
    await this.notifications.notifyHqAdmins({
      kind: 'request.new',
      title: `${await this.storeName(storeId)} 요청: ${d.kind}`,
      body: r.body.slice(0, 200),
      link: '/notice',
    });
    return this.requestView(r);
  }

  // ───────── 내부

  private async find(id: string): Promise<FullNotice> {
    const n = await this.prisma.notice.findUnique({
      where: { id },
      include: { targets: true, acks: true },
    });
    if (!n) throw new NotFoundException('공지를 찾을 수 없어요.');
    return n;
  }

  private visibleTo(storeId: string): Prisma.NoticeWhereInput {
    return {
      status: { not: 'void' },
      OR: [{ allStores: true }, { targets: { some: { storeId } } }],
    };
  }

  private async ownerNotice(storeId: string, id: string) {
    const n = await this.prisma.notice.findFirst({
      where: { id, ...this.visibleTo(storeId) },
      include: { acks: { where: { storeId } } },
    });
    if (!n) throw new ForbiddenException('우리 매장에 온 공지가 아니에요.');
    return n;
  }

  /** 전체 매장 = 운영 중인 직영 · 가맹(거래처 · 폐업 제외) */
  private async brandStores(): Promise<StoreLite[]> {
    const s = await this.prisma.store.findMany({
      where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
      select: { id: true, code: true, name: true, type: true, status: true },
    });
    return s.sort(byStoreCode);
  }

  private targetIds(
    n: Notice & { targets: NoticeTarget[] },
    stores: StoreLite[],
  ) {
    // 폐업 매장은 받는 매장 수 · 응답 · 다시 알림에서 뺀다 (stores 는 운영 매장만)
    const live = new Set(stores.map((s) => s.id));
    return n.allStores
      ? stores.map((s) => s.id)
      : n.targets.map((t) => t.storeId).filter((id) => live.has(id));
  }

  private async checkTargets(d: NoticeDto) {
    if (d.allStores) return [];
    const ids = [...new Set(d.storeIds ?? [])];
    if (!ids.length) throw new BadRequestException('받는 매장을 골라 주세요.');
    const n = await this.prisma.store.count({ where: { id: { in: ids } } });
    if (n !== ids.length) throw new BadRequestException('없는 매장이 있어요.');
    return ids;
  }

  private async notifyTargets(n: FullNotice, title: string) {
    await this.notifications.notifyStoreOwners(
      this.targetIds(n, await this.brandStores()),
      {
        kind: 'notice.new',
        title,
        link: '/notice',
      },
    );
  }

  private async storeName(id: string) {
    return (
      (
        await this.prisma.store.findUnique({
          where: { id },
          select: { name: true },
        })
      )?.name ?? ''
    );
  }

  private noticeView(n: Notice) {
    return {
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      allStores: n.allStores,
      startsAt: n.startsAt ? ymd(n.startsAt) : null,
      endsAt: n.endsAt ? ymd(n.endsAt) : null,
      status: n.status,
      consentKind: n.consentKind,
      meta: n.meta,
      meeting: n.meeting,
      result: n.result,
      resultAt: n.resultAt,
      createdAt: n.createdAt,
    };
  }

  private requestView(r: {
    id: string;
    kind: string;
    body: string;
    status: string;
    answer: string | null;
    answeredAt: Date | null;
    createdAt: Date;
  }) {
    return {
      id: r.id,
      kind: r.kind,
      body: r.body,
      status: r.status,
      answer: r.answer,
      answeredAt: r.answeredAt,
      createdAt: r.createdAt,
    };
  }
}

const ymd = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(d);
