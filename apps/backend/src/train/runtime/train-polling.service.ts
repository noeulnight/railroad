import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { KorailService } from 'src/korail/korail.service';
import type { Train } from '../interfaces/train.interface';
import {
  buildTrainSnapshot,
  diffTrains,
  type TrainDelta,
} from '../utils/diff-trains.util';
import {
  calculateTrainSpeedKmh,
  calculateWindowedTrainSpeedKmh,
  hasSameTrainPosition,
  isPlausibleTrainStep,
} from '../utils/calculate-train-speed.util';
import { TrainStreamBroadcasterService } from './train-stream-broadcaster.service';
import type {
  TrainPollResult,
  TrainPositionHistory,
  TrainPositionSample,
} from '../types/train-runtime.type';
import {
  TRAIN_FALLBACK_MAX_SPEED_KMH,
  TRAIN_MAX_SPEED_KMH_BY_TYPE,
  TRAIN_POLL_IDLE_STOP_MS,
  TRAIN_POLL_INTERVAL_MS,
  TRAIN_POLL_MAX_BACKOFF_MS,
  TRAIN_SPEED_SAMPLE_MAX_AGE_MS,
  TRAIN_SPEED_WINDOW_SIZE,
  TRAIN_STOPPED_THRESHOLD_MS,
} from '../constants/train.constants';

const TRAIN_MAX_SPEED_ENTRIES_BY_LENGTH = Object.entries(
  TRAIN_MAX_SPEED_KMH_BY_TYPE,
).sort(([left], [right]) => right.length - left.length);

@Injectable()
export class TrainPollingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TrainPollingService.name);
  private isRunning = false;
  private pollingSessionId = 0;
  private consecutiveFailures = 0;
  private latestSnapshot = new Map<string, Train>();
  private lastPolledAt?: string;
  private pollingPromise?: Promise<void>;
  private pollingPromiseSessionId?: number;
  private pollingTimer?: ReturnType<typeof setTimeout>;
  private idleStopTimer?: ReturnType<typeof setTimeout>;
  private positionSamples = new Map<string, TrainPositionHistory>();

  constructor(
    private readonly korailService: KorailService,
    private readonly broadcaster: TrainStreamBroadcasterService,
  ) {}

  public onModuleInit() {
    this.broadcaster.setLifecycleHandlers({
      onFirstSubscriber: () => this.handleFirstSubscriber(),
      onLastSubscriber: () => this.handleLastSubscriber(),
    });
  }

  public onModuleDestroy() {
    this.stop();
  }

  public start() {
    this.clearIdleStopTimer();

    if (this.isRunning) {
      return;
    }

    this.isRunning = true;
    this.pollingSessionId += 1;
    this.consecutiveFailures = 0;
    this.latestSnapshot = new Map();
    this.lastPolledAt = undefined;
    this.positionSamples = new Map();

    const sessionId = this.pollingSessionId;
    void this.poll(sessionId);
  }

  public stop() {
    this.isRunning = false;
    this.pollingSessionId += 1;
    this.consecutiveFailures = 0;
    this.clearPollingTimer();
    this.clearIdleStopTimer();

    this.latestSnapshot = new Map();
    this.lastPolledAt = undefined;
    this.positionSamples = new Map();
    this.pollingPromise = undefined;
    this.pollingPromiseSessionId = undefined;
    this.broadcaster.clearSnapshot();
  }

  public getSnapshot() {
    return this.broadcaster.getSnapshot();
  }

  private handleFirstSubscriber() {
    this.clearIdleStopTimer();
    this.start();
  }

  private handleLastSubscriber() {
    if (!this.isRunning) {
      return;
    }

    this.clearIdleStopTimer();
    this.idleStopTimer = setTimeout(() => {
      this.idleStopTimer = undefined;

      if (this.broadcaster.getSubscriberCount() === 0) {
        this.logger.log(
          'Stopping train polling because no subscribers are connected',
        );
        this.stop();
      }
    }, TRAIN_POLL_IDLE_STOP_MS);
  }

  private clearPollingTimer() {
    if (this.pollingTimer) {
      clearTimeout(this.pollingTimer);
      this.pollingTimer = undefined;
    }
  }

  private clearIdleStopTimer() {
    if (this.idleStopTimer) {
      clearTimeout(this.idleStopTimer);
      this.idleStopTimer = undefined;
    }
  }

  private scheduleNextPoll(sessionId: number, delayMs: number) {
    if (!this.isRunning || sessionId !== this.pollingSessionId) {
      return;
    }

    this.clearPollingTimer();
    this.pollingTimer = setTimeout(() => {
      this.pollingTimer = undefined;

      if (!this.isRunning || sessionId !== this.pollingSessionId) {
        return;
      }

      void this.poll(sessionId);
    }, delayMs);
  }

  private getNextFailureDelayMs(): number {
    return Math.min(
      TRAIN_POLL_INTERVAL_MS * 2 ** this.consecutiveFailures,
      TRAIN_POLL_MAX_BACKOFF_MS,
    );
  }

  private poll(sessionId: number): Promise<void> {
    if (this.pollingPromise && this.pollingPromiseSessionId === sessionId) {
      return this.pollingPromise;
    }

    let nextDelayMs = TRAIN_POLL_INTERVAL_MS;
    const pollingPromise = this.runPoll(sessionId)
      .then(() => {
        if (sessionId === this.pollingSessionId) {
          this.consecutiveFailures = 0;
          nextDelayMs = TRAIN_POLL_INTERVAL_MS;
        }
      })
      .catch((error: unknown) => {
        if (sessionId === this.pollingSessionId) {
          this.consecutiveFailures += 1;
          nextDelayMs = this.getNextFailureDelayMs();
        }
        this.logger.error(
          `Failed to poll trains (retry in ${nextDelayMs}ms)`,
          error instanceof Error ? error.stack : String(error),
        );
      })
      .finally(() => {
        if (this.pollingPromise === pollingPromise) {
          this.pollingPromise = undefined;
          this.pollingPromiseSessionId = undefined;
        }

        this.scheduleNextPoll(sessionId, nextDelayMs);
      });

    this.pollingPromise = pollingPromise;
    this.pollingPromiseSessionId = sessionId;

    return pollingPromise;
  }

  private async runPoll(sessionId: number): Promise<void> {
    const trains = await this.korailService.getTrains();

    if (sessionId !== this.pollingSessionId) {
      return;
    }

    const result = this.buildPollResult(trains);
    this.latestSnapshot = result.snapshot;
    this.lastPolledAt = result.batch.polledAt;

    this.broadcaster.publishPollResult(result);
  }

  private buildPollResult(trains: Train[]): TrainPollResult {
    const polledAt = new Date().toISOString();
    const trainsWithSpeed = this.attachEstimatedSpeeds(
      trains,
      Date.parse(polledAt),
    );
    const hasPreviousSnapshot = this.lastPolledAt !== undefined;
    const previousSnapshot = this.latestSnapshot;
    const snapshot = buildTrainSnapshot(trainsWithSpeed);
    const deltas: TrainDelta[] = hasPreviousSnapshot
      ? diffTrains(previousSnapshot, trainsWithSpeed, polledAt)
      : [];

    return {
      batch: {
        trains: trainsWithSpeed,
        polledAt,
      },
      snapshot,
      deltas,
      hasPreviousSnapshot,
    };
  }

  private attachEstimatedSpeeds(trains: Train[], observedAt: number): Train[] {
    const activeTrainIds = new Set(trains.map((train) => train.id));
    const trainsWithSpeed = trains.map((train) =>
      this.attachEstimatedSpeed(train, observedAt),
    );

    for (const trainId of this.positionSamples.keys()) {
      if (!activeTrainIds.has(trainId)) {
        this.positionSamples.delete(trainId);
      }
    }

    return trainsWithSpeed;
  }

  private attachEstimatedSpeed(train: Train, observedAt: number): Train {
    const currentSample: TrainPositionSample = {
      geometry: { ...train.geometry },
      observedAt,
    };
    const history = this.positionSamples.get(train.id);

    if (!history || history.samples.length === 0) {
      this.positionSamples.set(train.id, {
        samples: [currentSample],
        lastSeenAt: observedAt,
        speedKmh: null,
      });

      return { ...train, speedKmh: null };
    }

    const previousSample = history.samples[history.samples.length - 1];

    if (hasSameTrainPosition(previousSample.geometry, train.geometry)) {
      const stationaryMs = observedAt - previousSample.observedAt;
      const isStopped = stationaryMs >= TRAIN_STOPPED_THRESHOLD_MS;
      const speedKmh = isStopped ? 0 : history.speedKmh;

      this.positionSamples.set(train.id, {
        samples: isStopped ? [previousSample] : history.samples,
        lastSeenAt: observedAt,
        speedKmh,
      });

      return { ...train, speedKmh };
    }

    const maximumSpeedKmh = this.getMaximumSpeedKmh(train.type);
    const wasStopped = history.speedKmh === 0;
    const effectivePreviousSample: TrainPositionSample = wasStopped
      ? { geometry: previousSample.geometry, observedAt: history.lastSeenAt }
      : previousSample;

    const minTimestamp = observedAt - TRAIN_SPEED_SAMPLE_MAX_AGE_MS;
    const baseSamples = wasStopped
      ? [effectivePreviousSample]
      : history.samples.filter((sample) => sample.observedAt >= minTimestamp);
    const candidateSamples = [...baseSamples, currentSample].slice(
      -TRAIN_SPEED_WINDOW_SIZE,
    );

    const stepPlausible = isPlausibleTrainStep(
      effectivePreviousSample.geometry,
      currentSample.geometry,
      observedAt - effectivePreviousSample.observedAt,
      maximumSpeedKmh,
    );
    const windowedSpeedKmh = stepPlausible
      ? calculateWindowedTrainSpeedKmh(candidateSamples, maximumSpeedKmh)
      : null;

    if (windowedSpeedKmh !== null) {
      this.positionSamples.set(train.id, {
        samples: candidateSamples,
        lastSeenAt: observedAt,
        speedKmh: windowedSpeedKmh,
      });

      return { ...train, speedKmh: windowedSpeedKmh };
    }

    const pendingJump = history.pendingJumpSample;
    if (
      pendingJump &&
      !hasSameTrainPosition(pendingJump.geometry, currentSample.geometry)
    ) {
      const recoveredSpeedKmh = calculateTrainSpeedKmh(
        pendingJump.geometry,
        currentSample.geometry,
        observedAt - pendingJump.observedAt,
        maximumSpeedKmh,
      );

      if (recoveredSpeedKmh !== null) {
        this.positionSamples.set(train.id, {
          samples: [pendingJump, currentSample],
          lastSeenAt: observedAt,
          speedKmh: recoveredSpeedKmh,
        });

        return { ...train, speedKmh: recoveredSpeedKmh };
      }
    }

    const fallbackSpeedKmh =
      !pendingJump && history.speedKmh !== null ? history.speedKmh : null;

    this.positionSamples.set(train.id, {
      ...history,
      lastSeenAt: observedAt,
      speedKmh: fallbackSpeedKmh,
      pendingJumpSample: pendingJump
        ? hasSameTrainPosition(pendingJump.geometry, currentSample.geometry)
          ? pendingJump
          : currentSample
        : currentSample,
    });

    return { ...train, speedKmh: fallbackSpeedKmh };
  }

  private getMaximumSpeedKmh(type: string): number {
    const normalized = type.trim().toUpperCase();
    const direct = TRAIN_MAX_SPEED_KMH_BY_TYPE[normalized];
    if (direct !== undefined) {
      return direct;
    }

    for (const [key, maxSpeed] of TRAIN_MAX_SPEED_ENTRIES_BY_LENGTH) {
      if (normalized.startsWith(key)) {
        return maxSpeed;
      }
    }

    return TRAIN_FALLBACK_MAX_SPEED_KMH;
  }
}
