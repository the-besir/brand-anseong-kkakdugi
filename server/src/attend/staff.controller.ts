import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Public } from '../auth/auth.decorators';
import {
  MonthQueryDto,
  PunchDto,
  StaffLoginDto,
  StaffPasswordDto,
  StaffRefreshDto,
  StaffRequestDto,
} from './attend.dto';
import { kstDay } from './pay';
import { CurrentStaff, StaffGuard, type StaffUser } from './staff-auth';
import { StaffService } from './staff.service';

/**
 * 직원(알바) 앱 API. 본사 가드는 건너뛰고(@Public) 직원 토큰은 StaffGuard 가 본다.
 * 직원 웹(portal /work)은 /api/staff/* 중계(쿠키 kk_staff)로 부른다
 */
@Public()
@Controller('api/v1/staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Post('auth/login')
  @HttpCode(200)
  login(@Body() d: StaffLoginDto) {
    return this.staff.login(d.phone, d.password);
  }

  @Post('auth/refresh')
  @HttpCode(200)
  refresh(@Body() d: StaffRefreshDto) {
    return this.staff.refresh(d.refreshToken);
  }

  /** 토큰을 서버에 두지 않아 할 일이 없다 (중계가 쿠키를 지운다) */
  @Post('auth/logout')
  @HttpCode(204)
  logout() {}

  @UseGuards(StaffGuard)
  @Post('password')
  @HttpCode(204)
  password(@CurrentStaff() me: StaffUser, @Body() d: StaffPasswordDto) {
    return this.staff.changePassword(me, d.current, d.next);
  }

  @UseGuards(StaffGuard)
  @Get('me')
  me(@CurrentStaff() me: StaffUser) {
    return this.staff.me(me);
  }

  @UseGuards(StaffGuard)
  @Post('punch/in')
  @HttpCode(200)
  punchIn(@CurrentStaff() me: StaffUser, @Body() d: PunchDto) {
    return this.staff.punchIn(me, d);
  }

  @UseGuards(StaffGuard)
  @Post('punch/out')
  @HttpCode(200)
  punchOut(@CurrentStaff() me: StaffUser, @Body() d: PunchDto) {
    return this.staff.punchOut(me, d);
  }

  @UseGuards(StaffGuard)
  @Get('history')
  history(@CurrentStaff() me: StaffUser, @Query() q: MonthQueryDto) {
    return this.staff.history(me, q.month ?? kstDay(new Date()).slice(0, 7));
  }

  @UseGuards(StaffGuard)
  @Get('requests')
  requests(@CurrentStaff() me: StaffUser) {
    return this.staff.myRequests(me);
  }

  @UseGuards(StaffGuard)
  @Post('requests')
  @HttpCode(204)
  request(@CurrentStaff() me: StaffUser, @Body() d: StaffRequestDto) {
    return this.staff.request(me, d.day, d.text, d.storeId);
  }
}
