import { Module } from '@nestjs/common';
import { BriefingRoutines } from './briefing.routines';

/** 아침 브리핑 · 마감 리포트 · 주간 리포트 푸시 (AI 없음) */
@Module({ providers: [BriefingRoutines] })
export class BriefingModule {}
