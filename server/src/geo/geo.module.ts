import { Module } from '@nestjs/common';
import { CollectorModule } from '../collector/collector.module';
import { GeoController } from './geo.controller';
import { KakaoLocal } from './kakao-local';
import { Openub } from './openub';
import { NaverLocal } from './naver-local';
import { GeoSearch } from './geo-search';

@Module({
  imports: [CollectorModule],
  controllers: [GeoController],
  providers: [KakaoLocal, NaverLocal, GeoSearch, Openub],
  exports: [KakaoLocal, GeoSearch, Openub],
})
export class GeoModule {}
