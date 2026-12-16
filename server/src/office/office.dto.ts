import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  MaxLength,
} from 'class-validator';

export class OfficeOrderDto {
  @IsString() @MaxLength(4000) text!: string;
  @IsOptional() @IsString() @MaxLength(40) team?: string;
  @IsOptional() @IsString() @MaxLength(40) role?: string;
  /** office/files 로 올린 첨부 id (6개까지) */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  files?: string[];
}

/** 업무 지시 · 코멘트 첨부 올릴 자리 */
export class OfficeUploadDto {
  @IsString() @Length(1, 200) name!: string;
  @IsString() @MaxLength(100) mime!: string;
  @IsInt()
  @Min(1)
  @Max(50 * 1024 * 1024, { message: '파일 하나는 50MB까지 올릴 수 있어요.' })
  size!: number;
}

export class OfficeCommentDto {
  @IsString() @MaxLength(120) ref!: string;
  @IsString() @MaxLength(4000) text!: string;
  @IsOptional() @IsBoolean() work?: boolean;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  files?: string[];
}
