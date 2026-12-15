import { Global, Module } from '@nestjs/common';
import { HousekeepingRoutines } from './housekeeping';
import { RoutinesController } from './routines.controller';
import { RoutinesService } from './routines.service';

/** 루틴 엔진. 루틴은 각 기능 모듈이 RoutinesService.define 으로 붙인다 */
@Global()
@Module({
  controllers: [RoutinesController],
  providers: [RoutinesService, HousekeepingRoutines],
  exports: [RoutinesService],
})
export class RoutinesModule {}
