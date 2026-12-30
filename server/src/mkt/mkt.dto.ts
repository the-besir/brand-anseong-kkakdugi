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
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class InboxQueryDto {
  @IsOptional() @IsString() storeId?: string;
  /** nv 네이버 리뷰 · ig 인스타 댓글 · th 스레드 댓글 */
  @IsOptional() @IsIn(['all', 'nv', 'ig', 'th']) ch?: string;
  /** todo 답글 필요 · ok 승인됨 · done 게시됨 · all */
  @IsOptional() @IsIn(['todo', 'ok', 'done', 'all']) f?: string;
  @IsOptional() @IsIn(['pos', 'neg', 'neu']) sent?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5000) limit?: number;
}

export class ReplyDto {
  @IsString() @MaxLength(2000) body!: string;
}

export class GrowthQueryDto {
  @IsIn(['week', 'month', 'year']) unit!: 'week' | 'month' | 'year';
  @IsOptional() @IsString() storeId?: string;
}

export class ImportReviewRow {
  @IsOptional() @IsString() @MaxLength(100) externalId?: string;
  @IsOptional() @IsString() @MaxLength(60) author?: string;
  @IsString() @Length(1, 5000) body!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) rating?: number;
  @IsOptional() @IsDateString() writtenAt?: string;
  @IsOptional() @IsDateString() visitedAt?: string;
  @IsOptional() @IsString() @MaxLength(2000) replyBody?: string;
}

export class ImportReviewsDto {
  @IsString() storeId!: string;
  @IsArray()
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => ImportReviewRow)
  rows!: ImportReviewRow[];
}

export class MetricDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsString() accountId?: string;
  /** {followers, visitorReviews, blogReviews, rating, kakaoFriends …} 숫자만 */
  @IsObject() metrics!: Record<string, number>;
}

export class MetricQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) from!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) to!: string;
}

export class MktSettingsDto {
  @IsOptional() @IsString() @MaxLength(200) tone?: string;
  @IsOptional() @IsBoolean() autoPost?: boolean;
  @IsOptional() @IsBoolean() autoReply?: boolean;
  /** 네이버 리뷰 자동 답글을 켜고 끌 매장 (nvAuto 와 같이) */
  @IsOptional() @IsString() @MaxLength(60) nvStoreId?: string;
  @IsOptional() @IsBoolean() nvAuto?: boolean;
  /** 인스타 · 스레드 댓글 자동 답글을 켜고 끌 채널 (snsAuto 와 같이) */
  @IsOptional() @IsIn(['ig', 'th']) snsCh?: 'ig' | 'th';
  @IsOptional() @IsBoolean() snsAuto?: boolean;
  /** 리뷰 대상: 5(5점만) · 4(4점 이상) · 1(별점 상관없이 좋은 리뷰) */
  @IsOptional() @IsIn([5, 4, 1]) reviewTarget?: 5 | 4 | 1;
  /** 댓글 대상: all(질문 뺀 모든 댓글) · pos(좋은 댓글만) */
  @IsOptional() @IsIn(['all', 'pos']) commentTarget?: 'all' | 'pos';
  /** 전 매장 게시물 해시태그 (인스타는 5개까지) */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  postTags?: string[];
}

export class SocialAccountDto {
  @IsIn(['instagram', 'threads', 'naver_place', 'kakao_channel', 'blog'])
  platform!: string;
  @IsString() @Length(1, 100) handle!: string;
  @IsString() @Length(1, 100) name!: string;
  @IsOptional() @IsArray() @IsString({ each: true }) storeIds?: string[];
  @IsOptional() @IsBoolean() active?: boolean;
}

export class IgLocationDto {
  @IsString() @Length(1, 100) handle!: string;
  /** 페이스북 페이지 주소 또는 숫자 ID. 비우면 자동(연결된 페이지 주소) */
  @IsOptional() @IsString() @MaxLength(300) place?: string;
  @IsOptional() @IsBoolean() off?: boolean;
  @IsOptional() @IsString() @MaxLength(60) storeId?: string;
}

export class ReviewAnalysisDto {
  /** 비우면 전체 매장 */
  @IsOptional() @IsString() @MaxLength(60) storeId?: string;
}
