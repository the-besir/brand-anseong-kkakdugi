import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.enableCors({
    origin: [process.env.ADMIN_URL, process.env.PORTAL_URL].filter(
      (o): o is string => !!o,
    ),
    credentials: true,
  });
  await app.listen(process.env.PORT ?? 14080);
}
void bootstrap();
