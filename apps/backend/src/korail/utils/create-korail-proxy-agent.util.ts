import type { Agent } from 'node:http';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';

const SOCKS_PROTOCOLS = new Set([
  'socks:',
  'socks4:',
  'socks4a:',
  'socks5:',
  'socks5h:',
]);

const HTTP_PROTOCOLS = new Set(['http:', 'https:']);

export function createKorailProxyAgent(proxyUrl: string): Agent {
  const parsedUrl = new URL(proxyUrl);

  if (SOCKS_PROTOCOLS.has(parsedUrl.protocol)) {
    return new SocksProxyAgent(proxyUrl);
  }

  if (HTTP_PROTOCOLS.has(parsedUrl.protocol)) {
    return new HttpsProxyAgent(proxyUrl);
  }

  throw new Error(`Unsupported Korail proxy protocol: ${parsedUrl.protocol}`);
}
