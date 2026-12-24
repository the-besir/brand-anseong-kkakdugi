#!/usr/bin/env node
/**
 * 서명된 .aab 를 Google Play 트랙(기본 internal)에 올린다. 외부 패키지 없이 Node 22 만 쓴다.
 *
 * 사용:  node aos/scripts/play-upload.mjs <hq|owner|staff|all> [track]     (all = hq · owner. 직원 앱은 버전을 따로 세서 따로 올린다)
 *        track: internal(기본) · alpha · beta · production
 *
 * 전제
 *  - aos/play-service-account.json: Google Cloud 서비스 계정 키 (레포에 넣지 않는다)
 *    Play Console → 사용자 및 권한 에 이 서비스 계정 이메일을 초대하고 두 앱의 "테스트 트랙에 출시" 권한을 준다
 *  - Play Console 에 앱이 만들어져 있다 (API 로는 앱을 만들 수 없다)
 *  - ./gradlew bundleHqRelease bundleOwnerRelease 로 서명된 .aab 가 있다. versionCode 는 매번 올린다
 */
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const APPS = {
  hq: { pkg: 'com.anseongkkakdugi.hq', aab: 'app/build/outputs/bundle/hqRelease/app-hq-release.aab' },
  owner: { pkg: 'com.anseongkkakdugi.owner', aab: 'app/build/outputs/bundle/ownerRelease/app-owner-release.aab' },
  staff: { pkg: 'com.anseongkkakdugi.staff', aab: 'app/build/outputs/bundle/staffRelease/app-staff-release.aab' },
};
const which = process.argv[2] ?? 'all';
const track = process.argv[3] ?? 'internal';
const targets = which === 'all' ? ['hq', 'owner'] : [which];
if (!targets.every((t) => APPS[t])) {
  console.error('사용: node aos/scripts/play-upload.mjs <hq|owner|staff|all> [track]');
  process.exit(1);
}

const sa = JSON.parse(readFileSync(join(root, 'play-service-account.json'), 'utf8'));
const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';
const UPLOAD = 'https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications';

const b64url = (b) => Buffer.from(b).toString('base64url');

async function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: sa.token_uri,
      iat: now,
      exp: now + 3600,
    }),
  );
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(sa.private_key, 'base64url');
  const r = await fetch(sa.token_uri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sig}` }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`토큰 발급 실패: ${JSON.stringify(j)}`);
  return j.access_token;
}

async function call(auth, url, init = {}) {
  const r = await fetch(url, { ...init, headers: { authorization: `Bearer ${auth}`, ...(init.headers ?? {}) } });
  const text = await r.text();
  if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${url.replace(API, '').replace(UPLOAD, '')} → ${r.status} ${text}`);
  return text ? JSON.parse(text) : {};
}

const auth = await token();
for (const t of targets) {
  const { pkg, aab } = APPS[t];
  console.log(`== ${pkg} → ${track}`);
  const edit = await call(auth, `${API}/${pkg}/edits`, { method: 'POST' });
  const bundle = await call(auth, `${UPLOAD}/${pkg}/edits/${edit.id}/bundles?uploadType=media`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: readFileSync(join(root, aab)),
  });
  console.log(`   올림: versionCode ${bundle.versionCode}`);
  await call(auth, `${API}/${pkg}/edits/${edit.id}/tracks/${track}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      track,
      // 처음 앱(초안 상태)은 completed 가 거부된다. 그때는 draft 로 다시 시도한다
      releases: [{ versionCodes: [String(bundle.versionCode)], status: process.env.PLAY_STATUS ?? 'completed' }],
    }),
  });
  await call(auth, `${API}/${pkg}/edits/${edit.id}:commit`, { method: 'POST' });
  console.log(`   ${track} 트랙에 출시함`);
}
