import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';

/** 점주 로그인 아이디: 영문 소문자로 시작, 소문자 · 숫자 · . _ - 4~20자 */
const USERNAME = /^[a-z][a-z0-9._-]{3,19}$/;
const USERNAME_MSG =
  '아이디는 영문 소문자로 시작하는 4~20자(소문자 · 숫자 · . _ -)예요.';

export class CreateHqUserDto {
  @IsString() @Length(1, 30) name!: string;
  @IsEmail() email!: string;
  @IsString()
  @MinLength(6, { message: '비밀번호는 6자 이상이에요.' })
  password!: string;
  /** OPERATOR = 관리자(더비서 운영 계정). 관리자만 만든다 */
  @IsIn(['ADMIN', 'STAFF', 'OPERATOR']) hqRole!: 'ADMIN' | 'STAFF' | 'OPERATOR';
  @IsOptional() @IsBoolean() canApprove?: boolean;
}

export class CreateOwnerDto {
  @IsString() @Length(1, 30) name!: string;
  @Matches(USERNAME, { message: USERNAME_MSG }) username!: string;
  @IsString()
  @MinLength(6, { message: '비밀번호는 6자 이상이에요.' })
  password!: string;
  @IsOptional() @IsString() @Length(9, 20) phone?: string;
  @IsString({ each: true }) storeIds!: string[];
}

export class UpdateUserDto {
  @IsOptional() @IsString() @Length(1, 30) name?: string;
  @IsOptional() @IsIn(['ADMIN', 'STAFF', 'OPERATOR']) hqRole?:
    'ADMIN' | 'STAFF' | 'OPERATOR';
  @IsOptional() @IsBoolean() canApprove?: boolean;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @Length(9, 20) phone?: string;
  @IsOptional() @Matches(USERNAME, { message: USERNAME_MSG }) username?: string;
}

export class PermissionsDto {
  /** { 메뉴키: 'NONE' | 'READ' | 'WRITE' } */
  @IsObject() permissions!: Record<string, 'NONE' | 'READ' | 'WRITE'>;
}

export class StoresDto {
  @IsString({ each: true }) storeIds!: string[];
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(6, { message: '비밀번호는 6자 이상이에요.' })
  password!: string;
}

export class IssueAccountDto {
  /** 새 점주 계정을 만들 때 (기존 계정은 아이디를 그대로 쓴다) */
  @IsOptional() @Matches(USERNAME, { message: USERNAME_MSG }) username?: string;
}

export class AccountRequestStatusDto {
  @IsIn(['open', 'done', 'rejected']) status!: 'open' | 'done' | 'rejected';
}
