# Performance Test Plan & Workload Model

## 1. Objective

Validate that **OWASP Juice Shop** meets latency, throughput, reliability, and payload contract Service Level Objectives (SLOs) under realistic multi-persona e-commerce load, and enforce automated **shift-left Quality Gates** inside GitHub Actions so performance regressions block merges before reaching production.

---

## 2. Workload Modeling (Weighted Traffic Mix)

Real e-commerce traffic is never uniform. Instead of hammering a single endpoint, the **Load** scenario models three concurrent user personas via k6 `scenarios`:

| Persona | Traffic Share | Concurrency (Load) | Endpoints Exercised | Business Metric |
| :--- | :---: | :---: | :--- | :--- |
| **Catalog Browser** | ~60% | 10 VUs | `GET /rest/products/search`, `GET /rest/products/:id/reviews` | `catalog_search_duration`, `contract_valid_rate` |
| **Authenticated Shopper** | ~25% | 4 VUs | `POST /rest/user/login`, `POST/DELETE /api/BasketItems`, `GET /rest/basket/:id` | `auth_login_duration`, `basket_flow_duration` |
| **Checkout Buyer** | ~15% | 3 VUs | `POST /api/BasketItems`, `POST /rest/basket/:id/checkout` | `checkout_flow_duration`, `orders_completed_total` |

Each VU injects randomized **think time** (`0.4s – 1.5s`) to approximate real human pacing rather than unrealistic zero-delay DDoS loops.

---

## 3. Test Profiles & Execution Cadence

| Profile | Purpose | Traffic Shape | When to Run |
| :--- | :--- | :--- | :--- |
| **Smoke** | Verify scripts, contracts & baseline health | 2 VUs for `15s` | Every PR & pre-load sanity |
| **Load** | Validate production-like weighted SLOs | 3 concurrent scenarios ramping to 17 VUs (`45s`) | Every push / PR to `main` |
| **Stress** | Locate throughput ceiling & tail-latency inflection | Progressive ramp `10 → 25 → 40 VUs` (`50s`) | Release candidates & weekly CI |
| **Spike** | Measure shock absorption & recovery time | `4 → 35 VUs` in `5s`, hold `15s`, return to `4 VUs` (`45s`) | Pre-promotion / flash-sale readiness |

---

## 4. Service Level Objectives (CI Quality Gates)

k6 exits with code `99` (failing CI) if any configured threshold is breached:

* **Smoke Gate:** `http_req_failed < 1%`, `http_req_duration p95 < 400ms`, `p99 < 800ms`, `contract_valid_rate == 100%`.
* **Load Gate:** `http_req_failed < 1%`, `http_req_duration p95 < 600ms`, `p99 < 1200ms`, `catalog_search p95 < 450ms`, `auth_login p95 < 800ms`, `basket_flow p95 < 1200ms`, `business_flow_success_rate > 98%`.
* **Stress Gate:** `http_req_failed < 5%`, `p95 < 2000ms`, `business_flow_success_rate > 95%` (verifies graceful degradation without crashes).
* **Spike Gate:** `http_req_failed < 3%`, `p95 < 1500ms`, `business_flow_success_rate > 96%` (verifies burst containment and recovery).
