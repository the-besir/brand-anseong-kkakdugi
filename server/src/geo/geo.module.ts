import { Module } from '@nestjs/common';
import { GeoController } from './geo.controller';
import { KakaoLocal } from './kakao-local';
import { Openub } from './openub';

@Module({
  controllers: [GeoController],
  providers: [KakaoLocal, Openub],
  exports: [KakaoLocal, Openub],
})
export class GeoModule {}
