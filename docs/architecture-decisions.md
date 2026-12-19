# Architecture Decision Records (ADRs)

## ADR-001: Grafana k6 + TypeScript Over Apache JMeter

- **Status:** Accepted
- **Context:** Traditional GUI-driven XML load scripts (JMeter `.jmx`) are difficult to code-review in pull requests, noisy in Git diffs, and heavy on RAM in CI runners.
- **Decision:** Author all load profiles in modular **TypeScript** bundled via `esbuild` and executed in **Grafana k6** (`grafana/k6:latest`).
- **Consequences:**
  - *Pros:* Version-controlled code reviews, strict TypeScript type safety (`@types/k6`), Go-powered high concurrency with low CI memory footprint, and native pass/fail SLO `thresholds` built into exit codes.
  - *Trade-offs:* Requires a 10ms `esbuild` bundle step prior to container execution.

---

## ADR-002: Pre-Seeded Shopper Pool in `setup()` Over Per-Iteration Registration

- **Status:** Accepted
- **Context:** Registering a brand-new user account inside every VU iteration floods the database with artificial write locks (`POST /api/Users/`) and distorts latency metrics away from real returning-customer workloads.
- **Decision:** Seed an isolated pool of authenticated shoppers (each with saved shipping address and payment card) once in k6 `setup()`, partitioning shopper indices cleanly between basket shoppers and checkout buyers so concurrent VUs never race on the same basket.
- **Consequences:**
  - *Pros:* Clean separation of test setup from steady-state measurements, deterministic checkout flows, and zero false-positive 400/409 basket collisions.

---

## ADR-003: Gating on `p95` & `p99` Tail Latency Instead of Averages

- **Status:** Accepted
- **Context:** Mean (average) response time hides severe tail latency caused by garbage collection pauses, bcrypt/crypto auth hashing, or SQLite write contention—meaning 1 in 20 users can suffer 2-second freezes while averages look healthy.
- **Decision:** Define all CI Quality Gates around **`p(95)` and `p(99)`** percentiles alongside explicit error rates and JSON payload contract validity under load.

---

## ADR-004: Zero-Dependency Self-Contained HTML Dashboard on GitHub Pages

- **Status:** Accepted
- **Context:** Raw k6 terminal logs disappear once CI logs expire, and requiring reviewers to spin up InfluxDB + Grafana locally creates high friction.
- **Decision:** Export structured JSON summaries from `handleSummary()` per profile and compile them via `scripts/generate-perf-report.mjs` into a zero-dependency dark-themed HTML dashboard with inline SVG percentile charts, auto-deployed to **GitHub Pages** alongside a Markdown table in `$GITHUB_STEP_SUMMARY`.
