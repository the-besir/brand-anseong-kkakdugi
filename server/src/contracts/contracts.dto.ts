import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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

export class SignerDto {
  @IsString() @Length(1, 4) role!: string;
  @IsString() @Length(1, 60) name!: string;
  @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @IsOptional() @IsString() @MaxLength(100) email?: string;
}

export class ContractDto {
  @IsOptional()
  @IsIn(['franchise', 'disclosure', 'nda', 'blank'])
  tpl?: string;
  @IsOptional() @IsString() @Length(1, 120) title?: string;
  @IsOptional() @IsString() storeId?: string | null;
  @IsOptional() @IsString() leadId?: string | null;
  /** 본사가 채운 {{항목}} */
  @IsOptional() @IsObject() fields?: Record<string, unknown>;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => SignerDto)
  signers?: SignerDto[];
  @IsOptional() @IsDateString() startsAt?: string | null;
  @IsOptional() @IsDateString() endsAt?: string | null;
}

export class VoidDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class HqSignDto {
  @IsString() signature!: string;
  @IsOptional() @IsObject() inputs?: Record<string, unknown>;
}

export class OpenDto {
  /** 휴대폰 번호 뒤 4자리 (번호가 없는 서명자는 비움) */
  @IsOptional()
  @Matches(/^\d{4}$/, { message: '숫자 4자리를 넣어 주세요.' })
  last4?: string;
}

export class SignDto extends OpenDto {
  @IsString() signature!: string;
  @IsOptional() @IsObject() inputs?: Record<string, unknown>;
}

/** 종이 · PDF 계약서 보관 (기존 본사앱 archiveForm) */
export class ArchiveDto {
  @IsString() @Length(1, 120) title!: string;
  @IsIn(['가맹', '본사', '기타']) category!: string;
  @IsOptional() @IsString() storeId?: string | null;
  @IsOptional() @IsDateString() startsAt?: string | null;
  @IsOptional() @IsDateString() endsAt?: string | null;
  @IsOptional() @IsString() @MaxLength(40) amount?: string;
  @IsOptional() @IsString() @MaxLength(500) fileUrl?: string;
  @IsOptional() @IsString() @MaxLength(1000) memo?: string;
  /** archive/upload 로 올린 파일. null 이면 파일을 뺀다 */
  @IsOptional() @IsString() fileId?: string | null;
}

export const ARCHIVE_MIME = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
];

export class ArchiveUploadDto {
  @IsString() @Length(1, 200) name!: string;
  @IsIn(ARCHIVE_MIME, {
    message: 'PDF 나 사진(jpg · png · webp · heic)만 올릴 수 있어요.',
  })
  mime!: string;
  @IsInt()
  @Min(1)
  @Max(50 * 1024 * 1024, { message: '파일 하나는 50MB까지 올릴 수 있어요.' })
  size!: number;
}
