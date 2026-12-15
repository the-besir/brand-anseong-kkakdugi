import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { AuthUser } from '../auth/auth.types';
import { kstDate } from '../common/kst';
import { PrismaService } from '../prisma/prisma.service';
import type { UploadDto } from './files.dto';
import { StorageService } from './storage.service';

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
};

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  status() {
    return { enabled: this.storage.enabled };
  }

  /** 올릴 자리 만들기: 파일 기록 + 서명된 업로드 주소 + 올린 뒤 쓸 공개 주소 */
  async upload(actor: AuthUser, d: UploadDto) {
    const key = `${kstDate().slice(0, 7)}/${randomBytes(12).toString('hex')}.${EXT[d.mime] ?? 'bin'}`;
    const uploadUrl = await this.storage.signUpload(key);
    const f = await this.prisma.fileObject.create({
      data: {
        key,
        name: d.name.slice(0, 200),
        mime: d.mime,
        size: d.size,
        width: d.width ?? null,
        height: d.height ?? null,
        uploadedBy: actor.id,
      },
    });
    return { id: f.id, uploadUrl, url: this.storage.publicUrl(key) };
  }

  url(key: string) {
    return this.storage.publicUrl(key);
  }
}
