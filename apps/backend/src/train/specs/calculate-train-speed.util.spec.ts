import type { TrainGeometry } from '../interfaces/train.interface';
import {
  calculateTrainSpeedKmh,
  calculateWindowedTrainSpeedKmh,
  hasSameTrainPosition,
} from '../utils/calculate-train-speed.util';

describe('calculateTrainSpeedKmh', () => {
  const previous: TrainGeometry = {
    longitude: 127,
    latitude: 37.5,
    bearing: 0,
  };

  it('calculates distance over the full elapsed observation time', () => {
    const current = {
      ...previous,
      latitude: previous.latitude + 0.0089932,
    };

    expect(calculateTrainSpeedKmh(previous, current, 15_000)).toBeCloseTo(
      240,
      0,
    );
  });

  it('rejects physically implausible position jumps above tolerance', () => {
    const current = {
      ...previous,
      latitude: previous.latitude + 0.0089932,
    };

    expect(calculateTrainSpeedKmh(previous, current, 5_000)).toBeNull();
  });

  it('clamps minor GPS jitter within 10% tolerance to the train maximum speed', () => {
    // 1.05x of 300 km/h over 10s = 0.875 km (~0.007869 deg latitude)
    const current = {
      ...previous,
      latitude: previous.latitude + 0.007869,
    };

    expect(calculateTrainSpeedKmh(previous, current, 10_000, 300)).toBe(300);
  });

  it('rejects speeds exceeding the train maximum speed plus tolerance', () => {
    const current = {
      ...previous,
      latitude: previous.latitude + 0.0089932,
    };

    // 1 km in 10s = 360 km/h > 300 * 1.1 (330 km/h)
    expect(calculateTrainSpeedKmh(previous, current, 10_000, 300)).toBeNull();
  });

  it('computes time-weighted average speed across irregular intervals', () => {
    // Segment 1: 0.25 km in 5s (180 km/h)
    // Segment 2: 1.00 km in 15s (240 km/h)
    // Total: 1.25 km in 20s = 225 km/h (NOT arithmetic mean 210 km/h)
    const s0 = { geometry: previous, observedAt: 0 };
    const s1 = {
      geometry: { ...previous, latitude: previous.latitude + 0.0022483 },
      observedAt: 5_000,
    };
    const s2 = {
      geometry: { ...previous, latitude: previous.latitude + 0.0112415 },
      observedAt: 20_000,
    };

    expect(calculateWindowedTrainSpeedKmh([s0, s1, s2], 305)).toBeCloseTo(
      225,
      0,
    );
  });

  it('rejects samples without positive elapsed time', () => {
    expect(calculateTrainSpeedKmh(previous, previous, 0)).toBeNull();
  });

  it('compares coordinates without treating bearing changes as movement', () => {
    expect(hasSameTrainPosition(previous, { ...previous, bearing: 180 })).toBe(
      true,
    );
  });
});
