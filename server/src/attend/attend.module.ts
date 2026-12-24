import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GeoModule } from '../geo/geo.module';
import { AttendController } from './attend.controller';
import { AttendService } from './attend.service';
import { StaffGuard } from './staff-auth';
import { StaffController } from './staff.controller';
import { StaffService } from './staff.service';

/** 출퇴근 관리: 본사 출/퇴근 관리 메뉴 + 직원(알바) 앱 */
@Module({
  imports: [AuthModule, GeoModule],
  controllers: [AttendController, StaffController],
  providers: [AttendService, StaffService, StaffGuard],
})
export class AttendModule {}
