# InnerCosmos · First executable R1 experiment

The [M5 follow-up](calibration.md) preserves this comparison and adds a separate carbon-constrained model.

**Result for `r1-f1-illustrative-v1`.** The integrated model recovers ATP too quickly and misses the size and timing of the drop. It also overproduces carbon dioxide under steady glucose. Reject this parameterization and boundary closure for quantitative R1 prediction. The numerical checks below are distinct from this biological result.

This is a runnable test of a reduced model of [CEN.PK113-7D](science/01-reference-cell.md). It holds dry mass and accessible volumes fixed for 540 s. It has no growth, division, survival decision or spatial concentration field. The [discovery report](science/README.md#report) documents the design that preceded this implementation.

## Reproduce the result

Run from the repository root with the [pinned toolchain](../rust-toolchain.toml). Each command produces one JSON document on standard output. Invalid input or a numerical failure produces a nonzero exit status and a diagnostic on standard error. A successfully calculated comparison can reject the model.

```sh
cargo build --release --locked -p vita-cli
target/release/vita-cli audit
target/release/vita-cli audit docs/science/data/r1-stoichiometry.tsv docs/science/data/r1-observations.tsv
target/release/vita-cli verify
target/release/vita-cli run m3 control
target/release/vita-cli run m3 interruption
target/release/vita-cli compare
```

Use `m1`, `m2` or `m3` with either scenario. M4 is the `compare` operation. [Launch the browser lab](../web/README.md) for the paired traces, selectable observables, step controls, checkpoints and export. The native output includes the complete terminal transfer and work ledger.

## What each milestone implements

| Milestone | Implementation | Evidence and boundary |
|---|---|---|
| M0a | [Model import](../crates/vita-model/src/lib.rs) checks the frozen [TSVs](science/data/README.md) and the separately transcribed sided events. | 119 rows, 102 columns, 391 nonzeros and exact rank 93 by fraction-free elimination. All elemental, scaffold and charge residuals vanish. Mutations to topology, chemistry, units and observation identity fail with source evidence. Other revisions need a new catalogue or observation selection. |
| M0b | [Numerical kernel](../crates/vita-solver/README.md) with adaptive explicit and stiff implicit methods, a scalar root guard, physical stops, simultaneous transfers and restart. | `verify` checks the [analytic fixtures](science/19-engineering.md) including a 1,000-fold rate separation, a reduced algebraic constraint, Mg binding, depletion, retry and a stop at 0.25 s. Diffsol BDF remains an alternative. No general DAE or independent CVODE/IDA qualification is claimed. |
| M0c | [Wasm binding](../crates/vita-wasm/src/lib.rs), TypeScript module worker and WebGPU presentation with SVG fallback. | Every scientific sample is binary64 on the CPU. A display may skip frames. [GPU computation](science/21-gpu-compute.md) remains unqualified and disabled. |
| M1 | 17 signed columns. G00–G10, F01–F02, E04–E05, R01 and D03. | Glycolysis, fermentation, redox recycling, adenylate kinase and residual hydrolysis share finite ATP, ADP, AMP, phosphate and NAD(H). The total adenylate count is invariant. |
| M2 | 38 columns. Add T01–T10, W01–W08 and E01–E03. | Matrix carbon, finite quinone and cytochrome pools, separate NAD(H) pools, oxygen transport, coupled ATP production, nucleotide and phosphate carriers, leak and a dynamic capacitor. Independent reversal tests check synthase and export. |
| M3 | 59 columns. Add S01–S09, R02–R10 and N05–N07. | Reserve cycling and purine redistribution with finite nitrogen substrates. Aspartate replenishment uses the specified transamination. Ammonium released by R02 can enter N05. Nitrogen exchange and growth ports are closed. |
| M4 | [Retrospective comparison](../crates/vita-engine/src/validation.rs) at actual sampling times, paired controls, two sensitivity cases and tighter numerical controls. | No fitting to the post-interruption observations. The data were previously inspected. The three parameter sets are illustrative sensitivity cases with no statistical coverage guarantee. |

## Parameter provenance and equations

**Measured inputs and inferred scales.** The [Minden V1 deposit](https://doi.org/10.34894/LOOQ71), its [article](https://www.mdpi.com/2218-1989/12/3/263) and the [data selection](science/data/README.md) define the observation record. Figure 2b supplies the 19 external glucose means. Interpolate linearly in seconds and convert µmol/L to mol/m³. The interruption starts at 0 s. Pump restart at 120 s is a recorded stop with continuous interpolated glucose of 32.94 µmol/L. The control holds 145.5 µmol/L. Every knot is an integer second in this dataset. The solver cannot advance beyond the next sample or event.

**Amounts.** The working coordinate is µmol per gram of fixed dry mass. For a cell with dry mass $m_d$ kg, multiply by $10^{-3}m_d$ to recover mol. This scaling avoids assuming an individual cell mass. The paired baseline means for A and C are 8.233 ATP, 1.92155 ADP and 0.2751 AMP. Other measured starting scales and group totals come from [§13.4](science/13-inventory.md). Extract totals include both compartments and Mg-bound ATP exactly once. The ratio of mean amounts at time zero is about 0.882. Averaging the two within-culture charge ratios gives 0.881. These different estimators explain the small initial offset.

**Assumptions.** The [hypothesis table](../crates/vita-engine/src/hypothesis.rs) is the complete executable list of active species, initial amounts, compartment allocations, reference potentials and reference fluxes. Values without a matched measurement are constructed test inputs. In particular the amount splits, solvent and proton reservoirs, equilibrium drives, capacities, adenylate exchange, Mg binding, ion handling and voltage response have no fitted R1 interpretation. Zero for an inactive coordinate excludes it from that stage. The audited catalogue retains the other reactions for future work. No dormant kinetics are inferred.

**Steady initialization.** Express fluxes in µmol g⁻¹ s⁻¹. The [exchange estimates](science/01-reference-cell.md) give $G=1.13/3.6$ for glucose and $O=2.52/3.6$ for oxygen. Set $p=O/3$ for initial oxidative pyruvate flux in M2–M3, and $p=0$ for M1. Initial fermentation is $2G-p$. Per oxidized pyruvate the initial respiratory chain removes 36 matrix charge equivalents, with two returning through leak and one paying for export of substrate-level ATP. The rest support $33/13$ synthase rotations. The coupling uses the [integer stoichiometry](science/15-conservation.md). ATP demand balances production after reserve cycling and salvage. These choices determine the starting capacities. Subsequent rates respond to the changing state. A stationary control is a construction check.

**Kinetics.** For each participant let $x$ be activity relative to its reference value under ideal fixed-volume conditions. Form substrate and product monomials $X,Y$ with integer multiplicities from [the matrix](science/14-reactions.md). Define $b$ as the signed sum of the constructed reference chemical potentials in units of $RT$ plus inward charge times $F\Delta\psi/(RT)$. The [rate kernel](../crates/vita-engine/src/network.rs) uses a reduced version of the [reversible law in §17](science/17-kinetics.md).

$$
v = M\left(Xe^{-\max(b,0)}-Ye^{\min(b,0)}\right),\qquad
G_r/(RT) = b+\ln(Y/X).
$$

For positive activities, $M>0$ preserves the sign of $-G_r$. The default mobility is $C/(1+X+Y)$. This simplified denominator omits individual partial binding states. Solve for $C$ using the signed reference flux at $X=Y=1$. For an equilibrium step, specify equal initial one-way rates instead. G00 uses the [1.9 mM Hxt7 example](science/17-kinetics.md) with initial internal glucose at one tenth of the external concentration. The stored G00 coefficient normalizes the reference flux. G01, G03, G10 and R02 use positive regulatory factors normalized to one at the reference. D03 permits only net hydrolysis, with zero useful work recovered. No ATP correction is applied after a step.

**Binding and work.** Solve the physical MgATP binding root at every trial using total ATP, Mg and an amount-equivalent dissociation constant. The illustrative Mg totals and constants are (2, 1) cytosolic and (0.25, 0.1) matrix in µmol/g. Integrate the two ATP totals directly. Proton reservoirs represent fixed pH with a 0.5-unit matrix offset. Initial voltage is −150 mV, temperature 303.15 K and the assumed capacitor response is 0.02 V per µmol of net inward charge per g. This effective slope is artificial. See [the work convention](science/16-thermodynamics.md). Buffer capacity, electroneutral titrant delivery and independent membrane geometry remain unresolved.

The ledger integrates signed and absolute extents, each reservoir's change, inward charge, chemical work delivered by the reservoirs and dissipation. Positive reservoir change means gain by the reservoir. Energy uses mJ/g. The independent stored-energy calculation integrates log activity relative to each initial pool, including free ATP, free Mg and MgATP, and adds capacitor energy change. The energy residual is incoming work less chemical storage change, capacitor change and dissipation. The absolute numerical gates are $10^{-8}$ µmol/g per inventory row during integration and $10^{-4}$ mJ/g at ledger evaluation. The constructed potentials give an internal consistency check only. A singular power at zero activity rejects the trial. The engine never clips a stock or invents an activity floor.

## Retrospective M4 results

The [comparison](../crates/vita-engine/src/validation.rs) reconstructs 52 complete Figure 6a triples at 19 times from 1,797 input rows. For each time, compute charge within each complete sample before averaging. Preserve the archived sum and charge as additional diagnostics. A sample with missing components contributes no invented values. ATP measurements bracket restart at 100 s and 130 s. Compare each trajectory at the measured seconds. The table shows the first sampled minimum and mean absolute error over 18 post-baseline means. Amounts are µmol/g dry biomass.

| Series | Lowest sampled ATP | Time (s) | ATP at 540 s | ATP mean absolute error |
|---|---:|---:|---:|---:|
| [Matched observations](science/18-integration.md) | 3.194 | 80 | 5.967 | — |
| Constant baseline | 8.233 | 0 | 8.233 | 3.302 |
| M1 | 5.203 | 160 | 8.179 | 2.922 |
| M2 | 6.705 | 160 | 8.198 | 3.139 |
| M3 | 7.749 | 160 | 8.200 | 3.353 |

**The extra mechanisms have not improved ATP prediction.** M3 ends at 10.424 total adenylates versus 7.732 observed. The control releases 3.94 mmol CO₂ g⁻¹ h⁻¹, outside the [reported 2.71 ± 0.02](science/01-reference-cell.md). This independent discrepancy already rules out the steady exchange closure. At fixed uptake, all incoming carbon in this closure is ultimately fermented or oxidized. There is no biomass incorporation. Additional observations cannot identify the missing destinations uniquely.

**Sensitivity.** Jointly scale initial matrix ATP, ADP and NADH allocations, cytosolic phosphate and reserve cycling by 0.5 or 1.5. Redistribute the complementary adenylate and NADH amounts to preserve whole-extract totals. Reinitialize the reference drives and capacities for each pair. The M3 minima are 7.715 and 7.823 at 160 s. These are conditional results. The reference M3 calculation with both error tolerances reduced tenfold and maximum step halved changes ATP by at most $1.5\times10^{-7}$ µmol/g over 541 outputs. This estimates numerical sensitivity for one parameterization.

**Other observables.** The JSON includes signed errors, the first return to at least 95% of starting ATP after the sampled minimum, trapezoidal positive ATP deficits, control drift, purine accounting and 224 further comparisons at the actual sampling times for selected carbon metabolites, NAD(H) and purines. Keep the uptake and release integrals on the dry-mass basis. Figure 3c volumetric gas rates require biomass density, gas transfer and delay before direct comparison. No prediction interval or independent validation claim is warranted. A next experiment should constrain carbon incorporation and baseline exchange before fitting kinetic hypotheses.
