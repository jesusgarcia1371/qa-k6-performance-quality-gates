import { Options } from 'k6/options';
import { PROFILE_SLOS } from '../config/env';
import {
  runAuthenticatedShopperJourney,
  runCatalogBrowserJourney,
  runCheckoutBuyerJourney,
  seedWorkloadEnvironment,
  SetupData,
} from '../flows/userJourneys';
import { buildSummaryHandler } from '../metrics/customMetrics';

/**
 * Realistic weighted production workload (~60% Browsers, ~25% Shoppers, ~15% Checkout Buyers).
 */
export const options: Options = {
  scenarios: {
    catalog_browsers: {
      executor: 'ramping-vus',
      exec: 'catalogBrowser',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 10 },
        { duration: '25s', target: 10 },
        { duration: '10s', target: 0 },
      ],
    },
    authenticated_shoppers: {
      executor: 'ramping-vus',
      exec: 'authenticatedShopper',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 4 },
        { duration: '25s', target: 4 },
        { duration: '10s', target: 0 },
      ],
    },
    checkout_buyers: {
      executor: 'ramping-vus',
      exec: 'checkoutBuyer',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 3 },
        { duration: '25s', target: 3 },
        { duration: '10s', target: 0 },
      ],
    },
  },
  thresholds: PROFILE_SLOS.load,
};

export function setup(): SetupData {
  // Dedicated shoppers so concurrent shoppers & checkout buyers never race on the same basket
  return seedWorkloadEnvironment(16);
}

export function catalogBrowser(data: SetupData): void {
  runCatalogBrowserJourney(data.productIds);
}

export function authenticatedShopper(data: SetupData): void {
  const shopper = data.shoppers[(__VU - 1) % 8];
  runAuthenticatedShopperJourney(shopper, data.productIds);
}

export function checkoutBuyer(data: SetupData): void {
  const shopper = data.shoppers[8 + ((__VU - 1) % 8)];
  runCheckoutBuyerJourney(shopper, data.productIds);
}

export const handleSummary = buildSummaryHandler({
  profile: 'load',
  title: 'Load Test (Weighted Production Mix)',
  description:
    'Realistic multi-persona concurrency (60% catalog browsing, 25% auth & basket CRUD, 15% transactional checkout) gated by strict p95/p99 SLO thresholds.',
});
