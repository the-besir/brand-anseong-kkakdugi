import { Body, Controller, HttpCode, Post, Put } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { AnyUser, CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { NotificationsService } from './notifications.service';
import { PushService } from './push.service';

class DeviceDto {
  @IsIn(['ios', 'android']) platform!: 'ios' | 'android';
  @IsString() @Length(20, 400) token!: string;
  @IsIn(['hq', 'owner']) app!: 'hq' | 'owner';
  @IsOptional() @IsBoolean() sandbox?: boolean;
}

class RemoveDto {
  @IsString() @Length(20, 400) token!: string;
}

/** 앱 기기 등록 · 해제 · 시험 발송. 앱(웹뷰)이 로그인한 뒤 기기 토큰을 넘긴다 */
@Controller('api/v1/push')
@AnyUser()
export class PushController {
  constructor(
    private readonly push: PushService,
    private readonly notifications: NotificationsService,
  ) {}

  @Put('devices')
  register(@CurrentUser() user: AuthUser, @Body() d: DeviceDto) {
    return this.push.register(user.id, d);
  }

  @Post('devices/remove')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Body() d: RemoveDto) {
    return this.push.remove(user.id, d.token);
  }

  /** 내 기기로 시험 알림 (알림함에도 남는다) */
  @Post('test')
  async test(@CurrentUser() user: AuthUser) {
    await this.notifications.notifyUsers([user.id], {
      kind: 'push.test',
      title: '알림 시험',
      body: '이 알림이 보이면 앱 푸시가 잘 오고 있어요.',
    });
    return { ...this.push.status, devices: await this.push.count(user.id) };
  }
}
