import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Lead, LeadActivity, LeadStage, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { decryptForView, encryptField, normalizePhone } from '../common/crypto';
import { dbDate, kstDate, ymdOf } from '../common/kst';
import { PrismaService } from '../prisma/prisma.service';
import {
  coolingOff,
  isActive,
  isLate,
  leadWarnings,
  nextAction,
  OPEN_CHECKLIST,
  STAGE_KO,
  STAGES,
} from './lead-rules';
import type { LeadDto } from './leads.dto';

const d = (v: Date | null) => (v ? ymdOf(v) : null);
const date = (v: string | null | undefined) =>
  v === undefined ? undefined : v ? dbDate(v.slice(0, 10)) : null;

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  meta() {
    return { stages: STAGES, checklist: OPEN_CHECKLIST };
  }

  /** 가맹 개설 첫 화면 숫자 + 단계별 건수 */
  async summary() {
    const ym = kstDate().slice(0, 7);
    const rows = await this.prisma.lead.findMany({
      select: { stage: true, createdAt: true },
    });
    const count = (s: LeadStage[]) =>
      rows.filter((r) => s.includes(r.stage)).length;
    return {
      active: rows.filter((r) => isActive(r.stage)).length,
      newThisMonth: rows.filter((r) => kstDate(r.createdAt).slice(0, 7) === ym)
        .length,
      waiting: count(['DISCLOSED']),
      opening: count(['CONTRACTED', 'PREPARING', 'TRAINING']),
      byStage: Object.fromEntries(STAGES.map((s) => [s.key, count([s.key])])),
    };
  }

  async list(stage = 'act') {
    const where: Prisma.LeadWhereInput =
      stage === 'all'
        ? {}
        : stage === 'act'
          ? { stage: { notIn: ['OPENED', 'ON_HOLD'] } }
          : { stage: stage as LeadStage };
    const rows = await this.prisma.lead.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((l) => this.brief(l));
  }

  async detail(id: string) {
    const l = await this.prisma.lead.findUnique({
      where: { id },
      include: { activities: { orderBy: { at: 'desc' }, take: 100 } },
    });
    if (!l) throw new NotFoundException('창업 문의를 찾을 수 없어요.');
    return this.full(l);
  }

  async create(actor: AuthUser, dto: LeadDto) {
    if (!dto.name?.trim()) throw new BadRequestException('이름을 넣어 주세요.');
    const l = await this.prisma.lead.create({
      data: {
        name: dto.name.trim(),
        stage: dto.stage ?? 'INQUIRY',
        ...this.fields(dto),
      },
    });
    if (dto.note?.trim())
      await this.log(l.id, 'note', dto.note.trim(), actor.id);
    await this.audit.log({
      actor,
      action: 'lead.create',
      target: 'Lead',
      targetId: l.id,
    });
    return this.withWarnings(l.id);
  }

  async update(actor: AuthUser, id: string, dto: LeadDto) {
    const before = await this.prisma.lead.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('창업 문의를 찾을 수 없어요.');
    await this.prisma.lead.update({
      where: { id },
      data: {
        name: dto.name?.trim() || undefined,
        stage: dto.stage,
        ...this.fields(dto),
      },
    });
    if (dto.note?.trim()) await this.log(id, 'note', dto.note.trim(), actor.id);
    if (dto.stage && dto.stage !== before.stage)
      await this.log(
        id,
        'stage',
        `단계 변경: ${STAGE_KO[before.stage]} → ${STAGE_KO[dto.stage]}`,
        actor.id,
      );
    await this.audit.log({
      actor,
      action: 'lead.update',
      target: 'Lead',
      targetId: id,
      diff: {
        fields: Object.keys(dto).filter((k) => k !== 'phone' && k !== 'note'),
        ...(dto.stage && dto.stage !== before.stage
          ? { stage: { from: before.stage, to: dto.stage } }
          : {}),
      },
    });
    return this.withWarnings(id);
  }

  async remove(actor: AuthUser, id: string) {
    const l = await this.prisma.lead.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('창업 문의를 찾을 수 없어요.');
    await this.prisma.lead.delete({ where: { id } });
    await this.audit.log({
      actor,
      action: 'lead.delete',
      target: 'Lead',
      targetId: id,
      diff: { stage: l.stage },
    });
  }

  // ───────── 내부

  private fields(dto: LeadDto) {
    return {
      phone:
        dto.phone === undefined
          ? undefined
          : dto.phone.trim()
            ? encryptField(normalizePhone(dto.phone))
            : null,
      region: dto.region,
      budget: dto.budget,
      source: dto.source,
      address: dto.address,
      openTarget: date(dto.openTarget),
      disclosedAt: date(dto.disclosedAt),
      disclosedHow: dto.disclosedHow,
      advised: dto.advised,
      nearbyDoc: dto.nearbyDoc,
      contractedAt: date(dto.contractedAt),
      checklist:
        dto.checklist === undefined
          ? undefined
          : (Object.fromEntries(
              Object.entries(dto.checklist)
                .filter(
                  ([k, v]) =>
                    Number(k) >= 0 &&
                    Number(k) < OPEN_CHECKLIST.length &&
                    typeof v === 'boolean',
                )
                .map(([k, v]) => [String(Number(k)), v]),
            ) as Prisma.InputJsonValue),
      storeId: dto.storeId,
      memo: dto.memo,
    };
  }

  private log(leadId: string, kind: string, body: string, by: string) {
    return this.prisma.leadActivity.create({
      data: { leadId, kind, body, by },
    });
  }

  private async withWarnings(id: string) {
    const lead = await this.detail(id);
    return { lead, warnings: lead.warnings };
  }

  private brief(l: Lead) {
    const today = kstDate();
    const disclosedAt = d(l.disclosedAt);
    const check = (l.checklist ?? {}) as Record<string, boolean>;
    return {
      id: l.id,
      name: l.name,
      region: l.region,
      budget: l.budget,
      source: l.source,
      stage: l.stage,
      stageName: STAGE_KO[l.stage],
      stageIndex: STAGES.findIndex((s) => s.key === l.stage),
      next: nextAction(l.stage, disclosedAt, l.advised, today),
      coolingOff:
        l.stage === 'DISCLOSED'
          ? coolingOff(disclosedAt, l.advised, today)
          : null,
      checklistDone: isLate(l.stage)
        ? Object.values(check).filter(Boolean).length
        : null,
      checklistTotal: OPEN_CHECKLIST.length,
      openTarget: d(l.openTarget),
      createdAt: l.createdAt,
      updatedAt: l.updatedAt,
    };
  }

  private full(l: Lead & { activities: LeadActivity[] }) {
    const today = kstDate();
    const disclosedAt = d(l.disclosedAt);
    const contractedAt = d(l.contractedAt);
    return {
      ...this.brief(l),
      phone: decryptForView(l.phone),
      address: l.address,
      memo: l.memo,
      storeId: l.storeId,
      disclosedAt,
      disclosedHow: l.disclosedHow,
      advised: l.advised,
      nearbyDoc: l.nearbyDoc,
      contractedAt,
      coolingOff: coolingOff(disclosedAt, l.advised, today),
      checklist: (l.checklist ?? {}) as Record<string, boolean>,
      warnings: leadWarnings(
        { stage: l.stage, disclosedAt, advised: l.advised, contractedAt },
        today,
      ),
      activities: l.activities.map((a) => ({
        id: a.id,
        kind: a.kind,
        body: a.body,
        at: a.at,
      })),
    };
  }
}
