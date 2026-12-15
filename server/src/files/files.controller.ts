import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { UploadDto } from './files.dto';
import { FilesService } from './files.service';

/** 본사: 사진 · 영상 올리기 (게시물 등) */
@Controller('api/v1/files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Get('status')
  @Menu('mkt', 'READ')
  status() {
    return this.files.status();
  }

  @Post('upload')
  @Menu('mkt', 'WRITE')
  upload(@CurrentUser() actor: AuthUser, @Body() d: UploadDto) {
    return this.files.upload(actor, d);
  }
}
