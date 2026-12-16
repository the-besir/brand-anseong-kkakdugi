import {
  IsBoolean,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

const DAY_OR_TIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;

export class CalEventDto {
  @IsOptional() @IsString() @Length(1, 200) title?: string;
  @IsOptional() @IsBoolean() allDay?: boolean;
  /** 종일: YYYY-MM-DD, 시간: YYYY-MM-DDTHH:mm (한국 시간) */
  @IsOptional() @Matches(DAY_OR_TIME) start?: string;
  @IsOptional() @Matches(DAY_OR_TIME) end?: string;
  @IsOptional() @IsString() @MaxLength(300) location?: string;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
  @IsOptional() @IsString() @MaxLength(4) color?: string;
}

export class CalRangeDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) from!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) to!: string;
}

export class CalChooseDto {
  @IsOptional() @IsString() @MaxLength(300) id?: string | null;
}

export class CalConnectDto {
  @IsString() @Length(1, 2000) code!: string;
  @IsString() @Length(1, 1000) state!: string;
}
