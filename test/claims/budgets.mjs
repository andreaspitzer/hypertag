// Committed gzipped-size budgets (BYTES) per public entry point - the ceilings the size
// claim gate (./size-gate.mjs) enforces. Each budget is the ROUNDING CEILING of the figure
// the README's per-layer table quotes: the largest byte count that still displays as that
// kB value (round(bytes / 1024, 1) === claimed kB). So a layer may grow freely within its
// claim, but the moment it ships more than the README says (its figure would round up), the
// gate fails - forcing the README table and this file to be updated together, deliberately.
//
// Measured with esbuild --bundle --minify + gzip (see size-gate.mjs), which is why esbuild is
// pinned to an exact version in package.json: the bytes must move only when hypertag's source
// moves, never because a bundler patch shifted the output. Re-seed after an intended change
// with `CLAIMS_MEASURE=1 npm run claims:size`, then set each budget to its new rounding ceiling
// and update the README table in the same commit.
//
//   entry              README    ceiling (this budget)   measured at seed
//   hypertag           7.5 kB    7731 B                  7679 B
//   hypertag/parse     1.1 kB    1177 B                  1165 B
//   hypertag/ld        1.4 kB    1484 B                  1410 B
//   hypertag/sanitize  1.4 kB    1484 B                  1444 B
//   hypertag/oembed    1.4 kB    1484 B                  1436 B
//   hypertag/select    2.4 kB    2508 B                  2458 B
//   hypertag/meta      5.9 kB    6092 B                  6019 B
//   hypertag/fetch     6.0 kB    6195 B                  6179 B
export const BUDGETS = {
  hypertag: 7731,
  'hypertag/parse': 1177,
  'hypertag/ld': 1484,
  'hypertag/sanitize': 1484,
  'hypertag/oembed': 1484,
  'hypertag/select': 2508,
  'hypertag/meta': 6092,
  'hypertag/fetch': 6195
}
