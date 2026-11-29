import type { Agent } from 'node:http';

export interface WebshareProxyRecord {
  id: string;
  username?: string;
  password?: string;
  proxy_address?: string | null;
  port?: number;
  valid?: boolean;
  country_code?: string;
  city_name?: string;
}

export interface WebshareProxyListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: WebshareProxyRecord[];
}

export interface ProxyLease {
  id: string;
  generation: number;
  label: string;
  axiosConfig: {
    proxy: false;
    httpAgent: Agent;
    httpsAgent: Agent;
  };
}
