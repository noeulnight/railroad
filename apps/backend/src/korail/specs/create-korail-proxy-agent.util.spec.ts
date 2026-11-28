import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { createKorailProxyAgent } from '../utils/create-korail-proxy-agent.util';

describe('createKorailProxyAgent', () => {
  it('creates an HttpsProxyAgent for http and https proxy URLs', () => {
    expect(
      createKorailProxyAgent('http://proxy.example.com:8080'),
    ).toBeInstanceOf(HttpsProxyAgent);
    expect(
      createKorailProxyAgent('https://user:pass@proxy.example.com:8443'),
    ).toBeInstanceOf(HttpsProxyAgent);
  });

  it('creates a SocksProxyAgent for socks proxy URLs', () => {
    expect(
      createKorailProxyAgent('socks5://proxy.example.com:1080'),
    ).toBeInstanceOf(SocksProxyAgent);
    expect(
      createKorailProxyAgent('socks5h://user:pass@proxy.example.com:1080'),
    ).toBeInstanceOf(SocksProxyAgent);
  });

  it('throws on unsupported protocols', () => {
    expect(() => createKorailProxyAgent('ftp://proxy.example.com:21')).toThrow(
      'Unsupported Korail proxy protocol: ftp:',
    );
  });
});
