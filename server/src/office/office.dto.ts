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
  // 화면은 사진을 줄여 올리고 그 밖의 파일은 10MB 까지 (서버는 여유를 두어 12MB)
  @Max(12 * 1024 * 1024, { message: '파일 하나는 10MB까지 올릴 수 있어요.' })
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
