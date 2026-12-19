import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const PROFILE_ORDER = ['smoke', 'load', 'stress', 'spike'];

function findSummaryFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findSummaryFiles(full));
    } else if (entry.name.endsWith('-summary.json')) {
      results.push(full);
    }
  }
  return results;
}

function fmtMs(val) {
  if (typeof val !== 'number' || Number.isNaN(val)) return '—';
  return `${val.toFixed(1)} ms`;
}

function fmtPct(rate) {
  if (typeof rate !== 'number' || Number.isNaN(rate)) return '—';
  return `${(rate * 100).toFixed(2)}%`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function extractProfileStats(raw) {
  const meta = raw.meta ?? { profile: 'unknown', title: 'k6 Run', description: '' };
  const m = raw.metrics ?? {};

  const reqs = m.http_reqs?.values ?? {};
  const dur = m.http_req_duration?.values ?? {};
  const fail = m.http_req_failed?.values ?? {};
  const vus = m.vus_max?.values ?? {};
  const biz = m.business_flow_success_rate?.values ?? {};
  const contract = m.contract_valid_rate?.values ?? {};
  const orders = m.orders_completed_total?.values ?? {};

  const thresholds = [];
  for (const [metricName, metricObj] of Object.entries(m)) {
    if (!metricObj?.thresholds) continue;
    for (const [expr, result] of Object.entries(metricObj.thresholds)) {
      thresholds.push({
        metric: metricName,
        expression: expr,
        ok: Boolean(result.ok),
      });
    }
  }

  const customTrends = [
    { key: 'catalog_search_duration', label: 'Catalog Search' },
    { key: 'auth_login_duration', label: 'Auth Login' },
    { key: 'basket_flow_duration', label: 'Basket CRUD Flow' },
    { key: 'checkout_flow_duration', label: 'Checkout Flow' },
  ]
    .filter((t) => m[t.key]?.values)
    .map((t) => ({
      label: t.label,
      avg: m[t.key].values.avg ?? 0,
      med: m[t.key].values.med ?? 0,
      p90: m[t.key].values['p(90)'] ?? 0,
      p95: m[t.key].values['p(95)'] ?? 0,
      max: m[t.key].values.max ?? 0,
    }));

  const allPassed = thresholds.every((t) => t.ok);

  return {
    profile: meta.profile,
    title: meta.title,
    description: meta.description,
    timestamp: meta.timestamp ?? new Date().toISOString(),
    totalRequests: Math.round(reqs.count ?? 0),
    rps: reqs.rate ?? 0,
    maxVus: Math.round(vus.value ?? vus.max ?? 0),
    errorRate: fail.rate ?? 0,
    businessSuccessRate: biz.rate ?? 1,
    contractValidRate: contract.rate ?? 1,
    ordersCompleted: Math.round(orders.count ?? 0),
    latency: {
      avg: dur.avg ?? 0,
      p50: dur.med ?? 0,
      p90: dur['p(90)'] ?? 0,
      p95: dur['p(95)'] ?? 0,
      max: dur.max ?? 0,
    },
    customTrends,
    thresholds,
    allPassed,
  };
}

function buildLatencySvg(latency) {
  const items = [
    { label: 'Avg', value: latency.avg, color: '#38bdf8' },
    { label: 'p50', value: latency.p50, color: '#22c55e' },
    { label: 'p90', value: latency.p90, color: '#f59e0b' },
    { label: 'p95', value: latency.p95, color: '#f97316' },
    { label: 'Max', value: latency.max, color: '#ef4444' },
  ];
  const maxVal = Math.max(...items.map((i) => i.value), 10);
  const barWidth = 340;

  const rows = items
    .map((item, idx) => {
      const y = 14 + idx * 34;
      const w = Math.max(4, Math.round((item.value / maxVal) * barWidth));
      return `
        <text x="0" y="${y + 15}" fill="#94a3b8" font-size="12" font-family="ui-monospace, monospace">${item.label}</text>
        <rect x="44" y="${y}" width="${barWidth}" height="20" rx="5" fill="#1e293b"/>
        <rect x="44" y="${y}" width="${w}" height="20" rx="5" fill="${item.color}"/>
        <text x="${44 + barWidth + 10}" y="${y + 15}" fill="#e2e8f0" font-size="12" font-family="ui-monospace, monospace">${item.value.toFixed(1)} ms</text>
      `;
    })
    .join('');

  return `<svg viewBox="0 0 480 185" width="100%" height="185" role="img" aria-label="HTTP latency percentiles chart">${rows}</svg>`;
}

function buildHtml(profiles) {
  const overallPassed = profiles.every((p) => p.allPassed);
  const totalReqs = profiles.reduce((acc, p) => acc + p.totalRequests, 0);
  const totalOrders = profiles.reduce((acc, p) => acc + p.ordersCompleted, 0);
  const totalGates = profiles.reduce((acc, p) => acc + p.thresholds.length, 0);
  const passedGates = profiles.reduce(
    (acc, p) => acc + p.thresholds.filter((t) => t.ok).length,
    0
  );
  const latestTs = profiles[0]?.timestamp ?? new Date().toISOString();

  const comparisonRows = profiles
    .map(
      (p) => `
      <tr>
        <td><strong>${escapeHtml(p.profile.toUpperCase())}</strong></td>
        <td>${p.maxVus}</td>
        <td>${p.totalRequests.toLocaleString()}</td>
        <td>${p.rps.toFixed(1)} req/s</td>
        <td>${fmtMs(p.latency.p50)}</td>
        <td>${fmtMs(p.latency.p90)}</td>
        <td><strong>${fmtMs(p.latency.p95)}</strong></td>
        <td>${fmtMs(p.latency.max)}</td>
        <td>${fmtPct(p.errorRate)}</td>
        <td><span class="badge ${p.allPassed ? 'pass' : 'fail'}">${p.allPassed ? 'PASS' : 'FAIL'}</span></td>
      </tr>`
    )
    .join('');

  const profileSections = profiles
    .map((p) => {
      const gateRows = p.thresholds
        .map(
          (t) => `
          <tr>
            <td><code>${escapeHtml(t.metric)}</code></td>
            <td><code>${escapeHtml(t.expression)}</code></td>
            <td><span class="badge ${t.ok ? 'pass' : 'fail'}">${t.ok ? 'PASS' : 'FAIL'}</span></td>
          </tr>`
        )
        .join('');

      const trendRows = p.customTrends
        .map(
          (t) => `
          <tr>
            <td>${escapeHtml(t.label)}</td>
            <td>${fmtMs(t.avg)}</td>
            <td>${fmtMs(t.med)}</td>
            <td>${fmtMs(t.p90)}</td>
            <td><strong>${fmtMs(t.p95)}</strong></td>
            <td>${fmtMs(t.max)}</td>
          </tr>`
        )
        .join('');

      return `
      <section class="card profile-card" id="profile-${escapeHtml(p.profile)}">
        <div class="profile-header">
          <div>
            <h2>${escapeHtml(p.title)}</h2>
            <p class="muted">${escapeHtml(p.description)}</p>
          </div>
          <span class="badge lg ${p.allPassed ? 'pass' : 'fail'}">${p.allPassed ? 'SLO GATES PASSED' : 'SLO GATE BREACHED'}</span>
        </div>

        <div class="kpi-grid">
          <div class="kpi"><span class="kpi-label">Peak VUs</span><span class="kpi-val">${p.maxVus}</span></div>
          <div class="kpi"><span class="kpi-label">Throughput</span><span class="kpi-val">${p.rps.toFixed(1)} req/s</span></div>
          <div class="kpi"><span class="kpi-label">p95 Latency</span><span class="kpi-val">${fmtMs(p.latency.p95)}</span></div>
          <div class="kpi"><span class="kpi-label">Error Rate</span><span class="kpi-val">${fmtPct(p.errorRate)}</span></div>
          <div class="kpi"><span class="kpi-label">Business Success</span><span class="kpi-val">${fmtPct(p.businessSuccessRate)}</span></div>
          <div class="kpi"><span class="kpi-label">Orders Completed</span><span class="kpi-val">${p.ordersCompleted}</span></div>
        </div>

        <div class="two-col">
          <div class="subcard">
            <h3>HTTP Latency Distribution</h3>
            ${buildLatencySvg(p.latency)}
          </div>
          <div class="subcard">
            <h3>SLO Quality Gates</h3>
            <table>
              <thead><tr><th>Metric</th><th>Threshold</th><th>Status</th></tr></thead>
              <tbody>${gateRows}</tbody>
            </table>
          </div>
        </div>

        ${
          trendRows
            ? `<div class="subcard" style="margin-top: 16px;">
                <h3>Business Journey Latency Breakdown</h3>
                <table>
                  <thead><tr><th>Journey</th><th>Avg</th><th>p50</th><th>p90</th><th>p95</th><th>Max</th></tr></thead>
                  <tbody>${trendRows}</tbody>
                </table>
              </div>`
            : ''
        }
      </section>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>k6 Performance Quality Gates Dashboard</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0b1120;
      color: #e2e8f0;
      line-height: 1.5;
    }
    .container { max-width: 1180px; margin: 0 auto; padding: 32px 20px 64px; }
    header {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px;
      border-bottom: 1px solid #1e293b; padding-bottom: 20px; margin-bottom: 24px;
    }
    h1 { margin: 0; font-size: 1.75rem; color: #f8fafc; }
    h2 { margin: 0 0 4px; font-size: 1.25rem; color: #f8fafc; }
    h3 { margin: 0 0 12px; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8; }
    .muted { color: #94a3b8; margin: 0; font-size: 0.92rem; }
    .card {
      background: #111827; border: 1px solid #1e293b; border-radius: 12px;
      padding: 20px 24px; margin-bottom: 24px;
    }
    .subcard {
      background: #0f172a; border: 1px solid #1e293b; border-radius: 10px; padding: 16px;
    }
    .kpi-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 12px; margin: 16px 0 20px;
    }
    .kpi {
      background: #0f172a; border: 1px solid #1e293b; border-radius: 10px;
      padding: 12px 14px; display: flex; flex-direction: column;
    }
    .kpi-label { font-size: 0.78rem; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi-val { font-size: 1.3rem; font-weight: 700; color: #f8fafc; margin-top: 4px; font-family: ui-monospace, monospace; }
    .two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; }
    .profile-header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    th, td { padding: 9px 10px; text-align: left; border-bottom: 1px solid #1e293b; }
    th { color: #94a3b8; font-weight: 600; font-size: 0.78rem; text-transform: uppercase; }
    code { background: #1e293b; padding: 2px 6px; border-radius: 5px; font-size: 0.82rem; color: #bae6fd; }
    .badge {
      display: inline-block; padding: 3px 10px; border-radius: 999px; font-weight: 700;
      font-size: 0.75rem; letter-spacing: 0.04em;
    }
    .badge.lg { padding: 6px 14px; font-size: 0.82rem; }
    .badge.pass { background: rgba(34, 197, 94, 0.16); color: #4ade80; border: 1px solid rgba(34, 197, 94, 0.35); }
    .badge.fail { background: rgba(239, 68, 68, 0.16); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.35); }
    nav { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 20px; }
    nav a {
      text-decoration: none; color: #cbd5e1; background: #1e293b; padding: 6px 14px;
      border-radius: 8px; font-size: 0.86rem; font-weight: 600;
    }
    nav a:hover { background: #334155; color: #ffffff; }
    footer { text-align: center; color: #64748b; font-size: 0.82rem; margin-top: 32px; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>k6 Performance &amp; SLO Quality Gates Dashboard</h1>
        <p class="muted">Target: Dockerized OWASP Juice Shop &bull; Generated: ${escapeHtml(latestTs)}</p>
      </div>
      <span class="badge lg ${overallPassed ? 'pass' : 'fail'}">${overallPassed ? 'ALL QUALITY GATES PASSED' : 'SLO REGRESSION DETECTED'}</span>
    </header>

    <div class="kpi-grid">
      <div class="kpi"><span class="kpi-label">Profiles Executed</span><span class="kpi-val">${profiles.length}</span></div>
      <div class="kpi"><span class="kpi-label">Total HTTP Requests</span><span class="kpi-val">${totalReqs.toLocaleString()}</span></div>
      <div class="kpi"><span class="kpi-label">SLO Gates Passed</span><span class="kpi-val">${passedGates} / ${totalGates}</span></div>
      <div class="kpi"><span class="kpi-label">End-to-End Orders</span><span class="kpi-val">${totalOrders}</span></div>
    </div>

    <nav>
      ${profiles.map((p) => `<a href="#profile-${escapeHtml(p.profile)}">${escapeHtml(p.profile.toUpperCase())}</a>`).join('')}
    </nav>

    <section class="card">
      <h3>Cross-Profile Performance Comparison</h3>
      <div style="overflow-x: auto;">
        <table>
          <thead>
            <tr>
              <th>Profile</th><th>Peak VUs</th><th>Requests</th><th>Throughput</th>
              <th>p50</th><th>p90</th><th>p95</th><th>Max</th><th>Errors</th><th>SLO Gate</th>
            </tr>
          </thead>
          <tbody>${comparisonRows}</tbody>
        </table>
      </div>
    </section>

    ${profileSections}

    <footer>
      Built with Grafana k6 + TypeScript + Docker + GitHub Actions &bull;
      <a href="https://github.com/jesusgarcia1371/qa-k6-performance-quality-gates" style="color:#38bdf8;">View Repository</a>
    </footer>
  </div>
</body>
</html>`;
}

function buildMarkdownSummary(profiles) {
  const lines = [
    '## k6 Performance & SLO Quality Gates Summary',
    '',
    '| Profile | Peak VUs | Requests | Throughput | p50 | p90 | p95 | Error Rate | SLO Gate |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
  ];

  for (const p of profiles) {
    lines.push(
      `| **${p.profile.toUpperCase()}** | ${p.maxVus} | ${p.totalRequests} | ${p.rps.toFixed(1)} req/s | ${fmtMs(p.latency.p50)} | ${fmtMs(p.latency.p90)} | **${fmtMs(p.latency.p95)}** | ${fmtPct(p.errorRate)} | ${p.allPassed ? 'PASS' : 'FAIL'} |`
    );
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}

const inputDir = process.argv[2] ?? 'results';
const outputDir = process.argv[3] ?? 'reports';

const files = findSummaryFiles(inputDir);
if (files.length === 0) {
  console.error(`No *-summary.json files found under "${inputDir}".`);
  process.exit(1);
}

const profiles = files
  .map((file) => extractProfileStats(JSON.parse(fs.readFileSync(file, 'utf-8'))))
  .sort(
    (a, b) =>
      (PROFILE_ORDER.indexOf(a.profile) === -1 ? 99 : PROFILE_ORDER.indexOf(a.profile)) -
      (PROFILE_ORDER.indexOf(b.profile) === -1 ? 99 : PROFILE_ORDER.indexOf(b.profile))
  );

fs.mkdirSync(outputDir, { recursive: true });
const outHtml = path.join(outputDir, 'index.html');
fs.writeFileSync(outHtml, buildHtml(profiles), 'utf-8');
console.log(`Generated interactive performance dashboard: ${outHtml}`);

const markdown = buildMarkdownSummary(profiles);
const summaryPath = process.env.GITHUB_STEP_SUMMARY;
if (summaryPath) {
  fs.appendFileSync(summaryPath, markdown, 'utf-8');
  console.log(`Appended performance telemetry to ${summaryPath}`);
} else {
  console.log(markdown);
}
