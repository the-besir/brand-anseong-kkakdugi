import { IsNumber, IsOptional, Max, Min } from 'class-validator';

/** 배달앱 평점 직접 입력. 비우면(null) 지운다 */
export class DlvRatingDto {
  @IsOptional() @IsNumber() @Min(0) @Max(5) baemin?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(5) coupang?: number | null;
}
