import { Module } from '@nestjs/common';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { GoogleCalendar } from './google-calendar';

@Module({
  controllers: [CalendarController],
  providers: [CalendarService, GoogleCalendar],
  exports: [CalendarService],
})
export class CalendarModule {}
