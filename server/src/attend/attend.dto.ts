import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
export const TAX_MODES = ['none', 'biz33', 'ins4'] as const;

/* ---------- 직원 앱 ---------- */

export class StaffLoginDto {
  @IsString() @Length(9, 20) phone!: string;
  @IsString() @MinLength(1) @MaxLength(100) password!: string;
}

export class StaffRefreshDto {
  @IsString() @MaxLength(2000) refreshToken!: string;
}

export class PunchDto {
  @IsNumber() @Min(-90) @Max(90) lat!: number;
  @IsNumber() @Min(-180) @Max(180) lng!: number;
  /** GPS 오차(m) */
  @IsOptional() @IsNumber() @Min(0) acc?: number;
  /** 휴대폰이 가짜 위치라고 알려 줌 (앱만) */
  @IsOptional() @IsBoolean() mock?: boolean;
  /** 출근할 매장 (여러 매장이면). 비우면 가장 가까운 매장 */
  @IsOptional() @IsString() storeId?: string;
}

export class StaffRequestDto {
  @IsString() @Matches(DAY) day!: string;
  @IsString() @Length(1, 500) text!: string;
  @IsOptional() @IsString() storeId?: string;
}

export class StaffPasswordDto {
  @IsString() current!: string;
  @IsString()
  @MinLength(6, { message: '비밀번호는 6자 이상이에요.' })
  @MaxLength(100)
  next!: string;
}

export class MonthQueryDto {
  @IsOptional() @IsString() @Matches(MONTH) month?: string;
}

/* ---------- 본사 ---------- */

export class SiteDto {
  @IsOptional() @IsNumber() @Min(-90) @Max(90) lat?: number | null;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) lng?: number | null;
  @IsOptional() @IsString() @MaxLength(200) address?: string | null;
  @IsOptional() @IsInt() @Min(30) @Max(1000) radiusM?: number;
  @IsOptional() @IsBoolean() fivePlus?: boolean;
}

export class StaffSaveDto {
  @IsString() @Length(1, 30) name!: string;
  @IsString() @Length(9, 20) phone!: string;
  @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) storeIds!: string[];
  @IsInt() @Min(0) @Max(1_000_000) wage!: number;
  @IsIn(TAX_MODES) tax!: (typeof TAX_MODES)[number];
  @IsOptional() @IsString() @Matches(DAY) joinedOn?: string | null;
  @IsOptional() @IsString() @MaxLength(300) memo?: string | null;
}

export class StaffLeaveDto {
  @IsOptional() @IsString() @Matches(DAY) leftOn?: string;
  /** false 면 퇴사를 되돌린다 */
  @IsOptional() @IsBoolean() left?: boolean;
}

export class PunchQueryDto {
  @IsString() @Matches(DAY) from!: string;
  @IsString() @Matches(DAY) to!: string;
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsString() staffId?: string;
}

export class PunchSaveDto {
  @IsOptional() @IsString() staffId?: string;
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsISO8601() inAt?: string;
  /** null 이면 퇴근 전으로 */
  @IsOptional() @IsISO8601() outAt?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(600) breakMin?: number | null;
  @IsOptional() @IsString() @MaxLength(300) note?: string | null;
}

export class PayQueryDto {
  @IsString() @Matches(MONTH) month!: string;
}

export class PayConfirmDto {
  @IsString() @Matches(MONTH) month!: string;
  @IsString() storeId!: string;
}

class RatesDto {
  @IsNumber() @Min(0) @Max(30) pension!: number;
  @IsNumber() @Min(0) @Max(30) health!: number;
  @IsNumber() @Min(0) @Max(100) care!: number;
  @IsNumber() @Min(0) @Max(30) employ!: number;
}

export class PayConfigDto {
  @IsInt() @Min(0) @Max(1_000_000) minWage!: number;
  @ValidateNested() @Type(() => RatesDto) rates!: RatesDto;
}
