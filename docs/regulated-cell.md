# The regulated yeast cell

**The model buffers ATP too strongly during the interruption.** At 80 s it predicts 8.756 µmol ATP/g dry mass. The [R1 measurements](https://www.mdpi.com/2218-1989/12/3/263) average 3.194. Delaying the decline in ATP consumption helps, but production responds to much of the extra demand. Use these trajectories to investigate mechanisms. They cannot predict survival, division times in a culture or the biochemical fate of the missing purines.

![The model misses the early ATP drop. Delaying pump shutdown costs 4.09 extra units of ATP and stimulates 3.63 units of additional supply.](regulated-atp.svg)

## Run the experiments

In **Lab → Can the bud finish dividing?**, change **Reference** to **Regulated · 3D** and select a condition. Scrub the chart to compare ATP with the R1 assays. Each metabolite has three depth slices. The darkest voxel contains the most material in that field at that time. Compare absolute values using the ranges and voxel titles. **Steady glucose** also shows the descendants of the first daughter. The download contains the spatial fields, terminal cargo, chemical ledger, population check and any lineage projection.

The CLI produces separate JSON reports. All commands use the bundled matrix and measurements. The [original coupled model](coupled-cell.md) is still available with the `cell` command.

```sh
cargo build --release --locked -p vita-cli
target/release/vita-cli regulated interruption > interruption.json
target/release/vita-cli regulation > regulation.json
target/release/vita-cli lineage > lineage.json
target/release/vita-cli population control > population.json
node scripts/plot-regulation.mjs .
```

Use `control`, `interruption`, `starvation` or `refeed` with `regulated` and `population`. Only the interruption replays R1. Scarcity approaches 1% of the original bath glucose with a 12 s time constant. Refeeding reverses this forcing at 120 s. The solver checks the ledger at every accepted second. The report retains five-second samples, assay times and the terminal second. The following endpoints depend on the assumed late-bud initial condition and checkpoints.

| Condition | ATP at 80 s, µmol/g | End of detailed simulation |
|---|---:|---|
| Steady glucose | 8.348 | Separation at 351 s |
| R1 interruption | 8.756 | Separation at 434 s |
| Sustained scarcity | 7.814 | No separation by 540 s |
| Scarcity with refeeding | 7.814 | Separation at 455 s |

## Why consumption falls

The reference pumps respond immediately to the glucose input. Translation and packaging share a single adaptation signal. The [new demand model](../crates/vita-engine/src/network/cell/physiology.rs) lets pre-existing work continue. Pma1 responds to a delayed PKA signal. V-ATPase assembly tracks a 60 s average of forward pyruvate kinase throughput relative to its initial value. This independent signal reflects [evidence for a glycolytic requirement for V-ATPase assembly](https://pmc.ncbi.nlm.nih.gov/articles/PMC109288/). The choice of G10 and the time constants are hypotheses. The ATP free-energy limit, substrate availability and shared D03 debit still apply.

The [comparison](../crates/vita-engine/src/network/cell/report/comparison.rs) runs all eight combinations of three demand changes in both steady feed and interruption. The table gives each change's mean effect in the interrupted arm through 80 s, averaged over the other two switches. Cumulative supply includes glycolytic payoff less investment, respiration and the TCA contribution. The ATP stock also includes nucleotide interconversions, other costs and the changing mass denominator. The subscript 0 identifies initial dry mass.

| Change | Extra D03 hydrolysis, µmol/g₀ | Extra supply, µmol/g₀ | Change in ATP at 80 s, µmol/g |
|---|---:|---:|---:|
| Delay pump response | 4.090 | 3.628 | −0.293 |
| Allow loaded ribosomes to run off | 1.060 | 1.006 | −0.030 |
| Delay secretory repression | 2.362 | 2.201 | −0.100 |

Turning all three changes off gives 9.179 µmol/g within this model. The rest of the regulated chemistry stays active in that comparison. With all three enabled the ATP mean absolute error over matched post-baseline assays through 250 s is 3.616 µmol/g. Comparing a common time window avoids scoring longer runs against more measurements.

## Where the adenylates go

At 0 and 80 s only culture C has all six components. Recompute ATP + ADP + AMP from the [individual measurements](science/data/r1-observations.tsv) and match each culture to its own baseline. The mean ATP above uses all available cultures. Empty assay entries stay missing.

| Culture C, 0–80 s | Measured change, µmol/g | Model change, µmol/g₀ |
|---|---:|---:|
| ATP + ADP + AMP | −3.9910 | +0.06831 |
| IMP + inosine + hypoxanthine | +0.0025 | −0.03047 |
| Adenylosuccinate | Unmeasured | −0.01024 |
| RNA adenylate residues | Unmeasured | −0.02759 |

The simulated ring balance closes, yet its redistribution has the wrong direction. The measured six-pool shortfall is **3.9885 µmol/g**. NAD⁺, NADH, NADP⁺ and NADPH together gain 0.0430 µmol/g. Each carries one adenine moiety. Treat that gain as a separate diagnostic because the model fixes the total of each cofactor pair.

A deliberately generous bound credits all four cofactor changes, assumes equal extraction recovery and uses the simulated end/start dry mass ratio of 1.000231. The maximum possible transfer to adenylosuccinate and RNA is bounded above by elapsed time times the sum of R08, R10, U01 and U02 capacities. Each reversible mobility is bounded by its prefactor and these four reactions have no activating multiplier above one. Even allowing their full capacities simultaneously gives only 2.99974 µmol/g₀. **At least 0.94337 µmol/g₀ remains unassigned under those assumptions.** This bound depends on the selected reactions, rates and normalization. It cannot identify export, an unmeasured pool or an extraction artifact. See the [archived normalization and time-series bounds](homeostasis.md) and [yeast purine experiments](https://pmc.ncbi.nlm.nih.gov/articles/PMC2824524/) for context.

## Signals, enzymes and respiration

The [signal equations](../crates/vita-engine/src/network/cell/regulation.rs) use bounded activities. Snf1 responds to glucose shortage or cytosolic ATP deficit, PKA to glucose availability and TORC1 to glucose and Snf1. Their default response times are 30, 12 and 45 s. Nutrient dependence follows [Snf1 and TORC1 evidence](https://pmc.ncbi.nlm.nih.gov/articles/PMC9937656/) and [PKA and TORC1 responses to glucose](https://pmc.ncbi.nlm.nih.gov/articles/PMC6687784/). The strengths and delays are assumed. None of these variables measures phosphorylation or duplicates a molecular stock.

- G01 uses a normalized trehalose-6-phosphate inhibition factor. The nominal 0.07 mM comes from a [published yeast model](https://pure.tudelft.nl/ws/portalfiles/portal/125400898/1_s2.0_S2211124722007999_main.pdf#page=27). The sensitivity endpoints use [in vitro Hxk2 and Hxk1 inhibition constants](https://febs.onlinelibrary.wiley.com/doi/10.1016/0014-5793%2893%2980191-V) of 0.04 and 0.20 mM. These bracket a lumped enzyme approximation. Accessible water is assumed to be 2 mL/g₀ at baseline.
- The W04 oxygen response transfers an [apparent whole-cell respiratory affinity](https://onlinelibrary.wiley.com/doi/abs/10.1111/j.1574-6968.1987.tb02294.x) of 1 µM into a normalized saturating factor with assumed matrix water of 0.25 mL/g₀. Both new factors multiply both reaction directions. The thermodynamic equilibrium point is preserved.
- The signed matrix proton counter changes matrix pH around 7.5 with buffer capacity 30 µmol/(g₀ pH). The proton motive force is matrix-minus-cytosol voltage minus 2.303 RT/F times the matrix-minus-cytosol pH difference. Changes in proton activity enter reservoir work. W01 and W02 count NADH oxidation. W04 counts terminal oxygen reduction, E01 tracks net uptake and W05 produces three ATP per rotation. Separate oxygen, quinone and cytochrome inventories allow transient differences between these rates.


## What independent data say

The first 80 seconds of the steady-feed simulation give the rates below. Divide net exchange by the time integral of relative dry mass and convert to mmol/(g dry mass · h). Positive uptake and release follow the column headings. The independent measurements are from aerobic, glucose-limited CEN.PK113-7D chemostats at a dilution rate of 0.10 h⁻¹. The [original exchange calibration](calibration.md) used R1. Rates in this model can drift during the 80 s window.

| Source | Glucose uptake | Oxygen uptake | CO₂ release |
|---|---:|---:|---:|
| Regulated control | 1.031 | 2.482 | 2.672 |
| [Table II, aerobic glucose limitation](https://bionumbers.hms.harvard.edu/files/Biomass%20yield%2C%20residual%20substrate%20concentration%2C%20and%20protein%20content.pdf#page=1) | 1.10 ± 0.10 | 2.60 ± 0.10 | 2.80 ± 0.04 |
| [Table 3, aerobic S. cerevisiae](https://pure.tudelft.nl/ws/portalfiles/portal/113786641/foac007.pdf#page=7) | 0.95 ± 0.05 | 2.61 ± 0.20 | 2.82 ± 0.17 |

The first CO₂ comparison misses by −3.19 reported standard deviations. The `external_exchange` residuals only scale the discrepancies. They have no associated significance test.

An independent [withdrawal experiment, Table 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC109288/) reports 7.3 ± 0.8 nmol ATP/mg protein at 60 s under glucose supply, and 3.6 ± 0.6 and 4.6 ± 0.5 at 60 and 300 s after removal. Errors here are SEM. There was no 300 s fed measurement. Normalize both times to the 60 s fed value and compare with simulated ATP divided by active plus damaged protein carbon, normalized the same way. This assumes a constant carbon fraction of protein.

| Time | Measured fraction of fed ATP per protein | Simulated fraction |
|---|---:|---:|
| 60 s | 0.493 | 0.996 |
| 300 s | 0.630 | 0.378 |

The model misses the early drop and the subsequent rise. The withdrawal study used spheroplasts and removed glucose. The simulated intact cell retains a small supply. This comparison tests the direction and timing of the response across conditions. The ATP data do not set the kinetic constants.

**Parameter uncertainty.** Cross the two T6P inhibition constants above with 0.5× and 2× regulatory time scales, 0.5 and 2 µM oxygen half-saturation, and 0.5× and 2× R02 mobility at full Snf1 activity. All 16 interrupted trajectories retain all three demand changes. ATP at 80 s spans **8.533–9.050 µmol/g**. Slower signalling lowers the mean by 0.513 µmol/g. The T6P factor changes it by +0.00334 µmol/g, with less than 0.0002 µmol/g absolute effect from either remaining factor. This is a conditional sensitivity range. No probability distribution, fitted confidence interval or estimate of biological variability is implied.

## Spatial inventories and molecular work

[Finite volumes](../crates/vita-engine/src/network/cell/spatial.rs) partition each of Glc.c and O2.c into 27 equal sites, flattened as x + 3y + 9z. The last voxel is the audited chemical total less the other 26. Nonpositive sites reject the trial. Glucose enters on x = 0 and other cytosolic glucose reactions act at x = 2. Oxygen enters on z = 0 and reaches the mitochondrion along y = z = 1. The lab's outer, middle and inner glucose values sum the corresponding x layers.

Each shared face transfers equal and opposite amounts. The reference exchange coefficients are 60 and 75 s⁻¹ for glucose and oxygen, scaled by relative volume to the power −2/3. Uniform distribution of one reaction across several sites requires averaging log activity over those same sites. The ledger accounts for spatial mixing free energy and diffusive dissipation. The mesh is a small idealized geometry. The separate explorer tracer retains its own geometry.

Translation initiation depends on Snf1, TORC1 and PKA. Loaded ribosomes run off as new initiation slows, consistent in direction with [rapid translational repression](https://pmc.ncbi.nlm.nih.gov/articles/PMC14814/). The assumed 200,000 ribosomes start 80% occupied. The model uses continuous mean occupancies. A pool of 512 motors limits entry into transit. A 100,000-carbon packet needs two motors and costs 112 ATP equivalents by delivery. The terminal FIFO inventory reconstructs stable packet IDs and Golgi, transit and docked carbon from cumulative flows. A fractional packet can straddle stages. There are no individual stochastic trajectories or sequence-specific elongation rates.

## Birth, growth and division

The [lineage projection](../crates/vita-engine/src/network/cell/report/lineage.rs) starts at the regulated control's daughter separation. Its new clock starts at zero. It carries forward carbon, protein, new membrane, wall and a haploid genome. The first 80 seconds of control set fixed carbon, translation, cargo and ATP capacities per unit carbon. Each minute growth is capped by the limiting capacity and charged for construction and DNA synthesis.

Start occurs at 1.25 times birth carbon. Genome duplication, bud size, wall and membrane supply must all permit division at twice birth carbon. In each split the daughter receives 40% of total carbon, the mother keeps the rest and each receives one complete genome. The founder reaches Start at 3 h 14 min, completes replication at 4 h 06 min and separates at 10 h 03 min under these assumptions. Seven splits give eight leaves at depth three. This is a conditional projection under sustained feed. The detailed reaction network stops at the first late-bud separation. Subsequent generations have no independently integrated nucleotide, membrane-potential or stress histories.

## Live rendering and computation

[Live cell](explorer.md#live-cell) and [Molecular Cinema](explorer.md#molecular-cinema) use the same [accepted scene stream](../crates/vita-engine/src/network/cell/report/scene.rs) from 0 s to separation or 540 s. Each second includes the regulated frame, reaction rates, absolute extents and packet inventory. Steady feed also supplies the growth projection from its checked daughter. The lab keeps its original report cadence. Cinema plays 25 biological seconds per film second at 1×. Each chapter has a [visual scale](molecular-cinema.md#what-advances-a-scene) for ATP transfers, genome fraction copied, bulk protein turnover or fused cargo. The meshes and molecular trajectories are illustrative. Seeking and rendering never alter the simulated chemistry.

The [population trial](../crates/vita-engine/src/network/cell/report/population.rs) starts from the accepted 80 s fields. It infers boundary rates and first-order sink coefficients from 75–80 s and holds them fixed for 128 steps of 1 ms each. A 32 × 32 grid varies mobility from 0.8× to 1.2× and inlet strength from 0.75× to 1.25×. Each member evolves independently. The [WebGPU kernel](../web/src/space/field-gpu.ts) updates 27,648 voxels per dispatch using separate read and write buffers.

The binary64 CPU solver exploits affine dependence on inlet strength. It solves both endpoints for each mobility and interpolates the interior. Tests compare with 1,024 direct solves. Rust validates all 110,592 output lanes, including the two invariant coefficients per voxel. The absolute tolerance is 0.00008 in units of the initial mean concentration of each species or the corresponding dimensionless coefficient. A failed candidate is discarded in full. The lab records the diagnostic and uses the CPU result. This GPU path covers only the short population experiment. The nonlinear single-cell trajectory is still computed on the CPU. No end-to-end speedup has been established.

## Reproduce the checks

```sh
python3 scripts/check-rust.py
cargo test --release --locked --workspace
cargo build --release --locked -p vita-cli
npm run build --prefix web
node scripts/check-wasm.mjs
cd web
npx playwright test tests/cell.spec.mjs tests/cinema.spec.mjs tests/field.spec.mjs tests/mobile.spec.mjs
WEBGPU=1 npx playwright test --project=chromium tests/cell.spec.mjs tests/field.spec.mjs
```

The native tests check the interrupted run under numerical refinement, pool bounds, electron and oxygen balances, inheritance, purine closure and rejected readbacks. The parity script compares all four native and Wasm trajectories and all available film samples. The WebGPU tests require a supported Chrome installation and adapter. The ordinary suite also forces an offline CPU fallback.
