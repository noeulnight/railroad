import type { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { AxiosResponse } from 'axios';
import { of, Subject, throwError } from 'rxjs';
import { KorailUpstreamException } from '../exceptions/korail-upstream.exception';
import { KorailProxyService } from '../korail-proxy.service';

describe('KorailProxyService', () => {
  let httpService: jest.Mocked<Pick<HttpService, 'get'>>;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    httpService = {
      get: jest.fn(),
    };
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function createService(configValues: Record<string, unknown>) {
    const configService = {
      get: jest.fn((key: string) => configValues[key]),
    } as unknown as ConfigService;

    return new KorailProxyService(
      httpService as unknown as HttpService,
      configService,
    );
  }

  it('returns undefined lease when neither Webshare nor static proxy is configured', async () => {
    const service = createService({});

    expect(service.isEnabled()).toBe(false);
    await expect(service.getMaxAttempts()).resolves.toBe(1);
    await expect(service.acquireLease()).resolves.toBeUndefined();
    expect(httpService.get).not.toHaveBeenCalled();
  });

  it('fetches paginated Webshare proxies and rotates through them in round-robin order', async () => {
    httpService.get
      .mockReturnValueOnce(
        of({
          data: {
            count: 3,
            next: 'https://proxy.webshare.io/api/v2/proxy/list/?mode=direct&page=2',
            previous: null,
            results: [
              {
                id: 'p1',
                proxy_address: '192.0.2.1',
                port: 8001,
                username: 'u1',
                password: 'pw1',
                valid: true,
              },
              {
                id: 'p-invalid',
                proxy_address: '192.0.2.9',
                port: 8009,
                username: 'u9',
                password: 'pw9',
                valid: false,
              },
            ],
          },
        } as AxiosResponse),
      )
      .mockReturnValueOnce(
        of({
          data: {
            count: 3,
            next: null,
            previous: null,
            results: [
              {
                id: 'p2',
                proxy_address: '192.0.2.2',
                port: 8002,
                username: 'u2',
                password: 'pw2',
                valid: true,
              },
              {
                id: 'p3',
                proxy_address: '192.0.2.3',
                port: 8003,
                username: 'u3',
                password: 'pw3',
                valid: true,
              },
            ],
          },
        } as AxiosResponse),
      );

    const service = createService({
      'korail.webshare.apiKey': 'ws-secret-key',
      'korail.webshare.mode': 'direct',
      'korail.webshare.pageSize': 2,
    });

    const first = await service.acquireLease();
    const second = await service.acquireLease();
    const third = await service.acquireLease();
    const fourth = await service.acquireLease();

    expect(httpService.get).toHaveBeenCalledTimes(2);
    expect(httpService.get).toHaveBeenNthCalledWith(
      1,
      'https://proxy.webshare.io/api/v2/proxy/list/',
      expect.objectContaining({
        headers: {
          Authorization: 'Token ws-secret-key',
          Referer: undefined,
        },
        params: {
          mode: 'direct',
          page: 1,
          page_size: 2,
          valid: true,
        },
        proxy: false,
      }),
    );

    expect([first?.id, second?.id, third?.id, fourth?.id]).toEqual([
      'p1',
      'p2',
      'p3',
      'p1',
    ]);
    expect(first?.label).toBe('192.0.2.1:8001');
    expect(first?.axiosConfig.proxy).toBe(false);
    await expect(service.getMaxAttempts()).resolves.toBe(3);

    service.onModuleDestroy();
  });

  it('skips proxies in failure cooldown until healthy ones are exhausted', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-28T00:00:00.000Z'));

    httpService.get.mockReturnValueOnce(
      of({
        data: {
          count: 2,
          next: null,
          previous: null,
          results: [
            { id: 'p1', proxy_address: '192.0.2.1', port: 8001, valid: true },
            { id: 'p2', proxy_address: '192.0.2.2', port: 8002, valid: true },
          ],
        },
      } as AxiosResponse),
    );

    const service = createService({
      'korail.webshare.apiKey': 'ws-key',
    });

    const first = await service.acquireLease();
    expect(first?.id).toBe('p1');

    service.reportFailure('p1');

    const second = await service.acquireLease();
    const third = await service.acquireLease();
    expect(second?.id).toBe('p2');
    expect(third?.id).toBe('p2');

    // After cooldown expires, p1 re-enters rotation
    jest.advanceTimersByTime(60_000);
    const fourth = await service.acquireLease();
    expect(fourth?.id).toBe('p1');

    service.onModuleDestroy();
  });

  it('keeps using the loaded list regardless of elapsed time', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-28T00:00:00.000Z'));

    httpService.get
      .mockReturnValueOnce(
        of({
          data: {
            count: 1,
            next: null,
            previous: null,
            results: [
              { id: 'p1', proxy_address: '192.0.2.1', port: 8001, valid: true },
            ],
          },
        } as AxiosResponse),
      )
      .mockReturnValueOnce(throwError(() => new Error('webshare down')));

    const service = createService({
      'korail.webshare.apiKey': 'ws-key',
    });

    const initial = await service.acquireLease();
    expect(initial?.id).toBe('p1');

    jest.advanceTimersByTime(24 * 60 * 60 * 1_000);
    const afterTimeElapsed = await service.acquireLease();
    expect(afterTimeElapsed?.id).toBe('p1');
    expect(httpService.get).toHaveBeenCalledTimes(1);

    // An authentication failure still attempts a refresh and keeps the old list on failure.
    await expect(
      service.refreshAfterAuthenticationFailure(initial!),
    ).resolves.toBe(false);
    expect((await service.acquireLease())?.id).toBe('p1');
    expect(httpService.get).toHaveBeenCalledTimes(2);

    service.onModuleDestroy();
  });

  it('shares an authentication refresh and ignores failures from an older pool generation', async () => {
    const response = (password: string) =>
      ({
        data: {
          count: 1,
          next: null,
          results: [
            {
              id: 'p1',
              proxy_address: '192.0.2.1',
              port: 8001,
              username: 'user',
              password,
              valid: true,
            },
          ],
        },
      }) as AxiosResponse;
    const refresh = new Subject<AxiosResponse>();
    httpService.get
      .mockReturnValueOnce(of(response('old')))
      .mockReturnValueOnce(refresh);
    const service = createService({ 'korail.webshare.apiKey': 'ws-key' });
    const original = (await service.acquireLease())!;
    const firstRefresh = service.refreshAfterAuthenticationFailure(original);
    const secondRefresh = service.refreshAfterAuthenticationFailure(original);
    expect(httpService.get).toHaveBeenCalledTimes(2);
    refresh.next(response('new'));
    refresh.complete();
    await expect(Promise.all([firstRefresh, secondRefresh])).resolves.toEqual([
      true,
      true,
    ]);
    const updated = (await service.acquireLease())!;
    expect(updated.id).toBe(original.id);
    expect(updated.generation).toBeGreaterThan(original.generation);
    expect(updated.axiosConfig.httpsAgent).not.toBe(
      original.axiosConfig.httpsAgent,
    );
    await expect(
      service.refreshAfterAuthenticationFailure(original),
    ).resolves.toBe(true);
    expect(httpService.get).toHaveBeenCalledTimes(2);
    service.onModuleDestroy();
  });

  it('does not attempt Webshare refresh for a static proxy', async () => {
    const service = createService({
      'korail.proxyUrl': 'http://192.0.2.1:8001',
    });
    const lease = (await service.acquireLease())!;
    await expect(
      service.refreshAfterAuthenticationFailure(lease),
    ).resolves.toBe(false);
    expect(httpService.get).not.toHaveBeenCalled();
    service.onModuleDestroy();
  });

  it('throws KorailUpstreamException when initial Webshare load fails without fallback', async () => {
    httpService.get.mockReturnValueOnce(
      throwError(() => new Error('unauthorized')),
    );

    const service = createService({
      'korail.webshare.apiKey': 'bad-key',
    });

    await expect(service.acquireLease()).rejects.toBeInstanceOf(
      KorailUpstreamException,
    );
  });

  it('uses p.webshare.io host in backbone mode when proxy_address is omitted', async () => {
    httpService.get.mockReturnValueOnce(
      of({
        data: {
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 'b1',
              proxy_address: null,
              port: 80,
              username: 'user-1',
              password: 'secret',
              valid: true,
            },
          ],
        },
      } as AxiosResponse),
    );

    const service = createService({
      'korail.webshare.apiKey': 'ws-key',
      'korail.webshare.mode': 'backbone',
    });

    const lease = await service.acquireLease();
    expect(lease?.label).toBe('p.webshare.io:80');

    service.onModuleDestroy();
  });
});
