import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { AdminOnly, CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import {
  CreateHqUserDto,
  CreateOwnerDto,
  PermissionsDto,
  PinRequestStatusDto,
  ResetPasswordDto,
  StoresDto,
  UpdateUserDto,
} from './users.dto';
import { UsersService } from './users.service';

/** 계정·권한 관리. 권한을 바꾸는 일이라 메뉴 권한과 상관없이 대표·운영자만 쓴다 */
@Controller('api/v1')
@AdminOnly()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('users')
  list(@Query('kind') kind?: 'HQ' | 'OWNER' | 'OPERATOR') {
    return this.users.list(kind);
  }

  @Post('users/hq')
  createHq(@CurrentUser() actor: AuthUser, @Body() d: CreateHqUserDto) {
    return this.users.createHq(actor, d);
  }

  @Post('users/owner')
  createOwner(@CurrentUser() actor: AuthUser, @Body() d: CreateOwnerDto) {
    return this.users.createOwner(actor, d);
  }

  @Patch('users/:id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: UpdateUserDto,
  ) {
    return this.users.update(actor, id, d);
  }

  @Put('users/:id/permissions')
  permissions(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: PermissionsDto,
  ) {
    return this.users.setPermissions(actor, id, d.permissions);
  }

  @Put('users/:id/stores')
  stores(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: StoresDto,
  ) {
    return this.users.setStores(actor, id, d.storeIds);
  }

  @Post('users/:id/password')
  @HttpCode(204)
  resetPassword(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: ResetPasswordDto,
  ) {
    return this.users.resetPassword(actor, id, d.password);
  }

  @Post('users/:id/pin')
  @HttpCode(200)
  issuePin(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.users.issuePin(actor, id);
  }

  @Get('pin-requests')
  pinRequests() {
    return this.users.pinRequests();
  }

  /** 요청한 점주 계정을 만들거나 찾아 PIN 을 발급하고 처리 완료로 바꾼다 */
  @Post('pin-requests/:id/issue')
  @HttpCode(200)
  issueFromRequest(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.users.issueFromRequest(actor, id);
  }

  @Patch('pin-requests/:id')
  @HttpCode(204)
  pinRequestStatus(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: PinRequestStatusDto,
  ) {
    return this.users.setPinRequestStatus(actor, id, d.status);
  }
}
