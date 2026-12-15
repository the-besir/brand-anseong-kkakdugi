import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export const AREA_STATUS = [
  'TERRITORY',
  'CONFIRMED',
  'CANDIDATE',
  'WATCH',
] as const;

export class AreaDto {
  @IsOptional() @IsString() @Length(1, 60) name?: string;
  @IsOptional() @IsIn(AREA_STATUS) status?: (typeof AREA_STATUS)[number];
  /** {type, pts: [[lat,lng]…], c?, r?} — area-rules.ts 가 검사한다 */
  @IsOptional() @IsObject() shape?: Record<string, unknown>;
  @IsOptional() @IsString() storeId?: string | null;
  @IsOptional() @IsBoolean() hidden?: boolean;
  @IsOptional() @IsString() @MaxLength(20) color?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  tags?: string[];
  @IsOptional() @IsString() @MaxLength(2000) memo?: string;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
}
