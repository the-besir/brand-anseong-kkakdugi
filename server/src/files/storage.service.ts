import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

/**
 * 사진 · 영상 저장소: Supabase Storage (공개 버킷).
 * 인스타 · 스레드 API 는 공개 주소의 사진 · 영상만 받기 때문에 공개 버킷을 쓴다.
 * 브라우저가 서버를 거치지 않고 서명된 주소로 바로 올린다(큰 영상도 서버 메모리를 쓰지 않음).
 * - SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: 둘 다 있어야 켜진다
 * - MEDIA_BUCKET: 버킷 이름 (기본 media). 없으면 처음 쓸 때 공개 버킷으로 만든다
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private bucketReady = false;

  private get base() {
    return (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
  }
  private get key() {
    return process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  }
  get bucket() {
    return process.env.MEDIA_BUCKET || 'media';
  }
  get enabled() {
    return !!(this.base && this.key);
  }

  private async call(path: string, body: unknown) {
    const r = await fetch(`${this.base}/storage/v1${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.key}`,
        apikey: this.key,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: r.ok, status: r.status, j };
  }

  private async ensureBucket() {
    if (this.bucketReady) return;
    const r = await this.call('/bucket', {
      id: this.bucket,
      name: this.bucket,
      public: true,
    });
    // 이미 있으면 409 · 400(Duplicate)
    if (!r.ok && !/exist|duplicate/i.test(JSON.stringify(r.j)))
      this.logger.warn(`버킷 만들기 실패 ${r.status}: ${JSON.stringify(r.j)}`);
    this.bucketReady = true;
  }

  /** 브라우저가 바로 올릴 수 있는 서명된 주소 (2시간 유효) */
  async signUpload(key: string) {
    if (!this.enabled)
      throw new ServiceUnavailableException(
        '사진 · 영상 저장소가 설정되지 않았어요. 서버 환경 변수 SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 를 넣어 주세요.',
      );
    await this.ensureBucket();
    const r = await this.call(
      `/object/upload/sign/${this.bucket}/${encodePath(key)}`,
      {},
    );
    const url = typeof r.j.url === 'string' ? r.j.url : null;
    if (!r.ok || !url)
      throw new ServiceUnavailableException(
        `저장소에 올릴 주소를 만들지 못했어요 (${r.status})`,
      );
    return `${this.base}/storage/v1${url}`;
  }

  publicUrl(key: string) {
    return `${this.base}/storage/v1/object/public/${this.bucket}/${encodePath(key)}`;
  }

  async remove(keys: string[]) {
    if (!this.enabled || !keys.length) return;
    const r = await fetch(`${this.base}/storage/v1/object/${this.bucket}`, {
      method: 'DELETE',
      headers: {
        authorization: `Bearer ${this.key}`,
        apikey: this.key,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ prefixes: keys }),
    });
    if (!r.ok) this.logger.warn(`파일 지우기 실패 ${r.status}`);
  }
}

const encodePath = (k: string) =>
  k.split('/').map(encodeURIComponent).join('/');
