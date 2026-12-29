import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Contract, ContractSigner, Prisma } from '@prisma/client';
import {
  docHqFields,
  docRoleFields,
  docSignRoles,
  docSignSpots,
} from '@the-besir/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ThrottleService } from '../auth/throttle.service';
import {
  decryptField,
  decryptForView,
  encryptField,
  normalizePhone,
  randomToken,
  sha256,
} from '../common/crypto';
import { dbDate, kstDate, ymdOf } from '../common/kst';
import { byStoreCode } from '../common/sort';
import { validSignature } from '../notices/notice-rules';
import { NotificationsService } from '../notifications/notifications.service';
import { addDays } from '../orders/order-rules';
import { PrismaService } from '../prisma/prisma.service';
import { randomBytes } from 'node:crypto';
import { StorageService } from '../files/storage.service';
import type {
  ArchiveDto,
  ArchiveUploadDto,
  ContractDto,
  SignerDto,
} from './contracts.dto';
import {
  FRANCHISE_YEARS,
  HQ_SIGNER,
  templateList,
  templateOf,
} from './templates';
import { closedStoreIds } from '../common/closed-stores';

type Full = Contract & { signers: ContractSigner[] };
/** 종이 · PDF 로 받아 둔 계약서 (서명 절차 없음) */
const ARCHIVE = 'archive';
const ARCHIVE_EXT: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};
type Inputs = Record<string, string>;
const STATUS_KO = {
  DRAFT: '작성중',
  SENT: '서명대기',
  SIGNED: '완료',
  EXPIRED: '만료',
  CANCELED: '폐기',
} as const;

const daysBetween = (a: string, b: string) =>
  Math.round(
    (new Date(`${b}T00:00:00Z`).getTime() -
      new Date(`${a}T00:00:00Z`).getTime()) /
      86_400_000,
  );
/** '2026-12-15' · '2026.12.15' → '2026-12-15' */
const toYmd = (v?: string | null) => {
  const m = /(\d{4})\D(\d{1,2})\D(\d{1,2})/.exec(v ?? '');
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
};
const addYearsMinusDay = (ymd: string, years: number) =>
  addDays(`${Number(ymd.slice(0, 4)) + years}${ymd.slice(4)}`, -1);

@Injectable()
export class ContractsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly throttle: ThrottleService,
    private readonly storage: StorageService,
  ) {}

  templates() {
    return templateList();
  }

  // ───────── 본사

  async list(kind?: string) {
    // 폐업 매장 계약서는 매장 메뉴에서만 (매장 없는 계약서는 그대로)
    const closed = await closedStoreIds(this.prisma);
    const rows = await this.prisma.contract.findMany({
      where: {
        ...(kind ? { kind } : {}),
        ...(closed.length
          ? { OR: [{ storeId: null }, { storeId: { notIn: closed } }] }
          : {}),
      },
      include: { signers: { orderBy: { sortOrder: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
      take: 300,
    });
    const names = await this.storeNames(rows.map((c) => c.storeId));
    return rows.map((c) => this.brief(c, names));
  }

  /** 가맹계약 만료 현황: 운영 중인 가맹점, 만료 180일 이내면 갱신 · 거절 통지 대상(제6조) */
  async expiry() {
    const today = kstDate();
    const [stores, contracts] = await Promise.all([
      this.prisma.store.findMany({
        where: { type: 'FRANCHISE', status: { not: 'CLOSED' } },
      }),
      this.prisma.contract.findMany({
        // 전자 가맹계약서 + 가맹 구분으로 보관한 종이 · PDF 계약서
        where: {
          storeId: { not: null },
          OR: [{ tpl: 'franchise' }, { tpl: ARCHIVE, kind: '가맹' }],
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, storeId: true, status: true, endsAt: true },
      }),
    ]);
    return stores.sort(byStoreCode).map((s) => {
      const end = s.contractEnd ? ymdOf(s.contractEnd) : null;
      const left = end ? daysBetween(today, end) : null;
      const c = contracts.find((x) => x.storeId === s.id);
      return {
        storeId: s.id,
        name: s.name,
        ownerName: s.ownerName,
        contractStart: s.contractStart ? ymdOf(s.contractStart) : null,
        contractEnd: end,
        daysLeft: left,
        /** 만료 180~90일 전에 갱신 거절 · 조건 변경을 서면 통지해야 한다 */
        noticeWindow: left != null && left <= 180,
        contract: c
          ? { id: c.id, status: c.status, statusName: STATUS_KO[c.status] }
          : null,
      };
    });
  }

  async detail(id: string) {
    const c = await this.find(id);
    const names = await this.storeNames([c.storeId]);
    const roles = docSignRoles(c.body);
    return {
      ...this.brief(c, names),
      body: c.body,
      fields: (c.fields ?? {}) as Inputs,
      hqFields: docHqFields(c.body),
      roles: roles.map((role) => ({
        role,
        fields: docRoleFields(c.body, role),
        spots: docSignSpots(c.body, role),
      })),
      docHash: c.docHash,
      hash: c.hash,
      voidReason: c.voidReason,
      events: (c.events ?? []) as { at: string; ev: string }[],
      warnings: this.warnings(c),
      signers: c.signers.map((s) => ({
        ...this.signerBrief(s),
        phone: decryptForView(s.phone),
        email: s.email,
        /** 서명대기 중인 미서명자만 링크를 다시 복사할 수 있다 */
        link:
          c.status === 'SENT' && !s.signedAt && s.tokenEnc
            ? this.link(decryptField(s.tokenEnc)!)
            : null,
        inputs: s.signedAt ? this.maskInputs(this.readInputs(s)) : null,
        signature: s.signature,
      })),
    };
  }

  async create(actor: AuthUser, d: ContractDto) {
    const t = templateOf(d.tpl ?? 'franchise');
    if (!t) throw new BadRequestException('양식을 골라 주세요.');
    const store = d.storeId
      ? await this.prisma.store.findUnique({ where: { id: d.storeId } })
      : null;
    if (d.storeId && !store) throw new BadRequestException('없는 매장이에요.');

    // 기존 본사앱 fillFromStore: 매장을 고르면 점포명 · 소재지 · 점주가 채워진다
    const today = kstDate();
    const fields: Inputs = {
      ...t.defaults,
      계약체결일: today,
      계약일: today,
      ...(store
        ? {
            점포명: store.name,
            점포소재지: store.address ?? '',
            ...(store.ownerName
              ? { '가맹점 사장님명': store.ownerName, 성명: store.ownerName }
              : {}),
          }
        : {}),
      ...this.cleanFields(d.fields),
    };
    const roles = docSignRoles(t.body);
    const ownerPhone = decryptForView(store?.ownerPhone ?? null);
    const signers: SignerDto[] = d.signers?.length
      ? d.signers
      : roles.map((role) =>
          role === '갑'
            ? { role, name: HQ_SIGNER }
            : {
                role,
                name: store?.ownerName ?? '',
                phone: ownerPhone ?? undefined,
                email: store?.ownerEmail ?? undefined,
              },
        );
    const start =
      toYmd(d.startsAt) ??
      (t.key === 'franchise' ? toYmd(fields['계약체결일']) : null);
    const end =
      toYmd(d.endsAt) ??
      (t.key === 'franchise' && start
        ? addYearsMinusDay(start, FRANCHISE_YEARS)
        : null);

    const c = await this.prisma.contract.create({
      data: {
        tpl: t.key,
        kind: t.kind,
        title:
          d.title?.trim() || `${t.title}${store ? ` - ${store.name}` : ''}`,
        body: t.body,
        fields,
        storeId: store?.id ?? null,
        leadId: d.leadId ?? null,
        startsAt: start ? dbDate(start) : null,
        endsAt: end ? dbDate(end) : null,
        createdBy: actor.id,
        events: [{ at: new Date().toISOString(), ev: `작성 (${actor.name})` }],
        signers: {
          create: signers.map((s, i) => this.signerData(s, i)),
        },
      },
    });
    await this.audit.log({
      actor,
      action: 'contract.create',
      target: 'Contract',
      targetId: c.id,
      diff: { tpl: t.key, storeId: c.storeId },
    });
    return this.detail(c.id);
  }

  async update(actor: AuthUser, id: string, d: ContractDto) {
    const c = await this.find(id);
    if (c.status !== 'DRAFT')
      throw new BadRequestException(
        '서명 요청을 시작한 계약서는 고칠 수 없어요. 폐기하고 새로 만들어 주세요.',
      );
    // 가맹계약서는 계약 기간을 따로 주지 않으면 계약체결일 + 3년으로 따라간다
    const newSigned =
      c.tpl === 'franchise' && d.startsAt === undefined
        ? toYmd(this.cleanFields(d.fields)['계약체결일'])
        : null;
    const startsAt =
      d.startsAt !== undefined ? toYmd(d.startsAt) : (newSigned ?? undefined);
    const endsAt =
      d.endsAt !== undefined
        ? toYmd(d.endsAt)
        : newSigned
          ? addYearsMinusDay(newSigned, FRANCHISE_YEARS)
          : undefined;
    await this.prisma.$transaction(async (tx) => {
      await tx.contract.update({
        where: { id },
        data: {
          title: d.title?.trim() || undefined,
          storeId: d.storeId === undefined ? undefined : d.storeId,
          fields:
            d.fields === undefined
              ? undefined
              : {
                  ...((c.fields ?? {}) as Inputs),
                  ...this.cleanFields(d.fields),
                },
          startsAt:
            startsAt === undefined
              ? undefined
              : startsAt
                ? dbDate(startsAt)
                : null,
          endsAt:
            endsAt === undefined ? undefined : endsAt ? dbDate(endsAt) : null,
        },
      });
      if (d.signers) {
        await tx.contractSigner.deleteMany({ where: { contractId: id } });
        await tx.contractSigner.createMany({
          data: d.signers.map((s, i) => ({
            contractId: id,
            ...this.signerData(s, i),
          })),
        });
      }
    });
    await this.audit.log({
      actor,
      action: 'contract.update',
      target: 'Contract',
      targetId: id,
      diff: { fields: Object.keys(d) },
    });
    return this.detail(id);
  }

  /** 서명 요청 시작: 본문을 잠그고(문서 지문), 서명자별 전용 링크를 만든다 */
  async send(actor: AuthUser, id: string) {
    const c = await this.find(id);
    if (c.status !== 'DRAFT')
      throw new BadRequestException('이미 서명 요청을 시작했어요.');
    const roles = docSignRoles(c.body);
    const missing = roles.filter(
      (r) => !c.signers.some((s) => s.role === r && s.name.trim()),
    );
    if (missing.length)
      throw new BadRequestException(
        `${missing.join(', ')} 서명자 이름을 넣어 주세요.`,
      );
    const empty = docHqFields(c.body).filter(
      (k) => !String(((c.fields ?? {}) as Inputs)[k] ?? '').trim(),
    );
    if (empty.length)
      throw new BadRequestException(
        `빈 항목이 있어요: ${empty.slice(0, 5).join(', ')}${empty.length > 5 ? ` 외 ${empty.length - 5}개` : ''}`,
      );
    const docHash = sha256(JSON.stringify({ body: c.body, fields: c.fields }));
    const now = new Date();
    const tokens = c.signers.map((s) => ({ s, token: randomToken() }));
    await this.prisma.$transaction([
      this.prisma.contract.update({
        where: { id },
        data: {
          status: 'SENT',
          docHash,
          events: this.addEvent(
            c,
            `서명 요청 시작 · 문서 지문 ${docHash.slice(0, 16)}`,
          ),
        },
      }),
      ...tokens.map(({ s, token }) =>
        this.prisma.contractSigner.update({
          where: { id: s.id },
          data: {
            tokenHash: sha256(token),
            tokenEnc: encryptField(token),
            sentAt: now,
          },
        }),
      ),
    ]);
    await this.audit.log({
      actor,
      action: 'contract.send',
      target: 'Contract',
      targetId: id,
      diff: { docHash },
    });
    return this.detail(id);
  }

  /** 본사(갑) 서명: 로그인한 본사 사용자가 콘솔에서 바로 서명 */
  async hqSign(
    actor: AuthUser,
    id: string,
    signature: string,
    inputs?: Record<string, unknown>,
  ) {
    const c = await this.find(id);
    const s = c.signers.find((x) => x.role === '갑');
    if (!s) throw new BadRequestException('본사(갑) 서명자가 없는 계약서예요.');
    await this.applySignature(c, s, signature, inputs, {
      by: `본사 ${actor.name}`,
    });
    await this.audit.log({
      actor,
      action: 'contract.hq-sign',
      target: 'Contract',
      targetId: id,
    });
    return this.detail(id);
  }

  async void(actor: AuthUser, id: string, reason?: string) {
    const c = await this.find(id);
    if (c.status === 'SIGNED' || c.status === 'CANCELED')
      throw new BadRequestException(
        c.status === 'SIGNED'
          ? '완료된 계약서는 폐기할 수 없어요.'
          : '이미 폐기됐어요.',
      );
    await this.prisma.$transaction([
      this.prisma.contract.update({
        where: { id },
        data: {
          status: 'CANCELED',
          voidReason: reason?.trim() || null,
          events: this.addEvent(c, `폐기${reason ? ` · ${reason}` : ''}`),
        },
      }),
      // 서명 링크를 모두 막는다
      this.prisma.contractSigner.updateMany({
        where: { contractId: id },
        data: { tokenHash: null, tokenEnc: null },
      }),
    ]);
    await this.audit.log({
      actor,
      action: 'contract.void',
      target: 'Contract',
      targetId: id,
      diff: { reason: reason ?? null },
    });
    return this.detail(id);
  }

  async remove(actor: AuthUser, id: string) {
    const c = await this.find(id);
    if (c.tpl !== ARCHIVE && c.status !== 'DRAFT' && c.status !== 'CANCELED')
      throw new BadRequestException(
        '작성중이거나 폐기한 계약서만 지울 수 있어요.',
      );
    await this.prisma.contract.delete({ where: { id } });
    if (c.tpl === ARCHIVE && c.fileId) await this.dropFile(c.fileId);
    await this.audit.log({
      actor,
      action: 'contract.delete',
      target: 'Contract',
      targetId: id,
      diff: { title: c.title, status: c.status },
    });
  }

  // ───────── 종이 · PDF 계약서 보관 (서명 절차 없이 완료본으로 둔다)

  /** 보관 파일 올릴 자리: 비공개 저장소에 브라우저가 바로 올린다 */
  async archiveUpload(actor: AuthUser, d: ArchiveUploadDto) {
    const ext = ARCHIVE_EXT[d.mime] ?? 'bin';
    const key = `contract/${kstDate().slice(0, 7)}/${randomBytes(12).toString('hex')}.${ext}`;
    const uploadUrl = await this.storage.signUpload(
      key,
      this.storage.privateBucket,
      false,
    );
    const f = await this.prisma.fileObject.create({
      data: {
        key,
        name: d.name.trim().slice(0, 200) || `계약서.${ext}`,
        mime: d.mime,
        size: d.size,
        uploadedBy: actor.id,
      },
    });
    return { id: f.id, uploadUrl };
  }

  async archiveSave(actor: AuthUser, id: string | null, d: ArchiveDto) {
    const prev = id ? await this.find(id) : null;
    if (prev && prev.tpl !== ARCHIVE)
      throw new BadRequestException('보관 계약서가 아니에요.');
    const storeId = d.storeId || null;
    if (
      storeId &&
      !(await this.prisma.store.findUnique({ where: { id: storeId } }))
    )
      throw new BadRequestException('없는 매장이에요.');
    const start = toYmd(d.startsAt);
    const end = toYmd(d.endsAt);
    if (start && end && end < start)
      throw new BadRequestException('종료일이 시작일보다 빨라요.');
    let fileId = prev?.fileId ?? null;
    if (d.fileId !== undefined && d.fileId !== fileId) {
      if (d.fileId) {
        const f = await this.prisma.fileObject.findUnique({
          where: { id: d.fileId },
        });
        if (!f?.key.startsWith('contract/'))
          throw new BadRequestException('파일을 다시 올려 주세요.');
      }
      if (fileId) await this.dropFile(fileId);
      fileId = d.fileId || null;
    }
    const fields = {
      memo: d.memo?.trim() ?? '',
      amount: d.amount?.trim() ?? '',
      fileUrl: d.fileUrl?.trim() ?? '',
    };
    if (fields.fileUrl && !/^https?:\/\//.test(fields.fileUrl))
      throw new BadRequestException(
        '파일 링크는 https:// 로 시작하는 주소로 넣어 주세요.',
      );
    const data = {
      title: d.title.trim(),
      kind: d.category,
      storeId,
      fields,
      fileId,
      startsAt: start ? dbDate(start) : null,
      endsAt: end ? dbDate(end) : null,
    };
    const c = prev
      ? await this.prisma.contract.update({
          where: { id: prev.id },
          data: {
            ...data,
            events: this.addEvent(prev, `보관 내용 수정 (${actor.name})`),
          },
        })
      : await this.prisma.contract.create({
          data: {
            ...data,
            tpl: ARCHIVE,
            status: 'SIGNED',
            signedAt: start ? dbDate(start) : new Date(),
            createdBy: actor.id,
            events: [
              { at: new Date().toISOString(), ev: `보관 등록 (${actor.name})` },
            ],
          },
        });
    // 가맹 계약서를 보관하면 매장 계약 기간도 맞춘다 (매장에 더 늦은 만료일이 있으면 그대로)
    if (d.category === '가맹' && storeId && end) {
      const st = await this.prisma.store.findUnique({ where: { id: storeId } });
      const cur = st?.contractEnd ? ymdOf(st.contractEnd) : null;
      if (!cur || cur <= end)
        await this.prisma.store.update({
          where: { id: storeId },
          data: {
            contractEnd: dbDate(end),
            ...(start ? { contractStart: dbDate(start) } : {}),
          },
        });
    }
    await this.audit.log({
      actor,
      action: prev ? 'contract.archive-update' : 'contract.archive',
      target: 'Contract',
      targetId: c.id,
      diff: { title: c.title, storeId, file: !!fileId },
    });
    return this.detail(c.id);
  }

  async archiveFile(id: string) {
    const c = await this.find(id);
    if (!c.fileId) throw new NotFoundException('올린 파일이 없어요.');
    const f = await this.prisma.fileObject.findUnique({
      where: { id: c.fileId },
    });
    if (!f) throw new NotFoundException('파일을 찾을 수 없어요.');
    const got = await this.storage.signDownloads(
      [f.key],
      this.storage.privateBucket,
      600,
    );
    const url = got[f.key];
    if (!url) throw new BadRequestException('파일 주소를 만들지 못했어요.');
    return { url, name: f.name, mime: f.mime };
  }

  private async dropFile(fileId: string) {
    const f = await this.prisma.fileObject.findUnique({
      where: { id: fileId },
    });
    if (!f) return;
    await this.storage
      .remove([f.key], this.storage.privateBucket)
      .catch(() => false);
    await this.prisma.fileObject.delete({ where: { id: f.id } });
  }

  // ───────── 서명 페이지 (로그인 없이, 링크 토큰 + 휴대폰 뒤 4자리)

  /** 링크를 열면: 문서 제목과 본인 확인이 필요한지만 알려 준다 */
  async peek(token: string) {
    const { c, s } = await this.byToken(token);
    return {
      title: c.title,
      status: c.status,
      statusName: STATUS_KO[c.status],
      role: s.role,
      name: s.name,
      needsAuth: !!s.phone,
      signed: !!s.signedAt,
    };
  }

  /** 본인 확인 후 문서 내용 */
  async open(token: string, last4?: string) {
    const { c, s } = await this.byToken(token);
    await this.verify(s, last4);
    if (!s.viewedAt) {
      await this.prisma.contractSigner.update({
        where: { id: s.id },
        data: { viewedAt: new Date() },
      });
      await this.prisma.contract.update({
        where: { id: c.id },
        data: { events: this.addEvent(c, `열람 (${s.role} ${s.name})`) },
      });
    }
    return this.signView(c, s);
  }

  async sign(
    token: string,
    last4: string | undefined,
    signature: string,
    inputs: Record<string, unknown> | undefined,
    meta: { ip?: string; userAgent?: string },
  ) {
    const { c, s } = await this.byToken(token);
    await this.verify(s, last4);
    await this.applySignature(c, s, signature, inputs, {
      by: `${s.role} ${s.name}`,
      ...meta,
    });
    return this.signView(await this.find(c.id), s);
  }

  // ───────── 내부

  private async applySignature(
    c: Full,
    s: ContractSigner,
    signature: string,
    rawInputs: Record<string, unknown> | undefined,
    meta: { by: string; ip?: string; userAgent?: string },
  ) {
    if (c.status !== 'SENT')
      throw new BadRequestException(
        c.status === 'DRAFT'
          ? '아직 서명 요청 전이에요.'
          : c.status === 'SIGNED'
            ? '이미 모든 서명이 끝난 계약서예요.'
            : '서명할 수 없는 계약서예요.',
      );
    if (s.signedAt) throw new BadRequestException('이미 서명했어요.');
    if (!validSignature(signature))
      throw new BadRequestException('서명을 다시 해 주세요.');
    const need = docRoleFields(c.body, s.role);
    const inputs: Inputs = {};
    for (const k of need) {
      const raw = rawInputs?.[k];
      const v =
        typeof raw === 'string' || typeof raw === 'number'
          ? String(raw).trim()
          : '';
      if (!v) throw new BadRequestException(`"${k}" 칸을 채워 주세요.`);
      inputs[k] = v.slice(0, 200);
    }
    const now = new Date();
    await this.prisma.contractSigner.update({
      where: { id: s.id },
      data: {
        signature,
        inputs: need.length ? encryptField(JSON.stringify(inputs)) : null,
        signedAt: now,
        viewedAt: s.viewedAt ?? now,
        ip: meta.ip ?? null,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
      },
    });
    const after = await this.find(c.id);
    const done = after.signers.every((x) => x.signedAt);
    const data: Prisma.ContractUpdateInput = {
      events: this.addEvent(after, `서명 (${meta.by})`),
    };
    if (done) {
      // 완료본 지문: 본문 + 항목 + 서명자별 입력 · 서명 이미지
      const hash = sha256(
        JSON.stringify({
          body: after.body,
          fields: after.fields,
          signers: after.signers.map((x) => ({
            role: x.role,
            name: x.name,
            inputs: this.readInputs(x),
            signature: sha256(x.signature ?? ''),
            signedAt: x.signedAt,
          })),
        }),
      );
      Object.assign(data, {
        status: 'SIGNED',
        signedAt: now,
        hash,
        events: [
          ...((after.events ?? []) as object[]),
          { at: now.toISOString(), ev: `서명 (${meta.by})` },
          {
            at: now.toISOString(),
            ev: `완료 · 완료본 지문 ${hash.slice(0, 16)}`,
          },
        ],
      });
    }
    await this.prisma.contract.update({ where: { id: c.id }, data });
    // 가맹계약이 끝나면 매장 계약 기간을 맞춘다
    if (done && after.storeId && after.tpl === 'franchise' && after.endsAt)
      await this.prisma.store.update({
        where: { id: after.storeId },
        data: { contractStart: after.startsAt, contractEnd: after.endsAt },
      });
    await this.notifications.notifyHqAdmins({
      kind: done ? 'contract.signed' : 'contract.sign',
      title: done ? `계약 완료: ${c.title}` : `서명: ${c.title} (${meta.by})`,
      link: '/contract',
    });
  }

  private async byToken(token: string) {
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token))
      throw new NotFoundException('서명 링크를 찾을 수 없어요.');
    const s = await this.prisma.contractSigner.findUnique({
      where: { tokenHash: sha256(token) },
    });
    if (!s)
      throw new NotFoundException(
        '서명 링크를 찾을 수 없어요. 본사에 새 링크를 요청해 주세요.',
      );
    const c = await this.find(s.contractId);
    if (c.status === 'CANCELED')
      throw new ForbiddenException('폐기된 계약서예요.');
    return { c, s };
  }

  /** 휴대폰 뒤 4자리. 5번 틀리면 10분 잠김 */
  private async verify(s: ContractSigner, last4?: string) {
    if (!s.phone) return;
    const key = `sign:${s.id}`;
    await this.throttle.assertOpen(key);
    const phone = decryptField(s.phone) ?? '';
    if (!last4 || phone.slice(-4) !== last4) {
      await this.throttle.fail(key);
      // 401 이면 화면이 로그인으로 보내 버리므로 403 으로 답한다
      throw new ForbiddenException('휴대폰 번호 뒤 4자리가 맞지 않아요.');
    }
    await this.throttle.reset(key);
  }

  /** 서명 페이지용 문서: 다른 서명자의 입력값은 가리고, 서명 이미지는 보여 준다 */
  private signView(c: Full, me: ContractSigner) {
    const inputs: Record<string, Inputs> = {};
    const signatures: Record<string, string> = {};
    for (const s of c.signers) {
      if (s.signature) signatures[s.role] = s.signature;
      const v = this.readInputs(s);
      inputs[s.role] = s.id === me.id ? v : this.maskInputs(v);
    }
    return {
      title: c.title,
      status: c.status,
      statusName: STATUS_KO[c.status],
      body: c.body,
      fields: (c.fields ?? {}) as Inputs,
      inputs,
      signatures,
      me: {
        role: me.role,
        name: me.name,
        signed: !!c.signers.find((x) => x.id === me.id)?.signedAt,
        fields: docRoleFields(c.body, me.role),
        spots: docSignSpots(c.body, me.role),
      },
      signers: c.signers.map((s) => ({
        role: s.role,
        name: s.name,
        signedAt: s.signedAt,
      })),
      docHash: c.docHash,
      hash: c.hash,
      signedAt: c.signedAt,
    };
  }

  private readInputs(s: ContractSigner): Inputs {
    if (!s.inputs) return {};
    try {
      return JSON.parse(decryptField(s.inputs) ?? '{}') as Inputs;
    } catch {
      return {};
    }
  }

  /** 주민번호 앞자리 · 연락처 같은 값은 앞 몇 글자만 */
  private maskInputs(v: Inputs): Inputs {
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [
        k,
        /주민|연락|전화|휴대/.test(k)
          ? `${x.slice(0, 2)}${'*'.repeat(Math.max(0, x.length - 2))}`
          : x,
      ]),
    );
  }

  private signerData(s: SignerDto, i: number) {
    const phone = s.phone?.trim() ? normalizePhone(s.phone) : null;
    return {
      role: s.role.trim(),
      sortOrder: i,
      name: s.name.trim(),
      phone: phone ? encryptField(phone) : null,
      email: s.email?.trim() || null,
    };
  }

  private cleanFields(raw?: Record<string, unknown>): Inputs {
    const out: Inputs = {};
    for (const [k, v] of Object.entries(raw ?? {}))
      if (typeof v === 'string' || typeof v === 'number')
        out[k.slice(0, 60)] = String(v).slice(0, 2000);
    return out;
  }

  /** 정보공개서 제공일부터 계약체결일까지 14일이 안 되면 경고(기존 disclosureWarn) */
  private warnings(c: Contract) {
    const w: string[] = [];
    const f = (c.fields ?? {}) as Inputs;
    const a = toYmd(f['정보공개서 제공일']);
    const b = toYmd(f['계약체결일']);
    if (c.tpl === 'franchise' && a && b) {
      const d = daysBetween(a, b);
      if (d < 14)
        w.push(
          `정보공개서 제공일(${a})부터 계약체결일(${b})까지 ${d}일이에요. 가맹사업법상 14일(변호사 · 가맹거래사 자문 시 7일)이 지나야 계약 체결 · 가맹금 수령이 가능해요.`,
        );
    }
    return w;
  }

  private addEvent(c: Contract, ev: string) {
    return [
      ...((c.events ?? []) as object[]),
      { at: new Date().toISOString(), ev },
    ] as Prisma.InputJsonValue;
  }

  private link(token: string) {
    return `${(process.env.PORTAL_URL ?? '').replace(/\/$/, '')}/sign/${token}`;
  }

  private async find(id: string): Promise<Full> {
    const c = await this.prisma.contract.findUnique({
      where: { id },
      include: { signers: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!c) throw new NotFoundException('계약서를 찾을 수 없어요.');
    return c;
  }

  private async storeNames(ids: (string | null)[]) {
    const u = [...new Set(ids.filter((x): x is string => !!x))];
    const rows = u.length
      ? await this.prisma.store.findMany({
          where: { id: { in: u } },
          select: { id: true, name: true },
        })
      : [];
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  private signerBrief(s: ContractSigner) {
    return {
      id: s.id,
      role: s.role,
      name: s.name,
      status: s.signedAt
        ? '서명'
        : s.viewedAt
          ? '열람'
          : s.sentAt
            ? '대기'
            : '작성중',
      sentAt: s.sentAt,
      viewedAt: s.viewedAt,
      signedAt: s.signedAt,
    };
  }

  private brief(c: Full, names: Map<string, string>) {
    const end = c.endsAt ? ymdOf(c.endsAt) : null;
    return {
      id: c.id,
      tpl: c.tpl,
      kind: c.kind,
      title: c.title,
      status: c.status,
      statusName: STATUS_KO[c.status],
      storeId: c.storeId,
      storeName: c.storeId ? (names.get(c.storeId) ?? null) : null,
      leadId: c.leadId,
      startsAt: c.startsAt ? ymdOf(c.startsAt) : null,
      endsAt: end,
      daysLeft: end ? daysBetween(kstDate(), end) : null,
      signedAt: c.signedAt,
      updatedAt: c.updatedAt,
      signed: c.signers.filter((s) => s.signedAt).length,
      signerCount: c.signers.length,
      signerStatus: c.signers.map((s) => this.signerBrief(s)),
      ...(c.tpl === ARCHIVE
        ? {
            archive: {
              ...((c.fields ?? {}) as Inputs),
              hasFile: !!c.fileId,
            },
          }
        : {}),
    };
  }
}
