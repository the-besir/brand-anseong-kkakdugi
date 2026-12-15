import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const YM = /^\d{4}-(0[1-9]|1[0-2])$/;

/** 화면에서 넣고 서버에 기억하는 값 (전에는 브라우저 localStorage kk.acct.*) */
export const ACCT_INPUT_KEYS = [
  'pl', // 본사 손익: 직영 이익률 · 직영 원가
  'sim', // 가맹점 증감 시뮬레이션
  'opl', // 점주 손익 입력
  'oplSim', // 창업 계산기
  'logiFee', // 물류 수수료 · 원가 추정 비율
] as const;
export type AcctInputKey = (typeof ACCT_INPUT_KEYS)[number];

export class ExpenseDto {
  @Matches(YM) period!: string;
  @IsString() @Length(1, 30) category!: string;
  @Type(() => Number)
  @IsInt()
  @Min(-1_000_000_000)
  @Max(1_000_000_000)
  amount!: number;
  @IsOptional() @IsString() @MaxLength(200) memo?: string;
  @IsOptional() @IsBoolean() fixed?: boolean;
}

export class ExpenseQueryDto {
  @IsOptional() @Matches(YM) period?: string;
  @IsOptional() @Matches(YM) from?: string;
  @IsOptional() @Matches(YM) to?: string;
}

export class CopyFixedDto {
  @Matches(YM) period!: string;
}

export class LogiQueryDto {
  @Matches(YM) from!: string;
  @Matches(YM) to!: string;
  /** 매입단가를 모르는 품목 원가 추정 비율(%) */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) est?: number;
}

export class InputKeyDto {
  @IsIn(ACCT_INPUT_KEYS) key!: AcctInputKey;
}
