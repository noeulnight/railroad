import { registerAs } from '@nestjs/config';

const DEFAULT_KORAIL_HTTP_TIMEOUT_MS = 10_000;
const DEFAULT_WEBSHARE_PROXY_MODE = 'direct';
const DEFAULT_WEBSHARE_PROXY_PAGE_SIZE = 100;
const DEFAULT_WEBSHARE_PROXY_REFRESH_MS = 30 * 60 * 1_000;

export type WebshareProxyMode = 'direct' | 'backbone';

export const korailConfig = registerAs('korail', () => {
  const rawProxyUrl = process.env.KORAIL_PROXY_URL?.trim();
  const rawWebshareApiKey = process.env.WEBSHARE_API_KEY?.trim();
  const rawCountryCodeIn = process.env.WEBSHARE_PROXY_COUNTRY_CODE_IN?.trim();
  const mode =
    process.env.WEBSHARE_PROXY_MODE === 'backbone'
      ? ('backbone' as const)
      : DEFAULT_WEBSHARE_PROXY_MODE;

  return {
    proxyUrl: rawProxyUrl || undefined,
    httpTimeoutMs: Number(
      process.env.KORAIL_HTTP_TIMEOUT_MS ?? DEFAULT_KORAIL_HTTP_TIMEOUT_MS,
    ),
    webshare: {
      apiKey: rawWebshareApiKey || undefined,
      mode,
      pageSize: Number(
        process.env.WEBSHARE_PROXY_PAGE_SIZE ??
          DEFAULT_WEBSHARE_PROXY_PAGE_SIZE,
      ),
      refreshMs: Number(
        process.env.WEBSHARE_PROXY_REFRESH_MS ??
          DEFAULT_WEBSHARE_PROXY_REFRESH_MS,
      ),
      countryCodeIn: rawCountryCodeIn || undefined,
    },
  };
});
