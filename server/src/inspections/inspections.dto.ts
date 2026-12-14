import {
  IsBoolean,
  IsDateString,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export class InspectionDto {
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsDateString() visitedAt?: string;
  @IsOptional() @IsString() @Length(1, 40) inspector?: string;
  /** { q1: 2, s3: 0 } — 2 좋음 · 1 보통 · 0 미흡, 빠진 항목은 해당 없음 */
  @IsOptional() @IsObject() scores?: Record<string, unknown>;
  /** 미흡 항목 설명 { s3: "..." } — 개선 요청 문구에 붙는다 */
  @IsOptional() @IsObject() memos?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(2000) summary?: string;
}

export class PhotoDto {
  @IsString() itemKey!: string;
  /** 화면에서 줄인 이미지 data URL (jpeg · png · webp, 1.5MB 이하) */
  @IsString() data!: string;
}

export class ActionDto {
  @IsBoolean() done!: boolean;
}
