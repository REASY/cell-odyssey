# 21 · GPU computation and numerical accuracy

**Decision [A].** Keep a complete binary64 CPU path in Rust for every supported experiment. Let the browser worker submit selected calculations to WebGPU. Only Rust can accept a result. A run can use GPU compute with no canvas, GPU rendering with CPU computation, both, or neither.

## 21.1 Which work belongs on the GPU?

A [WebGPU compute pass](https://www.w3.org/TR/webgpu/#compute-pass-encoder-dispatch) runs a shader across a grid of workgroups. A [worker can dispatch it](https://developer.mozilla.org/en-US/docs/Web/API/GPUComputePassEncoder/dispatchWorkgroups) independently of the display. The useful question is how much independent work fits between two points where the engine must examine the answer.

| Workload | Placement and rationale [A] |
|---|---|
| M0, F1 and the R1 experiment | Keep the adaptive solver, rates, binding, event search and balances on the CPU. The [102-column network](19-engineering.md) has 391 nonzeros. A trip to the device for each residual or solver iteration would add synchronization to a small calculation. |
| F3 spatial transport | First candidate. Update many grid sites from one input field. Keep intermediate fields on the device while no exchange, decision or observation requires them. Compare against the same discretization on the CPU. |
| Independent experiments | First parallelize whole runs on CPUs. Test batches of similar trajectories if enough work follows the same steps. Preserve per-run stops, errors, sample order and random streams. One trajectory must never spend another's inventory. |
| Large dense matrix products | Reconsider if profiling finds sustained large products. Sections 21.3 and 21.4 examine two specialized methods. A sparse reaction table alone supplies no such workload. |

### Selection policy

Default to `CpuOnly`. Under `PreferGpu`, check [secure access and adapter availability](https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter) in the worker, request a device and verify [features and limits](https://www.w3.org/TR/webgpu/#limits). Require a non-fallback adapter, a [validated compute pipeline](https://www.w3.org/TR/webgpu/#dom-gpudevice-createcomputepipelineasync), a recoverable CPU checkpoint and a matching qualification record (§21.7). Record each reason for choosing the CPU. An unavailable API is an ordinary outcome.

Choose once per recorded segment. Pin the operation, precision, workload range and device generation. A faster display, a late frame or a different battery state cannot change the physical model, time grid or tolerances. M0 through M9 remain independent of compute acceleration. The [native input audit](19-engineering.md) precedes each study.

**M14–M15 prototype.** The separate illustrative tracer experiment tries WebGPU in a worker and checks every batch of 1–64 steps against the binary64 CPU solver before committing it. An unsuitable adapter, failed trial or lost device sends the interval to the CPU. The tracer exercises the compute path independently of 3D rendering. Full CPU comparison adds work at every batch. The prototype has no qualified acceleration record or demonstrated speedup under §21.7.

## 21.2 One transaction per scientific interval

**Interface [A].** The numerical engine requests one operation, such as advancing a field from an accepted state to a specified stop. The operation returns a checked trial or a [named failure](20-engineering-contracts.md). Keep buffers, queue handling and shader layout private. Rust owns the CPU implementation and the acceptance rules. TypeScript in the worker owns asynchronous WebGPU calls. Return to the event loop while awaiting completion. Keep synchronous solver callbacks on the CPU.

1. **Freeze the inputs.** Bind a unique `JobId` to a `RunId`, run generation, accepted revision, model and layout digests, kernel version and device generation. Allow one outstanding trial per run initially. Include field IDs, dimensions, boundary conditions, physical units, scales, step count and stop time. Use the same accepted inventory for all competing transfers.
2. **Bound the interval.** Stop at the earliest required observation, intervention, coupling point or solver stop. If a newly accepted command falls inside a pending interval, invalidate the job and split the interval. Batch substeps only where intermediate bounds hold and no root or discrete decision can be missed. Otherwise shorten the interval or use the CPU. Include signed amounts exchanged across each interface. Apply equal and opposite entries once in the shared balance.
3. **Dispatch.** Check size products, offsets, alignment, binding sizes, workgroup dimensions and memory budget before allocating. Scale fields to dimensionless values using positive reference quantities. Reject inputs outside the qualified range. For a stencil, read one field and write a separate field. Swap roles at each ordered dispatch. Guard partial tiles. A [workgroup barrier](https://www.w3.org/TR/WGSL/#memory-semantics) cannot synchronize a whole grid. Follow [WebGPU synchronization rules](https://www.w3.org/TR/webgpu/#programming-model-synchronization).
4. **Read back.** Copy the result into a [staging buffer](https://www.w3.org/TR/webgpu/#buffer-usage) with `MAP_READ` and `COPY_DST`. Await [mapping](https://www.w3.org/TR/webgpu/#buffer-mapping), copy valid bytes into owned memory and unmap. Resolve validation and execution errors before offering a trial. The worker checks framing. Rust matches the pending job and decodes the scientific payload once.
5. **Accept atomically.** Restore units, check finite values, local bounds, conservation, error estimates, elapsed time and event consistency. Include the rounding of both inputs and outputs. Never clip a negative inventory or silently renormalize a pool. If a threshold lies within the uncertainty interval, recompute on the CPU. Only a successful joint check advances time, commits exchanges and publishes samples.

**Display isolation.** The main thread owns its own rendering device. Send the existing read-only snapshot after acceptance. A display buffer, dropped frame or renderer restart has no role in completing a compute job.

## 21.3 What software double precision can mean

The CPU reference uses [Rust binary64](https://doc.rust-lang.org/std/primitive.f64.html#associatedconstant.MANTISSA_DIGITS), with 53 bits of significand precision for normal values. Portable [WGSL scalar types](https://www.w3.org/TR/WGSL/#scalar-types) include runtime `f32` and 32-bit integers. They provide no general `f64` or `i64` arithmetic. Three techniques address different parts of that gap.

### Paired floating-point values

Store $x$ as $h+l$, a leading `f32` and a small correction. [Thall's double-float representation](https://andrewthall.org/papers/sigg06_df64_mkIV.pdf) offers about 48 significand bits under suitable arithmetic, with roughly the exponent range of `f32`. It doubles field storage relative to `f32`. Recovering the rounding residual depends on intermediate operations. WGSL allows [reassociation and fusion](https://www.w3.org/TR/WGSL/#reassociation-and-fusion), leaves the [rounding mode unspecified](https://www.w3.org/TR/WGSL/#floating-point-rounding-and-overflow) and permits [flushing small values to zero](https://www.w3.org/TR/WGSL/#flush-to-zero). Section 21.6 tests whether the correction survives.

### Emulating individual binary64 operations

Software can manipulate sign, exponent and significand explicitly. [Berkeley SoftFloat](https://www.jhauser.us/arithmetic/SoftFloat-3/doc/SoftFloat.html) provides a reference for individual operations. A portable shader could implement wide integer operations across multiple `u32` words [A]. Require independent tests of carries, ties, cancellation, subnormals, overflow, special inputs and every supported operation. Accurate addition alone gives no guarantee for division, logarithms or a complete solver.

### High-accuracy dense matrix multiplication

[Mukunoki, arXiv:2508.00441v2, §§3–4](https://arxiv.org/html/2508.00441v2#S4) splits input matrices into scaled slices, multiplies slice pairs on FP8 or FP16 Tensor Cores with FP32 accumulation and combines the contributions. To remove hardware FP64 instructions, [§4.2](https://arxiv.org/html/2508.00441v2#S4.SS2) uses **32- and 64-bit integer arithmetic** for the remaining FP64 work. The authors also discuss a three-word FP32 alternative with a limited exponent range.

The [CUDA 12.9 study](https://arxiv.org/html/2508.00441v2#S5) used a GeForce RTX 5060 Ti. At square order 16,384 the reported 1.26× compares the FP8 and FP16 variants. The benchmark took the best of five runs and excluded workspace allocation. It establishes neither browser throughput nor bitwise equality of arbitrary calculations.

**InnerCosmos decision [A].** Investigate this Ozaki method if large dense products dominate. Qualify slicing, accumulation, cancellation and downstream solve residuals separately. The paper's CUDA libraries and specific Tensor Core operations are outside the portable [WebGPU interface](https://www.w3.org/TR/webgpu/). Keep the option open for native experiments.

## 21.4 The ETH Zurich result and its limits

[Mazumder, Calotoiu and Hoefler](https://arxiv.org/abs/2609.37693) report a second route to high-accuracy dense matrix multiplication in a preliminary preprint. Their **Ozaki II** method represents integers by their remainders for several pairwise coprime moduli. The authors search for combinations that reduce the number of low-precision matrix products. Their result concerns the matrix operation $AB$. It supplies no general scalar arithmetic for a solver.

### Where accuracy is gained and lost

1. [Scale and convert](https://arxiv.org/html/2609.37693#S2.SS1) each row of $A$ and column of $B$ with its own power of two. The timed version truncates the scaled entries to integers with magnitude below $2^{53}$. Small entries sharing a scale with a large one can lose significant bits.
2. Compute [products of the residues](https://arxiv.org/html/2609.37693#S2.SS2) on low-precision units. With sufficient range and exact accumulation, reconstruct the integer product using the Chinese remainder theorem. Undo the scaling and round once. Reconstruction preserves the converted inputs' product. It cannot recover information lost during conversion.
3. For bounded exponent spreads, retain extra bits. In [Example 5](https://arxiv.org/html/2609.37693#S8.SS3), the FP4 scheme at inner dimension 16,384 needs 59 matrix products in the timed configuration. Covering a within-row and within-column magnitude ratio of $2^{16}$ losslessly raises that count to 78. At $2^{64}$ it takes 134.

**Test for lost contributions [I].** Take $A=(1,2^{-60},-1)$ and $B=(1,1,1)^\mathsf{T}$. The exact product rounded once is $2^{-60}$. Scaling the row by $2^{52}$ sends the middle entry to $2^{-8}$, which truncates to zero. The converted product is exactly zero. Compare against the analytical answer here. An ordinary left-to-right binary64 sum can also lose the middle term.

### What the reported speed measures

The [evaluation](https://arxiv.org/html/2609.37693#S6) covers square orders 8,192, 16,384 and 32,768 on three Blackwell GPUs. The reported peak of **83×** compares an FP4 implementation with native FP64 on B300. The authors also flag [hardware accumulation assumptions](https://arxiv.org/html/2609.37693#S8.SS4) that require independent verification.

**Browser implications.** Where supported, WGSL's [packed integer dot product](https://www.w3.org/TR/WGSL/#dot4I8Packed-builtin) multiplies two groups of four signed bytes and sums into an integer. That is a possible building block for an INT8 experiment [A]. It gives no guarantee of Tensor Core throughput. Carry original binary64 values through conversion in Rust or as exact bit patterns. Uploading rounded `f32` values first would discard information before the method starts.

**Local experiment [M].** The [standalone Ozaki II experiment](../ozaki/README.md) implements 16 signed-byte channels, integer reconstruction and binary64 rounding in WebGPU. With no competing rendering, the first tested square orders meeting the §21.7 speed and latency targets in the primary run were 384 on an RTX 4090 and 512 on an integrated AMD RDNA 2 GPU. The dense product with the [119 by 102 R1 matrix](14-reactions.md) and one synthetic vector took over 2 ms on either GPU and roughly 0.035 ms on one Rust/Wasm SIMD thread. These measurements cover matrix products only.

**Research decision [A].** Keep the sparse R1 computation on the CPU. Consider this method if large dense products dominate measured cost, the input conversion preserves significant bits and the whole experiment passes §21.7. A local diffusion stencil is a different workload. InnerCosmos speedup remains unmeasured.

## 21.5 A repeatable diffusion check

**Local observation [M] · 28 December 2026.** A disposable browser test ran a dimensionless scalar field without rendering. It used Linux and Chrome 159.0.8154.112 in a dedicated worker on loopback. The ordinary headless launch returned no adapter. The [Vulkan launch in §19.2](19-engineering.md) returned a non-fallback NVIDIA Lovelace adapter. No WebGPU validation error was reported. This measures arithmetic on one configuration. The host reference was JavaScript binary64. A Rust/Wasm timing comparison remains open [U].

### Fixture and reference

Use a periodic $32^3$ grid with $i=x+32y+1024z$, zero-based coordinates and initial sum $S_0=15995.85546875$. Initialize both paths identically.

$$
u_i^0=\frac{(17i+27\lfloor i/16\rfloor+13\lfloor i/1024\rfloor)\bmod 251}{256}.
$$

Let $r=D\Delta t/h^2$ as in [§6.3](06-fidelity.md). Sum neighbours in $+x,-x,+y,-y,+z,-z$ order to obtain $s$. With $c=u_i$, use $(2c+s)/8$ for the one-step check and $0.4c+0.1s$ for the 256-step reference at $r=0.1$. For the alternative shader form, compute $a_d=(u_{i+e_d}-c)+(u_{i-e_d}-c)$ along each axis $d$, wrapping at each face.

Dispatch $8^3$ workgroups of $4^3$ invocations per step. Alternate two storage buffers in one compute pass, then read back once. Each of the three `f32` buffers occupies 131,072 bytes. Compute sums in increasing index order in binary64. Report $E_\infty=\max_i |u_i^{\rm GPU}-u_i^{\rm CPU}|$ and signed relative drift $\delta=(S_{\rm GPU}-S_0)/S_0$ [I].

| WGSL expression in real arithmetic | Steps | $E_\infty$ | $\delta$ |
|---|---:|---:|---:|
| $(2c+s)/8$ | 1 | 0 | 0 |
| $0.4c+0.1s$ | 256 | $1.628\times10^{-6}$ | $+3.148\times10^{-6}$ |
| $c+0.1((a_x+a_y)+a_z)$ | 256 | $2.833\times10^{-7}$ | $-7.415\times10^{-8}$ |

The first step uses small integers scaled by powers of two. Exact agreement is a weak precision test. At 256 steps the CPU drift was $+1.672\times10^{-14}$. Regrouping reduced absolute GPU drift about 42-fold on this fixture [I]. Both expressions conserve the sum in exact arithmetic because each directed difference cancels its reverse. A production geometry still needs tests of its own boundary fluxes, units and volumes.

## 21.6 Did the second word carry information?

**Controlled comparison [M].** Repeat the §21.5 grid, seed, dispatch order and launch configuration for 256 steps with $r=1/8$. Use $0.25c+0.125s$ for the binary64 reference. Use the difference expression on the device. Multiplication by $1/8$ is an exact exponent shift for the normal values here. This isolates addition and cancellation from the problem of representing 0.1.

### Arithmetic under test

Initialize each pair to $(u_i^0,0)$. For scalar inputs $a,b$ evaluate this [TwoSum construction](https://perso.ens-lyon.fr/jean-michel.muller/arith19.pdf) in the order shown, with each operation intended to round to binary32.

$$
s=a+b,\quad t=s-a,\quad P(a,b)=(s,(a-(s-t))+(b-t)).
$$

For pairs $A,B$, form $(q,e)=P(A_h,B_h)$ and return $P(q,e+(A_l+B_l))$. Negate both components for subtraction and scale both by $1/8$ for the final increment. Use this pair addition at every sum in the difference expression. Store the two components separately in each `vec2f`. Combine them only in binary64 for comparison. This is a test of one addition scheme. It exercises neither general multiplication nor the integer emulation in §21.3.

Run the same pair algorithm in Node.js 24.16.0 with explicit [Math.fround](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/fround) after each scalar operation as a control. Count sites with a nonzero final low word and measure maximum error against the shared reference [I].

| Evaluation | Nonzero low words | $E_\infty$ |
|---|---:|---:|
| WebGPU, single `f32` | No low word | $5.260\times10^{-8}$ |
| WebGPU, paired `f32` | 0 of 32,768 | $5.260\times10^{-8}$ |
| Host, paired with explicit rounding | 32,768 of 32,768 | $1.943\times10^{-15}$ |

**Interpretation.** The paired shader used twice the field storage and showed no accuracy gain here. Repeating it reproduced the zero corrections. The result is consistent with losing intermediate rounding information. The precise compiler or device cause is unresolved [U]. Other implementations may behave differently.

**Decision [A].** Reject this shader as a higher-precision option. For any replacement, test residuals directly with known inputs, compare against an independent reference over many steps and repeat after compiler or device changes. An eight-byte representation alone says little about arithmetic quality.

## 21.7 Qualification, failure and recovery

**Qualification record [A].** Identify the model, operation, source digest, layout, precision, scales, boundary conditions, shape and value ranges, browser build, available adapter details, features and limits. Attach reference results, error budgets and timings. Requalify changed configurations. Default to CPU when evidence is missing.

### Numerical evidence before timing

1. Test constant and zero fields, odd grid sizes and a unit impulse at a corner. For the periodic stencil with $r=1/8$ expect $1/4$ at the source and $1/8$ at each of six wrapped neighbours. Check nonnegativity, extrema and sums at intermediate steps. Reject steps outside the [diffusion bound](06-fidelity.md).
2. Check spatial convergence independently. On a periodic cube use a unit cosine in one axis plus a constant offset. Substitution in the stencil gives amplitude $(1-4r\sin^2(\pi/N))^n$ after $n$ steps. For $r=1/8$ and $n=N^2/16$ the continuum amplitude is $\exp(-\pi^2/32)$. At $N=16,32,64$ absolute differences are $7.415\times10^{-4}$, $1.828\times10^{-4}$ and $4.555\times10^{-5}$ [I]. Expect roughly fourfold reduction per refinement.
3. Define tolerances before comparison, separately for discretization, splitting, arithmetic and data conversion. Check local errors, inventory drift, signed exchange, event order and experimental observables against the CPU and a refined reference. Retain [§19.12 limits](19-engineering.md) for M0. The §21.5 results set no biological tolerance.

### Recovery drill

Inject [device loss](https://www.w3.org/TR/webgpu/#dom-gpudevice-lost), [validation errors](https://www.w3.org/TR/webgpu/#error-scopes), allocation failure, timeout, corrupt values and late completions. Discard duplicate or stale replies without touching the active job. On failure of a current job, invalidate it and quarantine the failing configuration. Keep the cause and failed interval. Recompute on the CPU from the last accepted state with solver history, ordered inputs, event cursor and random counters intact. Log the backend transition. Recovery continues from the accepted values, including any earlier rounding. Use a CPU replay from the initial state to measure cumulative divergence. Publish each observation once. A CPU failure preserves both causes and stops the run. Cancel or restore invalidates old jobs without retry. A pause leaves an accepted checkpoint.

### When acceleration earns its cost

Compare 30 paired warm runs [A] against the same Rust/Wasm CPU workload, alternating order. For each pair divide the CPU time by the GPU time to reach the same accepted stop. Report cold starts separately. Include packing, transfers, dispatch, waiting, validation, checkpoints and scientific output. Test headless and with rendering active. Record peak memory, median speedup and 95th percentile latency. A provisional gate [A] requires median paired end-to-end speedup of at least 1.25× with no increase in 95th percentile latency. No complete simulation workload has passed these gates.
