import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

export const MEDIA_MIME = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'video/mp4',
  'video/quicktime',
];
/** Supabase 무료 요금제의 파일 하나 상한이 50MB */
export const MAX_UPLOAD = 50 * 1024 * 1024;

export class UploadDto {
  @IsString() @Length(1, 200) name!: string;
  @IsIn(MEDIA_MIME, {
    message:
      'jpg · png · webp · heic 사진이나 mp4 · mov 영상만 올릴 수 있어요.',
  })
  mime!: string;
  @IsInt()
  @Min(1)
  @Max(MAX_UPLOAD, { message: '파일 하나는 50MB까지 올릴 수 있어요.' })
  size!: number;
  @IsOptional() @IsInt() width?: number;
  @IsOptional() @IsInt() height?: number;
}
