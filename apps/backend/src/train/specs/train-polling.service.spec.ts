import { Logger } from '@nestjs/common';
import { EventEmitter } from 'events';
import { Direction } from 'src/korail/interfaces/train.interface';
import { KorailService } from 'src/korail/korail.service';
import type { Train } from '../interfaces/train.interface';
import {
  TRAIN_POLL_IDLE_STOP_MS,
  TRAIN_POLL_INTERVAL_MS,
} from '../constants/train.constants';
import { TrainPollingService } from '../runtime/train-polling.service';
import { TrainStreamBroadcasterService } from '../runtime/train-stream-broadcaster.service';

describe('TrainPollingService', () => {
  let korailService: jest.Mocked<Pick<KorailService, 'getTrains'>>;
  let broadcaster: jest.Mocked<
    Pick<
      TrainStreamBroadcasterService,
      | 'publishPollResult'
      | 'getSnapshot'
      | 'setLifecycleHandlers'
      | 'clearSnapshot'
      | 'getSubscriberCount'
    >
  >;
  let service: TrainPollingService;

  beforeEach(() => {
    korailService = {
      getTrains: jest.fn(),
    };
    broadcaster = {
      publishPollResult: jest.fn(),
      getSnapshot: jest.fn(),
      setLifecycleHandlers: jest.fn(),
      clearSnapshot: jest.fn(),
      getSubscriberCount: jest.fn().mockReturnValue(1),
    };
    service = new TrainPollingService(
      korailService as unknown as KorailService,
      broadcaster as unknown as TrainStreamBroadcasterService,
    );
  });

  afterEach(() => {
    service.stop();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('does not poll on module init when no subscribers are connected', async () => {
    jest.useFakeTimers();
    korailService.getTrains.mockResolvedValue([createTrain()]);

    service.onModuleInit();
    await flushPromises();
    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS * 3);
    await flushPromises();

    expect(broadcaster.setLifecycleHandlers).toHaveBeenCalledTimes(1);
    expect(korailService.getTrains).not.toHaveBeenCalled();
  });

  it('starts polling when the first subscriber connects and stops after idle delay when all leave', async () => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const realBroadcaster = new TrainStreamBroadcasterService();
    const onDemandService = new TrainPollingService(
      korailService as unknown as KorailService,
      realBroadcaster,
    );
    korailService.getTrains.mockResolvedValue([createTrain()]);

    onDemandService.onModuleInit();
    expect(korailService.getTrains).not.toHaveBeenCalled();

    const request = new EventEmitter();
    const subscription = realBroadcaster
      .createEventsStream(request)
      .subscribe();

    await flushPromises();
    expect(korailService.getTrains).toHaveBeenCalledTimes(1);
    expect(realBroadcaster.getSnapshot()).toBeDefined();

    request.emit('close');
    subscription.unsubscribe();

    // Still within grace period before idle stop
    jest.advanceTimersByTime(TRAIN_POLL_IDLE_STOP_MS);
    await flushPromises();

    const callsAtStop = korailService.getTrains.mock.calls.length;
    expect(realBroadcaster.getSnapshot()).toBeUndefined();

    // No further polling after idle stop
    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS * 3);
    await flushPromises();
    expect(korailService.getTrains).toHaveBeenCalledTimes(callsAtStop);

    onDemandService.onModuleDestroy();
  });

  it('cancels idle stop when another subscriber reconnects within the grace period', async () => {
    jest.useFakeTimers();
    const realBroadcaster = new TrainStreamBroadcasterService();
    const onDemandService = new TrainPollingService(
      korailService as unknown as KorailService,
      realBroadcaster,
    );
    korailService.getTrains.mockResolvedValue([createTrain()]);

    onDemandService.onModuleInit();

    const firstRequest = new EventEmitter();
    const firstSub = realBroadcaster
      .createEventsStream(firstRequest)
      .subscribe();
    await flushPromises();

    firstRequest.emit('close');
    firstSub.unsubscribe();

    jest.advanceTimersByTime(TRAIN_POLL_IDLE_STOP_MS / 2);
    const secondRequest = new EventEmitter();
    const secondSub = realBroadcaster
      .createEventsStream(secondRequest)
      .subscribe();

    jest.advanceTimersByTime(TRAIN_POLL_IDLE_STOP_MS);
    await flushPromises();

    expect(realBroadcaster.getSnapshot()).toBeDefined();
    expect(korailService.getTrains.mock.calls.length).toBeGreaterThanOrEqual(2);

    secondRequest.emit('close');
    secondSub.unsubscribe();
    onDemandService.onModuleDestroy();
  });

  it('reuses a single in-flight poll and keeps polling on the interval', async () => {
    jest.useFakeTimers();
    let resolveFirstPoll!: (trains: Train[]) => void;

    korailService.getTrains
      .mockImplementationOnce(
        () =>
          new Promise<Train[]>((resolve) => {
            resolveFirstPoll = resolve;
          }),
      )
      .mockResolvedValue([createTrain()]);

    service.start();

    expect(korailService.getTrains).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    expect(korailService.getTrains).toHaveBeenCalledTimes(1);

    resolveFirstPoll([createTrain()]);
    await flushPromises();

    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();

    expect(korailService.getTrains).toHaveBeenCalledTimes(2);
    expect(broadcaster.publishPollResult).toHaveBeenCalledTimes(2);
  });

  it('backs off polling on consecutive failures and resets on recovery', async () => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    korailService.getTrains
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce([createTrain()])
      .mockResolvedValueOnce([createTrain()]);

    service.start();
    await flushPromises();

    // First failure backs off to 10s (2x 5s)
    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    expect(korailService.getTrains).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    expect(korailService.getTrains).toHaveBeenCalledTimes(2);
    expect(broadcaster.publishPollResult).toHaveBeenCalledTimes(1);

    // After recovery, interval resets to 5s
    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    expect(korailService.getTrains).toHaveBeenCalledTimes(3);
    expect(broadcaster.publishPollResult).toHaveBeenCalledTimes(2);
  });

  it('uses time since the position actually changed across stale polls', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-09T00:00:00.000Z'));
    const unchangedTrain = createTrain();
    const movedTrain = createTrain({
      geometry: {
        ...unchangedTrain.geometry,
        latitude: unchangedTrain.geometry.latitude + 0.0089932,
      },
    });
    korailService.getTrains
      .mockResolvedValueOnce([unchangedTrain])
      .mockResolvedValueOnce([unchangedTrain])
      .mockResolvedValueOnce([unchangedTrain])
      .mockResolvedValueOnce([movedTrain]);

    service.start();
    await flushPromises();

    for (let poll = 0; poll < 3; poll += 1) {
      jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
      await flushPromises();
    }

    const latestResult = broadcaster.publishPollResult.mock.calls.at(-1)?.[0];

    expect(latestResult?.batch.trains[0].speedKmh).toBeCloseTo(240, 0);
    expect(latestResult?.batch.polledAt).toBe('2026-03-09T00:00:15.000Z');
  });

  it('keeps an implausible jump unconfirmed until elapsed time is plausible', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-09T00:00:00.000Z'));
    const firstTrain = createTrain();
    const movedTrain = createTrain({
      geometry: {
        ...firstTrain.geometry,
        latitude: firstTrain.geometry.latitude + 0.0089932,
      },
    });
    korailService.getTrains
      .mockResolvedValueOnce([firstTrain])
      .mockResolvedValueOnce([movedTrain])
      .mockResolvedValueOnce([movedTrain])
      .mockResolvedValueOnce([movedTrain]);

    service.start();
    await flushPromises();

    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    expect(
      broadcaster.publishPollResult.mock.calls.at(-1)?.[0].batch.trains[0]
        .speedKmh,
    ).toBeNull();

    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    expect(
      broadcaster.publishPollResult.mock.calls.at(-1)?.[0].batch.trains[0]
        .speedKmh,
    ).toBeNull();

    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    const recoveredResult =
      broadcaster.publishPollResult.mock.calls.at(-1)?.[0];

    expect(recoveredResult?.batch.trains[0].speedKmh).toBeCloseTo(240, 0);
    expect(recoveredResult?.deltas).toHaveLength(1);
    expect(recoveredResult?.deltas[0]).toMatchObject({ type: 'updated' });
  });

  it('rejects a speed above the train type maximum plus tolerance', async () => {
    jest.useFakeTimers();
    const firstTrain = createTrain({ type: 'KTX-이음' });
    const movedTrain = createTrain({
      type: 'KTX-이음',
      geometry: {
        ...firstTrain.geometry,
        // ~0.45 km in 5s = ~324 km/h > 260 * 1.1 (286 km/h)
        latitude: firstTrain.geometry.latitude + 0.00405,
      },
    });
    korailService.getTrains
      .mockResolvedValueOnce([firstTrain])
      .mockResolvedValueOnce([movedTrain]);

    service.start();
    await flushPromises();
    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();

    const result = broadcaster.publishPollResult.mock.calls.at(-1)?.[0];
    expect(result?.batch.trains[0].speedKmh).toBeNull();
  });

  it('computes time-weighted average speed across movement intervals', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-09T00:00:00.000Z'));
    const firstTrain = createTrain();
    const secondTrain = createTrain({
      geometry: {
        ...firstTrain.geometry,
        latitude: firstTrain.geometry.latitude + 0.0024978,
      },
    });
    const thirdTrain = createTrain({
      geometry: {
        ...secondTrain.geometry,
        latitude: secondTrain.geometry.latitude + 0.0037468,
      },
    });
    korailService.getTrains
      .mockResolvedValueOnce([firstTrain])
      .mockResolvedValueOnce([secondTrain])
      .mockResolvedValueOnce([thirdTrain]);

    service.start();
    await flushPromises();
    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();

    const result = broadcaster.publishPollResult.mock.calls.at(-1)?.[0];
    expect(result?.batch.trains[0].speedKmh).toBeCloseTo(250, 0);
  });

  it('marks a train as stopped (0 km/h) after 30s stationary and recovers cleanly on departure', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-09T00:00:00.000Z'));
    const stationTrain = createTrain();
    const movingTrain = createTrain({
      geometry: {
        ...stationTrain.geometry,
        // ~0.25 km in 5s = ~180 km/h
        latitude: stationTrain.geometry.latitude + 0.0022483,
      },
    });
    const departedTrain = createTrain({
      geometry: {
        ...movingTrain.geometry,
        // ~0.125 km in 5s = ~90 km/h after leaving station
        latitude: movingTrain.geometry.latitude + 0.0011241,
      },
    });

    korailService.getTrains
      .mockResolvedValueOnce([stationTrain])
      .mockResolvedValueOnce([movingTrain])
      .mockResolvedValueOnce([movingTrain])
      .mockResolvedValueOnce([movingTrain])
      .mockResolvedValueOnce([movingTrain])
      .mockResolvedValueOnce([movingTrain])
      .mockResolvedValueOnce([movingTrain])
      .mockResolvedValueOnce([movingTrain])
      .mockResolvedValueOnce([departedTrain]);

    service.start();
    await flushPromises();

    // t=5s: moving at ~180 km/h
    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    expect(
      broadcaster.publishPollResult.mock.calls.at(-1)?.[0].batch.trains[0]
        .speedKmh,
    ).toBeCloseTo(180, 0);

    // t=10s..30s: still stationary (< 30s keeps speed, at 30s stationary -> 0 km/h)
    for (let i = 0; i < 6; i += 1) {
      jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
      await flushPromises();
    }
    expect(
      broadcaster.publishPollResult.mock.calls.at(-1)?.[0].batch.trains[0]
        .speedKmh,
    ).toBe(0);

    // t=40s: train departs -> measured from lastSeenAt (5s ago), ~90 km/h
    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    expect(
      broadcaster.publishPollResult.mock.calls.at(-1)?.[0].batch.trains[0]
        .speedKmh,
    ).toBeCloseTo(90, 0);
  });

  it('absorbs a 5s quantization burst without flashing null when the cumulative window is valid', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-09T00:00:00.000Z'));
    // ITX-마음 max speed = 150 km/h
    const t0 = createTrain({ type: 'ITX-마음' });
    // t=10s: moved ~0.33 km in 10s = ~119 km/h
    const t10 = createTrain({
      type: 'ITX-마음',
      geometry: {
        ...t0.geometry,
        latitude: t0.geometry.latitude + 0.00297,
      },
    });
    // t=15s: 5s poll catches 0.25 km = 180 km/h single step (> 150*1.1=165),
    // but 15s window is 0.58 km / 15s = ~139 km/h (valid!)
    const t15 = createTrain({
      type: 'ITX-마음',
      geometry: {
        ...t10.geometry,
        latitude: t10.geometry.latitude + 0.00225,
      },
    });

    korailService.getTrains
      .mockResolvedValueOnce([t0])
      .mockResolvedValueOnce([t0])
      .mockResolvedValueOnce([t10])
      .mockResolvedValueOnce([t15]);

    service.start();
    await flushPromises();
    for (let i = 0; i < 3; i += 1) {
      jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
      await flushPromises();
    }

    const result = broadcaster.publishPollResult.mock.calls.at(-1)?.[0];
    expect(result?.batch.trains[0].speedKmh).toBeCloseTo(139, 0);
  });

  it('recovers immediately after a tunnel jump once normal movement resumes', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-09T00:00:00.000Z'));
    const beforeTunnel = createTrain();
    const afterTunnel = createTrain({
      geometry: {
        ...beforeTunnel.geometry,
        // 5 km sudden jump in 5s -> implausible
        latitude: beforeTunnel.geometry.latitude + 0.045,
      },
    });
    const resumingNormal = createTrain({
      geometry: {
        ...afterTunnel.geometry,
        // 0.25 km in 5s = ~180 km/h from afterTunnel
        latitude: afterTunnel.geometry.latitude + 0.0022483,
      },
    });

    korailService.getTrains
      .mockResolvedValueOnce([beforeTunnel])
      .mockResolvedValueOnce([afterTunnel])
      .mockResolvedValueOnce([resumingNormal]);

    service.start();
    await flushPromises();

    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    expect(
      broadcaster.publishPollResult.mock.calls.at(-1)?.[0].batch.trains[0]
        .speedKmh,
    ).toBeNull();

    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();
    expect(
      broadcaster.publishPollResult.mock.calls.at(-1)?.[0].batch.trains[0]
        .speedKmh,
    ).toBeCloseTo(180, 0);
  });

  it('stops polling cleanly and clears snapshot', async () => {
    jest.useFakeTimers();
    korailService.getTrains.mockResolvedValue([createTrain()]);

    service.start();
    await flushPromises();
    service.stop();

    jest.advanceTimersByTime(TRAIN_POLL_INTERVAL_MS);
    await flushPromises();

    expect(korailService.getTrains).toHaveBeenCalledTimes(1);
    expect(broadcaster.clearSnapshot).toHaveBeenCalled();
  });
});

function createTrain(overrides: Partial<Train> = {}): Train {
  return {
    id: '1',
    type: 'ktx',
    direction: Direction.UP,
    geometry: {
      bearing: 0,
      longitude: 127,
      latitude: 37.5,
    },
    departure: {
      station: { name: '서울', grade: 1 },
      date: new Date('2026-03-09T00:00:00.000Z'),
    },
    arrival: {
      stations: { name: '부산', grade: 1 },
      date: new Date('2026-03-09T03:00:00.000Z'),
    },
    currentStation: { name: '대전', grade: 1 },
    nextStation: { name: '동대구', grade: 1 },
    delay: 0,
    speedKmh: null,
    ...overrides,
  };
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}
