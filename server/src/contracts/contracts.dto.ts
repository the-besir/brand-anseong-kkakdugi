import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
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
