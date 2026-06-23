import type { NextConfig } from 'next'

// --- cssChunking lever, controlled by env so we can sweep without editing code.
//
//   POC_CSS_CHUNKING = true | false | loose | strict | graph   (unset = Next default)
//   POC_REQUEST_COST = <number>        (only used when graph)
//   POC_MODULE_FACTOR_COST = <number>  (only used when graph)
//
// Bundler legality (Next THROWS if broken):
//   - false / strict : webpack only
//   - graph          : turbopack only
//   - true / loose   : both
function resolveCssChunking(): any {
  const mode = process.env.POC_CSS_CHUNKING
  if (!mode) return undefined
  if (mode === 'true') return true
  if (mode === 'false') return false
  if (mode === 'loose') return 'loose'
  if (mode === 'strict') return 'strict'
  if (mode === 'graph') {
    const requestCost = process.env.POC_REQUEST_COST
    const moduleFactorCost = process.env.POC_MODULE_FACTOR_COST
    if (requestCost || moduleFactorCost) {
      return {
        type: 'graph',
        ...(requestCost ? { requestCost: Number(requestCost) } : {}),
        ...(moduleFactorCost ? { moduleFactorCost: Number(moduleFactorCost) } : {}),
      }
    }
    return 'graph'
  }
  return undefined
}

const cssChunking = resolveCssChunking()

const nextConfig: NextConfig = {
  transpilePackages: ['@repo/ui'],
  typescript: { ignoreBuildErrors: true },
  experimental: {
    ...(cssChunking !== undefined ? { cssChunking } : {}),
  },
}

console.log(
  `[poc] cssChunking =`,
  cssChunking === undefined ? '(next default)' : JSON.stringify(cssChunking)
)

export default nextConfig
