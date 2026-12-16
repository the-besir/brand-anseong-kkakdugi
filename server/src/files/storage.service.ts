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
  private readonly ready = new Set<string>();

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

  /** 업무 지시 첨부처럼 공개하면 안 되는 파일을 두는 비공개 버킷 (OFFICE_BUCKET, 기본 office) */
  get privateBucket() {
    return process.env.OFFICE_BUCKET || 'office';
  }

  private async ensureBucket(bucket = this.bucket, isPublic = true) {
    if (this.ready.has(bucket)) return;
    const r = await this.call('/bucket', {
      id: bucket,
      name: bucket,
      public: isPublic,
    });
    // 이미 있으면 409 · 400(Duplicate)
    if (!r.ok && !/exist|duplicate/i.test(JSON.stringify(r.j)))
      this.logger.warn(`버킷 만들기 실패 ${r.status}: ${JSON.stringify(r.j)}`);
    this.ready.add(bucket);
  }

  /** 브라우저가 바로 올릴 수 있는 서명된 주소 (2시간 유효) */
  async signUpload(key: string, bucket = this.bucket, isPublic = true) {
    if (!this.enabled)
      throw new ServiceUnavailableException(
        '사진 · 영상 저장소가 설정되지 않았어요. 서버 환경 변수 SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 를 넣어 주세요.',
      );
    await this.ensureBucket(bucket, isPublic);
    const r = await this.call(
      `/object/upload/sign/${bucket}/${encodePath(key)}`,
      {},
    );
    const url = typeof r.j.url === 'string' ? r.j.url : null;
    if (!r.ok || !url)
      throw new ServiceUnavailableException(
        `저장소에 올릴 주소를 만들지 못했어요 (${r.status})`,
      );
    return `${this.base}/storage/v1${url}`;
  }

  /** 비공개 파일을 잠깐 열 수 있는 서명된 주소들 (key → 주소). 실패한 것은 빠진다 */
  async signDownloads(
    keys: string[],
    bucket = this.privateBucket,
    expiresIn = 7 * 86_400,
  ): Promise<Record<string, string>> {
    if (!this.enabled || !keys.length) return {};
    const r = await this.call(`/object/sign/${bucket}`, {
      expiresIn,
      paths: keys,
    });
    const out: Record<string, string> = {};
    if (!r.ok || !Array.isArray(r.j)) {
      this.logger.warn(`파일 주소 서명 실패 ${r.status}`);
      return out;
    }
    for (const x of r.j as { path?: string; signedURL?: string }[])
      if (x.path && x.signedURL)
        out[x.path] = `${this.base}/storage/v1${x.signedURL}`;
    return out;
  }

  /** 비공개 파일 내려받기 (서버가 읽을 때: 깍두기 상담 첨부를 Claude 에게 보여 줄 때) */
  async download(key: string, bucket = this.privateBucket): Promise<Buffer> {
    if (!this.enabled)
      throw new ServiceUnavailableException('파일 저장소가 설정되지 않았어요.');
    const r = await fetch(
      `${this.base}/storage/v1/object/${bucket}/${encodePath(key)}`,
      { headers: { authorization: `Bearer ${this.key}`, apikey: this.key } },
    );
    if (!r.ok)
      throw new ServiceUnavailableException(
        `첨부파일을 읽지 못했어요 (${r.status})`,
      );
    return Buffer.from(await r.arrayBuffer());
  }

  publicUrl(key: string) {
    return `${this.base}/storage/v1/object/public/${this.bucket}/${encodePath(key)}`;
  }

  /** 파일 지우기. 돌려주는 값: 저장소가 받아들였는지 */
  async remove(keys: string[], bucket = this.bucket) {
    if (!this.enabled || !keys.length) return false;
    const r = await fetch(`${this.base}/storage/v1/object/${bucket}`, {
      method: 'DELETE',
      headers: {
        authorization: `Bearer ${this.key}`,
        apikey: this.key,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ prefixes: keys }),
    });
    if (!r.ok) this.logger.warn(`파일 지우기 실패 ${r.status}`);
    return r.ok;
  }
}

const encodePath = (k: string) =>
  k.split('/').map(encodeURIComponent).join('/');
