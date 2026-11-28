import { HttpService } from '@nestjs/axios';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type AxiosResponse, isAxiosError } from 'axios';
import type { Agent } from 'node:http';
import { firstValueFrom } from 'rxjs';
import type { WebshareProxyMode } from 'src/config/configs/korail.config';
import {
  KORAIL_PROXY_FAILURE_COOLDOWN_MS,
  KORAIL_PROXY_MAX_ATTEMPTS,
  WEBSHARE_BACKBONE_HOST,
  WEBSHARE_MAX_PAGES,
  WEBSHARE_PROXY_LIST_URL,
} from './constants/korail.constants';
import { KorailUpstreamException } from './exceptions/korail-upstream.exception';
import type {
  ProxyLease,
  WebshareProxyListResponse,
  WebshareProxyRecord,
} from './interfaces/webshare-proxy.interface';
import { createKorailProxyAgent } from './utils/create-korail-proxy-agent.util';

interface ProxyPoolEntry {
  id: string;
  label: string;
  url: string;
  agent: Agent;
  cooldownUntil: number;
}

@Injectable()
export class KorailProxyService implements OnModuleDestroy {
  private readonly logger = new Logger(KorailProxyService.name);
  private readonly webshareApiKey?: string;
  private readonly webshareMode: WebshareProxyMode;
  private readonly websharePageSize: number;
  private readonly webshareRefreshMs: number;
  private readonly webshareCountryCodeIn?: string;
  private readonly staticProxyUrl?: string;

  private pool: ProxyPoolEntry[] = [];
  private nextIndex = 0;
  private lastLoadedAt = 0;
  private refreshPromise?: Promise<void>;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    this.webshareApiKey = this.configService.get<string>(
      'korail.webshare.apiKey',
    );
    this.webshareMode =
      this.configService.get<WebshareProxyMode>('korail.webshare.mode') ??
      'direct';
    this.websharePageSize =
      this.configService.get<number>('korail.webshare.pageSize') ?? 100;
    this.webshareRefreshMs =
      this.configService.get<number>('korail.webshare.refreshMs') ??
      30 * 60 * 1_000;
    this.webshareCountryCodeIn = this.configService.get<string>(
      'korail.webshare.countryCodeIn',
    );
    this.staticProxyUrl = this.configService.get<string>('korail.proxyUrl');

    if (this.webshareApiKey) {
      this.logger.log(
        `Webshare rotating proxy enabled (mode=${this.webshareMode}, refresh=${Math.round(this.webshareRefreshMs / 1000)}s)`,
      );
    } else if (this.staticProxyUrl) {
      this.pool = [this.createStaticEntry(this.staticProxyUrl)];
      this.lastLoadedAt = Date.now();
      this.logger.log(
        `Configured static Korail outbound proxy (${this.pool[0].label})`,
      );
    }
  }

  public onModuleDestroy() {
    this.destroyAgents(this.pool);
    this.pool = [];
  }

  public isEnabled(): boolean {
    return Boolean(this.webshareApiKey || this.staticProxyUrl);
  }

  public async getMaxAttempts(): Promise<number> {
    if (!this.isEnabled()) {
      return 1;
    }

    await this.ensurePoolLoaded();

    return Math.max(1, Math.min(this.pool.length, KORAIL_PROXY_MAX_ATTEMPTS));
  }

  public async acquireLease(
    excludedIds?: ReadonlySet<string>,
  ): Promise<ProxyLease | undefined> {
    if (!this.isEnabled()) {
      return undefined;
    }

    await this.ensurePoolLoaded();

    if (this.pool.length === 0) {
      return undefined;
    }

    const entry = this.selectNextEntry(excludedIds);
    if (!entry) {
      return undefined;
    }

    return {
      id: entry.id,
      label: entry.label,
      axiosConfig: {
        proxy: false,
        httpAgent: entry.agent,
        httpsAgent: entry.agent,
      },
    };
  }

  public reportFailure(proxyId: string) {
    const entry = this.pool.find((item) => item.id === proxyId);
    if (!entry) {
      return;
    }

    entry.cooldownUntil = Date.now() + KORAIL_PROXY_FAILURE_COOLDOWN_MS;
  }

  public reportSuccess(proxyId: string) {
    const entry = this.pool.find((item) => item.id === proxyId);
    if (!entry) {
      return;
    }

    entry.cooldownUntil = 0;
  }

  private async ensurePoolLoaded(): Promise<void> {
    if (!this.webshareApiKey) {
      return;
    }

    const now = Date.now();
    const isFresh =
      this.pool.length > 0 && now - this.lastLoadedAt < this.webshareRefreshMs;
    if (isFresh) {
      return;
    }

    if (!this.refreshPromise) {
      this.refreshPromise = this.refreshWebsharePool().finally(() => {
        this.refreshPromise = undefined;
      });
    }

    await this.refreshPromise;
  }

  private async refreshWebsharePool(): Promise<void> {
    try {
      const records = await this.fetchWebshareProxyRecords();
      const nextEntries = this.buildWebshareEntries(records);

      if (nextEntries.length === 0) {
        throw new Error('Webshare API returned no usable proxies');
      }

      const previousPool = this.pool;
      const retainedAgents = new Set(nextEntries.map((entry) => entry.agent));

      this.pool = nextEntries;
      this.nextIndex = this.nextIndex % nextEntries.length;
      this.lastLoadedAt = Date.now();

      for (const oldEntry of previousPool) {
        if (!retainedAgents.has(oldEntry.agent)) {
          oldEntry.agent.destroy();
        }
      }

      this.logger.log(
        `Loaded ${nextEntries.length} Webshare proxies (mode=${this.webshareMode})`,
      );
    } catch (error: unknown) {
      const detail = isAxiosError(error)
        ? error.response?.status
          ? `status ${error.response.status}`
          : (error.code ?? error.message)
        : error instanceof Error
          ? error.message
          : String(error);

      if (this.pool.length > 0) {
        this.logger.warn(
          `Failed to refresh Webshare proxy list (${detail}); keeping ${this.pool.length} cached proxies`,
        );
        return;
      }

      if (this.staticProxyUrl) {
        this.pool = [this.createStaticEntry(this.staticProxyUrl)];
        this.lastLoadedAt = Date.now();
        this.logger.warn(
          `Failed to load Webshare proxy list (${detail}); falling back to static KORAIL_PROXY_URL`,
        );
        return;
      }

      this.logger.error(`Failed to load Webshare proxy list (${detail})`);
      throw new KorailUpstreamException(
        'Proxy pool is temporarily unavailable.',
      );
    }
  }

  private async fetchWebshareProxyRecords(): Promise<WebshareProxyRecord[]> {
    const records: WebshareProxyRecord[] = [];
    let nextUrl: string | null = WEBSHARE_PROXY_LIST_URL;
    let isFirstPage = true;

    for (let page = 0; page < WEBSHARE_MAX_PAGES && nextUrl; page += 1) {
      const response: AxiosResponse<WebshareProxyListResponse> =
        await firstValueFrom(
          this.httpService.get<WebshareProxyListResponse>(nextUrl, {
            headers: {
              Authorization: `Token ${this.webshareApiKey}`,
              Referer: undefined,
            },
            params: isFirstPage
              ? {
                  mode: this.webshareMode,
                  page: 1,
                  page_size: this.websharePageSize,
                  valid: true,
                  ...(this.webshareCountryCodeIn
                    ? { country_code__in: this.webshareCountryCodeIn }
                    : {}),
                }
              : undefined,
            proxy: false,
          }),
        );

      if (!Array.isArray(response.data?.results)) {
        throw new Error('Unexpected Webshare proxy list payload');
      }

      records.push(...response.data.results);
      nextUrl = response.data.next;
      isFirstPage = false;
    }

    return records;
  }

  private buildWebshareEntries(
    records: WebshareProxyRecord[],
  ): ProxyPoolEntry[] {
    const existingByUrl = new Map(this.pool.map((entry) => [entry.url, entry]));
    const entries: ProxyPoolEntry[] = [];
    const seenUrls = new Set<string>();

    for (const record of records) {
      if (record.valid === false) {
        continue;
      }

      const host =
        this.webshareMode === 'backbone'
          ? record.proxy_address?.trim() || WEBSHARE_BACKBONE_HOST
          : record.proxy_address?.trim();
      const port = record.port;

      if (!host || !port) {
        continue;
      }

      const auth =
        record.username && record.password
          ? `${encodeURIComponent(record.username)}:${encodeURIComponent(record.password)}@`
          : '';
      const url = `http://${auth}${host}:${port}`;

      if (seenUrls.has(url)) {
        continue;
      }
      seenUrls.add(url);

      const existing = existingByUrl.get(url);
      entries.push(
        existing ?? {
          id: record.id || `${host}:${port}`,
          label: `${host}:${port}`,
          url,
          agent: createKorailProxyAgent(url),
          cooldownUntil: 0,
        },
      );
    }

    return entries;
  }

  private createStaticEntry(proxyUrl: string): ProxyPoolEntry {
    const parsed = new URL(proxyUrl);

    return {
      id: 'static',
      label: `${parsed.protocol}//${parsed.host}`,
      url: proxyUrl,
      agent: createKorailProxyAgent(proxyUrl),
      cooldownUntil: 0,
    };
  }

  private selectNextEntry(
    excludedIds?: ReadonlySet<string>,
  ): ProxyPoolEntry | undefined {
    const now = Date.now();
    const poolLength = this.pool.length;
    let fallbackIndex: number | undefined;

    for (let offset = 0; offset < poolLength; offset += 1) {
      const index = (this.nextIndex + offset) % poolLength;
      const candidate = this.pool[index];

      if (excludedIds?.has(candidate.id)) {
        continue;
      }

      if (candidate.cooldownUntil <= now) {
        this.nextIndex = (index + 1) % poolLength;
        return candidate;
      }

      fallbackIndex ??= index;
    }

    if (fallbackIndex !== undefined) {
      this.nextIndex = (fallbackIndex + 1) % poolLength;
      return this.pool[fallbackIndex];
    }

    return undefined;
  }

  private destroyAgents(entries: ProxyPoolEntry[]) {
    for (const entry of entries) {
      entry.agent.destroy();
    }
  }
}
