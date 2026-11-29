import { Subject } from 'rxjs';
import { Direction } from 'src/korail/interfaces/train.interface';
import type { Train } from '../interfaces/train.interface';
import type { CompactTrainStreamMessage } from '../types/train-compact-stream.type';
import type { TrainStreamMessage } from '../types/train-runtime.type';
import { compactTrainStream } from '../utils/compact-train-stream.util';

const polledAt = '2026-11-29T12:00:00.000Z';
function createTrain(): Train {
  return {
    id: '1',
    type: 'KTX',
    direction: Direction.DOWN,
    geometry: { bearing: 0, longitude: 127, latitude: 37 },
    departure: {
      station: { name: '서울', grade: 1 },
      date: new Date(polledAt),
    },
    arrival: { stations: { name: '부산', grade: 1 }, date: new Date(polledAt) },
    nextStation: { name: '부산', grade: 1 },
    delay: 5,
    speedKmh: 100,
  };
}

describe('compactTrainStream', () => {
  it('sends only changed fields while retaining the original full event for legacy clients', () => {
    const source = new Subject<TrainStreamMessage>();
    const compact: CompactTrainStreamMessage[] = [];
    const legacy: TrainStreamMessage[] = [];
    source.subscribe((event) => legacy.push(event));
    compactTrainStream(source).subscribe((event) => compact.push(event));
    const train = createTrain();
    source.next({
      type: 'snapshot',
      data: { trains: [train], total: 1, polledAt },
    });
    const updated = {
      ...train,
      departure: { ...train.departure, date: new Date(polledAt) },
      speedKmh: 0,
      delay: 0,
      nextStation: undefined,
    };
    source.next({
      type: 'updated',
      data: { train: updated, previousGeometry: train.geometry, polledAt },
    });
    expect(compact[0]).toBe(legacy[0]);
    expect(compact[1]).toEqual({
      type: 'patched',
      data: {
        id: '1',
        changes: { speedKmh: 0, delay: 0 },
        unset: ['nextStation'],
        polledAt,
      },
    });
    expect(legacy[1]).toMatchObject({
      type: 'updated',
      data: { train: updated, previousGeometry: train.geometry },
    });

    source.next({
      type: 'updated',
      data: {
        train: { ...updated, speedKmh: null },
        previousGeometry: train.geometry,
        polledAt,
      },
    });
    expect(compact[2]).toEqual({
      type: 'patched',
      data: { id: '1', changes: { speedKmh: null }, polledAt },
    });
  });

  it('maintains independent baselines for each subscriber and replaces baselines on snapshots', () => {
    const source = new Subject<TrainStreamMessage>();
    const stream = compactTrainStream(source);
    const first: CompactTrainStreamMessage[] = [];
    const second: CompactTrainStreamMessage[] = [];
    stream.subscribe((event) => first.push(event));
    const train = createTrain();
    source.next({
      type: 'snapshot',
      data: { trains: [train], total: 1, polledAt },
    });
    stream.subscribe((event) => second.push(event));
    const update: TrainStreamMessage = {
      type: 'updated',
      data: {
        train: { ...train, delay: 6 },
        previousGeometry: train.geometry,
        polledAt,
      },
    };
    source.next(update);
    expect(first[1].type).toBe('patched');
    expect(second[0]).toMatchObject({
      type: 'created',
      data: { train: update.data.train },
    });
    source.next({ type: 'snapshot', data: { trains: [], total: 0, polledAt } });
    source.next(update);
    expect(first.at(-1)?.type).toBe('created');
  });

  it('forwards create and remove events and discards removed baselines', () => {
    const source = new Subject<TrainStreamMessage>();
    const events: CompactTrainStreamMessage[] = [];
    compactTrainStream(source).subscribe((event) => events.push(event));
    const train = createTrain();
    source.next({ type: 'created', data: { train, polledAt } });
    source.next({ type: 'removed', data: { id: train.id, polledAt } });
    source.next({
      type: 'updated',
      data: { train, previousGeometry: train.geometry, polledAt },
    });
    expect(events.map((event) => event.type)).toEqual([
      'created',
      'removed',
      'created',
    ]);
  });
});
