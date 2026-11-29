import { HttpService } from '@nestjs/axios';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type AxiosRequestConfig, isAxiosError } from 'axios';
import type { Cache } from 'cache-manager';
import { firstValueFrom } from 'rxjs';
import type { Train } from 'src/train/interfaces/train.interface';
import {
  KORAIL_SCHEDULE_URL,
  KORAIL_STATIONS_CACHE_KEY,
  KORAIL_STATIONS_TTL_MS,
  KORAIL_TRAIN_BBOX,
} from './constants/korail.constants';
import { KorailUpstreamException } from './exceptions/korail-upstream.exception';
import { KorailBaseInterface } from './interfaces/base.interface';
import {
  KorailTimeInfo,
  Schedule,
  TimeInfo,
} from './interfaces/schedule.interface';
import { KorailStation, Station } from './interfaces/station.interface';
import { Direction, KorailTrain } from './interfaces/train.interface';
import { KorailProxyService } from './korail-proxy.service';
import { parseKorailDateTime } from './utils/parse-korail-date-time.util';
import {
  extractStationNameFromKorailPath,
  resolveKorailStation,
} from './utils/resolve-station.util';

@Injectable()
export class KorailService {
  private readonly logger = new Logger(KorailService.name);
  private stationsByName?: Map<string, Station>;
  private stationsFetchPromise?: Promise<Station[]>;

  constructor(
    private readonly httpService: HttpService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private readonly korailProxyService: KorailProxyService,
  ) {}

  public async getStations(): Promise<Station[]> {
    const cached = await this.cacheManager.get<Station[]>(
      KORAIL_STATIONS_CACHE_KEY,
    );
    if (cached) return this.cacheStations(cached);

    if (!this.stationsFetchPromise) {
      this.stationsFetchPromise = this.fetchStations().finally(() => {
        this.stationsFetchPromise = undefined;
      });
    }

    return this.stationsFetchPromise;
  }

  public async getTrains(): Promise<Train[]> {
    const [stations, response] = await Promise.all([
      this.getStations(),
      this.requestUpstream('GET /train', (proxyConfig) =>
        firstValueFrom(
          this.httpService.get<KorailBaseInterface<KorailTrain>>('/train', {
            ...proxyConfig,
            params: { bbox: KORAIL_TRAIN_BBOX },
          }),
        ),
      ),
    ]);

    if (!Array.isArray(response.data?.features)) {
      this.logger.error('Unexpected Korail train response payload');
      throw new KorailUpstreamException();
    }

    const stationsByName = this.getStationsByName(stations);

    return response.data.features.map((feature) => {
      const { properties, geometry } = feature;
      const currentStation = this.findStation(
        properties.now_stn,
        stationsByName,
      );
      const rawNextStation = extractStationNameFromKorailPath(
        properties.next_stn,
      );
      const resolvedNextStation = this.findStation(
        rawNextStation,
        stationsByName,
      );
      const nextStation =
        resolvedNextStation?.name &&
        resolvedNextStation.name !== currentStation?.name
          ? resolvedNextStation
          : undefined;

      return {
        id: properties.trn_no,
        type: properties.trn_case,
        direction: properties.up_dn === 'D' ? Direction.DOWN : Direction.UP,
        geometry: {
          bearing: properties.bearing_v2,
          longitude: geometry.coordinates[0],
          latitude: geometry.coordinates[1],
        },
        departure: {
          station: this.findStation(properties.dpt_stn_nm, stationsByName),
          date: parseKorailDateTime(properties.dpt_pln_dttm),
        },
        arrival: {
          stations: this.findStation(properties.arv_stn_nm, stationsByName),
          date: parseKorailDateTime(properties.arv_pln_dttm),
        },
        currentStation,
        nextStation,
        delay: properties.delay || 0,
        speedKmh: null,
      };
    });
  }

  public async getSchedule(id: string, date: string): Promise<Schedule[]> {
    const [stations, response] = await Promise.all([
      this.getStations().catch((error: unknown) => {
        this.logger.warn(
          `Proceeding with schedule lookup without station metadata: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return [] as Station[];
      }),
      this.requestUpstream('POST TrainSchedule', (proxyConfig) =>
        firstValueFrom(
          this.httpService.post<KorailTimeInfo>(
            KORAIL_SCHEDULE_URL,
            {
              txtRunDt: date,
              txtTrnNo: id,
              Device: 'BH',
              Version: '999999999',
            },
            {
              ...proxyConfig,
              headers: { 'Content-Type': 'multipart/form-data' },
            },
          ),
        ),
      ),
    ]);
    const stationsByName = this.getStationsByName(stations);
    const timeInfos = response.data?.time_infos?.time_info;

    if (!Array.isArray(timeInfos)) {
      return [];
    }

    return timeInfos.map((timeInfo) =>
      this.mapSchedule(timeInfo, stationsByName),
    );
  }

  private async fetchStations(): Promise<Station[]> {
    const response = await this.requestUpstream(
      'GET /data/station',
      (proxyConfig) =>
        firstValueFrom(
          this.httpService.get<KorailBaseInterface<KorailStation>>(
            '/data/station',
            proxyConfig,
          ),
        ),
    );

    if (!Array.isArray(response.data?.features)) {
      this.logger.error('Unexpected Korail station response payload');
      throw new KorailUpstreamException();
    }

    const parsedStations: Station[] = response.data.features
      .filter((data) => data.properties.grade !== null)
      .map((feature) => {
        const geometry = feature.geometry;

        return {
          name: feature.properties.name,
          grade: feature.properties.grade,
          ...(geometry
            ? {
                geometry: {
                  longitude: geometry.coordinates[0],
                  latitude: geometry.coordinates[1],
                },
              }
            : {}),
        };
      });

    await this.cacheManager.set<Station[]>(
      KORAIL_STATIONS_CACHE_KEY,
      parsedStations,
      KORAIL_STATIONS_TTL_MS,
    );

    return this.cacheStations(parsedStations);
  }

  private async requestUpstream<T>(
    label: string,
    operation: (proxyConfig?: AxiosRequestConfig) => Promise<T>,
  ): Promise<T> {
    const maxAttempts = await this.korailProxyService.getMaxAttempts();
    const triedProxyIds = new Set<string>();
    let hasRefreshedAuthentication = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const lease = await this.korailProxyService.acquireLease(triedProxyIds);
      if (lease) {
        triedProxyIds.add(lease.id);
      }

      try {
        const result = await operation(lease?.axiosConfig);
        if (lease) {
          this.korailProxyService.reportSuccess(lease.id);
        }
        return result;
      } catch (error: unknown) {
        if (lease) {
          this.korailProxyService.reportFailure(lease.id);
        }

        const proxyContext = lease ? ` via proxy ${lease.label}` : '';
        const retryContext =
          attempt < maxAttempts
            ? ` (attempt ${attempt}/${maxAttempts}, rotating proxy)`
            : '';

        if (isAxiosError(error)) {
          const status = error.response?.status;
          const detail = status
            ? `status ${status}`
            : (error.code ?? error.message);
          this.logger.error(
            `Korail upstream ${label} failed${proxyContext} (${detail})${retryContext}`,
          );
        } else {
          this.logger.error(
            `Korail upstream ${label} failed${proxyContext}${retryContext}`,
            error instanceof Error ? error.stack : String(error),
          );
        }

        if (
          lease &&
          !hasRefreshedAuthentication &&
          isAxiosError(error) &&
          error.response?.status === 407
        ) {
          hasRefreshedAuthentication = true;
          const refreshed =
            await this.korailProxyService.refreshAfterAuthenticationFailure(
              lease,
            );
          if (refreshed) {
            triedProxyIds.clear();
            // A single-proxy pool must also retry after its credentials change.
            attempt -= 1;
          }
        }
      }
    }

    throw new KorailUpstreamException();
  }

  private cacheStations(stations: Station[]): Station[] {
    this.stationsByName = this.buildStationsByName(stations);

    return stations;
  }

  private getStationsByName(stations: Station[]): Map<string, Station> {
    if (stations.length === 0) {
      return new Map();
    }

    if (!this.stationsByName || this.stationsByName.size !== stations.length) {
      this.stationsByName = this.buildStationsByName(stations);
    }

    return this.stationsByName;
  }

  private buildStationsByName(stations: Station[]): Map<string, Station> {
    const stationsByName = new Map<string, Station>();

    for (const station of stations) {
      const existing = stationsByName.get(station.name);
      if (!existing) {
        stationsByName.set(station.name, station);
        continue;
      }

      const existingHasGeometry = Boolean(existing.geometry);
      const nextHasGeometry = Boolean(station.geometry);
      const existingGrade = existing.grade ?? Number.MAX_SAFE_INTEGER;
      const nextGrade = station.grade ?? Number.MAX_SAFE_INTEGER;

      if (
        (!existingHasGeometry && nextHasGeometry) ||
        (existingHasGeometry === nextHasGeometry && nextGrade < existingGrade)
      ) {
        stationsByName.set(station.name, station);
      }
    }

    return stationsByName;
  }

  private findStation(
    name: string | undefined,
    stationsByName: Map<string, Station>,
  ): Station | undefined {
    return resolveKorailStation(name, stationsByName);
  }

  private mapSchedule(
    timeInfo: TimeInfo,
    stationsByName: Map<string, Station>,
  ): Schedule {
    const stationName =
      timeInfo.h_stop_rs_stn_nm?.trim() || timeInfo.h_stop_rs_stn_cd;
    const station = this.findStation(stationName, stationsByName) ?? {
      name: stationName,
    };
    const baseDate =
      this.parseScheduleDateOnly(timeInfo.h_arv_dt) ??
      this.parseScheduleDateOnly(timeInfo.h_dpt_dt) ??
      new Date();
    const arrivalTime = this.parseScheduleDateTime(
      timeInfo.h_arv_dt,
      timeInfo.h_arv_tm,
    );
    const departureTime = this.parseScheduleDateTime(
      timeInfo.h_dpt_dt,
      timeInfo.h_dpt_tm,
    );

    return {
      id: timeInfo.h_stop_rs_stn_cd,
      date: arrivalTime ?? departureTime ?? baseDate,
      delay: Number(timeInfo.h_act_arv_dlay_tnum || '0'),
      station,
      arrivalTime,
      departureTime,
    };
  }

  private parseScheduleDateTime(date: string, time: string): Date | undefined {
    if (!/^\d{8}$/.test(date)) return undefined;
    if (!/^\d{6}$/.test(time) || time === '999999') return undefined;

    try {
      return parseKorailDateTime(`${date}${time}`);
    } catch {
      return undefined;
    }
  }

  private parseScheduleDateOnly(date: string): Date | undefined {
    if (!/^\d{8}$/.test(date)) return undefined;

    try {
      return parseKorailDateTime(`${date}000000`);
    } catch {
      return undefined;
    }
  }
}
