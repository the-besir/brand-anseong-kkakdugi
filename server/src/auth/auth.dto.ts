import { IsEmail, IsString, Length, MinLength } from 'class-validator';

export class PasswordLoginDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(1) password!: string;
}

export class OwnerLoginDto {
  @IsString() @MinLength(1) username!: string;
  @IsString() @MinLength(1) password!: string;
}

export class RefreshDto {
  @IsString() refreshToken!: string;
}

export class AccountRequestDto {
  @IsString() storeId!: string;
  @IsString() @Length(1, 30) name!: string;
  @IsString() @Length(9, 20) phone!: string;
}

export class ChangePasswordDto {
  @IsString() current!: string;
  @IsString()
  @MinLength(6, { message: '비밀번호는 6자 이상이에요.' })
  next!: string;
}
