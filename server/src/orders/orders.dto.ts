import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class OrderLineDto {
  @IsString() productId!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(999) qty!: number;
}

export class OrderSubmitDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  items!: OrderLineDto[];
  @IsOptional() @IsString() @MaxLength(500) memo?: string;
  /** 점주가 매장을 여러 개 가진 경우에만. 본사 대리 발주는 필수 */
  @IsOptional() @IsString() storeId?: string;
}

export class OrderQueryDto {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsString() storeId?: string;
}

export const HQ_STATUSES = [
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'REJECTED',
] as const;
export class OrderStatusDto {
  @IsIn(HQ_STATUSES) status!: (typeof HQ_STATUSES)[number];
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class ProductDto {
  @IsOptional() @IsString() @Length(1, 100) name?: string;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
  @IsOptional() @IsIn(['REQUIRED', 'SUPPLY']) category?: 'REQUIRED' | 'SUPPLY';
  @IsOptional() @IsString() @MaxLength(20) group?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) price?: number;
  @IsOptional() @IsBoolean() vatIncluded?: boolean;
  @IsOptional() @IsBoolean() taxable?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) cost?: number | null;
  @IsOptional() @IsString() @MaxLength(50) supplier?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class OrderSettingsDto {
  @IsOptional() @IsString() @MaxLength(500) notice?: string;
}
