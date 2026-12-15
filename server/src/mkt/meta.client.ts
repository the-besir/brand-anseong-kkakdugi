import { Injectable } from '@nestjs/common';
import { decryptField } from '../common/crypto';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Meta 공식 API (Instagram Graph · Threads). 토큰은 ExternalAccount(kind instagram | threads, scope hq).oauth.accessToken
 * 에 서버 키로 암호화해 둔다(DESIGN.md 7.4). 토큰이 없으면 null 을 돌려주고 호출하지 않는다.
 */
@Injectable()
export class MetaClient {
  constructor(private readonly prisma: PrismaService) {}

  async token(kind: 'instagram' | 'threads') {
    const a = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind, scope: 'hq' } },
      select: { oauth: true, status: true },
    });
    const enc = (a?.oauth as { accessToken?: string } | null)?.accessToken;
    return enc && a?.status !== 'revoked' ? decryptField(enc) : null;
  }

  private async post(url: string, params: Record<string, string>) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params),
    });
    const j = (await r.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!r.ok || !j.id)
      throw new Error(`Meta ${r.status}: ${j.error?.message ?? '응답 없음'}`);
    return j.id;
  }

  /** 인스타 댓글에 답글. 토큰이 없으면 null */
  async replyInstagram(commentId: string, message: string) {
    const t = await this.token('instagram');
    if (!t) return null;
    return this.post(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(commentId)}/replies`,
      { message, access_token: t },
    );
  }

  /** 스레드 댓글에 답글 (만들기 → 게시 두 단계). 토큰이 없으면 null */
  async replyThreads(replyToId: string, text: string) {
    const t = await this.token('threads');
    if (!t) return null;
    const c = await this.post('https://graph.threads.net/v1.0/me/threads', {
      media_type: 'TEXT',
      text,
      reply_to_id: replyToId,
      access_token: t,
    });
    return this.post('https://graph.threads.net/v1.0/me/threads_publish', {
      creation_id: c,
      access_token: t,
    });
  }
}
