import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { AuditModule } from './audit/audit.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { StoresModule } from './stores/stores.module';
import { SalesModule } from './sales/sales.module';
import { OrdersModule } from './orders/orders.module';
import { BriefingModule } from './briefing/briefing.module';
import { NoticesModule } from './notices/notices.module';
import { BillingModule } from './billing/billing.module';
import { InspectionsModule } from './inspections/inspections.module';
import { LeadsModule } from './leads/leads.module';
import { ContractsModule } from './contracts/contracts.module';
import { AreasModule } from './areas/areas.module';
import { AcctModule } from './acct/acct.module';
import { AttendModule } from './attend/attend.module';
import { CalendarModule } from './calendar/calendar.module';
import { RoutinesModule } from './routines/routines.module';
import { MktModule } from './mkt/mkt.module';
import { FilesModule } from './files/files.module';
import { CollectorModule } from './collector/collector.module';
import { OfficeModule } from './office/office.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { ApprovalsModule } from './approvals/approvals.module';
import { JobsModule } from './jobs/jobs.module';
import { AiModule } from './ai/ai.module';
import { McpModule } from './mcp/mcp.module';
import { ChatModule } from './chat/chat.module';
import { ConsultModule } from './consult/consult.module';
import { ConnectionsModule } from './connections/connections.module';
import { PosModule } from './pos/pos.module';
import { JetteModule } from './jette/jette.module';
import { AccountModule } from './account/account.module';
import { GeoModule } from './geo/geo.module';
import { CompModule } from './comp/comp.module';
import { VoiceModule } from './voice/voice.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    HealthModule,
    AuditModule,
    NotificationsModule,
    AuthModule,
    UsersModule,
    StoresModule,
    SalesModule,
    OrdersModule,
    BriefingModule,
    NoticesModule,
    BillingModule,
    InspectionsModule,
    LeadsModule,
    ContractsModule,
    AreasModule,
    GeoModule,
    CompModule,
    VoiceModule,
    AcctModule,
    CalendarModule,
    FilesModule,
    CollectorModule,
    OfficeModule,
    MktModule,
    DashboardModule,
    ApprovalsModule,
    JobsModule,
    RoutinesModule,
    AiModule,
    ChatModule,
    ConsultModule,
    McpModule,
    ConnectionsModule,
    PosModule,
    JetteModule,
    AccountModule,
    AttendModule,
  ],
})
export class AppModule {}
