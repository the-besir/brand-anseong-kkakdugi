import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export class NoticeDto {
  @IsOptional() @IsIn(['GENERAL', 'NEGOTIATION', 'CONSENT']) type?:
    'GENERAL' | 'NEGOTIATION' | 'CONSENT';
  @IsOptional() @IsString() @Length(1, 120) title?: string;
  @IsOptional() @IsString() @MaxLength(20000) body?: string;
  @IsOptional() @IsBoolean() allStores?: boolean;
  @IsOptional() @IsArray() @IsString({ each: true }) storeIds?: string[];
  @IsOptional() @IsDateString() startsAt?: string | null;
  @IsOptional() @IsDateString() endsAt?: string | null;
  @IsOptional() @IsIn(['ACCOUNT', 'AD', 'PROMO', 'ETC']) consentKind?: string;
  @IsOptional() @IsObject() meta?: Record<string, unknown>;
}

export class NoticeResultDto {
  @IsOptional() @IsString() @MaxLength(20000) meeting?: string;
  @IsString() @Length(1, 20000) result!: string;
}

export class AckDto {
  @IsOptional() @IsString() @MaxLength(2000) opinion?: string;
}

export class SignDto {
  @IsString() @Length(1, 30) name!: string;
  @IsString() birth!: string;
  @IsString() @Length(9, 20) phone!: string;
  @IsString() signature!: string;
}

export class DisagreeDto {
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export const REQUEST_KINDS = [
  '물류 · 발주',
  '장비 · 시설',
  '메뉴 · 레시피',
  '마케팅 · 홍보',
  '정산 · 로열티',
  '동의 철회',
  '기타',
] as const;

export class OwnerRequestDto {
  @IsIn(REQUEST_KINDS) kind!: string;
  @IsString() @Length(1, 2000) body!: string;
}

export class AnswerDto {
  @IsOptional() @IsIn(['open', 'doing', 'done']) status?: string;
  @IsOptional() @IsString() @MaxLength(2000) answer?: string;
}
