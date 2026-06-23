// Playwright cold-load measurement over HTTP/2.
// Usage: node scripts/measure-playwright.mjs <algoLabel> [baseUrl] [route] [repeats]
//
// For the heavy route, under several network profiles, cold load (cache off):
//   FCP (paint), LCP (PerformanceObserver), DCL/load (navigation timing),
//   CSS request count, total CSS transfer bytes, and nextHopProtocol.
// ASSERTS every CSS resource is HTTP/2 (nextHopProtocol === 'h2'); aborts if not.
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'

const algo = process.argv[2] || 'unknown'
const base = process.argv[3] || 'https://localhost:8443'
const route = process.argv[4] || '/plp'
const REPEATS = Number(process.argv[5] || 5)

// down/up in bytes/sec, latency in ms. -1 = no throttle.
const PROFILES = {
  broadband: { downKbps: 100000, upKbps: 50000, latencyMs: 5 },
  'mobile-slow4g': { downKbps: 1500, upKbps: 750, latencyMs: 150 },
  'highlat-10mbps-200ms': { downKbps: 10000, upKbps: 5000, latencyMs: 200 },
}

const median = (xs) => {
  const s = [...xs].filter((x) => x != null && !Number.isNaN(x)).sort((a, b) => a - b)
  if (!s.length) return null
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const initScript = `
  window.__lcp = 0;
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__lcp = e.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch (e) {}
`

async function once(browser, profile) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true })
  await ctx.addInitScript(initScript)
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  const p = PROFILES[profile]
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    downloadThroughput: (p.downKbps * 1024) / 8,
    uploadThroughput: (p.upKbps * 1024) / 8,
    latency: p.latencyMs,
  })

  await page.goto(base + route, { waitUntil: 'load', timeout: 120000 })
  // Give LCP/late resources a moment to settle.
  await page.waitForTimeout(1500)

  const data = await page.evaluate(() => {
    const paints = performance.getEntriesByType('paint')
    const fcp = paints.find((e) => e.name === 'first-contentful-paint')?.startTime ?? null
    const nav = performance.getEntriesByType('navigation')[0] || {}
    const res = performance.getEntriesByType('resource')
    const css = res.filter(
      (r) => r.initiatorType === 'link' || (r.name.includes('.css'))
    ).filter((r) => r.name.includes('.css'))
    const cssBytes = css.reduce((a, r) => a + (r.transferSize || r.encodedBodySize || 0), 0)
    const protos = {}
    for (const r of css) protos[r.nextHopProtocol || '?'] = (protos[r.nextHopProtocol || '?'] || 0) + 1
    return {
      fcp,
      lcp: window.__lcp || null,
      dcl: nav.domContentLoadedEventEnd ?? null,
      load: nav.loadEventEnd ?? null,
      cssCount: css.length,
      cssBytes,
      protos,
    }
  })

  await ctx.close()
  return data
}

const browser = await chromium.launch()
const out = { algo, base, route, profiles: {} }
let protoSeen = {}

for (const profile of Object.keys(PROFILES)) {
  const runs = []
  // 1 warmup (discarded) + REPEATS measured
  await once(browser, profile).catch(() => {})
  for (let i = 0; i < REPEATS; i++) {
    const d = await once(browser, profile)
    runs.push(d)
    for (const k of Object.keys(d.protos)) protoSeen[k] = (protoSeen[k] || 0) + d.protos[k]
  }
  out.profiles[profile] = {
    fcp: median(runs.map((r) => r.fcp)),
    lcp: median(runs.map((r) => r.lcp)),
    dcl: median(runs.map((r) => r.dcl)),
    load: median(runs.map((r) => r.load)),
    cssCount: median(runs.map((r) => r.cssCount)),
    cssKB: median(runs.map((r) => r.cssBytes)) / 1024,
    runs,
  }
}
await browser.close()

// HTTP/2 assertion.
const nonH2 = Object.keys(protoSeen).filter((k) => k !== 'h2')
const h2ok = protoSeen['h2'] > 0 && nonH2.length === 0
out.h2ok = h2ok
out.protoSeen = protoSeen

console.log(`\n=== Playwright  algo=${algo}  route=${route}  base=${base} ===`)
console.log(`CSS nextHopProtocol seen:`, protoSeen, h2ok ? 'H2 OK ✅' : 'NOT PURE H2 ❌')
if (!h2ok) {
  console.error('FATAL: CSS not served over h2. Measurement invalid.')
}
const table = Object.entries(out.profiles).map(([profile, m]) => ({
  profile,
  FCP: m.fcp != null ? Math.round(m.fcp) : null,
  LCP: m.lcp != null ? Math.round(m.lcp) : null,
  DCL: m.dcl != null ? Math.round(m.dcl) : null,
  load: m.load != null ? Math.round(m.load) : null,
  cssReq: m.cssCount,
  cssKB: Number(m.cssKB.toFixed(1)),
}))
console.table(table)

writeFileSync(`/tmp/perf-pw-${algo}.json`, JSON.stringify(out, null, 2))
console.log(`wrote /tmp/perf-pw-${algo}.json`)
if (!h2ok) process.exit(2)
