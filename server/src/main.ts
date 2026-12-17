import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { assertEnv } from './common/env';
import { McpHttp } from './mcp/mcp.http';

async function bootstrap() {
  assertEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Cloudtype·Vercel 프록시 뒤에서 실제 접속 IP 를 쓴다(감사로그·로그인 기록)
  app.set('trust proxy', true);
  // 동의서 서명 이미지(PNG)가 기본 100kb 를 넘을 수 있다
  // 맥미니 수집기가 리뷰를 한 번에 1,500개까지 보낸다 (네이버 깊이 읽기)
  app.useBodyParser('json', { limit: '5mb' });
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.enableCors({
    origin: [process.env.ADMIN_URL, process.env.PORTAL_URL].filter(
      (o): o is string => !!o,
    ),
    credentials: true,
  });
  // AI 연결(MCP · OAuth). Nest 라우트보다 먼저 붙인다
  app.get(McpHttp).mount(app);
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 14080);
}
void bootstrap();
