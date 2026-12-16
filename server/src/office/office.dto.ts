import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class OfficeOrderDto {
  @IsString() @MaxLength(4000) text!: string;
  @IsOptional() @IsString() @MaxLength(40) team?: string;
  @IsOptional() @IsString() @MaxLength(40) role?: string;
}

export class OfficeCommentDto {
  @IsString() @MaxLength(120) ref!: string;
  @IsString() @MaxLength(4000) text!: string;
  @IsOptional() @IsBoolean() work?: boolean;
}
