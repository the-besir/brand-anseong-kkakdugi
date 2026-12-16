import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

/** 홈페이지 신청서 칸 이름 그대로 (homepage/index.html #applyForm) */
export class InquiryDto {
  @IsString() @MaxLength(40) name!: string;
  @IsString() @MaxLength(20) phone!: string;
  @IsOptional() @IsString() @MaxLength(60) region?: string;
  @IsOptional() @IsString() @MaxLength(20) type?: string;
  @IsOptional() @IsString() @MaxLength(20) store?: string;
  @IsOptional() @IsString() @MaxLength(40) budget?: string;
  @IsOptional() @IsString() @MaxLength(100) email?: string;
  @IsOptional() @IsString() @MaxLength(2000) message?: string;
  @IsOptional() @IsString() @MaxLength(20) source?: string;
  /** 숨은 칸 (봇 걸러내기) */
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  /** 체크박스: true · "on" */
  @Transform(
    ({ value }) => value === true || value === 'on' || value === 'true',
  )
  @IsBoolean()
  agree!: boolean;
}
