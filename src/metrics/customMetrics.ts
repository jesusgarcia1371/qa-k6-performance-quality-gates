import { Counter, Rate, Trend } from 'k6/metrics';

export const catalogSearchDuration = new Trend('catalog_search_duration', true);
export const authLoginDuration = new Trend('auth_login_duration', true);
export const basketFlowDuration = new Trend('basket_flow_duration', true);
export const checkoutFlowDuration = new Trend('checkout_flow_duration', true);

export const businessFlowSuccessRate = new Rate('business_flow_success_rate');
export const contractValidRate = new Rate('contract_valid_rate');

export const ordersCompletedTotal = new Counter('orders_completed_total');
export const basketOperationsTotal = new Counter('basket_operations_total');

export interface ProfileMetadata {
  profile: 'smoke' | 'load' | 'stress' | 'spike';
  title: string;
  description: string;
}

/**
 * Emits a structured JSON summary file per profile (consumed by the HTML Dashboard
 * and GitHub Step Summary generators) while keeping k6's console output clean.
 */
export function buildSummaryHandler(meta: ProfileMetadata) {
  return function handleSummary(data: Record<string, unknown>): Record<string, string> {
    const enriched = {
      meta: {
        ...meta,
        timestamp: new Date().toISOString(),
      },
      ...data,
    };

    return {
      [`/scripts/results/${meta.profile}-summary.json`]: JSON.stringify(enriched, null, 2),
      stdout: buildCompactConsoleSummary(meta, data),
    };
  };
}

interface K6MetricData {
  values?: Record<string, number>;
  thresholds?: Record<string, { ok: boolean }>;
}

function buildCompactConsoleSummary(
  meta: ProfileMetadata,
  data: Record<string, unknown>
): string {
  const metrics = (data.metrics ?? {}) as Record<string, K6MetricData>;
  const reqs = metrics.http_reqs?.values ?? {};
  const dur = metrics.http_req_duration?.values ?? {};
  const fail = metrics.http_req_failed?.values ?? {};

  const thresholdRows: string[] = [];
  for (const [metricName, mData] of Object.entries(metrics)) {
    if (!mData.thresholds) continue;
    for (const [expr, result] of Object.entries(mData.thresholds)) {
      thresholdRows.push(`  ${result.ok ? 'PASS' : 'FAIL'}  ${metricName}: ${expr}`);
    }
  }

  return [
    `\n================ k6 ${meta.title.toUpperCase()} SUMMARY ================`,
    `Requests: ${reqs.count ?? 0} (${(reqs.rate ?? 0).toFixed(1)} req/s) | Error Rate: ${((fail.rate ?? 0) * 100).toFixed(2)}%`,
    `Latency : p50=${(dur.med ?? 0).toFixed(1)}ms | p90=${(dur['p(90)'] ?? 0).toFixed(1)}ms | p95=${(dur['p(95)'] ?? 0).toFixed(1)}ms | max=${(dur.max ?? 0).toFixed(1)}ms`,
    `SLO Quality Gates:`,
    ...thresholdRows,
    `==========================================================\n`,
  ].join('\n');
}
