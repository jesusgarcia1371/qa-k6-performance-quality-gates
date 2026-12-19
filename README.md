# qa-k6-performance-quality-gates

[![CI](https://github.com/jesusgarcia1371/qa-k6-performance-quality-gates/actions/workflows/perf-pipeline.yml/badge.svg)](https://github.com/jesusgarcia1371/qa-k6-performance-quality-gates/actions/workflows/perf-pipeline.yml)
[![Live Dashboard](https://img.shields.io/badge/Dashboard-Live-7D64FF)](https://jesusgarcia1371.github.io/qa-k6-performance-quality-gates/)

Load and stress testing suite for OWASP Juice Shop using Grafana k6, TypeScript (`esbuild`), and Docker Compose.

- **Latest HTML report (GitHub Pages):** https://jesusgarcia1371.github.io/qa-k6-performance-quality-gates/

## Baseline measurements (Juice Shop v20.5.0)

| Profile | Peak VUs | Requests | Throughput | p50 | p90 | p95 | Errors | Gate |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Smoke | 2 | 105 | 5.7 req/s | 46.5 ms | 107.1 ms | 137.0 ms | 0.00% | PASS |
| Load | 17 | 1,587 | 33.2 req/s | 27.4 ms | 141.9 ms | 224.7 ms | 0.00% | PASS |
| Stress | 40 | 1,873 | 35.9 req/s | 88.7 ms | 698.6 ms | 1,040.8 ms | 0.11% | PASS |
| Spike | 35 | 1,299 | 28.1 req/s | 8.9 ms | 799.2 ms | 900.1 ms | 0.00% | PASS |

## Running locally

No local k6 installation is required; k6 runs inside `grafana/k6:latest` on the same Docker network as Juice Shop.

```bash
npm install
npm run build
npm run app:up

npm run perf:smoke
npm run perf:load
npm run perf:stress
npm run perf:spike

npm run report:build
```

The report generator writes `reports/index.html` from the JSON summaries in `results/`. Tear down containers with `npm run app:down`.

## Workload & profiles

- **Smoke (`src/tests/smoke.ts`):** 2 VUs for 15s checking all three flows and JSON payload structure before larger runs.
- **Load (`src/tests/load.ts`):** Three concurrent k6 scenarios approximating a mixed storefront (~60% catalog browsing/reviews, ~25% login + basket CRUD, ~15% checkout). Shoppers are pre-seeded in `setup()` and partitioned by VU index to avoid basket races.
- **Stress (`src/tests/stress.ts`):** Ramps 10 -> 25 -> 40 VUs to observe where throughput flattens and tail latency spikes.
- **Spike (`src/tests/spike.ts`):** Jumps 4 -> 35 VUs in 5s and drops back to 4 VUs to check burst containment and recovery.

All thresholds live in `src/config/env.ts` (`PROFILE_SLOS`). If a threshold is breached, k6 exits with code `99` and fails the CI job.

## Notes from running against Juice Shop

1. **Test-data inventory cap:** Initial load runs hit ~0.8% HTTP `400` errors because `setup()` grabbed the first 12 products, several of which had low stock or `limitPerUser: 5`. Filtering `GET /api/Quantitys/` for `quantity >= 50 && limitPerUser === null` brought load errors to `0.00%`.
2. **Saturation around ~35 req/s:** Going from 17 VUs (Load) to 40 VUs (Stress) increased throughput by ~8% (`33.2 -> 35.9 req/s`) while `p95` jumped `4.6x` (`224.7 ms -> 1,040.8 ms`), which matches single-process Node.js + SQLite write contention.

## Docs

- [Performance Test Plan](docs/performance-test-plan.md)
- [Capacity & Bottleneck Report](docs/capacity-analysis-report.md)
- [Architecture Decisions](docs/architecture-decisions.md)
