# 19 · Simulation engine specification

**Decision.** Build one Rust simulation core. Run it directly in a native research tool and compile the same core to WebAssembly (Wasm) for a browser worker. TypeScript manages the browser lifecycle. WebGPU can render snapshots and independently [accelerate selected calculations](21-gpu-compute.md). The Rust CPU path runs every experiment without a GPU.

## 19.1 What the first engine must prove

The first milestone, **M0**, asks whether a finite chemical inventory can evolve under a prescribed experiment without creating material, losing charge or changing its history when the display slows down. The [R1 network](14-reactions.md) supplies an exact structural test. Small systems with known solutions supply the first time-dependent tests. The [R1 nutrient interruption](18-integration.md) becomes a prediction problem after the missing kinetic and initial-state inputs have been constrained.

![The same Rust source runs natively or as WebAssembly in a worker. Rust can request a trial from a WebGPU compute shader. Only accepted snapshots reach the separate renderer.](engine-architecture.svg)

**Ownership rule.** Only the Rust engine accepts a change to scientific state. The host can submit a timed intervention, request a sample, slow execution or pause. A compute shader can propose a trial. The renderer can discard a picture. Neither can change the accepted inventory or the biological clock.

**Scope.** This chapter specifies a future implementation. Technology decisions, tolerances and performance budgets are proposals [A]. Section 19.2 reports a local compatibility experiment with upstream software. No InnerCosmos trajectory, calibrated parameter set or consumer performance measurement is available. The [research phases](10-roadmap.md), [fidelity levels](06-fidelity.md) and engineering milestones describe different decisions.

## 19.2 Browser feasibility and numerical dependencies

**Local compatibility check · 28 December 2026.** A disposable test outside the project exercised a published solver fixture on Linux and in a browser. It also tested a WebGPU render pass. These observations apply to this machine and launch configuration.

| Component | Configuration and result |
|---|---|
| Toolchain | Ubuntu 26.04.1, Rust and Cargo 1.101.0. Built the [Diffsol 0.20.3 library](https://docs.rs/diffsol/0.20.3/diffsol/) for `x86_64-unknown-linux-gnu` and `wasm32-unknown-unknown`. Both development builds succeeded using the [packaged lockfile](https://docs.rs/crate/diffsol/0.20.3/source/Cargo.lock), default features disabled, feature `nalgebra` enabled. |
| Numerical path | The upstream [exponential decay problem with an algebraic constraint](https://docs.rs/diffsol/0.20.3/src/diffsol/ode_equations/test_models/exponential_decay_with_algebraic.rs.html) used binary64, backward differentiation formulas (BDF) and dense LU through nalgebra 0.35.0. Native Linux, Node.js 24.16.0 and a Chrome worker returned the same three displayed values. |
| Browser | Google Chrome 159.0.8154.112, headless, local loopback origin. A dedicated worker instantiated the Wasm module, ran the fixture and transferred a three-element Float64Array to the main thread. The test used a minimal export, leaving TypeScript packaging and generated bindings to qualify at M0. |
| Graphics | The ordinary headless launch exposed the API but returned no adapter. A separate [Vulkan-enabled headless launch](https://developer.chrome.com/blog/supercharge-web-ai-testing) obtained an NVIDIA Lovelace adapter. A 16-byte upload and one-pixel RGBA8 render pass completed without a reported validation error. Readback gave the requested green pixel, [0, 255, 0, 255]. |

### Repeating the test

Build the unmodified published crate with `cargo build --locked --lib --no-default-features --features nalgebra`, appending `--target` and each target name in turn. Use the fixture named `exponential_decay_with_algebraic_problem` with coloring disabled. Select NalgebraMat and NalgebraLU over f64, use fixture defaults, set the stop time to 0.4 and step to the stop. Read the three state entries. The first two start at one and obey $\dot y=-0.1y$. The third must equal the second after consistent initialization. Each returned 0.9607894710118876. The exact $\exp(-0.04)$ is approximately 0.9607894391523232, giving absolute error $3.19\times10^{-8}$ [I].

For the successful graphics check the test launcher added `--use-angle=vulkan`, `--enable-features=Vulkan`, `--disable-vulkan-surface` and `--enable-gpu`. Adapter acquisition also failed on an earlier attempt with those flags. The successful probe requested the adapter after a short delay. The cause remains unresolved. Production must detect capabilities under normal browser settings. No launch flags or startup delay are a deployment requirement.

[Chapter 21](21-gpu-compute.md) tests computation separately. Full-network stiffness, sustained frame rates, restart, other browsers and R1 accuracy remain untested.

## 19.3 Rust components and model inputs

Use one Cargo workspace and a small number of compilation boundaries [A]. Apply the [engineering contracts](20-engineering-contracts.md) within and across crates. The model and numerical engine have no dependencies on a window, file path, browser clock or graphics device.

| Proposed component | Responsibility and dependency direction |
|---|---|
| `vita-model` | Decode versioned input bytes, check units, identities, source references and exact chemistry. Resolve stable names to dense indices. Return an immutable model or a list of errors tied to record IDs. |
| `vita-engine` | Depends on the model. Owns mutable runs, reaction evaluation, binding, numerical integration, events, observations and balance diagnostics. Hides solver details, selects a backend and accepts trials. |
| `vita-cli` | Native host for audits, batch experiments, convergence studies, comparison with reference solvers and artifact storage. Reads files and passes bytes into the shared core. |
| `vita-wasm` | Thin worker binding for the same core. Owns opaque run handles, translates errors and copies requested records across the Wasm boundary. |
| TypeScript host | Manages workers, validated messages, assets and storage. The worker runs optional WebGPU jobs. The main thread renders. Rust defines all rate laws, units and assays. |

### What makes an experiment runnable

Use the existing UTF-8 TSVs as versioned data inputs. Add a separate, strictly decoded JSON manifest for each future experiment [A]. Use Rust's [Serde data model](https://serde.rs/data-model.html) for typed records. Reject duplicate identifiers, unsupported versions, unknown required fields, invalid dimensions and non-finite values. Separate four records.

1. **Model.** Matrix identity, compartment map, face conventions, reference species, active columns, fast constraints, reservoirs, catalyst sharing, rate laws and their participant bindings.
2. **Parameter set.** Stable parameter ID, value or bounds, physical unit, original source and transformation, [evidence class](07-data-and-standards.md), operating conditions, uncertainty and correlations. Preserve the distinction between a measured zero and an unresolved input.
3. **Experiment.** Model and parameter revisions, initial amounts or allocation rules, geometry, external forcing, perturbations, measurement definitions, data split and time horizon. Provide the initial ensemble explicitly or specify its reproducible generation.
4. **Run policy.** Solver, enabled features, compute policy, precision, numerical scales, tolerances, output times, event priorities, resource limits, random streams if used and a failure policy.

**Three modes.** An audit needs chemistry only. A synthetic test supplies explicit artificial parameters and a known answer. A predictive run requires a value or declared sampled hypothesis for every active dependency. Unresolved quantities block the affected claim. A hypothesis run must remain labelled as such. The existing matrix and observations alone cannot initialize a predictive R1 run.

## 19.4 From the reaction catalogue to a running state

**Compile once per model variant.** Load the [inventory](13-inventory.md) and `r1-stoichiometry.tsv` using the [signed reaction convention](14-reactions.md). Preserve the source ordering for reproduction. Use distinct Rust index types for species, compartments, reactions and parameters. Build contiguous, column-oriented lists of nonzero signed integer coefficients. Store kinetic participants separately. A catalyst can control a rate while having zero net stoichiometry. A transporter must retain its original sides even where F1 merges its dissolved substrates.

The TSV records net coefficients after pooling. It cannot recover the original face of every participant. Transcribe the sided records from Chapter 14 into the model manifest before enabling transport kinetics. Require their F1 projection to reproduce every matrix entry, including zeros. Keep the original signed records as the authority for later compartment refinements.

| Storage lifetime | Contents and checks |
|---|---|
| Shared immutable model | Formula and charge vectors, signed matrix, side and volume definitions, constraint map, topology, parameter dimensions, reaction dependencies, observable definitions and model revision. Verify balances before any reduction. |
| Per-run configuration | Parameter draw, boundary trajectories, initial partition, active reactions, capacity assignments and numerical policy. Changes that alter the equations create a new recorded segment or model variant. |
| Accepted state | Physical time in seconds, component amounts in mol, signed integrated reaction extents, port exchanges, dynamic membrane charges in C, dry mass in kg when variable, lags, discrete modes, event cursor and numerical history. |
| Trial workspace | Candidate state, free species, activities, potentials, rates, derivatives, Jacobian, factorization and sample candidates. Preallocate for one run. Keep trial results private until the entire step passes. |
| Output | Full-precision scientific observations and diagnostics. A separate, replaceable display projection has no role in the next rate evaluation. |

Use binary64 for continuous state and CPU calculations. Record the precision of any [accelerated trial](21-gpu-compute.md). Convert input values and parameter units once. Apply the [accessible-volume rules](12-compartments.md) per state when evaluating concentrations. Never divide a face inventory by a zero volume. Treat quinones and the two cytochrome forms as finite carrier pools. The first F1 table already merges selected p solutes into c. Repeating that merge or adding an exchange term for it would spend the same material twice.

### Required reaction record

Bind each column ID to a rate family, participant indices and roles, activity convention, stoichiometric basis, enzyme capacity and its sharing group, regulatory inputs, thermodynamic parameters, validity range and evidence. Evaluate all rates from the same candidate state. Use the [reversible rate law](17-kinetics.md) where justified. Explicitly select passive conductance, equilibrium or an alternative supported law where appropriate. Compute drive from the complete signed reaction. Derive the Jacobian dependency pattern from those inputs, including regulation and implicit binding.

**Worked mapping.** W05 is one rotor revolution. Its record reads matrix ADP, phosphate, proton and ATP activities, water, the intermembrane proton activity and voltage. Its extent is mol of rotations. One positive extent produces three matrix ATP and carries ten inward charge equivalents. A capacity measured in mol ATP per second must be divided by three before applying this column. W06 then exchanges nucleotides independently. A whole-cell ATP readout cancels W06. A cytosolic trace retains it.

## 19.5 Amounts, constraints and conservation

Keep a full auditable matrix $S$ and a separate projection for each experiment. Let $P$ map reference forms into independent component amounts, $K$ select kinetic columns and $B$ select rapid equilibria. Require $P S_B=0$ for redistributed components. Prescribed bath rows become reservoir counters. For a dynamic component vector $x$, algebraic variables $y$ and signed boundary contributions $b$, the first continuous formulation is

$$
\dot x=P S_K v(x,y,t)+b,\qquad 0=g(x,y,t),\qquad
\dot\xi=v,\qquad \dot u=b .
$$

Here $S_K$ and $S_B$ denote column subsets. $\xi$ and $u$ accumulate reaction and boundary extents. Append regulatory and electrical equations separately as in [§18.3](18-integration.md). F1 fixes solvent volumes and records the water exchange that this implies. For a prescribed pH, voltage or activity account for the acid, charge or work supplied by the clamp. Each external flow enters once, either through a column or through a port.

### A concrete reduction

For B04 integrate cytosolic ATP total and magnesium total. Reconstruct free amounts and MgATP using the association equilibrium and both totals. For the minimal pair, if the bound amount is $q$, require $0\le q\le\min(n_{\rm ATP,total},n_{\rm Mg,total})$. Use the appropriate volumes and standard states in the equilibrium. Adding another ligand changes the coupled balances. Apply the same rule to B05 and the proton buffers B01–B03. Remove these columns from kinetic drift when using equilibrium. Solving both forms would count binding twice.

For each dynamic membrane integrate charge from the same signed reaction rates used in the chemical balance. Derive voltage from capacitance and area. Check charge against the inventory plus fixed charges and adjacent faces. A clamped potential instead requires an external current record. The [current identities](15-conservation.md) provide independent tests of the implementation.

### What to verify at each accepted step

Integrate the extent counters with the same numerical method and accepted history as the component state. For M0 use additional differential variables with their own scales. Never estimate integrated transfer by multiplying the last rate by the elapsed time. For signed component jumps $J$ compute

$$
r=x(t)-x(0)-P S_K\xi(t)-u(t)-\sum J .
$$

Check individual rows, global element and charge inventories including reservoirs, conditional moieties, positive volumes, bounds on stores and the algebraic residual. Accumulate both signed and absolute throughput. Use an independent reconstruction from the original integer columns so a mistaken compiled projection cannot validate itself. Repeat the derivation whenever a column or port changes.

For each autonomous dissipative step require the [signed free-energy check](16-thermodynamics.md). Keep separate records for work supplied by clamps, energy stored and dissipated power. At zero reactant activity evaluate the limiting rate. Do not insert a positive floor to make a logarithm finite. A missing formation energy leaves the corresponding thermodynamic test unresolved.

## 19.6 Stiff integration and failure handling

**First candidate.** Use [Diffsol BDF](https://docs.rs/diffsol/0.20.3/diffsol/) with Rust-defined rate functions and [pivoted dense LU](https://docs.rs/nalgebra/latest/nalgebra/linalg/struct.LU.html). Pin the tested release and resolved dependencies for qualification. Keep native libraries, JIT compilation, GPU kernels and threading outside this baseline. Compare the result with a smaller-step implicit Runge–Kutta method and, on native reference runs, [SUNDIALS CVODE](https://sundials.readthedocs.io/en/latest/cvode/Mathematics_link.html) or [IDA](https://sundials.readthedocs.io/en/latest/ida/Mathematics_link.html). Independent equations or analytic solutions must check shared modelling errors.

**Formulation.** Start with a reduced ODE wherever $g=0$ determines a unique physical $y$ locally. Solve binding at every candidate evaluation, including Newton iterations. In smooth regions the reduced Jacobian of $\dot x=f(x,y,t)$ is $f_x-f_y g_y^{-1}g_x$. Obtain the action by a linear solve. Check analytic directional derivatives against scaled finite differences in the interior and feasible one-sided differences at boundaries.

If binding elimination becomes poorly conditioned, diagnose independent totals, units and redundant constraints first. For a regular index-one system compare a semi-explicit DAE with mass matrix $\operatorname{diag}(I,0)$. Require consistent initial values and derivatives and a nonsingular algebraic block on the solution branch. Singular or nonunique physical states require new constraints or explicit finite-rate chemistry. A change of solver cannot establish uniqueness.

### Contract for one advance

1. **Prepare.** Validate the accepted state. Save a recoverable boundary including the event cursor, histories and counters. Choose the next physical stop. Ask the solver for one adaptive step. Its evaluations have no external side effects.
2. **Inspect.** Resolve the earliest event and discard any interval beyond it. Check local error, nonlinear convergence, finite values, chemical bounds, constraint residuals, charge, work signs and cumulative balances on the candidate to be accepted.
3. **Accept together.** Commit amounts, charge, extents, time, discrete state, samples and diagnostics as one transaction. A trial can evaluate an enzyme many times without spending its substrates more than once.
4. **Reject safely.** Restore the previous boundary and retry with a shorter interval, initially half [A]. At exhaustion of the retry budget, loss of time progress, invalid states or unresolved singularity, stop with the last good state and diagnostic record. Never repair an overdraft by independently clipping negative amounts.

A backend must support these semantics. If an internal iterate leaves the domain of a rate law, signal a recoverable failure or use a validated safeguarded solve. Qualify domain handling, root rollback and history restoration explicitly. If the candidate backend cannot support them, limit it to qualified tests while evaluating a replacement. A failed numerical solve is distinct from biological death.

**Scaling.** For each component choose a positive physical scale $s_i$ including initially empty pools. Weight the local estimate by $a_i+r_{\rm tol}|x_i|$, with $a_i$ in the unit of the state. Use separate scales for algebraic constraints. Verify reported global error through refinement. Default absolute tolerances in unscaled mol can exceed an entire [cellular ATP inventory](12-compartments.md).

## 19.7 Events and synchronization

Maintain three clocks. **Biological time** is continuous in seconds. **Observation times** belong to the assay. **Wall time** controls how much computational work the host requests. A frame cannot select a numerical step, force a solver restart or introduce a chemical event. A worker may yield between attempts without changing the experiment.

### Ordering rules

1. Parse prescribed times as exact decimal offsets with their original units. Convert once to integer nanoseconds for scheduled events [A], checking range and resolution. Keep the solver and located roots in binary64 seconds. Do not quantize internal steps. Resolve equality at a prescribed stop using the schedule ID and certified time error. Never merge distinct roots solely because they are close.
2. Set the next hard stop before advancing. Include changes in controls, knots in piecewise forcing, interventions and final time. Use the left-hand forcing for the step ending at a discontinuity. Locate any earlier state-triggered event. If the solver returns an endpoint beyond that event, reconstruct or reintegrate to the root, including all extents. Discard the overshoot.
3. Save the left limit. Apply earlier causal effects at the boundary, then scheduled updates and interventions in their declared physical order. Combine simultaneous withdrawals against one inventory. Disallow incompatible writes. Use sequence numbers to order equivalent operations only. If an order would change the biology and no priority is justified, stop or compare both orders as separate hypotheses.
4. Re-solve binding, geometry and charge, check constraints, evaluate newly triggered guards and save the right limit. Bound the number of zero-time transitions and report unresolved cycles. Restart multistep history after discontinuities. Record the event once, including its ID, sides and material transfer.
5. Sample inside an accepted smooth interval by validated interpolation and fresh algebraic reconstruction. At an event retain both limits and require an explicit choice for comparison. Invalid interpolated observations require refinement. Never interpolate across a jump.

### The first experimental clock

In [R1](18-integration.md), the 1.7 and 2.2 min glucose observations correspond to 102 and 132 s. The ATP observations at 100 and 130 s are on a different clock. Stop for feed restart at 120 s even with continuous linear glucose forcing. The interpolated value there is 32.94 µmol/L, or 0.03294 mol m⁻³ [I]. It is neither a measured ATP sample nor a command to set intracellular glucose. End at 540 s. Handle negative pre-event gas times as reference data unless an explicit prehistory is supplied.

**Later timescales.** Keep ATP, redox, proton handling and transport in one solve. For slower machinery exchange integrated extents at synchronization boundaries, re-evaluate competing demands and refine the exchange interval. Compare reversed split order. For stochastic channels use [integrated hazards](05-mathematical-framework.md), carry residual thresholds across events and restore draws on rejection. A firing channel must be removed from deterministic drift. Independently triggered cells need independent event histories.

## 19.8 Browser binding and worker protocol

The browser release is a static set of versioned JavaScript modules, Wasm, model data and WGSL shaders, served over HTTPS [A]. A server-side solver is unnecessary for a single local run. Use [wasm-bindgen's web target](https://wasm-bindgen.github.io/wasm-bindgen/reference/deployment.html) and its [TypeScript declarations](https://wasm-bindgen.github.io/wasm-bindgen/reference/cli.html). Pin compatible crate and CLI versions. Check the Wasm MIME type [application/wasm](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/instantiateStreaming_static). Validate that worker, model, module and host agree on their versions before starting.

**Worker boundary.** A [dedicated module worker](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers) owns the Wasm instance. The baseline uses one solver thread. The [Rust browser target](https://doc.rust-lang.org/rustc/platform-support/wasm32-unknown-unknown.html) lacks ordinary filesystem access and native thread spawning. Supply data as bytes and stream results through the host. A long synchronous solve prevents the worker from [processing messages](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Execution_model). Return to its event loop after bounded batches of attempts, including failures.

### Version 1 messages [A]

Use structured envelopes containing protocol version, run ID, generation, request sequence and operation. Echo these in responses. Use integer strings for wide IDs and scheduled nanoseconds. Send report times in binary64 seconds. Runtime checks must reject mismatched array lengths, units, IDs or versions before mutation.

| Request | Response and semantics |
|---|---|
| Load | Accept model bytes, manifest and policy. Reply with validation diagnostics or Ready carrying model identity, field order, units, initial time, outputs and compute policy. |
| Run, Pause, Resume | Run to a declared scientific horizon. Yield internally for pacing. Pause acknowledges the actual accepted boundary. Resume retains history. Advancing the wall clock during pause adds no biological time. |
| Schedule | Validate a future intervention and acknowledge its effective time and sequence. Reject late commands with the current boundary. Repeated identical IDs return their prior result. Conflicting reuse fails. |
| Subscribe, Release | Select a read-only projection and return a transferred buffer by slot and generation. Subscription frequency affects only publication. |
| Save, Restore | Save at a validated boundary. Verify format and model identity before restore. Increment generation and discard old compute jobs, replies and display buffers. |
| Cancel | Stop after the current bounded operation, finalize partial scientific records with a reason and invalidate the handle. A terminated worker may recover only through a durable record. |

Emit ordered Sample, Event, Warning, Failure and Complete records independently of display updates. Each carries accepted time and a monotone record sequence. Log failures with stage, entity IDs, units, attempted interval, residual and last accepted time. On a [hidden document](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API) request a pause and persist the last acknowledged state. If suspension interrupts this, resume from a verified record. No automatic catch-up.

## 19.9 WebGPU rendering boundary

Use TypeScript and the browser's [WebGPU API](https://www.w3.org/TR/webgpu/) directly for presentation, with WGSL shaders [A]. Start on the main thread with simulation in the worker. A later native display can consume the same snapshots through [Rust wgpu](https://docs.rs/wgpu/latest/wgpu/struct.Backends.html). Native rendering is outside M0. The numerical engine has no graphics dependency.

### Three different data products

| Product | Format, lifetime and loss policy |
|---|---|
| Scientific stream | Full precision, with stable IDs, observation basis, units and validity. Acknowledge ordered chunks after storage. If the queue fills, pause at a valid boundary. Never silently drop samples. |
| Restart record | Complete accepted state or reproducible replay inputs. Restore only after integrity and compatibility checks. A saved time series omits internal state. |
| Presentation snapshot | A complete selection of current derived values with model identity, generation, sequence, accepted time and layout ID. Newer snapshots may replace older ones. Dropping one has no effect on either scientific product. |

For the first layout send field names, units, transformations and offsets once in Ready. Send an ordered array of scaled binary32 values and a validity mask per snapshot. Use a separate mask instead of encoding unknowns as zero. Keep physical scale factors and the binary64 time in the envelope. The [WGSL scalar types](https://www.w3.org/TR/WGSL/#scalar-types) and [floating-point rules](https://www.w3.org/TR/WGSL/#floating-point-evaluation) motivate the separation of storage precision. Display data never feed back into the cell. [Compute results](21-gpu-compute.md) use a separate validation path.

**Buffer ownership.** Allocate three standalone transferable buffers per active layout [A]. The worker packs a projection into a free slot and transfers its ArrayBuffer. The host validates generation and size, releases obsolete buffers and uploads the newest complete one. Return the source slot after the [WebGPU writeBuffer copy](https://www.w3.org/TR/webgpu/#dom-gpuqueue-writebuffer), respecting four-byte destination alignment and byte count. Each [transfer detaches the sender's buffer](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects). Never transfer the Wasm heap or retain views across [memory growth](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory/grow).

If no slot is free, skip packing. Bound outstanding GPU submissions separately. Wait for a fresh complete snapshot after a layout change. Shared memory may be evaluated later if profiling justifies [cross-origin isolation](https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated) and an atomic ownership protocol.

**Display device only.** Check the [secure context and API](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/gpu), [adapter availability](https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter), device creation, limits and pipeline validation. On [device loss](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/lost) retire affected resources and attempt a fresh device and upload. Bound retries. Keep the worker running headless. Handle [compute loss](21-gpu-compute.md) separately. Failure to instantiate Wasm instead disables browser execution and leaves the native host available.

**Scientific meaning.** F1 supplies quantities by compartment. It cannot establish individual molecular positions or trajectories. A display that distributes markers within a compartment must identify that placement as illustrative and use independent randomness. Only a validated spatial model can supply simulated coordinates.

## 19.10 Replay, checkpoints and solver qualification

**Determinism contract [A].** An experiment is identified by the ordered model, initial state, parameter draw, physical event log and numerical policy. Repeating the same commands at the same accepted biological times must reproduce the experiment independently of how frequently the host reads it. Interactive sessions with different effective intervention times are different experiments.

| Record | Required content |
|---|---|
| Run manifest | Format version, model and input digests, scientific revision, engine commit, Rust toolchain, dependency locks, build flags, target, solver options, backend transitions, kernel digests, precision, environment, measurement rules and data split. |
| Event log | Requested and effective times, cause, direction, event ID, ordering decision, parameter or mode changes, material jumps, errors and outcome. Record external inputs as values, independent of browser timestamps. |
| Scientific state | Index layout, component amounts, geometry, membrane charge, fixed backgrounds, reservoirs, cumulative extents, lag variables, time, event queue, forcing cursor, discrete modes and output sequence. |
| Continuation state | Solver order, step sizes and history, controller and root state, relevant caches and pending stochastic thresholds. Record the random algorithm, stream identity, seed and counter for each future stochastic process. Exclude graphics resources. |

Use versioned, length-checked binary64 arrays with specified little-endian encoding for saved continuous state. Preserve integer counts exactly. Write a complete record and verify its digest before promoting it. On corruption or model mismatch reject the restore and retain the previous valid record. Prevent duplicate observations by resuming from the stored sequence and confirming the last durable chunk.

**Two restart guarantees.** First support replay from the initial state and accepted input log. Permit a portable physical restart with a fresh consistent solve only if it passes the refinement comparison. Label the new segment. Offer exact continuation only after complete history restoration passes a byte comparison on the same qualified build. Calling a solver checkpoint method alone does not establish this guarantee.

### Specific Diffsol checks before adoption

- The published [dependency manifest](https://docs.rs/crate/diffsol/0.20.3/source/Cargo.toml) requests both faer and nalgebra through lower layers. Verify the resolved graph and final Wasm size. The feature selection in §19.2 identifies the chosen solver path.
- The [implicit callbacks](https://docs.rs/crate/diffsol/0.20.3/source/src/ode_solver/builder.rs) return no recoverable error value. Start with synthetic functions defined on every trial. For restricted chemistry require a tested, finite trial evaluation with an invalid-attempt flag and rollback, a safeguarded nonlinear solve or a backend exposing recoverable failures. A failed step may have [already advanced internal state](https://docs.rs/crate/diffsol/0.20.3/source/src/ode_solver/bdf.rs).
- The [step and checkpoint API](https://docs.rs/diffsol/0.20.3/diffsol/ode_solver/method/trait.OdeSolverMethod.html) can report a root while retaining a later endpoint. Checkpointing can reset the Jacobian. Test both effects explicitly. Passive observation must leave solver history untouched.

Use fixed traversal and summation order. On the same qualified CPU build require identical scientific bytes for deterministic tests. Across targets or compute backends compare events, invariants and scaled errors. Rust permits variation in [transcendental precision](https://doc.rust-lang.org/std/primitive.f64.html#method.exp). Cross-platform bitwise identity remains unproven.

## 19.11 Automated scientific verification

Run the same fixtures through the native and Wasm hosts. Expected values below follow from the [catalogue](14-reactions.md), [balance identities](15-conservation.md), [thermodynamic example](16-thermodynamics.md) or the stated synthetic equations. Keep expected answers independent of the tested kernels. These proposed M0 tests still require implementation.

| Fixture | Required result and deliberate failure |
|---|---|
| Full matrix | Before projection require 119 rows, 102 columns, 391 nonzeros, exact rank 93 and zero integer element, scaffold and charge residuals. Removing the product H in R06 must identify R06, H and charge. |
| Forced extents | Match all six net reactions in §15.5 exactly. Fermentation from one glucose gives two ATP, two ethanol and two CO₂ with NAD(H) restored. Cycling S02 and S06–S09 leaves glycogen unchanged and spends one ATP. |
| Transport topology | Matrix charge coefficients divided by $F$ for W03–W08 are −2, −8, +10, +1, 0, +1. One W05 plus three W06 and three W07 delivers three ATP with 13 inward charge equivalents. Swapping an inner-membrane side must fail even if global charge still balances. |
| Binding | Isolated B04 conserves ATP and Mg totals. In one ideal volume use totals 2 and 1 and dissociation constant 1 in a shared concentration unit. The physical bound concentration solves $(2-q)(1-q)=q$, giving $2-\sqrt{2}$. Reject the larger root. |
| Adenylates | With ports closed, $\Delta A=-\xi_{\rm R02}+\xi_{\rm R10}$. Add IMP, Ino, Hx and ASuc to recover a constant. ATP and MgATP must each contribute once. A zero adenylate sum yields an undefined charge ratio. |
| Driving force | Under §16.5 inputs accept synthase costs −5.92 and +3.73 kJ/mol ATP at −150 and −120 mV respectively, within rounding. Stall is near −131.6 mV. A forward synthase rate at the second voltage must fail even though the combined delivery cost is favourable. |
| Scarcity and failure | Offer two simultaneous withdrawals of 0.6 from a common stock of 1 in test units. Reject the combined attempt without partial payment. Retry continuous flow on a smaller interval or reject incompatible discrete events. Inject a singular constraint and a failed step. Neither may publish a sample. |
| Clock and restart | In a synthetic normalized test, $\dot x=-1$ from $x=1$ until $x=0.75$, then $\dot x=0$. Force a proposed step across the root. The transition occurs once at 0.25 s and $x(1)=0.75$. Repeat across a save, pause, hidden tab, dropped snapshots and missing GPU. |

Run fast fixtures for each change. During release qualification repeat with the locked browser package, test memory growth, stale buffers, cancellation, corrupt checkpoints, device loss and a full scientific output queue. Archive the smallest failing case, reference answer, build manifest and residuals.

## 19.12 Numerical accuracy and performance budgets

### Reference trajectories [A]

Use two independent closed pairs $A\rightleftharpoons B$ with normalized total one and $A(0)=1$. For forward and reverse rates $(k_f,k_b)$ in s⁻¹, the exact solutions follow by integrating $\dot A=k_b-(k_f+k_b)A$.

$$
A(t)=\frac{k_b+k_f\exp[-(k_f+k_b)t]}{k_f+k_b},\qquad B(t)=1-A(t).
$$

Use (999, 1) and (0.75, 0.25) together for a thousandfold separation in relaxation time. Check both pairs at 0, 0.001, 0.01, 0.1, 1 and 5 s. The first A at 0.001 s is 0.368511562 and the second at 1 s is 0.525909581 [I]. Evaluate the full formula for acceptance. Also run the algebraic decay fixture from §19.2 with consistent and inconsistent starting guesses.

For these synthetic cases only, propose $r_{\rm tol}=10^{-6}$ and $a_i=10^{-10}s_i$, with unit scale for each normalized component. Require maximum absolute component error below $10^{-5}$, each closed-pair sum within $10^{-10}$ of one, normalized binding residual below $10^{-9}$ and event error below $10^{-7}$ s. Repeat with both tolerances tenfold tighter and the maximum step halved. Require agreement inside the same bounds and investigate any persistent error plateau. These thresholds are engineering decisions independent of assay uncertainty.

### Cost model and measurement plan

For dimensions $s$ and $r$, sparse balance assembly visits the nonzero entries. A dense Jacobian stores $8s^2$ bytes. Factoring it costs about $2s^3/3$ arithmetic operations by Gaussian elimination. Rates, binding and the number of nonlinear iterations determine the actual cost.

| Illustration derived from the audited matrix | Bytes or work [I] |
|---|---|
| 119 reference amounts and 102 rates | 952 and 816 bytes in binary64. Matrix application visits 391 coefficients. |
| One dense square array | 113,288 bytes at 119 variables. With another 102 integrated extents, 390,728 bytes at 221 variables. These are illustrative sizes before projection or extra constraints. |
| 119 display scalars and four 32-bit validity words | 492 bytes per snapshot, 1,476 bytes for three slots, 14,760 bytes/s at 30 publications/s, excluding metadata, geometry and copies. |

Report native and browser results separately. Retain the [one biological second per wall second target](06-fidelity.md) for one represented cell without a discrete GPU. Benchmark cold start separately from five warm runs [A]. For R1 measure control and perturbation over 540 s each with output enabled. Report time per phase, throughput, median and 95th percentile worker latency, worst pause delay, peak memory, Wasm heap growth, sample volume, rejected steps, Jacobian builds, solver iterations and residuals. Identify CPU, GPU, browser, build and tolerance policy. No measured throughput is claimed.

## 19.13 Experimental validation and scaling decisions

**Separate three questions.** Does the engine solve the specified equations? Can the candidate mechanism predict data outside its calibration subset? Can the hardware run the accepted model fast enough? A fast integration can fail chemistry. A converged integration can reject a biological hypothesis.

### R1 evidence pipeline

1. **Reconstruct.** Load `r1-observations.tsv` with the [original deposit](https://doi.org/10.34894/LOOQ71) lineage. Require 1,797 rows with figure and source line intact. Use 19 experimental glucose values as pooled forcing. Keep gases on their own time axis. Preserve missing entries and duplicate labels. The normalization check on all 154 complete records requires the unfiltered original Figure 6a file.
2. **Test the assay code before fitting.** Recreate the [Chapter 18 table](18-integration.md) from 52 complete triples at 19 times. At time zero only A and C have full triples. Their recomputed mean adenylate sum is 10.430 µmol/g dry biomass and mean energy charge 0.881 to displayed precision. Preserve the archived basis separately. Never use an inferred normalization factor as a stoichiometric coefficient.
3. **Freeze the prediction.** Version the feasible starting ensemble, parameter ranges, calibration observations, missing-data policy and comparison metric. Pair an unperturbed control with each forced run. Use matched baseline quantities, supported enzyme assays and declared carbon trajectories for calibration. Reserve post-interruption adenylates, purines, NADH and gas trajectories. These are retrospective tests because they have already been inspected.
4. **Predict the measured quantity.** Sum recovered amounts across represented cells and compartments, divide by pooled dry mass and convert mol/kg to µmol/g by multiplying by 1,000. Form ratios within the corresponding simulated extract. Summarize across cultures afterwards. Apply the [assay and uncertainty rules](07-data-and-standards.md) to dependent observables, gas transfer and lag. Never count both a derived ratio and its inputs as independent measurements.
5. **Decide.** Report signed component errors, extrema over actual sampling windows, recovery timing, cumulative deficits, control drift and interval coverage. Compare with the constant baseline and simpler mechanisms. Require numerical uncertainty small relative to the intended discrimination. If alternative measurement bases reverse the ranking, report it as unresolved. Preserve failed predictions and check source overlap before an independent challenge.

### Where to spend computation

Measure the same CPU run headless, with snapshots discarded and with WebGPU rendering. Exercise stalled storage and a missing adapter. Profile rate evaluation, binding, linear solves, output packing and GPU submission separately. A first worker policy yields after eight solver attempts or roughly 4 ms of host work, whichever comes first [A]. A single call can overrun that budget. Measure it and set solver iteration bounds. Never change physical rates or solver accuracy to meet a frame target.

Start with independent runs for parallel ensembles. If linear solves dominate, compare sparse factorizations and exploit the one-way dependency of passive counters. [Chapter 21](21-gpu-compute.md) sets separate numerical, recovery and end-to-end speed requirements for optional WebGPU computation.

## 19.14 Implementation sequence and release decisions

These milestones order engineering work. The [scientific roadmap](10-roadmap.md) sets the evidence needed for a biological claim. Passing M0 permits implementation of kinetic pathways. It does not certify the reference cell or predict survival.

| Milestone | Deliverable | Evidence for completion |
|---|---|---|
| M0a · Input audit | Native Rust model loader and audit command. Use the committed matrix and observation files directly. | Reproduce the exact matrix and assay checks. Produce ID-specific failures for invalid chemistry, topology, data selection and units. |
| M0b · Numerical engine | Single-threaded binary64 core, synthetic ODE and algebraic fixtures, physical stops, rejection, extents, restart and structured output. | Pass §§19.10–19.12, including failure injection, tighter tolerances, independent references and conservation at intermediate times. |
| M0c · Browser qualification | Bind the same fixtures to a worker with Wasm and TypeScript. Render a synthetic snapshot with WebGPU. | Test native and browser agreement, bounded queues, pause and replay. Record normal-launch results in desktop Chromium, Firefox and WebKit-based browsers. State supported versions and limitations individually. A headless result alone cannot qualify a rendering target. |
| M1 · Carbon metabolism | Couple glucose entry, glycolysis, fermentation, redox recycling and bounded ATP demand. | Correct net reactions and stable positive test cases. Distinguish depletion from solver failure. |
| M2 · Respiratory work | Add matrix carbon oxidation, respiratory carriers, synthase, transport and leak. | Verify reversal, finite carriers, per-membrane current, costs and no sustained unpowered work. |
| M3 · Integrated reference | Couple purines, reserves, nitrogen, omitted demands and assay mappings. | Physically feasible initial ensemble and stable paired control. Publish residuals and unresolved boundaries. |
| M4 · Nutrient challenge | Evaluate the frozen R1 experiment. | Publish the §19.13 comparisons and rejection decisions. A reproducible failure is a scientific result. A claim of predictive success needs the prespecified criteria. |
| M5 · Carbon calibration | Constrain steady exchange and fit early carbon changes. | Preserve M3, reserve ATP and recovery data, test demand and purine alternatives and report failures. |
| M6 · Adenylate turnover | Test finite RNA incorporation, AMP return and biomass-associated demand. | Balance both added events, compare assay bases, audit the ATP and purine budgets and test the early response. |
| M7 · ATP supply | Test pyruvate kinase regulation, phosphate binding, reserve release and respiratory substrate access. | Pair all 16 combinations. Check ATP, redox and carbon inventories and compare depletion and recovery without fitting ATP. |
| M8 · First ten seconds | Compare five bath profiles and twelve upper glycolysis models. | Verify the ten-second inventory against reaction extents. Test paired carbon and redox changes, controls, restart and the full response. |
| M9 · Lower glycolysis | Test reversible exchange, pyruvate consumption and NADH oxidation. | Check signed extents and compartment balances, assay recovery, measurement timing and ATP recovery in all 16 cases. |
| M10 · Spatial architecture | One µm frame, stable structure identities and a read-only rendering projection. | Check every tracer cell centre against the displayed surfaces. |
| M11 · 3D yeast | Build an orientable mother and bud with inspectable organelles. | Verify the presented image, selection, label placement and visibility. |
| M12 · Inspection | Zoom, clip, attenuate the wall and focus on structures. | Check pointer, keyboard and narrow-screen controls with time paused. |
| M13 · Metabolic activity | Project signed rates and stocks from the accepted M9 pairs. | Match reaction identity, equation, units, direction and sample second. Preserve the failed R1 predictions. |
| M14 · Spatial diffusion | Compare a worker-dispatched WebGPU field with a Rust reference. | Check the full trajectory at batch boundaries, device loss, reset and CPU recovery. Benchmark acceleration separately. |
| M15 · Transport and reactions | Add boundary exchange, local binding, release and conversion. | Check flux reversal, closed inventories, site capacity, convergence and signed exchange. |
| M16 · Intracellular motion | Animate carriers on actin, cortical patches and organelle inheritance. | Check path clearance, tether times, replay and route closure at separation. |
| M17 · Budding | Use an illustrative resource ledger for growth, adaptation, injury and repair. | Verify the balance each minute, recovery, terminal arrest and separation. |
| Subsequent expansion | Homeostasis, renewal, growth and reproduction in order. | Retain previous tests and meet the separate physiological requirements of research phases 2–5. |

**Reproducibility.** The native Rust audit reads the two tables, checks the signed matrix and reproduces the R1 sample groupings. It reports the model revision, input digests, units, counts, residuals and failed IDs. The test suite includes deliberately corrupted fixtures. The calibration command recomputes the early carbon fit and checks it against the frozen browser hypothesis.

**Scope boundary.** M0–M9 use CPU binary64 for the scientific trajectory. The 3D explorer projects M9 into an illustrative geometry. Its reaction–diffusion experiment and one-cycle resource model are independent prototypes. Their numerical checks cannot qualify a spatial R1 prediction, a physiological growth law or autonomous reproduction.
