import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { CalendarModule } from '../calendar/calendar.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { MktModule } from '../mkt/mkt.module';
import { OrdersModule } from '../orders/orders.module';
import { SalesModule } from '../sales/sales.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { ChatTools } from './chat.tools';

/** AI 비서 대화: 서버가 Claude 를 직접 부르고, 본사 데이터는 도구로 읽는다 */
@Module({
  imports: [
    AiModule,
    SalesModule,
    DashboardModule,
    MktModule,
    ApprovalsModule,
    OrdersModule,
    CalendarModule,
  ],
  controllers: [ChatController],
  providers: [ChatService, ChatTools],
})
export class ChatModule {}
