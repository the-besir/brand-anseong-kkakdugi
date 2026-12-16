import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { CollectorService } from '../collector/collector.service';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { GeoSearch } from './geo-search';
import { OB_CAT, obCover, type OpenubJobParams } from './openub-rules';

/**
 * 오픈업 상권 매출 조회. 오픈업이 로그인 없는 조회를 막아(2026-12, 401) 맥미니 수집기가
 * 오픈업 계정으로 로그인해 둔 브라우저(모든 브랜드 공용 프로필 shared/openub)에서 조회한다.
 * 1) 여기서 위치를 찾고 작업(openub.area)을 넣는다 2) 수집기가 오픈업 원본을 돌려주면
 * CollectorService 가 openub-rules.fromCollector 로 정리해 작업 결과로 남긴다 3) 화면이 작업을 몇 초마다 묻는다
 */
@Injectable()
export class Openub {
  constructor(
    private readonly geo: GeoSearch,
    private readonly jobs: JobsService,
    private readonly collector: CollectorService,
    private readonly prisma: PrismaService,
  ) {}

  /** 매장 이름 · 주소 → 위치를 찾고 맥미니에 조회를 맡긴다 */
  async lookup(q: string) {
    if (!(await this.collector.alive()))
      throw new BadRequestException(
        '맥미니 수집기가 꺼져 있어서 오픈업을 조회할 수 없어요. 맥미니를 확인해 주세요.',
      );
    const hits = await this.geo.search(q);
    const p0 = hits[0];
    if (!p0)
      throw new NotFoundException(
        '위치를 찾지 못했어요. 주소나 "매장명 + 동네"로 다시 넣어 보세요.',
      );
    const params: OpenubJobParams = {
      q,
      place: p0.address,
      isPlace: p0.kind === 'place',
      alts: hits.slice(1, 4).map((h) => h.address),
      lat: p0.lat,
      lng: p0.lng,
      toks: obCover(p0.lat, p0.lng, 160),
      cat: OB_CAT,
    };
    const j = await this.jobs.enqueue(
      'openub.area',
      params as unknown as Prisma.InputJsonValue,
      // 사람이 화면에서 기다리는 일이라 먼저, 다시 시도하지 않는다
      { maxAttempts: 1, priority: 0 },
    );
    return { jobId: j.id, place: p0.address, lat: p0.lat, lng: p0.lng };
  }

  /** 조회 진행 상황 (화면이 몇 초마다 묻는다) */
  async status(jobId: string) {
    const j = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!j || j.kind !== 'openub.area')
      throw new NotFoundException('오픈업 조회 요청을 찾지 못했어요.');
    return { status: j.status, error: j.error, result: j.result };
  }
}
