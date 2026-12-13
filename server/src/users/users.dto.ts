import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MinLength,
} from 'class-validator';

export class CreateHqUserDto {
  @IsString() @Length(1, 30) name!: string;
  @IsEmail() email!: string;
  @IsString()
  @MinLength(8, { message: '비밀번호는 8자 이상이에요.' })
  password!: string;
  @IsIn(['ADMIN', 'STAFF']) hqRole!: 'ADMIN' | 'STAFF';
  @IsOptional() @IsBoolean() canApprove?: boolean;
}

export class CreateOwnerDto {
  @IsString() @Length(1, 30) name!: string;
  @IsOptional() @IsString() @Length(9, 20) phone?: string;
  @IsString({ each: true }) storeIds!: string[];
}

export class UpdateUserDto {
  @IsOptional() @IsString() @Length(1, 30) name?: string;
  @IsOptional() @IsIn(['ADMIN', 'STAFF']) hqRole?: 'ADMIN' | 'STAFF';
  @IsOptional() @IsBoolean() canApprove?: boolean;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @Length(9, 20) phone?: string;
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
  @MinLength(8, { message: '비밀번호는 8자 이상이에요.' })
  password!: string;
}

export class PinRequestStatusDto {
  @IsIn(['open', 'done', 'rejected']) status!: 'open' | 'done' | 'rejected';
}
