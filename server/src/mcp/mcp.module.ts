import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module';
import { AuthModule } from '../auth/auth.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { MktModule } from '../mkt/mkt.module';
import { OfficeModule } from '../office/office.module';
import { SalesModule } from '../sales/sales.module';
import { AiNotesController } from './ai-notes.controller';
import { McpAuthProvider } from './mcp-auth.provider';
import { McpHttp } from './mcp.http';
import { McpTools } from './mcp.tools';

/** AI 연결(MCP 서버). 브랜드의 Claude · ChatGPT 계정에 커넥터로 붙인다 (DESIGN.md 7.6) */
@Module({
  imports: [
    AuthModule,
    SalesModule,
    DashboardModule,
    MktModule,
    ApprovalsModule,
    OfficeModule,
  ],
  controllers: [AiNotesController],
  providers: [McpAuthProvider, McpTools, McpHttp],
  exports: [McpHttp],
})
export class McpModule {}
