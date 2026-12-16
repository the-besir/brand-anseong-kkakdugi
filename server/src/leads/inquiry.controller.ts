import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Logger,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { Public } from '../auth/auth.decorators';
import { encryptField, normalizePhone, phoneHash } from '../common/crypto';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { InquiryDto } from './inquiry.dto';
import { InquiryLimiter, inquiryToLead, validPhone } from './inquiry';

/**
 * 홈페이지 창업 문의 (로그인 없음).
 * 홈페이지(landing) → vercel.json rewrite /api/inquiry → 본사 콘솔 /api 중계 → 여기.
 */
@Controller('api/v1/public/inquiry')
export class InquiryController {
  private readonly log = new Logger('Inquiry');
  private readonly limiter = new InquiryLimiter();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  @Post()
  @Public()
  @HttpCode(200)
  async create(@Req() req: Request, @Body() d: InquiryDto) {
    // 봇이 채우는 숨은 칸. 채워져 있으면 받은 척만 한다
    if (d.website?.trim()) return { ok: true };
    if (!d.agree)
      throw new HttpException(
        '개인정보 수집 및 이용에 동의해 주세요.',
        HttpStatus.BAD_REQUEST,
      );
    if (!d.name?.trim() || !validPhone(d.phone ?? ''))
      throw new HttpException(
        '성함과 연락처를 확인해 주세요.',
        HttpStatus.BAD_REQUEST,
      );
    if (!this.limiter.allowIp(req.ip ?? 'unknown'))
      throw new HttpException(
        '잠시 후 다시 시도해 주세요. 급하시면 1566-5875 로 전화 주세요.',
        HttpStatus.TOO_MANY_REQUESTS,
      );

    const v = inquiryToLead(d);
    if (this.limiter.seenPhone(phoneHash(v.phone))) return { ok: true };

    const lead = await this.prisma.lead.create({
      data: {
        name: v.name,
        phone: encryptField(normalizePhone(v.phone)),
        region: v.region,
        budget: v.budget,
        source: v.source,
        memo: v.memo,
        stage: 'INQUIRY',
      },
    });
    await this.prisma.leadActivity.create({
      data: {
        leadId: lead.id,
        kind: 'note',
        body: v.message
          ? `${v.source} 상담 신청: ${v.message}`
          : `${v.source} 상담 신청`,
      },
    });
    await this.audit.log({
      action: 'lead.inquiry',
      target: 'Lead',
      targetId: lead.id,
      diff: { source: v.source },
    });
    await this.notifications
      .notifyHqAdmins({
        kind: 'lead.inquiry',
        title: `새 창업 문의: ${v.name}`,
        body: [v.region, v.budget, v.source].filter(Boolean).join(' · '),
        link: '/open',
      })
      .catch((e: unknown) => this.log.warn(`알림 실패: ${String(e)}`));
    return { ok: true };
  }
}
