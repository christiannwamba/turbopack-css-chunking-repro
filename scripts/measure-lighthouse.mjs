// Programmatic Lighthouse over HTTP/2 with self-signed cert.
// Usage: node scripts/measure-lighthouse.mjs <algoLabel> [baseUrl] [route] [repeats]
//
// Launches Chromium (Playwright's binary) with --ignore-certificate-errors and
// remote debugging, then runs Lighthouse with REAL (devtools) throttling for
// three network profiles. Reports median FCP, LCP, TBT, perf score,
// render-blocking-resources savings, and unused-CSS savings.
import lighthouse from 'lighthouse'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const algo = process.argv[2] || 'unknown'
const base = process.argv[3] || 'https://localhost:8443'
const route = process.argv[4] || '/plp'
const REPEATS = Number(process.argv[5] || 3)
const PORT = 9222

// devtools (real) throttling per profile.
const PROFILES = {
  broadband: {
    formFactor: 'desktop',
    screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
    throttling: { rttMs: 5, throughputKbps: 100000, requestLatencyMs: 5, downloadThroughputKbps: 100000, uploadThroughputKbps: 50000, cpuSlowdownMultiplier: 1 },
  },
  'mobile-slow4g': {
    formFactor: 'mobile',
    screenEmulation: { mobile: true, width: 412, height: 823, deviceScaleFactor: 2.625, disabled: false },
    throttling: { rttMs: 150, throughputKbps: 1638.4, requestLatencyMs: 150 * 3.75, downloadThroughputKbps: 1638.4 * 0.9, uploadThroughputKbps: 675 * 0.9, cpuSlowdownMultiplier: 4 },
  },
  'highlat-10mbps-200ms': {
    formFactor: 'desktop',
    screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
    throttling: { rttMs: 200, throughputKbps: 10000, requestLatencyMs: 200, downloadThroughputKbps: 10000, uploadThroughputKbps: 5000, cpuSlowdownMultiplier: 1 },
  },
}

const median = (xs) => {
  const s = [...xs].filter((x) => x != null && !Number.isNaN(x)).sort((a, b) => a - b)
  if (!s.length) return null
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// Launch Chromium with remote debugging + ignore cert errors.
const userDataDir = mkdtempSync(join(tmpdir(), 'lh-chrome-'))
const exe = chromium.executablePath()
const chrome = spawn(exe, [
  `--remote-debugging-port=${PORT}`,
  '--headless=new',
  '--ignore-certificate-errors',
  '--no-first-run',
  '--no-default-browser-check',
  `--user-data-dir=${userDataDir}`,
  'about:blank',
], { stdio: 'ignore' })

await new Promise((r) => setTimeout(r, 2500))

async function runLH(profile) {
  const p = PROFILES[profile]
  const flags = {
    port: PORT,
    output: 'json',
    logLevel: 'error',
    onlyCategories: ['performance'],
    formFactor: p.formFactor,
    screenEmulation: p.screenEmulation,
    throttlingMethod: 'devtools',
    throttling: p.throttling,
    // Ensure cold loads.
    disableStorageReset: false,
  }
  const result = await lighthouse(base + route, flags)
  const lhr = result.lhr
  const a = lhr.audits
  return {
    score: lhr.categories.performance.score,
    fcp: a['first-contentful-paint']?.numericValue ?? null,
    lcp: a['largest-contentful-paint']?.numericValue ?? null,
    tbt: a['total-blocking-time']?.numericValue ?? null,
    speedIndex: a['speed-index']?.numericValue ?? null,
    renderBlockingMs: a['render-blocking-resources']?.numericValue ?? null,
    renderBlockingScore: a['render-blocking-resources']?.score ?? null,
    unusedCssMs: a['unused-css-rules']?.numericValue ?? null,
    unusedCssScore: a['unused-css-rules']?.score ?? null,
  }
}

const out = { algo, base, route, profiles: {} }

try {
  for (const profile of Object.keys(PROFILES)) {
    const runs = []
    for (let i = 0; i < REPEATS; i++) {
      try {
        runs.push(await runLH(profile))
      } catch (e) {
        console.error(`LH run failed (${profile} #${i}):`, e.message)
      }
    }
    if (!runs.length) continue
    out.profiles[profile] = {
      score: median(runs.map((r) => r.score)),
      fcp: median(runs.map((r) => r.fcp)),
      lcp: median(runs.map((r) => r.lcp)),
      tbt: median(runs.map((r) => r.tbt)),
      speedIndex: median(runs.map((r) => r.speedIndex)),
      renderBlockingMs: median(runs.map((r) => r.renderBlockingMs)),
      renderBlockingScore: median(runs.map((r) => r.renderBlockingScore)),
      unusedCssMs: median(runs.map((r) => r.unusedCssMs)),
      runs,
    }
  }
} finally {
  chrome.kill('SIGKILL')
}

console.log(`\n=== Lighthouse  algo=${algo}  route=${route} (devtools throttling) ===`)
const table = Object.entries(out.profiles).map(([profile, m]) => ({
  profile,
  perfScore: m.score != null ? Math.round(m.score * 100) : null,
  FCP: m.fcp != null ? Math.round(m.fcp) : null,
  LCP: m.lcp != null ? Math.round(m.lcp) : null,
  TBT: m.tbt != null ? Math.round(m.tbt) : null,
  renderBlockMs: m.renderBlockingMs != null ? Math.round(m.renderBlockingMs) : null,
  unusedCssMs: m.unusedCssMs != null ? Math.round(m.unusedCssMs) : null,
}))
console.table(table)

writeFileSync(`/tmp/perf-lh-${algo}.json`, JSON.stringify(out, null, 2))
console.log(`wrote /tmp/perf-lh-${algo}.json`)
