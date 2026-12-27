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
//   hypertag           7.2 kB    7423 B                  7396 B
//   hypertag/parse     0.9 kB     972 B                   967 B
//   hypertag/ld        1.2 kB    1279 B                  1216 B
//   hypertag/sanitize  1.4 kB    1484 B                  1422 B
//   hypertag/oembed    1.4 kB    1484 B                  1436 B
//   hypertag/select    2.2 kB    2303 B                  2276 B
//   hypertag/meta      5.6 kB    5785 B                  5741 B
//   hypertag/fetch     5.8 kB    5990 B                  5907 B
export const BUDGETS = {
  hypertag: 7423,
  'hypertag/parse': 972,
  'hypertag/ld': 1279,
  'hypertag/sanitize': 1484,
  'hypertag/oembed': 1484,
  'hypertag/select': 2303,
  'hypertag/meta': 5785,
  'hypertag/fetch': 5990
}
