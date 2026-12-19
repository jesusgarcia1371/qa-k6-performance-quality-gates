import { Options } from 'k6/options';
import { PROFILE_SLOS } from '../config/env';
import {
  runCatalogBrowserJourney,
  seedWorkloadEnvironment,
  SetupData,
} from '../flows/userJourneys';
import { buildSummaryHandler } from '../metrics/customMetrics';

/**
 * Sudden Black Friday / flash-sale traffic burst validating resilience and post-spike recovery.
 */
export const options: Options = {
  stages: [
    { duration: '10s', target: 4 },
    { duration: '5s', target: 35 },
    { duration: '15s', target: 35 },
    { duration: '5s', target: 4 },
    { duration: '10s', target: 4 },
  ],
  thresholds: PROFILE_SLOS.spike,
};

export function setup(): SetupData {
  return seedWorkloadEnvironment(2);
}

export default function (data: SetupData): void {
  runCatalogBrowserJourney(data.productIds);
}

export const handleSummary = buildSummaryHandler({
  profile: 'spike',
  title: 'Spike Test (Sudden Flash-Sale Surge)',
  description:
    'Abrupt 9x traffic surge (4 -> 35 VUs in 5s) followed by return to baseline to verify error containment and latency recovery.',
});
