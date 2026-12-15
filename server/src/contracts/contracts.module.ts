import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  ContractsController,
  PublicSignController,
} from './contracts.controller';
import { ContractsService } from './contracts.service';

@Module({
  imports: [AuthModule],
  controllers: [ContractsController, PublicSignController],
  providers: [ContractsService],
})
export class ContractsModule {}
