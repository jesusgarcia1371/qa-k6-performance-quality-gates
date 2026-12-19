# Capacity & Bottleneck Analysis Report (OWASP Juice Shop v20.5.0)

## 1. Executive Summary

All four performance profiles (**Smoke**, **Load**, **Stress**, and **Spike**) were executed against a containerized **OWASP Juice Shop `v20.5.0`** instance (Node.js runtime + embedded SQLite database) using **Grafana k6 `v2.4.0`**.

All Service Level Objectives (SLOs) passed after remediating an initial test-data inventory depletion issue caught by our automated Quality Gate.

---

## 2. Measured Benchmark Summary

| Profile | Peak VUs | Total Requests | Throughput | p50 Latency | p90 Latency | p95 Latency | Error Rate | SLO Gate |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **SMOKE** | 2 | 105 | 5.7 req/s | 46.5 ms | 107.1 ms | **137.0 ms** | 0.00% | **PASS** |
| **LOAD** | 17 | 1,587 | 33.2 req/s | 27.4 ms | 141.9 ms | **224.7 ms** | 0.00% | **PASS** |
| **STRESS** | 40 | 1,873 | 35.9 req/s | 88.7 ms | 698.6 ms | **1,040.8 ms** | 0.11% | **PASS** |
| **SPIKE** | 35 | 1,299 | 28.1 req/s | 8.9 ms | 799.2 ms | **900.1 ms** | 0.00% | **PASS** |

---

## 3. Key Engineering Findings

### Finding 1: Throughput Saturation Ceiling & Tail-Latency Inflection ("Knee")
Comparing **Load (17 VUs)** against **Stress (40 VUs)** reveals the classic single-instance saturation curve:
* Concurrency increased **2.35×** (`17 → 40 VUs`), yet throughput increased only **8.1%** (`33.2 → 35.9 req/s`).
* Simultaneously, **`p95` tail latency surged 4.6×** (`224.7 ms → 1,040.8 ms`) and **`0.11%`** of write-heavy basket requests returned server errors.
* **Root Cause:** Single-process Node.js event-loop queuing combined with SQLite write-lock serialization during concurrent authenticated `POST /api/BasketItems/` and `POST /rest/user/login` operations.
* **Production Recommendation:** Horizontal scaling (multiple stateless Node.js replicas behind a load balancer) + migrating persistence from embedded SQLite to PostgreSQL with connection pooling would lift throughput beyond ~35 req/s.

### Finding 2: Flash-Sale Spike Absorption & Recovery
Under an abrupt **9× traffic jump** (`4 → 35 VUs` in 5 seconds) in the **Spike** profile:
* Read-heavy catalog browsing sustained **`0.00%` errors** across 1,299 requests.
* Median latency stayed ultra-low (`p50 = 8.9 ms`), while burst queuing pushed `p95` to `900.1 ms` (well within the `1,500 ms` spike SLO) and recovered cleanly once traffic returned to 4 VUs.

### Finding 3: Automated Quality Gate Caught Test-Data Inventory Pollution
During the initial **Load** validation run, the `contract_valid_rate` Quality Gate (`rate > 0.99`) exited with code **`99`** (`98.64%`, `0.80%` HTTP 400 errors).
* **Diagnosis:** `setup()` originally picked the first 12 catalog items indiscriminately, which included low-stock and `limitPerUser: 5`-capped SKUs that started returning `400 Out of stock` mid-run.
* **Remediation:** Updated `seedWorkloadEnvironment()` to query `GET /api/Quantitys/` and select only SKUs with `quantity >= 50 && limitPerUser === null`, eliminating false-positive 400 errors and reducing steady-state Load error rate from `0.80%` to **`0.00%`**.
