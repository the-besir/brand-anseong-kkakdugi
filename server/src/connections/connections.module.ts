import { Module } from '@nestjs/common';
import {
  ConnectionsController,
  MetaOauthController,
} from './connections.controller';
import { ConnectionsService } from './connections.service';

@Module({
  controllers: [ConnectionsController, MetaOauthController],
  providers: [ConnectionsService],
})
export class ConnectionsModule {}
