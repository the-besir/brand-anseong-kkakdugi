import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class StoreDto {
  @IsOptional() @IsString() @Length(1, 50) name?: string;
  @IsOptional() @IsIn(['DIRECT', 'FRANCHISE', 'PARTNER']) type?:
    'DIRECT' | 'FRANCHISE' | 'PARTNER';
  @IsOptional() @IsIn(['PREPARING', 'OPEN', 'CHECK', 'CLOSED']) status?:
    'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';
  @IsOptional() @IsString() closeNote?: string;
  @IsOptional() @IsString() address?: string;
  /** 지도 · 주소 검색으로 고른 좌표. 빼고 주소만 바꾸면 서버가 주소로 좌표를 찾는다 */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?:
    number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?:
    number | null;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() hours?: string;
  /** 게시물 {지역} (예: 안성) */
  @IsOptional() @IsString() @MaxLength(30) region?: string;
  /** 예전 게시물 {동네} (2027-01-01 부터 안 씀, {동네} 도 지역으로 바뀐다) */
  @IsOptional() @IsString() @MaxLength(100) hoods?: string;
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  closedDays?: number[];
  @IsOptional() @IsObject() links?: Record<string, string>;
  @IsOptional() @IsString() ownerName?: string;
  @IsOptional() @IsString() ownerPhone?: string;
  @IsOptional() @IsString() ownerEmail?: string;
  @IsOptional() @IsDateString() contractStart?: string | null;
  @IsOptional() @IsDateString() contractEnd?: string | null;
  @IsOptional() @IsIn(['RATE', 'FIXED', 'NONE']) royaltyType?:
    'RATE' | 'FIXED' | 'NONE';
  @IsOptional() @Type(() => Number) @IsNumber() royaltyValue?: number | null;
  @IsOptional() @IsString() posVendor?: string;
  @IsOptional() @IsString() posStoreId?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsString() bizNo?: string;
  @IsOptional() @IsString() @MaxLength(60) bizName?: string;
  @IsOptional() @IsString() @MaxLength(30) bizOwner?: string;
  @IsOptional() @IsString() @MaxLength(60) bizType?: string;
  @IsOptional() @IsString() @MaxLength(100) bizItem?: string;
  @IsOptional() @IsString() @MaxLength(200) bizAddress?: string;
  @IsOptional() @IsString() @MaxLength(100) taxEmail?: string;
}

export class DeleteStoreDto {
  /** 실수로 지우지 않게 매장 이름을 똑같이 적는다 */
  @IsString() @MaxLength(100) name!: string;
}
