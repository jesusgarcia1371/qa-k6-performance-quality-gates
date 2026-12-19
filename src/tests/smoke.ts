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

export const options: Options = {
  vus: 2,
  duration: '15s',
  thresholds: PROFILE_SLOS.smoke,
};

export function setup(): SetupData {
  return seedWorkloadEnvironment(4);
}

export default function (data: SetupData): void {
  const shopper = data.shoppers[(__VU - 1) % data.shoppers.length];
  runCatalogBrowserJourney(data.productIds);
  runAuthenticatedShopperJourney(shopper, data.productIds);
  runCheckoutBuyerJourney(shopper, data.productIds);
}

export const handleSummary = buildSummaryHandler({
  profile: 'smoke',
  title: 'Smoke Test (Sanity Baseline)',
  description:
    'Fast 2-VU sanity check validating all 3 commerce journeys, JSON contracts, and baseline latency before full load runs.',
});
