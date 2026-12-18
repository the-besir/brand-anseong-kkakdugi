import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const VOICE_KINDS = [
  /** 대답을 읽는 중 '깍두기야' 듣기에 들린 말 (못 알아들은 것) */
  'barge',
  'wake',
  'tap',
  'cmd',
  'dictate',
  'empty',
  'close',
  'again',
  'fix',
  'test',
] as const;
export type VoiceKind = (typeof VOICE_KINDS)[number];

export class VoiceEventDto {
  @IsIn(VOICE_KINDS) kind!: VoiceKind;
  @IsIn(['sr', 'stt']) engine!: 'sr' | 'stt';
  @IsOptional() @IsString() @MaxLength(40) device?: string;
  @IsOptional() @IsString() @MaxLength(500) raw?: string;
  @IsOptional() @IsString() @MaxLength(500) fixed?: string;
  @IsOptional() @IsString() @MaxLength(500) expected?: string;
  @IsOptional() @IsBoolean() ok?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(10) cer?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(10) cerFixed?: number;
  @IsOptional() @IsInt() @Min(0) @Max(600000) ms?: number;
  @IsOptional() @IsString() @MaxLength(40) runId?: string;
  @IsOptional() @IsString() @MaxLength(80) place?: string;
  /** 화면에서 일어난 시각 (모았다 보내므로) */
  @IsOptional() @IsString() @MaxLength(40) at?: string;
}

export class VoiceLogDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => VoiceEventDto)
  events!: VoiceEventDto[];
}
