import { Controller, Get, Param, Query, Req, Sse } from '@nestjs/common';
import type { Request } from 'express';
import type { MessageEvent } from '@nestjs/common';
import type { Observable } from 'rxjs';
import {
  TrainScheduleParamsDto,
  TrainScheduleQueryDto,
} from './dto/train-schedule.dto';
import { TrainStreamBroadcasterService } from './runtime/train-stream-broadcaster.service';
import { TrainService } from './train.service';
import { compactTrainStream } from './utils/compact-train-stream.util';

@Controller('train')
export class TrainController {
  constructor(
    private readonly trainService: TrainService,
    private readonly broadcaster: TrainStreamBroadcasterService,
  ) {}

  @Get()
  public async getTrains() {
    return this.trainService.getTrains();
  }

  @Get(':id/schedule')
  public async getSchedule(
    @Param() params: TrainScheduleParamsDto,
    @Query() query: TrainScheduleQueryDto,
  ) {
    return this.trainService.getSchedule(params.id, query.date);
  }

  @Sse('events')
  public trainEvents(@Req() request: Request): Observable<MessageEvent> {
    return this.broadcaster.createEventsStream(request);
  }

  @Sse('events/compact')
  public compactTrainEvents(@Req() request: Request): Observable<MessageEvent> {
    return compactTrainStream(this.broadcaster.createEventsStream(request));
  }
}
