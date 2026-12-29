# Reproducing the Ozaki II experiment

The [results](../../docs/ozaki/README.md) and the [raw samples](../../docs/ozaki/data/) cover two hardware adapters. This directory is a standalone experiment. Its shaders and Rust/Wasm baseline stay outside the viewer and the lab.

## Run

Use the [repository prerequisites](../../README.md#run-locally) and Google Chrome with a hardware WebGPU adapter. Run these commands from the repository root.

```sh
npm ci --prefix web
node --test web/ozaki/test.mjs
node web/ozaki/run.mjs
node web/ozaki/run.mjs --suite --both --out=target/primary.json
```

The runner builds only the benchmark crate with Wasm SIMD128. It opens a new browser, requests a high-performance adapter and refuses software fallback. Playwright fulfills a fixed set of loopback URLs in memory. Linux uses the project's headless Vulkan options. Inspect the adapter in the JSON before interpreting results. On Linux with multiple Vulkan drivers, select an already installed ICD for a single command through `VK_DRIVER_FILES`. No system configuration change is required.

With no shapes, the runner only verifies numerical behavior. Pass one or more `MxKxN` arguments for a timed experiment. The two `119x102xN` cases in the suite take their left operand from the R1 table. Every shape with those first two dimensions uses that table. All other cases use deterministic signed binary64 inputs with absolute values in [1, 2). Maximum M and N are 2,048, maximum K is 16,384, and device buffer limits can lower these further. Check available memory before scaling up. Order 2,048 needs about 512 MiB in explicit GPU buffers alone.

| Option | Meaning |
| --- | --- |
| `--suite` | Run the primary shapes, including odd edges, narrow products and the reaction table. |
| `--both` | Also time the scalar WGSL fallback on devices with the packed dot product. Both paths always run correctness checks when available. |
| `--no-timing` | Disable optional GPU timestamp queries. Wall time is always recorded. |
| `--render` | Open a separate page with the built Live cell viewer at High. Require visible WebGPU rendering and a moving simulation clock. |
| `--repeats=N` | Number of alternating pairs, default 30. Use small counts for smoke tests only. |
| `--out=path` | Save the run record, including raw pairs, to a file. |

To reproduce the other four runs per adapter, build the viewer first. Repeat all five commands for each GPU, giving each file a distinct name. Keep runs sequential.

```sh
npm run build --prefix web
node web/ozaki/run.mjs --render 384x384x384 512x512x512 768x768x768 1024x1024x1024 --out=target/render.json
node web/ozaki/run.mjs --no-timing 320x320x320 384x384x384 448x448x448 512x512x512 640x640x640 768x768x768 1024x1024x1024 1536x1536x1536 2048x2048x2048 --out=target/large.json
node web/ozaki/run.mjs --render 1024x1024x1024 768x768x768 512x512x512 384x384x384 --out=target/reverse.json
node web/ozaki/run.mjs --no-timing 1024x1024x1024 768x768x768 640x640x640 512x512x512 448x448x448 384x384x384 320x320x320 --out=target/confirm.json
```

## Inspect

Run `node web/ozaki/report.mjs` to validate the ten saved [reference records](../../docs/ozaki/data/), regenerate the SVG and build `target/ozaki.html`. Open that HTML directly to explore the measured thresholds. The report reads only the named reference records. Custom runs in `target/` remain separate.

Each measurement's `shape` is [M,K,N]. Each `rows` entry contains CPU wall time, GPU wall time, and, if available, GPU timestamps for scale, encode, multiply and decode, all in milliseconds. Even row indices start with CPU, odd indices start with GPU. `first` is a separate first pair for the shape. `deviceMs` covers Wasm initialization and the WebGPU request. `compileMs` times creation of the variant's shader modules and pipelines. The browser may cache or defer compilation. `sourceSha256` covers the WGSL templates, input TSV, browser modules and generated Wasm bindings and binary in runner order.

## Code

- [Rust/Wasm baseline](../../crates/ozaki-bench/src/lib.rs) validates inputs, packs B panels and computes 4 × 8 SIMD tiles. The scalar tail handles partial tiles.
- [GPU resources](device.mjs) and [kernel builder](kernels.mjs) select capabilities and specialize the constant arithmetic. [Encoding](encode.wgsl), [multiplication](multiply.wgsl) and [reconstruction](decode.wgsl) run in four ordered compute passes.
- [Checks and timings](bench.mjs) exercise both kernels against an independent [BigInt oracle](oracle.mjs). The Rust input check and numerical guards belong to this harness. The lower-level WGSL templates assume these bounds.
- [Runner](run.mjs) keeps the benchmark independent of the app. The optional renderer uses the production standalone file unchanged.
