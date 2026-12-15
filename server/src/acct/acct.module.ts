import { Module } from '@nestjs/common';
import { AcctController } from './acct.controller';
import { AcctService } from './acct.service';

@Module({ controllers: [AcctController], providers: [AcctService] })
export class AcctModule {}
