import { Options } from 'k6/options';
import { PROFILE_SLOS } from '../config/env';
import {
  runAuthenticatedShopperJourney,
  runCatalogBrowserJourney,
  seedWorkloadEnvironment,
  SetupData,
} from '../flows/userJourneys';
import { buildSummaryHandler } from '../metrics/customMetrics';

/**
 * Progressive concurrency ramp to identify latency inflection ("knee") and saturation limits.
 */
export const options: Options = {
  stages: [
    { duration: '10s', target: 10 },
    { duration: '15s', target: 25 },
    { duration: '15s', target: 40 },
    { duration: '10s', target: 0 },
  ],
  thresholds: PROFILE_SLOS.stress,
};

export function setup(): SetupData {
  return seedWorkloadEnvironment(10);
}

export default function (data: SetupData): void {
  if (__ITER % 4 === 0) {
    const shopper = data.shoppers[(__VU - 1) % data.shoppers.length];
    runAuthenticatedShopperJourney(shopper, data.productIds);
  } else {
    runCatalogBrowserJourney(data.productIds);
  }
}

export const handleSummary = buildSummaryHandler({
  profile: 'stress',
  title: 'Stress Test (Saturation & Breaking-Point Discovery)',
  description:
    'Progressive concurrency ramp from 10 to 40 VUs measuring Node.js/SQLite throughput ceiling, tail-latency growth, and graceful degradation.',
});
