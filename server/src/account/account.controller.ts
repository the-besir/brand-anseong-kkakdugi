import { Body, Controller, Get, Post } from '@nestjs/common';
import { IsOptional, IsString, Length } from 'class-validator';
import { AnyUser, CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { AccountService } from './account.service';

class DeleteRequestDto {
  @IsOptional() @IsString() @Length(0, 500) reason?: string;
}

/** 내 계정 (본사 · 점주 공용) */
@Controller('api/v1/account')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @AnyUser()
  @Get('delete-request')
  async pending(@CurrentUser() user: AuthUser) {
    return { pending: await this.account.pending(user) };
  }

  @AnyUser()
  @Post('delete-request')
  request(@CurrentUser() user: AuthUser, @Body() b: DeleteRequestDto) {
    return this.account.request(user, b.reason);
  }
}
