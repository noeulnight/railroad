import type { Station } from '../interfaces/station.interface';
import {
  extractStationNameFromKorailPath,
  resolveKorailStation,
} from '../utils/resolve-station.util';

describe('resolveKorailStation', () => {
  const stations: Station[] = [
    {
      name: '여수엑스포',
      grade: 2,
      geometry: { longitude: 127.747, latitude: 34.753 },
    },
    {
      name: '울산',
      grade: 1,
      geometry: { longitude: 129.138, latitude: 35.551 },
    },
    {
      name: '진부',
      grade: 3,
      geometry: { longitude: 128.567, latitude: 37.638 },
    },
    {
      name: '김천구미',
      grade: 2,
      geometry: { longitude: 128.181, latitude: 36.113 },
    },
    {
      name: '김천',
      grade: 2,
      geometry: { longitude: 128.114, latitude: 36.122 },
    },
    {
      name: '경주',
      grade: 2,
      geometry: { longitude: 129.139, latitude: 35.798 },
    },
    {
      name: '판교',
      grade: 3,
      geometry: { longitude: 126.649, latitude: 36.077 },
    },
  ];
  const stationsByName = new Map(
    stations.map((station) => [station.name, station]),
  );

  it('resolves exact matches directly', () => {
    expect(resolveKorailStation('여수엑스포', stationsByName)).toEqual(
      stations[0],
    );
  });

  it('normalizes EXPO English aliases to canonical station objects', () => {
    expect(resolveKorailStation('여수EXPO', stationsByName)).toEqual(
      stations[0],
    );
  });

  it('resolves joined parenthetical station names before stripping', () => {
    expect(resolveKorailStation('김천(구미)', stationsByName)).toEqual(
      stations[3],
    );
  });

  it('strips parenthetical subnames when base station exists', () => {
    expect(resolveKorailStation('울산(통도사)', stationsByName)).toEqual(
      stations[1],
    );
    expect(resolveKorailStation('진부(오대산)', stationsByName)).toEqual(
      stations[2],
    );
    expect(resolveKorailStation('판교(충남)', stationsByName)).toEqual(
      stations[6],
    );
  });

  it('maps known renamed station aliases', () => {
    expect(resolveKorailStation('신경주', stationsByName)).toEqual(stations[5]);
  });

  it('preserves canonicalized fallback name when station is not in catalog', () => {
    expect(resolveKorailStation('미등록(임시)', stationsByName)).toEqual({
      name: '미등록',
    });
    expect(resolveKorailStation('   ', stationsByName)).toBeUndefined();
    expect(resolveKorailStation(undefined, stationsByName)).toBeUndefined();
    expect(resolveKorailStation('접근', stationsByName)).toBeUndefined();
    expect(resolveKorailStation('도착', stationsByName)).toBeUndefined();
  });

  it('ignores trailing Korail movement status tokens in next_stn paths', () => {
    expect(extractStationNameFromKorailPath('서울>접근')).toBe('서울');
    expect(extractStationNameFromKorailPath('오송>도착')).toBe('오송');
    expect(extractStationNameFromKorailPath('접근')).toBeUndefined();
    expect(extractStationNameFromKorailPath('여천>여수EXPO')).toBe('여수EXPO');
  });
});
