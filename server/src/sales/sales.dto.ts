import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

/** 일매출 직접 입력 (기존 '구글 시트에 기록'). 금액은 원 */
export class DailyInputDto {
  @IsString() storeId!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '날짜를 확인해 주세요.' })
  date!: string;
  @IsInt() @Min(0) total!: number;
  @IsOptional() @IsInt() @Min(0) hall?: number;
  @IsOptional() @IsInt() @Min(0) delivery?: number;
  @IsOptional() @IsInt() @Min(0) takeout?: number;
  @IsOptional() @IsInt() @Min(0) lunch?: number;
  @IsOptional() @IsInt() @Min(0) orders?: number;
  @IsOptional() @IsInt() @Min(0) guests?: number;
  @IsOptional() @IsString() @MaxLength(100) note?: string;
}
