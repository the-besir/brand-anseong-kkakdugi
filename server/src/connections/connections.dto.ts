import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { CONN_KINDS, type ConnKind } from '@the-besir/shared';

export class ConnectionDto {
  @IsIn(Object.keys(CONN_KINDS)) kind!: ConnKind;
  /** "hq" 또는 storeId */
  @IsString() @Length(1, 64) scope!: string;
  @IsString() @Length(1, 100) username!: string;
  /** 비워 두면 기존 비밀번호를 그대로 둔다 */
  @IsOptional() @IsString() @MaxLength(200) password?: string;
  @IsOptional() @IsObject() config?: Record<string, string>;
}

export class TokenDto {
  @IsIn(['instagram', 'threads']) kind!: 'instagram' | 'threads';
  @IsString() @Length(1, 64) scope!: string;
  @IsString() @Length(20, 1000) accessToken!: string;
}

export class RecheckDto {
  @IsIn(['instagram', 'threads']) kind!: 'instagram' | 'threads';
  @IsString() @Length(1, 64) scope!: string;
}

export class IgOauthDto {
  @IsString() @Length(1, 2000) code!: string;
  @IsString() @Length(1, 1000) state!: string;
}
