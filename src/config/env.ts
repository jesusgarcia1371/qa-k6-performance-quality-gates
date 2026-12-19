import type { Threshold } from 'k6/options';

export const BASE_URL = (__ENV.BASE_URL ?? 'http://juice-shop:3000').replace(/\/+$/, '');

export const SEARCH_KEYWORDS = [
  'apple',
  'juice',
  'lemon',
  'banana',
  'smoothie',
  'orange',
  'strawberry',
] as const;

export const PROFILE_SLOS: Record<
  'smoke' | 'load' | 'stress' | 'spike',
  Record<string, Threshold[]>
> = {
  smoke: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<400', 'p(99)<800'],
    catalog_search_duration: ['p(95)<300'],
    auth_login_duration: ['p(95)<500'],
    business_flow_success_rate: ['rate>0.99'],
    contract_valid_rate: ['rate==1.0'],
  },
  load: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<600', 'p(99)<1200'],
    catalog_search_duration: ['p(95)<450'],
    auth_login_duration: ['p(95)<800'],
    basket_flow_duration: ['p(95)<1200'],
    business_flow_success_rate: ['rate>0.98'],
    contract_valid_rate: ['rate>0.99'],
  },
  stress: {
    // Stress profile validates graceful survival at high concurrency (soft SLOs)
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<2000'],
    business_flow_success_rate: ['rate>0.95'],
  },
  spike: {
    // Spike profile validates rapid recovery from sudden Black Friday traffic bursts
    http_req_failed: ['rate<0.03'],
    http_req_duration: ['p(95)<1500'],
    business_flow_success_rate: ['rate>0.96'],
  },
};
