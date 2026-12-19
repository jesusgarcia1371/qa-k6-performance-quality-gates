# k6 Performance & SLO Quality Gates Framework (TypeScript + Docker + CI/CD)

[![k6 Performance Quality Gates](https://github.com/jesusgarcia1371/qa-k6-performance-quality-gates/actions/workflows/perf-pipeline.yml/badge.svg)](https://github.com/jesusgarcia1371/qa-k6-performance-quality-gates/actions/workflows/perf-pipeline.yml)
[![Live Performance Dashboard](https://img.shields.io/badge/Live_Performance_Dashboard-GitHub_Pages-7D64FF?logo=k6&logoColor=white)](https://jesusgarcia1371.github.io/qa-k6-performance-quality-gates/)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Grafana k6](https://img.shields.io/badge/Grafana_k6-v2.4-7D64FF?logo=k6&logoColor=white)
![Docker](https://img.shields.io/badge/Docker_Compose-Isolated_Network-2496ED?logo=docker&logoColor=white)

> **[View the Live Interactive Performance Dashboard (GitHub Pages)](https://jesusgarcia1371.github.io/qa-k6-performance-quality-gates/)** — auto-generated with inline SVG latency percentile charts (`p50 / p90 / p95 / max`), cross-profile comparisons, and SLO Quality Gate verdicts on every push to `main`.

A shift-left **Performance & Load Engineering Framework** built with **Grafana k6**, **strict TypeScript (`esbuild`)**, **Docker Compose**, and **GitHub Actions**. Rather than running naive single-URL loops, this framework executes **weighted multi-persona e-commerce workloads** against an isolated containerized **OWASP Juice Shop**, enforces automated **`p95`/`p99` SLO Quality Gates** that fail CI on regressions, and publishes an executive HTML performance dashboard + GitHub Step Summary.

---

## Architecture Overview

```mermaid
flowchart LR
  CI["GitHub Actions CI/CD\n(Typecheck + Lint + esbuild Bundle)"] --> Matrix["4 Isolated k6 Matrix Jobs\n(Smoke, Load, Stress, Spike)"]

  subgraph Workloads ["Weighted Multi-Persona Commerce Traffic"]
    B["Catalog Browsers (~60%)\nSearch + Reviews + Contracts"]
    S["Authenticated Shoppers (~25%)\nLogin + Basket CRUD"]
    C["Checkout Buyers (~15%)\nEnd-to-End Order Submission"]
  end

  Matrix --> K6["Grafana k6 Container\n(Custom Trends, Rates & SLO Gates)"]
  K6 --> Workloads
  Workloads --> App["OWASP Juice Shop\n(Docker Bridge Network :3000)"]
  K6 --> JSON["Structured JSON Summaries\n(results/*-summary.json)"]
  JSON --> Dash["Zero-Dependency HTML Dashboard\n(GitHub Pages + CI Step Summary)"]
```

---

## Verified Benchmark Results (OWASP Juice Shop v20.5.0)

| Profile | Peak VUs | Requests | Throughput | p50 | p90 | p95 | Error Rate | SLO Gate |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **SMOKE** | 2 | 105 | 5.7 req/s | 46.5 ms | 107.1 ms | **137.0 ms** | 0.00% | **PASS** |
| **LOAD** | 17 | 1,587 | 33.2 req/s | 27.4 ms | 141.9 ms | **224.7 ms** | 0.00% | **PASS** |
| **STRESS** | 40 | 1,873 | 35.9 req/s | 88.7 ms | 698.6 ms | **1,040.8 ms** | 0.11% | **PASS** |
| **SPIKE** | 35 | 1,299 | 28.1 req/s | 8.9 ms | 799.2 ms | **900.1 ms** | 0.00% | **PASS** |

See [Capacity & Bottleneck Analysis Report](docs/capacity-analysis-report.md) for saturation knee-point interpretation (`33.2 → 35.9 req/s` plateau with `4.6×` tail-latency growth under SQLite/Node.js contention).

---

## 30-Second Quick Start

**Prerequisites:** Node.js `20+` and Docker Desktop (no local k6 binary installation required — k6 runs cleanly via Docker).

```bash
# 1. Install TypeScript tooling & bundle k6 scripts
npm install
npm run build

# 2. Spin up isolated OWASP Juice Shop container (waits until healthy)
npm run app:up

# 3. Run Smoke or Load profile with automated SLO Quality Gates
npm run perf:smoke
npm run perf:load

# 4. Generate interactive HTML dashboard (reports/index.html)
npm run report:build
```

Tear down containers when finished:
```bash
npm run app:down
```

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run app:up` | Starts OWASP Juice Shop via Docker Compose and waits for healthcheck |
| `npm run app:down` | Stops and removes Docker containers |
| `npm run build` | Bundles TypeScript k6 profiles (`src/tests/*.ts` → `dist/*.js`) via `esbuild` |
| `npm run perf:smoke` | Runs 2-VU sanity & contract baseline (`15s`) |
| `npm run perf:load` | Runs weighted 3-persona Load workload (`17 VUs`, `45s`) with strict SLO gates |
| `npm run perf:stress` | Runs progressive Stress ramp (`10 → 25 → 40 VUs`, `50s`) |
| `npm run perf:spike` | Runs abrupt 9× flash-sale Spike surge (`4 → 35 → 4 VUs`, `45s`) |
| `npm run report:build` | Generates `reports/index.html` dashboard & prints Markdown telemetry table |
| `npm run typecheck` | Runs strict TypeScript validation (`tsc --noEmit`) |
| `npm run lint` | Runs ESLint across TypeScript source files |

---

## Performance Engineering Documentation (`docs/`)

* **[Performance Test Plan & Workload Model](docs/performance-test-plan.md):** Persona traffic ratios, think-time pacing, profile shapes, and CI SLO exit thresholds.
* **[Capacity & Bottleneck Analysis Report](docs/capacity-analysis-report.md):** Real measured metrics, throughput ceiling discovery, spike resilience, and test-data root-cause analysis.
* **[Architecture Decision Records (ADRs)](docs/architecture-decisions.md):** Why Grafana k6 + TypeScript over JMeter, why `setup()` shopper pooling, why `p95`/`p99` over averages, and why a zero-dependency GitHub Pages dashboard.

---

## Project Structure

```text
qa-k6-performance-quality-gates/
├── .github/
│   ├── PULL_REQUEST_TEMPLATE.md        # Performance QA PR checklist
│   └── workflows/perf-pipeline.yml     # Typecheck + 4 isolated k6 jobs + live GitHub Pages deploy
├── docs/                               # Test plan, real capacity analysis, ADRs
├── scripts/
│   └── generate-perf-report.mjs        # Builds interactive SVG HTML dashboard + GitHub Step Summary
├── src/
│   ├── config/env.ts                   # Centralized BASE_URL, keywords & SLO threshold presets
│   ├── flows/userJourneys.ts           # setup() shopper pool + 3 weighted commerce journeys
│   ├── metrics/customMetrics.ts        # Custom Trends, Rates, Counters & JSON summary exporter
│   └── tests/                          # smoke.ts, load.ts, stress.ts, spike.ts
├── docker-compose.yml                  # Reproducible Juice Shop + Grafana k6 Docker network
└── tsconfig.json                       # Strict TypeScript with @types/k6
```
