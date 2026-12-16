import { HttpException } from '@nestjs/common';

/**
 * 바깥 서비스(카카오 · 오픈업) 실패. 424 로 보낸다.
 * Cloudtype 앞단이 502 · 503 · 504 응답 본문을 자기 오류 페이지로 바꿔 이유가 화면에 안 보여서다.
 */
export class UpstreamException extends HttpException {
  constructor(message: string) {
    super({ message, error: 'Failed Dependency', statusCode: 424 }, 424);
  }
}
