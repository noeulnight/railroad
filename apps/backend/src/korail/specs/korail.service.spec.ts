import type { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { AxiosError, type AxiosResponse } from 'axios';
import type { Cache } from 'cache-manager';
import type { Agent } from 'node:http';
import { of, throwError } from 'rxjs';
import { KorailUpstreamException } from '../exceptions/korail-upstream.exception';
import type { ProxyLease } from '../interfaces/webshare-proxy.interface';
import type { KorailProxyService } from '../korail-proxy.service';
import { KorailService } from '../korail.service';

describe('KorailService', () => {
  let httpService: jest.Mocked<Pick<HttpService, 'get' | 'post'>>;
  let cacheManager: jest.Mocked<Pick<Cache, 'get' | 'set'>>;
  let korailProxyService: jest.Mocked<
    Pick<
      KorailProxyService,
      'getMaxAttempts' | 'acquireLease' | 'reportFailure' | 'reportSuccess'
    >
  >;
  let service: KorailService;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    httpService = {
      get: jest.fn(),
      post: jest.fn(),
    };
    cacheManager = {
      get: jest.fn(),
      set: jest.fn(),
    };
    korailProxyService = {
      getMaxAttempts: jest.fn().mockResolvedValue(1),
      acquireLease: jest.fn().mockResolvedValue(undefined),
      reportFailure: jest.fn(),
      reportSuccess: jest.fn(),
    };
    service = new KorailService(
      httpService as unknown as HttpService,
      cacheManager as unknown as Cache,
      korailProxyService as unknown as KorailProxyService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('maps upstream 403 errors to KorailUpstreamException', async () => {
    cacheManager.get.mockResolvedValue(undefined);
    const forbiddenError = new AxiosError(
      'Request failed with status code 403',
      AxiosError.ERR_BAD_REQUEST,
      undefined,
      undefined,
      { status: 403 } as AxiosResponse,
    );
    httpService.get.mockReturnValue(throwError(() => forbiddenError));

    await expect(service.getStations()).rejects.toBeInstanceOf(
      KorailUpstreamException,
    );
  });

  it('retries with the next rotated proxy when a proxy fails', async () => {
    cacheManager.get.mockResolvedValue(undefined);
    const lease1 = createLease('p1', '192.0.2.1:8001');
    const lease2 = createLease('p2', '192.0.2.2:8002');
    korailProxyService.getMaxAttempts.mockResolvedValue(2);
    korailProxyService.acquireLease
      .mockResolvedValueOnce(lease1)
      .mockResolvedValueOnce(lease2);

    const forbiddenError = new AxiosError(
      'Request failed with status code 403',
      AxiosError.ERR_BAD_REQUEST,
      undefined,
      undefined,
      { status: 403 } as AxiosResponse,
    );

    httpService.get
      .mockReturnValueOnce(throwError(() => forbiddenError))
      .mockReturnValueOnce(
        of({
          data: {
            features: [
              {
                properties: { name: '서울', grade: 0 },
                geometry: { coordinates: [126.9707, 37.5547] },
              },
            ],
          },
        } as AxiosResponse),
      );

    const stations = await service.getStations();

    expect(stations).toHaveLength(1);
    expect(korailProxyService.reportFailure).toHaveBeenCalledWith('p1');
    expect(korailProxyService.reportSuccess).toHaveBeenCalledWith('p2');
    expect(httpService.get).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent station fetches', async () => {
    cacheManager.get.mockResolvedValue(undefined);
    httpService.get.mockReturnValue(
      of({
        data: {
          features: [
            {
              properties: { name: '서울', grade: 0 },
              geometry: { coordinates: [126.9707, 37.5547] },
            },
          ],
        },
      } as AxiosResponse),
    );

    const [first, second] = await Promise.all([
      service.getStations(),
      service.getStations(),
    ]);

    expect(first).toEqual(second);
    expect(httpService.get).toHaveBeenCalledTimes(1);
    expect(cacheManager.set).toHaveBeenCalledTimes(1);
  });

  it('throws KorailUpstreamException when train payload is malformed', async () => {
    cacheManager.get.mockResolvedValue([{ name: '서울', grade: 0 }]);
    httpService.get.mockReturnValue(
      of({ data: '<html>error</html>' } as AxiosResponse),
    );

    await expect(service.getTrains()).rejects.toBeInstanceOf(
      KorailUpstreamException,
    );
  });

  it('still returns schedule when station metadata lookup fails', async () => {
    cacheManager.get.mockResolvedValue(undefined);
    httpService.get.mockReturnValue(
      throwError(() => new Error('station forbidden')),
    );
    httpService.post.mockReturnValue(
      of({
        data: {
          time_infos: {
            time_info: [
              {
                h_stop_rs_stn_cd: '0001',
                h_stop_rs_stn_nm: '서울',
                h_arv_dt: '20261127',
                h_arv_tm: '999999',
                h_dpt_dt: '20261127',
                h_dpt_tm: '051300',
                h_act_arv_dlay_tnum: '00000',
              },
            ],
          },
        },
      } as AxiosResponse),
    );

    const schedule = await service.getSchedule('001', '20261127');

    expect(schedule).toHaveLength(1);
    expect(schedule[0].station).toEqual({ name: '서울' });
  });
});

function createLease(id: string, label: string): ProxyLease {
  const agent = {} as Agent;

  return {
    id,
    label,
    axiosConfig: {
      proxy: false,
      httpAgent: agent,
      httpsAgent: agent,
    },
  };
}
