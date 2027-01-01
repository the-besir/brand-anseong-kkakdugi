import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class PostMediaDto {
  @IsString() fileId!: string;
  @IsIn(['post', 'reel', 'story', 'th']) slot!: string;
  @IsInt() @Min(0) sort!: number;
}

export class PostTargetDto {
  /** 인스타 · 스레드 아이디 (@ 없이) */
  @IsString() @Length(1, 60) handle!: string;
  @IsString() @Length(1, 120) name!: string;
  /** 본사 공식 계정이면 true (스레드 토큰을 본사 것으로 쓴다) */
  @IsOptional() @IsBoolean() hq?: boolean;
  @IsOptional() @IsArray() @IsString({ each: true }) storeIds?: string[];
  @IsIn(['ig', 'reel', 'story', 'th']) channel!: string;
  @IsString() @MaxLength(2200) caption!: string;
}

export class PostDto {
  @IsString() @Length(1, 80) title!: string;
  @IsString() @MaxLength(5000) body!: string;
  @IsOptional() @IsString() @MaxLength(1000) tags?: string;
  @IsOptional() @IsDateString() scheduledAt?: string | null;
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => PostMediaDto)
  media!: PostMediaDto[];
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PostTargetDto)
  targets!: PostTargetDto[];
}

export class ScheduleDto {
  /** 비우면 지금 */
  @IsOptional() @IsDateString() scheduledAt?: string;
  /** 루틴(5분마다)을 기다리지 않고 바로 올리기 */
  @IsOptional() @IsBoolean() now?: boolean;
}

/** 다시 올리기: 실패한 곳의 글(대상 id → 글) · 태그를 고쳐서 올릴 수 있다 */
export class RetryDto {
  @IsOptional() @IsObject() captions?: Record<string, string>;
  @IsOptional() @IsString() @MaxLength(2000) tags?: string;
}

/** AI 초안: 넣은 사진을 보고 게시물 이름 · 기본 글을 쓴다 */
export class PostDraftDto {
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  fileIds!: string[];
  /** 지금 써 둔 글 · 하고 싶은 말 (있으면 그 방향으로) */
  @IsOptional() @IsString() @MaxLength(5000) hint?: string;
}

export class CaptionTargetDto {
  @IsString() @Length(1, 60) key!: string;
  /** {매장, 지역, 영업시간} (예전 {동네} · {동네2} 는 지역과 같은 값) */
  @IsObject() vars!: Record<string, string>;
}

export class CaptionsDto {
  @IsString() @MaxLength(5000) base!: string;
  @IsOptional() @IsString() @MaxLength(1000) tags?: string;
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CaptionTargetDto)
  targets!: CaptionTargetDto[];
}
