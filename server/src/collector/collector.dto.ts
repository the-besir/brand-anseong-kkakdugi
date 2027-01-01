import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** 맥미니 수집기(the-besir-collector)가 맡는 작업 종류 */
export const COLLECTOR_KINDS = [
  'naver.place-stats',
  'kakao.channel-stats',
  'naver.reviews',
  'naver.review-reply',
  'naver.login',
  'naver.session-check',
  'profile.delete',
  'naver.bizes',
  'instagram.login',
  'instagram.comments',
  'instagram.comment-reply',
  'openub.area',
  'openub.keepalive',
  'openub.comp',
  'openub.login',
  'pos.daily',
  'pos.live',
  'pos.receipts',
  'jette.orders',
] as const;
export type CollectorKind = (typeof COLLECTOR_KINDS)[number];

export class LeaseDto {
  @IsString() @Length(1, 60) worker!: string;
  /** 서버가 모르는 종류(수집기가 더 새 버전)는 거절하지 않고 서비스에서 뺀다 */
  @IsArray()
  @ArrayMaxSize(60)
  @IsString({ each: true })
  kinds!: string[];
  @IsOptional() @IsInt() @Min(1) @Max(10) max?: number;
}

export class DoneDto {
  @IsString() @Length(1, 60) worker!: string;
  @IsObject() result!: Record<string, unknown>;
}

export class FailDto {
  @IsString() @Length(1, 60) worker!: string;
  @IsString() @MaxLength(1000) error!: string;
  @IsOptional() @IsBoolean() retry?: boolean;
  /** 로그인이 풀려서 실패했으면 true: 본사에 알린다 */
  @IsOptional() @IsBoolean() needsLogin?: boolean;
}

export class HeartbeatDto {
  @IsString() @Length(1, 60) worker!: string;
  @IsOptional() @IsString() @MaxLength(30) version?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  profiles?: string[];
}

/** 본사 화면: 맥미니에서 이 계정으로 네이버 로그인 */
/** 계정 화면 '로그인 확인': 맥미니의 그 계정 네이버 로그인이 살아 있는지만 본다 */
export class MacCheckDto {
  @IsString() @Length(2, 60) scope!: string;
}

export class MacLoginDto {
  @IsString() @Length(2, 60) scope!: string;
  /** 어느 계정으로: 네이버(기본) · 인스타 */
  @IsOptional() @IsIn(['naver_place', 'instagram']) kind?:
    'naver_place' | 'instagram';
  /** 창만 열고 사람이 맥미니 화면에서 직접 로그인 */
  @IsOptional() @IsBoolean() manual?: boolean;
}

/** 수집기: 작업 중 사람에게 묻기 (오픈업 인증번호 등) */
export class AskDto {
  @IsString() @Length(1, 60) worker!: string;
  @IsString() @MaxLength(300) question!: string;
}

/** 수집기: 물은 것의 답 받기 */
export class AnswerDto {
  @IsString() @Length(1, 60) worker!: string;
}

/** 본사 화면: 오픈업 로그인 인증번호 */
export class OpenubCodeDto {
  @IsString() @Length(4, 8) code!: string;
}

/** 수집기: 로그인 중 만난 추가 인증(휴대폰 승인 · 인증번호 · 자동입력 방지 문자)을 본사 화면에 띄운다 */
export class ChallengeDto {
  @IsString() @Length(1, 60) worker!: string;
  @IsIn(['approve', 'code', 'captcha']) type!: 'approve' | 'code' | 'captcha';
  /** 보안 확인 그림 (data:image/...;base64) */
  @IsOptional() @IsString() @MaxLength(3_000_000) image?: string;
  @IsOptional() @IsString() @MaxLength(300) message?: string;
}

/** 본사 화면: 추가 인증 답 (자동입력 방지 문자 · 인증번호) */
export class ChallengeAnswerDto {
  @IsString() @Length(1, 40) answer!: string;
}
