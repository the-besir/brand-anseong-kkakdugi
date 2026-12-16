import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { CalendarEvent } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { addDay, fromRange, kstDateTime, toRange } from './cal-time';
import type { CalEventDto } from './calendar.dto';
import {
  GoogleCalendar,
  type GEvent,
  type GEventInput,
} from './google-calendar';

const view = (e: CalendarEvent) => ({
  id: e.id,
  title: e.title,
  allDay: e.allDay,
  ...fromRange(e.allDay, e.startAt, e.endAt),
  location: e.location,
  description: e.description,
  color: e.color,
  google: !!e.googleId,
  syncError: e.syncError,
});

/** DB 일정 → 구글 일정 */
const toGoogle = (e: CalendarEvent): GEventInput => {
  const r = fromRange(e.allDay, e.startAt, e.endAt);
  return {
    summary: e.title,
    location: e.location ?? '',
    description: e.description ?? '',
    ...(e.color ? { colorId: e.color } : {}),
    ...(e.allDay
      ? { start: { date: r.start }, end: { date: addDay(r.end, 1) } }
      : {
          start: { dateTime: `${r.start}:00+09:00`, timeZone: 'Asia/Seoul' },
          end: { dateTime: `${r.end}:00+09:00`, timeZone: 'Asia/Seoul' },
        }),
  };
};

/** 구글 일정 → DB 필드 */
const fromGoogle = (g: GEvent) => {
  const allDay = !!g.start.date;
  const s = g.start.date ?? g.start.dateTime ?? '';
  const e = g.end.date ?? g.end.dateTime ?? s;
  return {
    title: g.summary?.trim() || '(제목 없음)',
    allDay,
    startAt: allDay ? new Date(`${s}T00:00:00+09:00`) : new Date(s),
    endAt: allDay ? new Date(`${e}T00:00:00+09:00`) : new Date(e),
    location: g.location || null,
    description: g.description || null,
    color: g.colorId ?? null,
  };
};

/** 본사 캘린더 (기존 본사앱 cal). 구글 연동이 켜져 있으면 구글을 기준으로 맞춘다 */
@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly google: GoogleCalendar,
  ) {}

  /** 구글 연결 상태: 연결 방식 · 계정, 쓰는 캘린더, (oauth) 볼 수 있는 캘린더 목록 */
  async status() {
    const base = {
      canConnect: this.google.canConnect,
      redirectUri: this.google.redirectUri,
    };
    if (!(await this.google.enabled()))
      return {
        ...base,
        google: false,
        mode: null,
        account: null,
        calendarId: null,
        calendars: [],
        error: null,
      };
    const who = await this.google.who();
    try {
      await this.google.check();
      const [calendarId, calendars] = await Promise.all([
        this.google.calendarId(),
        this.google.calendars(),
      ]);
      return {
        ...base,
        google: true,
        ...who,
        calendarId,
        calendars,
        error: null,
      };
    } catch (e) {
      return {
        ...base,
        google: true,
        ...who,
        calendarId: null,
        calendars: [],
        error: (e as Error).message,
      };
    }
  }

  /** 구글 로그인 화면 주소 */
  authUrl(actor: AuthUser) {
    try {
      return { url: this.google.authUrl(actor.id) };
    } catch (e) {
      throw new ServiceUnavailableException((e as Error).message);
    }
  }

  /** 구글에서 돌아온 code 로 연결 */
  async connect(actor: AuthUser, code: string, state: string) {
    let account: string | null;
    try {
      account = await this.google.connect(code, state, actor.id);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    await this.audit.log({
      actor,
      action: 'calendar.google.connect',
      target: 'Setting',
      targetId: 'google.oauth',
      diff: { account },
    });
    return this.status();
  }

  async disconnect(actor: AuthUser) {
    const account = await this.google.disconnect();
    await this.audit.log({
      actor,
      action: 'calendar.google.disconnect',
      target: 'Setting',
      targetId: 'google.oauth',
      diff: { account },
    });
    return this.status();
  }

  /** 쓸 캘린더 고르기 (null 이면 자동으로 다시 고른다) */
  async choose(actor: AuthUser, id: string | null) {
    if (id) {
      const c = (await this.google.calendars()).find((x) => x.id === id);
      if (!c)
        throw new NotFoundException('연결한 구글 계정의 캘린더 목록에 없어요.');
      if (!c.writable)
        throw new BadRequestException(
          '읽기 권한뿐인 캘린더예요. "일정 변경" 권한으로 공유해 달라고 해 주세요.',
        );
    }
    await this.google.save(id, actor.id);
    await this.audit.log({
      actor,
      action: 'calendar.google.choose',
      target: 'Setting',
      targetId: 'google.calendar',
      diff: { id },
    });
    return this.status();
  }

  /** 기간(from ~ to, 한국 날짜, 둘 다 포함) 일정 */
  async list(from: string, to: string) {
    const start = new Date(`${from}T00:00:00+09:00`);
    const end = new Date(`${addDay(to, 1)}T00:00:00+09:00`);
    let warning: string | null = null;
    const google = await this.google.enabled();
    if (google) {
      try {
        await this.pull(start, end);
      } catch (e) {
        warning = (e as Error).message;
        this.logger.warn(`구글 일정 가져오기 실패: ${warning}`);
      }
    }
    // 기간과 겹치는 일정 + 끝과 시작이 같은 0분짜리 일정
    const rows = await this.prisma.calendarEvent.findMany({
      where: {
        OR: [
          { startAt: { lt: end }, endAt: { gt: start } },
          { startAt: { gte: start, lt: end } },
        ],
      },
      orderBy: [{ startAt: 'asc' }],
    });
    return {
      google,
      warning,
      events: rows.map(view),
    };
  }

  /** 구글 → DB: 기간 안 구글 일정을 DB 에 맞추고, 구글에서 지운 일정은 DB 에서도 지운다 */
  private async pull(start: Date, end: Date) {
    const gs = await this.google.list(start, end);
    const seen = new Set<string>();
    for (const g of gs) {
      seen.add(g.id);
      const data = fromGoogle(g);
      await this.prisma.calendarEvent.upsert({
        where: { googleId: g.id },
        create: { ...data, googleId: g.id },
        update: { ...data, syncError: null },
      });
    }
    const gone = await this.prisma.calendarEvent.findMany({
      where: {
        googleId: { not: null },
        startAt: { gte: start, lt: end },
      },
      select: { id: true, googleId: true },
    });
    const del = gone.filter((r) => !seen.has(r.googleId!)).map((r) => r.id);
    if (del.length)
      await this.prisma.calendarEvent.deleteMany({
        where: { id: { in: del } },
      });
  }

  async create(actor: AuthUser, d: CalEventDto) {
    const allDay = d.allDay ?? false;
    const start = d.start ?? kstDateTime(new Date()).slice(0, allDay ? 10 : 16);
    const e = await this.prisma.calendarEvent.create({
      data: {
        title: d.title?.trim() || '(제목 없음)',
        allDay,
        ...toRange(allDay, start, d.end),
        location: d.location?.trim() || null,
        description: d.description?.trim() || null,
        color: d.color || null,
        createdBy: actor.id,
      },
    });
    await this.audit.log({
      actor,
      action: 'calendar.create',
      target: 'CalendarEvent',
      targetId: e.id,
    });
    return view(await this.push(e));
  }

  async update(actor: AuthUser, id: string, d: CalEventDto) {
    const before = await this.prisma.calendarEvent.findUnique({
      where: { id },
    });
    if (!before) throw new NotFoundException('일정을 찾을 수 없어요.');
    const allDay = d.allDay ?? before.allDay;
    const cur = fromRange(before.allDay, before.startAt, before.endAt);
    const range =
      d.start !== undefined || d.end !== undefined || d.allDay !== undefined
        ? toRange(
            allDay,
            d.start ?? cur.start.slice(0, allDay ? 10 : 16),
            d.end ?? d.start ?? cur.end,
          )
        : {};
    const e = await this.prisma.calendarEvent.update({
      where: { id },
      data: {
        title:
          d.title === undefined ? undefined : d.title.trim() || '(제목 없음)',
        allDay,
        ...range,
        location:
          d.location === undefined ? undefined : d.location.trim() || null,
        description:
          d.description === undefined
            ? undefined
            : d.description.trim() || null,
        color: d.color === undefined ? undefined : d.color || null,
      },
    });
    await this.audit.log({
      actor,
      action: 'calendar.update',
      target: 'CalendarEvent',
      targetId: id,
    });
    return view(await this.push(e));
  }

  async remove(actor: AuthUser, id: string) {
    const e = await this.prisma.calendarEvent.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('일정을 찾을 수 없어요.');
    if (e.googleId && (await this.google.enabled()))
      await this.google.remove(e.googleId);
    await this.prisma.calendarEvent.delete({ where: { id } });
    await this.audit.log({
      actor,
      action: 'calendar.delete',
      target: 'CalendarEvent',
      targetId: id,
      diff: { title: e.title },
    });
  }

  /** DB → 구글. 실패하면 DB 일정은 남기고 이유를 적어 둔다 */
  private async push(e: CalendarEvent) {
    if (!(await this.google.enabled())) return e;
    try {
      const g = e.googleId
        ? await this.google.patch(e.googleId, toGoogle(e))
        : await this.google.insert(toGoogle(e));
      return this.prisma.calendarEvent.update({
        where: { id: e.id },
        data: { googleId: g.id, syncError: null },
      });
    } catch (err) {
      const msg = (err as Error).message.slice(0, 300);
      this.logger.warn(`구글 일정 반영 실패(${e.id}): ${msg}`);
      return this.prisma.calendarEvent.update({
        where: { id: e.id },
        data: { syncError: msg },
      });
    }
  }
}
