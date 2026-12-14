import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { STAGES } from './lead-rules';

const STAGE_KEYS = STAGES.map((s) => s.key);

export class LeadDto {
  @IsOptional() @IsString() @Length(1, 40) name?: string;
  @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @IsOptional() @IsString() @MaxLength(60) region?: string;
  @IsOptional() @IsString() @MaxLength(40) budget?: string;
  @IsOptional() @IsString() @MaxLength(60) source?: string;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
  @IsOptional() @IsIn(STAGE_KEYS) stage?: (typeof STAGE_KEYS)[number];
  @IsOptional() @IsDateString() openTarget?: string | null;
  @IsOptional() @IsDateString() disclosedAt?: string | null;
  @IsOptional() @IsString() @MaxLength(60) disclosedHow?: string;
  @IsOptional() @IsBoolean() advised?: boolean;
  @IsOptional() @IsBoolean() nearbyDoc?: boolean;
  @IsOptional() @IsDateString() contractedAt?: string | null;
  /** 오픈 준비 체크 { "0": true, "3": false } */
  @IsOptional() @IsObject() checklist?: Record<string, unknown>;
  @IsOptional() @IsString() storeId?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) memo?: string;
  /** 오늘 상담 내용: 저장하면 기록에 쌓인다 */
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class LeadQueryDto {
  /** act(오픈 · 보류 제외, 기본) · all · 단계 키 */
  @IsOptional() @IsIn(['act', 'all', ...STAGE_KEYS]) stage?: string;
}
