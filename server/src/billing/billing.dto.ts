import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const YM = /^\d{4}-(0[1-9]|1[0-2])$/;

export class PeriodDto {
  @Matches(YM, { message: '기간은 YYYY-MM 형식이에요.' }) period!: string;
}

export class IssueDto extends PeriodDto {
  @IsIn(['ROYALTY', 'SUPPLY']) kind!: 'ROYALTY' | 'SUPPLY';
  /** 없으면 그 달 미발행 매장 전체 */
  @IsOptional() @IsString() storeId?: string;
}

export class BillItemDto {
  @IsString() @Length(1, 100) name!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000_000) amount!: number;
  @IsOptional() @IsBoolean() taxable?: boolean;
}

export class ManualBillDto {
  @IsIn(['OPEN', 'ETC']) kind!: 'OPEN' | 'ETC';
  @IsString() storeId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => BillItemDto)
  items!: BillItemDto[];
  @IsDateString() dueAt!: string;
  @IsOptional() @IsString() @MaxLength(300) memo?: string;
}

export class PayDto {
  @IsDateString() paidAt!: string;
  /** 없으면 남은 금액 전부 */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) amount?: number;
  @IsOptional() @IsString() @MaxLength(100) memo?: string;
}

export class BillQueryDto {
  @IsOptional() @IsIn(['open', 'paid', 'all']) filter?: 'open' | 'paid' | 'all';
  @IsOptional() @Matches(YM) issued?: string;
  @IsOptional() @IsString() storeId?: string;
}

export class AcctSettingsDto {
  @IsOptional() @IsString() @MaxLength(100) bank?: string;
  @IsOptional() @IsString() @MaxLength(20) hqBizNo?: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(28)
  royaltyDueDay?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(28)
  supplyDueDay?: number;
  @IsOptional() @IsObject() openFees?: {
    join?: number;
    edu?: number;
    deposit?: number;
  };
}
