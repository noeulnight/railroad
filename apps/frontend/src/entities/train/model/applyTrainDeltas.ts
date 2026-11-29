import type { Train, TrainStreamDelta } from "./types";

export function applyTrainDeltas(
  current: Record<string, Train>,
  deltas: TrainStreamDelta[],
): Record<string, Train> {
  const next = { ...current };

  for (const delta of deltas) {
    if (delta.type === "created" || delta.type === "updated") {
      next[delta.data.train.id] = delta.data.train;
    } else if (delta.type === "removed") {
      delete next[delta.data.id];
    } else if (delta.type === "patched") {
      const train = next[delta.data.id];
      if (!train) continue;
      const patched = { ...train, ...delta.data.changes };
      for (const key of delta.data.unset ?? []) Reflect.deleteProperty(patched, key);
      next[delta.data.id] = patched;
    }
  }

  return next;
}
