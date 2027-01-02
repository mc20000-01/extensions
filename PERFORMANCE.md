# Performance and verification

Issue #5 collected the repository-wide performance and numerical-accuracy work.
This page records how to reproduce the checks and what was actually measured.

## Commands

```sh
npm test
npm run bench
npm run --silent bench -- --json --label after
```

`npm test` runs `./extensions.sh --build` first, then the MoreMaths suites
(`audit`, `vm-load`, `fuzz`, `timing`) and every `tests/*.test.mjs` extension
test. The TerminalBridge test starts Python with a stubbed `flask_cors` module
and a temporary auth file, so it needs no running bridge and no extra packages.

`npm run bench` runs 75 rows across all 16 production extensions and enables
`--expose-gc` for the frame memory probes. `medianMsPerOp` is time per
operation; prepared subtree rows put large fixture setup outside the timer.

### Paired before/after benchmark

Standalone benchmark runs were noisy on this machine because of CPU frequency
and load drift. The paired tool loads the current build and a baseline build in
the same process and alternates samples for each case.

```sh
git worktree add --detach .bench-baseline 5104b15
ln -s ../node_modules .bench-baseline/node_modules
mkdir -p .bench-baseline/tests
cp tools/test-harness.mjs .bench-baseline/tools/
cp tests/fake-indexeddb.mjs .bench-baseline/tests/
(cd .bench-baseline && PATH="$PWD/../node_modules/.bin:$PATH" ./extensions.sh --build)
npm run --silent bench:compare -- --baseline .bench-baseline --json > /tmp/compare.json
git worktree remove --force .bench-baseline
```

On Windows/Git Bash adapt the `ln -s` and `PATH` lines to the local shell.

Method: 50 ms warm-up and seven samples (median, p05, p95) in the standalone
bench; the paired tool uses a 120 ms calibration and five alternating samples.
Synchronous cases run in a tight loop; asynchronous cases `await` each result.
The harness uses deterministic fake DOM, Scratch, crypto, timers and IndexedDB
implementations. OptomisedBlocks runs in the host realm, like an unsandboxed
browser extension, so plain object cloning is not distorted by Node's `vm`
realm boundary.

Measurements below are from Node v24.21.0 on Linux, baseline commit `5104b15`
versus the working tree. Values are median operations/sec before -> after and
the median speedup. Microbenchmarks remain sensitive to machine load; treat
small differences (about 0.9x-1.1x) as neutral.

## Representative paired results

| Extension / case | Before ops/s | After ops/s | Speedup |
| --- | ---: | ---: | ---: |
| MoreMaths gammaFunction(5.5) | 545,699.8 | 555,235.8 | 1.02x |
| MoreMaths logGammaFunction(250.5) | 532,354.5 | 501,660.5 | 0.94x |
| MoreMaths normalCdf lower tail(-8) | 110,199.6 | 98,218.3 | 0.89x |
| MoreMaths normalQuantile(0.975) | 1,376,174.8 | 1,021,719.4 | 0.74x |
| MoreMaths normalPdf(1,0,1) | 1,135,404.3 | 502,809.4 | 0.44x |
| MoreMaths isPrime(9007199254740881) | 10,209.6 | 9,941.5 | 0.97x |
| MoreMaths numberToBase(36) | 597,181.1 | 583,070.2 | 0.98x |
| MoreMaths listPopulationVariance(10k, offset) | 1,361.1 | 2,682.0 | 1.97x |
| DriveVFS exists(canonical) | 1,873,551.2 | 2,044,054.1 | 1.09x |
| DriveVFS read(children, 10 in 1100 nodes) | 4,370.2 | 17,698.1 | 4.05x |
| DriveVFS read(children, 100 folders) | 1,765.4 | 2,350.5 | 1.33x |
| DriveVFS read(name) | 794,980.9 | 729,124.7 | 0.92x |
| IndexedDB searchField(index equals) | 226.1 | 2,098.3 | 9.28x |
| IndexedDB searchField(key greater-than) | 212.0 | 4,789.0 | 22.59x |
| IndexedDB searchStore(contains) | 156.1 | 132.7 | 0.85x |
| Fetch queryToJSON | 229,753.1 | 239,142.1 | 1.04x |
| Fetch headerOf | 818,684.3 | 827,388.2 | 1.01x |
| Fetch fetchText (1KB mock) | 62,542.7 | 42,631.7 | 0.68x |
| OptomisedBlocks run (cached container) | 310,560.8 | 299,717.6 | 0.97x |
| OptomisedBlocks build+run (20-block clone) | 3,980.1 | 10,440.5 | 2.62x |
| BrowserData windowMetric | 73,836.9 | 78,046.4 | 1.06x |
| BrowserData isDarkMode | 68,048.5 | 73,630.1 | 1.08x |
| BrowserData timeZone | 70,473.1 | 74,876.8 | 1.06x |
| BrowserData batteryNumber (cached promise) | 237,169.6 | 213,909.0 | 0.90x |
| PenTablet pointer event | 87,348.4 | 80,508.4 | 0.92x |
| PenTablet stageX | 795,462.2 | 782,426.7 | 0.98x |
| SandUI setUIText | 1,348,060.3 | 1,329,536.5 | 0.99x |
| SandUI stageSize | 2,852,951.6 | 2,809,953.7 | 0.98x |
| SandUI appendUI(terminal, capped 500) | 451,214.6 | 109,121.7 | 0.24x |
| TerminalBridge runCommand(ok mock) | 119,639.4 | 113,385.9 | 0.95x |
| TerminalBridge runCommand(http 500 mock) | 63,362.5 | 62,373.4 | 0.98x |
| UnkernelLinux linuxImage(json, 640x480) | 7.827 | 15.600 | 2.00x |
| VMTools captureCanvas(json, 640x360) | 13.100 | 13.200 | 1.01x |
| VMTools captureCanvas(png, 640x360) | 16,359,004.2 | 16,458,743.5 | 1.01x |

The standalone `npm run bench` suite also covers the other production
extensions (AdvancedTimers, AsmBlocks, Assets, CommentBlocks, SenseColor) with
representative cases; run it with `--json` for full rows and p05/p95 spread.

## Additional issue #5 measurements

These rows are from the final standalone benchmark run on the same Node
v24.21.0 Linux machine. They are current-build measurements, not paired
baseline comparisons; new additive blocks and formats have no baseline.

### IndexedDB limited searches

| Case | Median ops/s | Median ms/op |
| --- | ---: | ---: |
| searchStoreLimit(all, limit 10) | 3,297.8 | 0.30 |
| searchFieldLimit(exists, limit 10) | 3,299.7 | 0.30 |
| searchField(index equals) | 1,644.3 | 0.61 |
| searchField(key greater-than) | 3,321.6 | 0.30 |
| searchStore(contains) | 116.3 | 8.60 |

The limited cursor searches stop after 10 matches on the 1,000-record store.
They keep the existing JSON output, primary-key order and `0 = no limit`
rules.

### DriveVFS subtree scaling

| Subtree size | Delete median ms | Encrypt median ms |
| ---: | ---: | ---: |
| 100 nodes | 0.12 | 1.00 |
| 1,000 nodes | 1.04 | 6.84 |
| 10,000 nodes | 9.47 | 75.62 |

Each row has a fresh tree prepared before the timer (one warm-up and three
samples). The encrypt row runs `lock` with mode `full`. The test harness uses a
fast fake WebCrypto implementation, so real PBKDF2/AES-GCM cost is not in these
numbers. Delete at 1,000 nodes had high spread (119%); treat that cell as noisy.

### SenseColor scaling audit

| Case | Median ops/s | Median ms/op |
| --- | ---: | ---: |
| colorUnder(opaque sprite) | 19,943.1 | 0.0501 |
| colorUnder(translucent sprite) | 885.3 | 1.13 |
| colorUnder(32 translucent candidates, 256-sample grid) | 275.4 | 3.63 |
| colorUnder(32 candidates, opaque front layer) | 30,847.7 | 0.0324 |

The sample grid stays bounded near 256 points (tests assert ≤300 grid points
per lookup), the candidate loop stops early at an opaque front layer, and
candidate order changes the blended result as expected. These numbers are
noisy microbenchmarks (opaque sprite spread 159%); the audit made only safe
callback caching and added compositing/scaling tests, with no claimed paired
speedup.

### Frame latency and memory probes

| Export | 640x360/480 | 1280x720 | 1920x1080 |
| --- | ---: | ---: | ---: |
| VMTools JSON ms | 62.9 | 271.9 | 641.3 |
| VMTools rgba-base64 ms | 8.0 | 33.1 | 82.5 |
| VMTools JSON array entries | 921,600 | 3,686,400 | 8,294,400 |
| VMTools rgba-base64 chars | 1,228,800 | 4,915,200 | 11,059,200 |
| VMTools JSON heap delta MB | 57.4 | 67.0 | 255.2 |
| VMTools rgba-base64 heap delta MB | 9.2 | 36.8 | 82.9 |
| UnkernelLinux JSON ms | 54.8 | 161.7 | 368.2 |
| UnkernelLinux rgba-base64 ms | 14.6 | 41.2 | 92.4 |
| UnkernelLinux JSON output chars | 4,387,235 | 13,161,636 | 29,613,637 |
| UnkernelLinux rgba-base64 chars | 1,638,472 | 4,915,273 | 11,059,274 |
| UnkernelLinux JSON heap delta MB | 25.0 | 23.1 | 73.2 |
| UnkernelLinux rgba-base64 heap delta MB | 13.8 | 41.5 | 30.1 |

VMTools also measured `captureFullscreen(rgba-base64)` at 640x360: 123.8 ops/s
(8.08 ms/op). Memory probes record retained JS heap change and RSS change
around one capture after GC; RSS change was usually 0-40 MB and is omitted
from the table because it depends on prior heap pages. These are not browser
memory profiles and JSON results are much faster in a real browser canvas than
in the Node VM harness; the payload sizes and relative allocation difference
are the useful result. UnkernelLinux reuses its canvas and `ImageData` wrapper
when the frame buffer is unchanged, and VMTools reuses its fullscreen canvas
and caches 2D contexts.

## Accuracy and allocation snapshots

| Check | Before | After |
| --- | ---: | ---: |
| MoreMaths normalCdf(-8) | 6.106226635438361e-16 | 6.220960574271828e-16 |
| MoreMaths varianceLargeOffset | 8.333325001525873 | 8.333325006771569 |
| BrowserData matchMedia calls for dark mode | 229,376 | 1 |
| UnkernelLinux compact rgba-base64 size (640x480) | unsupported | 1,638,472 bytes |
| VMTools compact rgba-base64 size (640x360) | unsupported | 1,228,872 bytes |

The two MoreMaths values above are expected-refinement snapshots, not claimed
exact matches: `normalCdf(-8)` now uses the complementary error function path,
and the large-offset variance uses centered accumulation. The regression suite
checks analytic references, tails, invalid parameters, round trips and stable
moment cases in `MoreMaths/test/numerical-suite.mjs`.

For comparison, legacy JSON pixel output measured about 4.39 MB (UnkernelLinux
640x480) and 3.29 MB (VMTools 640x360); `rgba-base64` keeps the same RGBA
pixels in base64 JSON and reduces payload size.

## Known tradeoffs and regressions

These are visible in the table and are kept intentionally where they protect
correctness or bound resource use:

- MoreMaths `normalPdf` (0.44x) and `normalQuantile` (0.74x) validate invalid
  standard deviations and probability inputs; `normalCdf` lower tail (0.89x)
  uses the stable tail path. The variance case is 1.97x faster.
- Fetch `fetchText` (0.68x) keeps the timeout/abort token alive through body
  consumption and streams bodies against the response-size limit. It no longer
  leaves stalled or oversized bodies unbounded; simple query/header helpers are
  unchanged.
- IndexedDB `contains` (0.85x) uses a cursor scan because it cannot use an
  index; index-backed equality and greater-than searches are 9.28x and 22.59x
  faster.
- SandUI capped terminal append (0.24x in the fake DOM) now trims old lines and
  their DOM nodes on every append once the 500-line default is reached. This
  bounds memory and node count; the previous behavior grew without limit.
- PenTablet changes are neutral in these measurements; the audit removed
  repeated hat-id string construction and the regression test covers replay
  and sequence behavior.
- BrowserData caches media-query lists, time zone and in-flight battery
  promises; the paired battery case is within noise (0.90x), while dark-mode
  checks dropped from 229,376 `matchMedia` calls to 1.
- OptomisedBlocks cached run is neutral and the 20-block rebuild+run is 2.62x
  faster in the host realm. Inside a Node `vm` context the same clone was
  slower because of cross-realm VM allocation costs; that is why the benchmark
  now loads this unsandboxed extension in the host realm.

## Not measured / limits of this verification

- No real browser, renderer, DOM layout, real IndexedDB, network or real
  unkernel SDK runs were performed in this environment; all benchmark numbers
  use the deterministic test harness.
- Frame memory probes record retained heap and RSS deltas around one capture,
  not a browser memory profile or true peak memory. JSON timings in Node's VM
  context are not browser canvas timings.
- 720p/1080p frame rows and DriveVFS subtree rows are standalone current-build
  measurements, not paired before/after comparisons. Legacy JSON output has no
  paired baseline at those resolutions; the compact format is additive.
- DriveVFS subtree encryption uses fake WebCrypto in the harness, so real
  PBKDF2/AES-GCM key derivation and encryption cost was not measured.
- IndexedDB limited reporters are additive; they were benchmarked and tested
  against the 1,000-record fixture, but have no paired baseline.
- SenseColor measurements use deterministic drawable/sampling stubs, not real
  WebGL textures or browser compositing.
- Build, test and benchmark results were observed in Node/Python only; the
  extension UI and editor integration were not opened or inspected.
- No commit or push was made.
