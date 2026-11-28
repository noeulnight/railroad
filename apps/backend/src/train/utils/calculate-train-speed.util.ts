import {
  TRAIN_EARTH_RADIUS_KM,
  TRAIN_FALLBACK_MAX_SPEED_KMH,
  TRAIN_SPEED_MAX_TOLERANCE_RATIO,
  TRAIN_SPEED_ROUNDING_FACTOR,
  TRAIN_SPEED_STEP_JUMP_RATIO,
} from '../constants/train.constants';
import type { TrainGeometry } from '../interfaces/train.interface';
import type { TrainPositionSample } from '../types/train-runtime.type';

export function hasSameTrainPosition(
  left: TrainGeometry,
  right: TrainGeometry,
): boolean {
  return left.longitude === right.longitude && left.latitude === right.latitude;
}

export function calculateTrainDistanceKm(
  previous: TrainGeometry,
  current: TrainGeometry,
): number {
  const latitudeDelta = degreesToRadians(current.latitude - previous.latitude);
  const longitudeDelta = degreesToRadians(
    current.longitude - previous.longitude,
  );
  const previousLatitude = degreesToRadians(previous.latitude);
  const currentLatitude = degreesToRadians(current.latitude);
  const rawHaversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(previousLatitude) *
      Math.cos(currentLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;
  const haversine = Math.min(1, Math.max(0, rawHaversine));
  const angularDistance =
    2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));

  return TRAIN_EARTH_RADIUS_KM * angularDistance;
}

export function isPlausibleTrainStep(
  previous: TrainGeometry,
  current: TrainGeometry,
  elapsedMilliseconds: number,
  maximumSpeedKmh = TRAIN_FALLBACK_MAX_SPEED_KMH,
): boolean {
  if (elapsedMilliseconds <= 0) {
    return false;
  }

  const distanceKilometers = calculateTrainDistanceKm(previous, current);
  const elapsedHours = elapsedMilliseconds / (60 * 60 * 1_000);
  const speedKmh = distanceKilometers / elapsedHours;

  return (
    Number.isFinite(speedKmh) &&
    speedKmh <= maximumSpeedKmh * TRAIN_SPEED_STEP_JUMP_RATIO
  );
}

export function calculateTrainSpeedKmh(
  previous: TrainGeometry,
  current: TrainGeometry,
  elapsedMilliseconds: number,
  maximumSpeedKmh = TRAIN_FALLBACK_MAX_SPEED_KMH,
): number | null {
  if (elapsedMilliseconds <= 0) {
    return null;
  }

  const distanceKilometers = calculateTrainDistanceKm(previous, current);

  return normalizeSpeedKmh(
    distanceKilometers,
    elapsedMilliseconds,
    maximumSpeedKmh,
  );
}

export function calculateWindowedTrainSpeedKmh(
  samples: readonly TrainPositionSample[],
  maximumSpeedKmh = TRAIN_FALLBACK_MAX_SPEED_KMH,
): number | null {
  if (samples.length < 2) {
    return null;
  }

  let totalDistanceKm = 0;
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1];
    const current = samples[index];
    if (current.observedAt <= previous.observedAt) {
      return null;
    }

    totalDistanceKm += calculateTrainDistanceKm(
      previous.geometry,
      current.geometry,
    );
  }

  const totalElapsedMs =
    samples[samples.length - 1].observedAt - samples[0].observedAt;

  return normalizeSpeedKmh(totalDistanceKm, totalElapsedMs, maximumSpeedKmh);
}

function normalizeSpeedKmh(
  distanceKilometers: number,
  elapsedMilliseconds: number,
  maximumSpeedKmh: number,
): number | null {
  if (elapsedMilliseconds <= 0) {
    return null;
  }

  const elapsedHours = elapsedMilliseconds / (60 * 60 * 1_000);
  const speedKmh = distanceKilometers / elapsedHours;

  if (
    !Number.isFinite(speedKmh) ||
    speedKmh > maximumSpeedKmh * TRAIN_SPEED_MAX_TOLERANCE_RATIO
  ) {
    return null;
  }

  const clampedSpeedKmh = Math.min(speedKmh, maximumSpeedKmh);

  return (
    Math.round(clampedSpeedKmh * TRAIN_SPEED_ROUNDING_FACTOR) /
    TRAIN_SPEED_ROUNDING_FACTOR
  );
}

function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}
