# M14–M15 · Diffusion and local reactions

**Follow the tracer.** Open `cell-odyssey-lab.html` and select **Diffusion**, or open the [hosted tracer view](http://127.0.0.1:4173/lab.html#diffusion). Press Play and compare the two gold labels. Site A is closer to the membrane patch and fills faster at first. Turquoise dots show free tracer spreading through the cell. Gold rings show tracer held at the sites. Some of it detaches and some becomes mobile product, shown as violet diamonds. Select **Product** to watch it spread from both sites. Select **Product** again to restore all three layers.

Each mark samples the local concentration. The display uses a different sensitivity for each layer so even dilute product is visible. The model tracks concentrations, so the marks cannot be used to count or follow individual molecules. Select a site to read the concentrations at its centre. The percentage next to each site measures occupied capacity across the whole cluster. The playback bar shows the fraction of all tracer inside the cell that is bound.

**Try closing the membrane.** Where does free substrate go when the membrane is closed? Disable transport and processing, then reset. Substrate still binds at the two clusters. Bound tracer rises and the total stays fixed. Enable processing and a mobile product appears. Reopen transport and lower the external bath after a high exposure to see the membrane flux reverse.

This separate browser experiment shares **no inventory, clocks or fitted quantities** with [M9](lower.md) or the life-cycle model. All dimensions, concentrations, rates and tolerances below are illustrative design assumptions [A]. Counts and numerical checks are derived from the [grid and equations](../crates/vita-engine/src/field.rs) [I]. These anonymous tracers have no assigned chemical composition, charge or energy budget. The example conserves one tracer label per molecule. It cannot predict yeast metabolite concentrations, binding affinities, ATP use or viability.

## M14 · Cytosol and exchange

Coordinates are in µm. A $32^3$ grid has pitch $h=0.16$ and cell centres at $(i+0.5-16)h$ on each axis. Keep the interior of the ellipsoid with semiaxes $(2.55,2.28,2.22)$. Exclude the nuclear sphere centred at $(-0.73,0.42,0.18)$ of radius 0.79 and the vacuolar sphere centred at $(0.87,-0.56,0.04)$ of radius 0.78. The result has 12,199 equal voxels and a discrete volume of 49.967104 µm³. The shape is fixed. Other organelles and crowding are unresolved.

Use free substrate $S$, bound tracer $C$ and free product $P$ in µM. Initially $C=P=0$ and $S=0.2+6\exp[-d^2/(2\times0.42^2)]$, where $d$ is distance from $(-1.92,0.05,0.86)$. Round this initial value once to binary32 so both backends start identically.

Each voxel has up to six neighbours. Across a missing face substitute the voxel's own value, giving zero diffusive flux. The two organelle surfaces reflect tracer. Let $m$ count outer membrane faces on a patch where the voxel centre satisfies $x<-1.6$ and $z>0$. Let $n$ count all outer faces. There are 356 patch faces and 4,064 outer faces. This staircase boundary approximates a curved membrane. Its face area and volume are grid-dependent.

For $L(X)=\sum_{j\sim i}(X_j-X_i)$ and $\Delta t=0.01$ s, first move the two mobile species.

$$
u=\Delta t\,m k_S(B-S), \qquad w=\Delta t\,n k_P P,
$$
$$
S^*=S+(D_S\Delta t/h^2)L(S)+u, \qquad
P^*=P+(D_P\Delta t/h^2)L(P)-w.
$$

| Control or coefficient | Definition |
| --- | --- |
| Diffusivities | $D_S=0.24$, $D_P=0.12$ µm²/s |
| Bath | $B=8$ µM while the pulse is on, 0.4 µM otherwise. External product remains zero. |
| Transport | Per exposed face, $k_S=4$ and $k_P=2$ s⁻¹. Disable transport to set both to zero. |

The bath is an infinite reservoir. A negative $u$ represents substrate leaving the cell. The rates already incorporate the face area to voxel volume ratio. At another pitch, preserving a given permeability would require rescaling each rate inversely with $h$.

## M15 · Local sites and processing

Two stationary clusters have centres $(-1.53,-0.57,0.86)$ and $(0.58,0.91,0.81)$ and radii 0.60 and 0.64 µm. Their 497 voxels have site capacity $T=4$ µM. Elsewhere $T=0$. The reaction scheme is $S+E\rightleftharpoons C\rightarrow P+E$ with available sites $E=T-C$. Take $k_{on}=0.8$ µM⁻¹s⁻¹, $k_{off}=0.4$ s⁻¹ and $k_{cat}=0.6$ s⁻¹. Disabling processing sets only $k_{cat}$ to zero.

The solver uses first-order splitting. A rational approximation to the mass-action binding extent limits capture by both free pools. Release and conversion use the previously occupied sites.

$$
a=\frac{\Delta t\, k_{on}S^* E}{1+\Delta t\, k_{on}(S^*+E)},\qquad
b=\Delta t\, k_{off} C,\qquad r=\Delta t\, k_{cat} C,
$$
$$
(S',C',P')=(S^*-a+b,\ C+a-b-r,\ P^*+r).
$$

**Stability and conservation.** The maximum combined diffusion and exchange weights are bounded above by $6(D\Delta t/h^2+k\Delta t)$, giving 0.8025 for substrate and 0.40125 for product. Both updates therefore preserve nonnegativity. The denominator guarantees $0\le a\le\min(S^*,E)$, and $b+r\le0.01C$. Hence $0\le C'\le T$. Reaction increments cancel in the sum, and each neighbour difference cancels with its reverse. Audit

$$
M=h^3\sum_i(S_i+C_i+P_i),\qquad
R=M-M_0-h^3\sum_{\rm steps}\sum_i(u_i-w_i).
$$

Amounts use µM·µm³. The only transfer across the boundary is the signed exchange term. No negative concentration is clipped and no pool is renormalized.

## Computation and checks

The [explorer client](../web/src/space/field-client.ts) delegates an experiment to a [dedicated module worker](../web/src/space/field.worker.ts). The worker owns [TracerField](../web/src/space/field.ts), dispatches GPU work and calls the Rust solver. A request freezes the controls for 1–64 steps. The worker checks the sequence and expected starting step. The client checks the reply sequence, ending step, array lengths and concentration bounds. A malformed message or an unrecoverable engine failure stops the client.

Only display copies reach the explorer. Voxel coordinates, capacities, patch face counts and both bath concentrations transfer once at initialization. Subsequent replies transfer three binary32 concentration arrays, 146,388 bytes per accepted batch, plus diagnostics. Reset immediately displays the cached initial state, preserves the requested controls and invalidates any pending presentation. The worker completes outstanding work before resetting its Rust handle at the start of the next requested interval. No stale frame can replace the reset view.

The [Rust engine](../crates/vita-engine/src/field.rs) owns the mesh, coefficients, binary64 CPU solver, amounts and clock. Its [Wasm interface](../crates/vita-wasm/src/field.rs) exposes copies of positions, topology and accepted concentrations. When available, a [WebGPU compute shader](../web/src/space/field-gpu.ts) reads one field and writes a separate field in binary32, swapping roles each dispatch. The fourth lane accumulates signed exchange within a batch. Rust adds that batch total once in binary64. Every candidate must pass Rust's independent CPU trial from the same accepted start, including the GPU's prior rounding. This check adds work. The performance and adapter qualification gates in [Chapter 21](science/21-gpu-compute.md) remain open.

Reject nonfinite values, negative concentrations and capacity violations. Each GPU lane, including exchange, must agree with CPU value $x$ within $3\times10^{-5}$ µM plus $3\times10^{-5}|x|$. Require $|\Delta R|/\max(M_0,M)$ below $3\times10^{-6}$ on GPU or $10^{-10}$ on CPU and $|R|/M_0\le3\times10^{-5}$ on GPU. CPU recovery inherits the last accepted rounding error. Adapter failure, device loss, a timeout or a failed GPU check retires the GPU path. Rust can recompute that same interval on the CPU from its untouched accepted state. A failed CPU check stops the interval.

**Reproducible checks.** From the repository root, run the native fixtures and [field tests](../web/tests/field.spec.mjs) with the [web prerequisites](../web/README.md) installed.

```sh
cargo test --locked -p vita-engine field::tests
cd web
npm run build
./node_modules/.bin/playwright test field.spec.mjs --project=chromium
WEBGPU=1 ./node_modules/.bin/playwright test field.spec.mjs --project=chromium
```

The CPU tests check topology, constant fields, an impulse, turnover, open and closed balances, flow reversal, input rejection and deterministic replay. Invalid GPU arrays injected through the Wasm boundary test size, site capacity, nonfinite values, signed flux disagreement and a small systematic bias that violates the global balance. Each rejection leaves the accepted state unchanged. With the high bath and all processes active at 2.56 s, the reference gives 43.17232 free, 2.92524 bound and 2.37923 product in µM·µm³. At 0.64 s the largest local difference between 10 and 5 ms steps is 0.015186 µM. Between 5 and 2.5 ms it falls to 0.007607 µM, consistent with first-order time error. Spatial convergence and the effective membrane area under refinement remain untested.

The opt-in Vulkan test compares a 1,016-step GPU trajectory to an independent CPU replay from time zero. It alternates 64- and 63-step intervals, lowers the bath, closes the membrane and disables processing. The maximum reported concentration discrepancy must stay below $10^{-4}$ µM and the absolute mass residual below $10^{-4}$ µM·µm³. It also checks cancellation and destroys the device to exercise CPU recovery.

The worker integration test changes controls during an interval, issues a reset with work pending, immediately requests a fresh interval and disposes the client before another reply. It checks that mutations of returned arrays cannot corrupt the cached reset state. Under the Vulkan configuration it also requires GPU execution inside the worker.

**Local numerical observation [M], 28 December 2026.** In the headless Chrome Vulkan run, the maximum difference between the two published binary32 concentration fields across all three species and all 16 batch endpoints was $1.669\times10^{-6}$ µM. The largest absolute balance residual was $1.141\times10^{-6}$ µM·µm³. Reset during pending work left the clock at zero. After device destruction the next five steps ran on the CPU and the three published arrays agreed exactly with a fresh five-step CPU run. These measurements apply to that configuration and schedule.
