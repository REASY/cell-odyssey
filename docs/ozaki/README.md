# When does Ozaki II pay off in WebGPU?

**For repeated dense matrix products, a browser can beat one optimized Rust/Wasm SIMD thread while retaining all the input bits on suitable data. Keep the current cell simulation on its existing CPU path.** The first tested square sizes to reach 1.25× median speedup without raising p95 latency were 384 on an RTX 4090 and 512 on an integrated AMD RDNA 2 GPU in the primary run. The 512 result on AMD was close to the threshold. These are observations on one workstation, not universal cutoffs.

[Run it yourself](../../web/ozaki/README.md) · [Browse the raw samples](data/) · [See the original research question](../science/21-gpu-compute.md#214-the-eth-zurich-result-and-its-limits)

![Packed WebGPU speedup across square sizes relative to one Rust/Wasm SIMD thread](crossover.svg)

## Workload matters more than the largest reported speedup

The unit of work is one row-major product C = AB with shape M × K × N. The table reports warm medians in milliseconds, including fresh input uploads and result readback on every GPU call. Each speedup is the median of paired ratios. Rows through order 1,024 come from the primary packed runs. The two larger rows come from separate runs without optional timestamp queries.

| M × K × N | RTX session CPU / GPU | Speedup | AMD session CPU / GPU | Speedup |
| --- | ---: | ---: | ---: | ---: |
| 119 × 102 × 1, R1 | 0.035 / 2.215 | 0.016× | 0.035 / 2.160 | 0.016× |
| 119 × 102 × 32, R1 | 0.050 / 2.192 | 0.023× | 0.055 / 2.190 | 0.025× |
| 256³ | 1.43 / 2.52 | 0.57× | 1.40 / 2.56 | 0.56× |
| 384³ | 4.68 / 3.00 | 1.57× | 4.71 / 5.17 | 0.91× |
| 512³ | 10.93 / 4.99 | 2.22× | 10.58 / 8.43 | 1.27× |
| 640³ | 21.06 / 6.02 | 3.50× | 20.28 / 13.64 | 1.50× |
| 768³ | 34.34 / 10.72 | 3.22× | 34.76 / 19.23 | 1.82× |
| 1,024³ | 80.36 / 31.29 | 2.57× | 81.00 / 38.67 | 2.09× |
| 1,536³ | 266.76 / 38.56 | 6.92× | 269.46 / 111.55 | 2.43× |
| 2,048³ | 661.38 / 69.52 | 9.54× | 664.38 / 276.43 | 2.40× |
| 512 × 64 × 512 | 2.07 / 2.88 | 0.75× | 2.06 / 3.77 | 0.55× |
| 128 × 4,096 × 128 | 5.03 / 8.31 | 0.58× | 5.03 / 5.65 | 0.88× |
| 1,024 × 1,024 × 16 | 1.30 / 9.97 | 0.13× | 1.25 / 4.50 | 0.27× |
| 513 × 511 × 509 | 11.21 / 4.74 | 2.37× | 11.29 / 8.69 | 1.30× |

**Shape.** The 384³ case has fewer multiply-adds than 128 × 4,096 × 128. Yet only 384³ won on the discrete GPU. A long inner dimension with few outputs leaves little parallel work to amortize conversion and transfer. A short inner dimension makes reconstruction expensive relative to the product. The awkward 513 × 511 × 509 case still won with padding.

**Cell model.** We used the [R1 coefficients](../science/data/r1-stoichiometry.tsv) as a dense matrix, including all zeros, and synthetic signed vectors. Even giving the GPU that dense CPU comparison, one vector cost roughly 62–63 times as much on WebGPU. The real matrix has only 391 nonzeros. The local diffusion stencil also has no need to materialize a dense matrix.

**Memory and startup.** For aligned dimensions, explicit device buffers including staging total about 24(MK + KN) + 80MN bytes, plus scales and fixed metadata. That is 128 MiB at 1,024 and 512 MiB at 2,048. The latter requires an adapter supporting a 256 MiB storage binding. Driver allocations, the browser and host arrays are additional. In the primary sessions Wasm initialization plus device acquisition and packed pipeline creation took about 81 ms on NVIDIA and 21 ms on AMD. A single 384³ call on a cold device cannot recover that setup cost.

**Portability.** At 1,024³ the signed-byte dot product reduced AMD median wall time from 323 ms with scalar WGSL to 38.7 ms. On the RTX the two medians were 32.1 and 31.3 ms. The fastest GPU pass is a poor proxy for overall latency. On the RTX the packed multiplication pass itself had a 3.51 ms median in that run. Fallback code is useful for correctness, but the decision to accelerate needs per-device measurements.

## Live rendering changes the decision

A second visible page ran the actual standalone Live cell viewer at High with a 1,180 × 720 viewport. We checked that its WebGPU frame counter was nonzero and its simulation advanced. We ran orders 384, 512, 768 and 1,024 in both directions.

- On the RTX, 512 through 1,024 passed the speed and p95 criteria in both directions. At 384 the ascending run missed the latency criterion by 0.05 ms. In some cases timings improved with concurrent rendering. The data do not establish the cause.
- On integrated AMD, **none of those four sizes passed in either direction**. At 1,024, the ascending GPU median rose from 38.7 ms without rendering to 73.2 ms. GPU p95 was 107.8 ms against CPU p95 of 82.0 ms. In reverse order it was 104.0 ms against 100.2 ms. A median-only rule would miss this tail latency penalty.
- Rendering measurements cover contention between two pages. The experiment did not measure frame pacing or implement an in-frame scheduler.

## How stable was the crossover?

A fresh browser ran orders 1,024 down to 320 without timestamps or rendering. The RTX first met both criteria in ascending size at **448** in this repeat (1.36×), with 384 below target (1.15×). AMD again first passed at **512** (1.37×). For an initial deployment test on this workstation, start at 512, then qualify each adapter and shape separately. At 1,024, the three unrendered RTX runs ranged from 2.57× to 7.01×. Allow for browser and machine variability before predicting latency.

The [extended AMD session](data/amd-large.json) showed anomalously slow **CPU** times at orders 320 through 768. For example, the 640 CPU median was 56.4 ms against 20.3 ms in the primary trial and 21.7 ms in the reverse trial. We retained these results and excluded those inflated ratios from the crossover recommendation. GPU medians for 640 stayed between 13.6 and 13.9 ms. The cause of the CPU variation is unresolved. Both 2,048 results come from a single session per adapter.

## How much accuracy does this buy?

The shaders multiply two inputs whose values arrive as binary64 bit patterns. The entry point accepts signed zeros and finite normal numbers with unbiased exponents from −450 to +450. This deliberately restricted range keeps the smallest nonzero lifted result at or above 2⁻¹⁰⁰⁴ and the largest below 2⁹¹⁶. Exact zeros return positive zero. The benchmark rejects inputs outside this domain.

**The deciding condition is lossless input scaling.** The GPU checks whether any nonzero bit falls off either operand during conversion. If the flag stays clear, the result is the original dot product rounded once to nearest binary64, ties to even, within these bounds. If it fires, the output describes truncated inputs. A caller that requires the original product must reject that candidate and use another implementation. Ordinary sequential binary64 accumulation also rounds intermediate results, so the result of that path need not be correctly rounded either.

In each browser process, both shader variants passed 18 fixtures comprising **1,333 output entries** each, including partial tiles, 16,384-term dots, negative results, signed zero, half-way rounding, exponent boundaries and a reused GPU buffer. Every GPU entry agreed bit for bit with an independent [BigInt reference](../../web/ozaki/oracle.mjs) for the scaled integers. The CPU baseline also matched independent sequential multiply/add for all those entries.

The second oracle uses all the original input bits. It exposed two useful counterexamples.

* For `[1, 2⁻⁶⁰, −1] · [1, 1, 1]`, conversion dropped the middle term. The GPU and left-to-right CPU sum both gave zero. The exact answer was 2⁻⁶⁰. A CPU/GPU comparison alone would have missed the error.
* On a 7 × 65 by 65 × 11 signed random fixture with exponents from −40 to +40, **73 of 77** final entries differed from the correctly rounded original result. That count includes even single-bit differences. Conversely, two fixtures flagged lost bits even though the rounded output happened to agree.

All timed workloads passed the no-loss check. For dense matrices, the generator draws both signs and fills all 52 fraction bits at exponent zero. This choice deliberately tests the lossless regime. The R1 coefficients are exact small integers, and the right operand is synthetic. For each timed shape, the first GPU output was checked at 32 evenly spaced entries against the original-input oracle, and every entry was compared with the CPU result under a conservative forward-error bound. A stable finite absolute sum was required across repetitions. The exhaustive oracle runs on the fixtures, not every element of the large products.

## What runs on the GPU?

This is an independent INT8 implementation of [Ozaki, Uchino and Imamura's scheme II](https://arxiv.org/abs/2504.08009). It uses the shared row and column scaling described by [Mazumder, Calotoiu and Hoefler, section II](https://arxiv.org/html/2609.37693v1#S2). Their large Blackwell matrix benchmarks and our browser measurements have different hardware, sizes, formats and baselines. [Uchino, Ozaki and Imamura](https://arxiv.org/abs/2602.02549) analyze the role of conversion and accumulation errors.

1. **Scale.** A workgroup finds the maximum exponent per row of A and column of B. [Encoding](../../web/ozaki/encode.wgsl) operates on the two `u32` halves of each binary64 value. It shifts significands onto a common integer grid with magnitude below 2⁵³ and records lost bits. Zero rows and columns are valid.
2. **Encode.** Reduce each integer into 16 independently centered signed byte channels. Four adjacent K values share one word. The [kernel generator](../../web/ozaki/kernels.mjs) specializes all moduli and recombination constants at build time in the browser. Edge padding supplies zeros.
3. **Multiply.** One 3D dispatch covers 16 matrix products. Each 8 × 8 workgroup computes a 32 × 32 output tile using a 4 × 4 register block per invocation and two workgroup arrays. The [kernel](../../web/ozaki/multiply.wgsl) uses [WGSL `dot4I8Packed`](https://www.w3.org/TR/WGSL/#dot4I8Packed-builtin) when the language feature is available. The alternative sign-extends all four bytes explicitly. The worst partial sum is bounded by 16,384 × 125² = 256,000,000, safely inside signed 32-bit range. No vendor extension or Tensor Core instruction is assumed.
4. **Reconstruct.** [Decoding](../../web/ozaki/decode.wgsl) combines the residues in eight base-65,536 limbs, normalizes the sign, restores the scale and rounds once using guard and sticky bits. It writes two words per entry. Intermediate planes stay on the device.

### Why the signed reconstruction is unique

Let P be the product of the 16 primes. For channel p, let w be the residue of the dot product times the modular inverse of P/p, reduced to [0, p). The sum S of w × (P/p) equals the scaled integer answer D plus some integer multiple of P.

Here 2¹²³ < P < 2¹²⁴ and |D| < K × 2¹⁰⁶ ≤ 2¹²⁰. Consequently S/P lies within 1/8 of the correct integer multiple. The shader approximates each w/p by rounding down to a multiple of 1/65,536. The total error is below 16/65,536. Rounding the sum to the nearest integer therefore still recovers the correct multiple. Subtracting it before carrying produces D. Each limb sum before carry is bounded by (16 × 250 + 16) × 65,535, comfortably within `i32`. These bounds depend on the chosen primes, input grid and K limit.

## Timing and reproducibility

The [runner and commands](../../web/ozaki/README.md) regenerate the measurements. The [ten raw records](data/) contain 3,360 paired samples, the browser version, adapter identity, source digest, limits, validation outcomes, first calls and individual pass times where supported. Run `node web/ozaki/report.mjs` from the repository root to recheck the medians and p95s and generate an offline explorer at `target/ozaki.html`.

- **Machine.** Linux, Chrome 159.0.8154.112, Vulkan, Ryzen 9 9950X. The integrated adapter used AMD RDNA 2 with RADV Mesa 26.2.4. The RTX 4090 used NVIDIA 595.112.07. The installed NVIDIA user-space and loaded kernel versions differed, so the benchmark used matching Ubuntu libraries extracted into a temporary directory for the child processes. No driver was installed. Both adapters reported hardware execution. Other browsers, operating systems and mobile GPUs remain untested.
- **CPU.** The [Rust baseline](../../crates/ozaki-bench/src/lib.rs) uses one WebAssembly SIMD128 thread with 4 × 8 tiles, explicit binary64 multiply and add, and scalar tails. Inputs are already resident in Wasm. Repacking the B panel, returning an owned result to JavaScript and scanning that result are timed. A native multithreaded BLAS could change the conclusion substantially.
- **GPU.** Time begins before uploading both original matrices and includes scaling, encoding, dispatch, reconstruction, queuing, readback, the loss flag, a host-owned copy and the output scan. Buffers and pipelines are reused. Hardware timestamps help identify expensive passes. Some intervals round to zero at browser timestamp resolution, so only wall time determines speedup.
- **Sampling.** Each fresh browser initializes Wasm and the device, warms the CPU with 256 small products, compiles pipelines and runs correctness checks. Each shape records setup and a first pair separately, then runs three additional warm-ups and 30 measured pairs, alternating order. The paired speedup is the median of individual CPU/GPU ratios. P95 uses the 29th sorted time. Machine clocks and scheduling were uncontrolled.
- **Qualification.** These results concern a standalone dense product. There is no timed biological trajectory, checkpoint, solver-level error guarantee or production GPU switch. Keep the engine on its existing path. For a future dense workload, first validate exponent spread and memory, then remeasure the complete application on the deployment device.
