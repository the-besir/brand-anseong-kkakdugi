import { Module } from '@nestjs/common';
import { GeoController } from './geo.controller';
import { KakaoLocal } from './kakao-local';

@Module({
  controllers: [GeoController],
  providers: [KakaoLocal],
  exports: [KakaoLocal],
})
export class GeoModule {}
