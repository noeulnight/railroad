import type { Train } from '../interfaces/train.interface';
import type { TrainStreamMessage } from './train-runtime.type';

type TrainFields = Omit<Train, 'id'>;

export type TrainPatchEventData = {
  id: string;
  changes: Partial<TrainFields>;
  unset?: Array<keyof TrainFields>;
  polledAt: string;
};

export type CompactTrainStreamMessage =
  | Exclude<TrainStreamMessage, { type: 'updated' }>
  | { type: 'patched'; data: TrainPatchEventData };
