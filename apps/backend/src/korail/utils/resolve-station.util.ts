import type { Station } from '../interfaces/station.interface';

const STATION_NAME_ALIASES: Record<string, string> = {
  여수expo: '여수엑스포',
  신경주: '경주',
};

const NON_STATION_STATUS_TOKENS = new Set([
  '접근',
  '도착',
  '출발',
  '통과',
  '진입',
  '정차',
  '운행',
]);

export function extractStationNameFromKorailPath(
  rawPath: string | undefined,
): string | undefined {
  if (!rawPath) {
    return undefined;
  }

  const segments = rawPath
    .split('>')
    .map((segment) => segment.trim())
    .filter(
      (segment) =>
        segment.length > 0 && !NON_STATION_STATUS_TOKENS.has(segment),
    );

  return segments.pop();
}

export function canonicalizeKorailStationName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed || NON_STATION_STATUS_TOKENS.has(trimmed)) {
    return '';
  }

  const normalizedKey = trimmed.toLowerCase();
  if (STATION_NAME_ALIASES[normalizedKey]) {
    return STATION_NAME_ALIASES[normalizedKey];
  }

  if (/expo/i.test(trimmed)) {
    return trimmed.replace(/expo/gi, '엑스포');
  }

  return trimmed;
}

export function resolveKorailStation(
  rawName: string | undefined,
  stationsByName: Map<string, Station>,
): Station | undefined {
  const trimmed = rawName?.trim();
  if (!trimmed || NON_STATION_STATUS_TOKENS.has(trimmed)) {
    return undefined;
  }

  const direct = stationsByName.get(trimmed);
  if (direct) {
    return direct;
  }

  const canonical = canonicalizeKorailStationName(trimmed);
  const canonicalMatch = stationsByName.get(canonical);
  if (canonicalMatch) {
    return canonicalMatch;
  }

  // Try joining parenthetical text first: e.g. "김천(구미)" -> "김천구미"
  if (canonical.includes('(')) {
    const joinedParens = canonical.replaceAll(/[()\s]+/g, '');
    const joinedMatch = stationsByName.get(joinedParens);
    if (joinedMatch) {
      return joinedMatch;
    }

    // Then strip parenthetical suffix: e.g. "울산(통도사)" -> "울산", "진부(오대산)" -> "진부"
    const strippedParens = canonical.replaceAll(/\([^)]*\)/g, '').trim();
    if (strippedParens) {
      const strippedMatch = stationsByName.get(strippedParens);
      if (strippedMatch) {
        return strippedMatch;
      }

      return { name: strippedParens };
    }
  }

  return { name: canonical };
}
