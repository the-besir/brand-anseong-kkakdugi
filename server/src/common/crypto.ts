import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';

function scryptAsync(password: string, salt: Buffer, keylen: number) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, keylen, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

/** 비밀번호 해시. 형식: scrypt$<salt base64>$<hash base64> */
export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(secret, salt, 32);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifySecret(
  secret: string,
  stored: string | null | undefined,
): Promise<boolean> {
  if (!stored) return false;
  const [algo, saltB64, hashB64] = stored.split('$');
  if (algo !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(
    secret,
    Buffer.from(saltB64, 'base64'),
    expected.length,
  );
  return timingSafeEqual(actual, expected);
}

export const randomToken = () => randomBytes(32).toString('base64url');

export const sha256 = (v: string) =>
  createHash('sha256').update(v).digest('hex');

/** 헷갈리는 글자(0 o 1 l i)를 뺀 임시 비밀번호 10자. 본사가 점주에게 불러 주기 쉽게 소문자·숫자만 */
const TEMP_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const randomPassword = () =>
  Array.from(
    { length: 10 },
    () => TEMP_CHARS[randomInt(TEMP_CHARS.length)],
  ).join('');

/** 010-1234-5678, +82 10 … 같은 입력을 01012345678 로 맞춘다 */
export function normalizePhone(raw: string): string {
  const d = raw.replace(/[^0-9]/g, '');
  return d.startsWith('82') ? '0' + d.slice(2) : d;
}

const ENC_PREFIX = 'enc:v1:';

function dataKey(): Buffer {
  const k = Buffer.from(process.env.DATA_ENCRYPTION_KEY ?? '', 'base64');
  if (k.length !== 32) {
    throw new Error('DATA_ENCRYPTION_KEY 는 32바이트 base64 여야 한다.');
  }
  return k;
}

/** 개인정보(전화번호 등) 암호화. AES-256-GCM, 형식: enc:v1:<iv>.<tag>.<본문> */
export function encryptField(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', dataKey(), iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `${ENC_PREFIX}${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${body.toString('base64')}`;
}

export function decryptField(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith(ENC_PREFIX)) return value;
  const [iv, tag, body] = value.slice(ENC_PREFIX.length).split('.');
  const d = createDecipheriv(
    'aes-256-gcm',
    dataKey(),
    Buffer.from(iv, 'base64'),
  );
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([
    d.update(Buffer.from(body, 'base64')),
    d.final(),
  ]).toString('utf8');
}

/**
 * 화면용 복호화: 키가 바뀌었거나 값이 깨져 풀 수 없으면 목록 전체가 멈추지 않게 표시용 문구를 돌려준다.
 * (서버 로그에는 남겨 키 불일치를 알아차리게 한다)
 */
export function decryptForView(
  value: string | null | undefined,
): string | null {
  try {
    return decryptField(value);
  } catch (e) {
    console.warn(`[crypto] 복호화 실패: ${(e as Error).message}`);
    return '(확인 불가: 암호화 키 확인 필요)';
  }
}

/** 전화번호 검색값. 암호문은 매번 달라서 번호로 찾을 때는 이 값을 쓴다 */
export function phoneHash(phone: string): string {
  const secret = process.env.PHONE_HASH_SECRET;
  if (!secret) throw new Error('PHONE_HASH_SECRET 이 없다.');
  return createHmac('sha256', secret)
    .update(normalizePhone(phone))
    .digest('hex');
}

/** 화면 표시용: 010-****-5678 */
export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const d = normalizePhone(phone);
  return d.length >= 10 ? `${d.slice(0, 3)}-****-${d.slice(-4)}` : '****';
}
