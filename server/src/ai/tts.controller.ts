import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Menu } from '../auth/auth.decorators';
import { TtsService } from './tts.service';

export class TtsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  texts!: string[];
  @IsOptional() @IsString() @MaxLength(20) voice?: string;
}

/** 읽어주기 목소리. 응답 whole 은 WAV base64 */
@Controller('api/v1/tts')
@Menu('brief', 'READ')
export class TtsController {
  constructor(private readonly tts: TtsService) {}

  @Post()
  @HttpCode(200)
  async speak(@Body() dto: TtsDto) {
    return { whole: await this.tts.speak(dto.texts, dto.voice) };
  }
}
