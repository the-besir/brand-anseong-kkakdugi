import { Controller, Get } from '@nestjs/common';
import { Menu } from '../auth/auth.decorators';
import { NewsService } from './news.service';

/** 오늘의 브리핑 뉴스 · 매장 근처 축제 */
@Controller('api/v1/news')
@Menu('brief', 'READ')
export class NewsController {
  constructor(private readonly news: NewsService) {}

  @Get()
  all() {
    return this.news.all();
  }
}
