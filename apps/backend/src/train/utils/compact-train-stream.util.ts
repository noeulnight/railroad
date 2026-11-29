import { isDeepStrictEqual } from 'node:util';
import { defer, map, type Observable } from 'rxjs';
import type { Train } from '../interfaces/train.interface';
import type {
  CompactTrainStreamMessage,
  TrainPatchEventData,
} from '../types/train-compact-stream.type';
import type { TrainStreamMessage } from '../types/train-runtime.type';

export function compactTrainStream(
  events: Observable<TrainStreamMessage>,
): Observable<CompactTrainStreamMessage> {
  return defer(() => {
    const trains = new Map<string, Train>();

    return events.pipe(
      map((event): CompactTrainStreamMessage => {
        if (event.type === 'snapshot') {
          trains.clear();
          for (const train of event.data.trains) trains.set(train.id, train);
          return event;
        }
        if (event.type === 'removed') {
          trains.delete(event.data.id);
          return event;
        }

        const { train, polledAt } = event.data;
        const previous = trains.get(train.id);
        trains.set(train.id, train);
        if (event.type === 'created' || !previous) {
          return { type: 'created', data: { train, polledAt } };
        }

        const changes = Object.fromEntries(
          Object.entries(train).filter(
            ([key, value]) =>
              key !== 'id' &&
              value !== undefined &&
              !isDeepStrictEqual(value, previous[key as keyof Train]),
          ),
        ) as TrainPatchEventData['changes'];
        const unset = Object.keys(previous).filter(
          (key) =>
            key !== 'id' &&
            previous[key as keyof Train] !== undefined &&
            train[key as keyof Train] === undefined,
        ) as NonNullable<TrainPatchEventData['unset']>;

        return {
          type: 'patched',
          data: {
            id: train.id,
            changes,
            ...(unset.length ? { unset } : {}),
            polledAt,
          },
        };
      }),
    );
  });
}
