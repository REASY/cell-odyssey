# InnerCosmos M5 · Carbon calibration and model discrimination

**Result.** The carbon-constrained model predicts ATP above baseline at all eight early assay times. The measured mean was below baseline each time. At 80 s it predicts 8.710 µmol/g dry biomass against 3.194 measured. Withhold quantitative use. The calibration fixes the steady exchange discrepancy by construction. It does not establish which mechanisms produced that exchange.

## Reproduce the comparison

Use the [pinned Rust toolchain](../rust-toolchain.toml) from the repository root.

```sh
cargo build --release --locked -p vita-cli
mkdir -p target/r1
target/release/vita-cli calibrate > target/r1/calibration.json
target/release/vita-cli run m5 control > target/r1/m5-control.json
target/release/vita-cli run m5 interruption > target/r1/m5-interruption.json
```

The [calibration command](../crates/vita-engine/src/validation/calibration.rs) recomputes the grid and fails if its winner differs from the [frozen replay](../crates/vita-engine/src/carbon.rs). The JSON contains the objective, grid, paired control and perturbation ledgers, signed residuals, alternative models, sensitivity runs and matched purine checks. Each trajectory file contains all 541 samples. Select **M5 · Carbon-constrained** in the [browser lab](../web/README.md) to replay the same fit. M3 remains available as the original control model. The two hypotheses have distinct export and checkpoint identities.

## Frozen retrospective protocol · r1-f1-carbon-v1

This experiment follows [M4](experiment.md) and precedes homeostasis. All R1 series were previously inspected. A held-out measurement here was excluded from the objective. It is not an independent experiment.

1. Use the [Table 2 RS estimates](https://www.mdpi.com/2218-1989/12/3/263) for glucose, O₂ and CO₂ to constrain baseline fluxes. Track remaining carbon explicitly. Preserve M3 as a failed comparator. Keep ammonia and other organic carbon as budget constraints on the unresolved domain. No biochemical composition or excretion route is assumed for its products.
2. With the original D03 demand law and active purine redistribution, fit **one** effective saturation scale for transfer of glucose to that domain. Search the ordered dimensionless grid 0.05, 0.2, 1, 5, 20 relative to the initial glucose pool. Select the lowest training loss, breaking exact ties by grid order. A boundary optimum cannot identify an interior kinetic scale.
3. Fit only [Figure 4](https://dataverse.nl/api/access/datafile/223644) G6P, DHAP, 2/3PG and pyruvate at 10, 20, 30, 40, 50, 60, 80 and 100 s. Compare changes from each culture's own baseline to changes from the model baseline. Normalize absolute errors by the measured baseline mean for the corresponding analyte. Average within each time and analyte across available paired cultures, then across cells of this time-by-analyte table. Use equal weights. Report the same loss at 130–540 s separately. Examine rankings when omitting each culture in turn.
4. Lock that scale before comparing fixed versus delayed demand, with and without adenylate redistribution. Test all four combinations. Hold out all post-baseline ATP, ADP, AMP, charge, purines, redox and other carbon readouts. Report component errors against a constant baseline and M3. Reuse M4's matched triples and separate archived normalization. Use actual sample times. Compare control drift, the complete ledger and sensitivity to numerical refinement. Bracket forcing with an assumed 22 µmol/L knot at 120 s. No transient gas fit.
5. Reject a quantitative ATP interpretation if the candidate loses to the constant baseline on post-baseline ATP mean absolute error. Passing this one test cannot establish a mechanism. Check the joint purine inventory independently. Unknown recovery factors, missing samples, synthetic thermodynamics and the unresolved growth boundary preclude a biological parameter claim.

## Exchange and carbon accounting

[Minden et al. (2022), Tables 1 and 2, reference steady state](https://www.mdpi.com/2218-1989/12/3/263) give balance estimates from three cultures. Use positive magnitudes in mmol per gram dry biomass per hour. Glucose uptake $G=1.13\pm0.01$, oxygen uptake $O=2.52\pm0.01$, CO₂ release $C=2.71\pm0.02$, ammonia uptake $0.86\pm0.04$ and other carbon release $B=0.140\pm0.008$ mmol C/g/h. The uncertainties are reported SDs.

The budget after CO₂ is $6G-C=4.07$ mmol C/g/h. After other organic outputs, $6G-C-B=3.93$. Moving those three inputs jointly to their one-SD corners gives 3.842–4.018. This arithmetic range has no assigned probability. Carbon recovery was 98.8 ± 0.7%. The latter budget can include both incorporation into biomass and recovery error. The nitrogen rate constrains any future biomass composition. Nitrogen assimilation into biomass, product identities, net growth and changing dry mass remain outside this model. The model carries **4.07** into the unresolved inventory at steady state. It does not add 3.93 and 0.140 again.

### One feasible allocation

Section 2.2 reports only minor trehalose and glycerol by-products. M5 disables F02 and E05 throughout the run as a simplifying hypothesis. This removes M3's obligatory release of 1.42 mmol ethanol/g/h and prevents prediction of transient ethanol overflow. M5 hands glucose and acetaldehyde to the unmodelled domain under [§14.8](science/14-reactions.md). Each handoff removes one neutral molecule and books that same molecule once. These counters represent cumulative input to unresolved chemistry. They do not predict a concentration of free stored acetaldehyde or newly synthesized biomass.

Let $p$ be oxidized pyruvate, $a$ the F01 flux, $g$ glucose through glycolysis and $u$ glucose transferred out of the resolved network. At steady state all cytosolic glycolytic NADH reaches W02. The [reaction matrix](science/data/r1-stoichiometry.tsv) then yields

$$
O=3p+a/2,\quad C=3p+a,\quad 2g=p+a,\quad u=G-g.
$$

This gives $p=0.77667$, $a=0.38000$, $g=0.57833$, $u=0.55167$ mmol/g/h. The two transfers carry $6u+2a=4.07$ mmol C/g/h. Independent electron accounting gives $24G=4O+24u+10a$ using the reference formulas of glucose and acetaldehyde. These balances admit other allocations if additional branches are opened.

[Reference fluxes](../crates/vita-engine/src/hypothesis.rs) use µmol/g/s after division by 3.6. W03 carries $6p+a$ and W04 carries $3p+a/2$. Leak remains $2p$. With one charge for each exported ATP, W05 rotations are $(33p+6a)/13$. The [M4 demand balance](experiment.md) then gives 2.21414 µmol/g/s initial D03 hydrolysis. That aggregate already includes omitted work. The exchange constraints set initial capacities only. Actual oxygen use, ATP delivery, glucose uptake and transfers subsequently depend on the evolving state.

### Kinetics and alternatives

For each transfer, let $x$ be the source amount relative to baseline and $v_0$ its baseline rate. Assume a receiver chemical potential five $RT$ below the initial source potential. The receiving inventory accepts material only. The [network](../crates/vita-engine/src/network.rs) implements

$$
v = v_0 \frac{1+k}{k+x}\frac{\max(0,x-e^{-5})}{1-e^{-5}}.
$$

This vanishes at depletion and stall. Both the offset and the acetaldehyde $k=1$ are assumptions. Carbon conservation includes every active molecular inventory, the bath and both receivers. The energy residual subtracts the signed chemical energy handed to receivers as well as storage, capacitor change and dissipation. The effective potentials test internal consistency. No claim about actual growth work follows.

Fixed capacity lets hydrolysis vary with its reactants. In the delayed alternative, $r$ is external glucose divided by baseline. Multiply the complete D03 rate and its dissipation by $(1+f)/2$, with $f(0)=1$ and $30\,\mathrm{s}\,\dot f=\min(1,2r/(1+r))-f$. The 30 s lag and half-capacity floor are sensitivity choices under [§17](science/17-kinetics.md). Closing redistribution disables R02, R08–R10 and N05–N07, leaving the ATP cost of R03–R07 paired across the comparison. With R02 and R10 absent, the total adenylate inventory is constant. All alternatives use identical bath glucose unless explicitly testing the restart knot.

## Results

The fit uses 96 paired changes. The recovery score uses 119 because one G6P value is missing. The [frozen observations](science/data/README.md) supply the reference values. A missing assay contributes no invented value.

| Relative glucose transfer scale | Normalized early error |
|---:|---:|
| 0.05 | 0.18908 |
| **0.2** | **0.18336** |
| 1 | 0.18505 |
| 5 | 0.19152 |
| 20 | 0.19389 |

Omitting A or B leaves the optimum at 0.2. Omitting C moves it to 1.0. This checks the objective's sensitivity to culture membership with the initial model held fixed. The estimate is weakly constrained, with no confidence interval. The 1.0 reference gives a smaller recovery error (0.20661) and a larger ATP error (3.36616). The replay retains the training winner.

| Model | Early carbon | Recovery carbon | ATP MAE | ADP MAE | AMP MAE | Lowest sampled ATP | Time (s) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Observed means | — | — | — | — | — | 3.194 | 80 |
| Constant baseline | 0.31034 | 0.29361 | 3.30239 | 0.33620 | 0.13530 | 8.233 | 0 |
| M3 | 0.19542 | 0.22333 | 3.35261 | 0.30332 | 0.15087 | 7.749 | 160 |
| **M5, fixed capacity, active redistribution** | **0.18336** | **0.23192** | **3.29926** | 0.37671 | 0.16959 | **7.648** | **190** |
| Fixed capacity, closed | 0.18270 | 0.23191 | 3.29904 | 0.38324 | 0.17157 | 7.658 | 190 |
| Delayed, active | 0.17210 | 0.21427 | 3.62246 | 0.47273 | 0.21052 | 8.032 | 250 |
| Delayed, closed | 0.17122 | 0.21411 | 3.60992 | 0.47728 | 0.21174 | 8.035 | 250 |

Carbon errors are dimensionless. Component MAE averages absolute deviations from the 18 post-baseline means of matched [Figure 6a](https://dataverse.nl/api/access/datafile/223641) triples in µmol/g dry biomass. Delayed demand improves the carbon score but worsens ATP prediction. Closing redistribution makes very little difference to the fixed-capacity ATP score. These comparisons do not identify a preferred biological mechanism.

M5 beats constant ATP by only 0.00313 µmol/g MAE. Its integrated sampled ATP deficit is 92.33 versus 1,788.74 µmol·s/g observed. Both M3 and all M5 variants miss the direction of the change from baseline at every early sample. This additional sign check was made after seeing the results. The total adenylate pool ends at 10.421 versus 7.732 µmol/g observed. An assumed 22 µmol/L glucose knot at 120 s shifts the M5 sampled minimum to 7.613 at 190 s. No ATP measurement was made at restart.

The control's maximum ATP drift was below $10^{-11}$ µmol/g. The interrupted run's final carbon residual was below $10^{-10}$ µmol C/g and its energy residual below $10^{-6}$ mJ/g. Tightening both solver tolerances tenfold and halving the maximum step changed ATP by at most $1.53\times10^{-7}$ µmol/g over the 541 samples. Numerical refinement cannot explain this discrepancy.

## A structural limit on purine redistribution

The [inventory audit](../crates/vita-engine/src/purine.rs) checks two exact conserved sums against the active [stoichiometry](science/15-conservation.md). Let $A$ denote ATP + ADP + AMP across the cell. The sums are $A+IMP+Ino+Hx+ASuc$ and cytosolic $Asp+OAA+Fum+Mal+ASuc$. Neither carbon transfer opens either sum.

Only culture C has all six measured components at baseline and follow-up. From 0 to 80 s their combined amount falls from 10.1155 to 6.1270 µmol/g. Equal recovery and fixed mass would require ASuc to gain **3.9885** µmol/g. The initial four precursor pools together contain **3.5** µmol/g under the model's allocation. Even allowing all four to go to zero leaves a 0.4885 µmol/g shortfall. With the original R08 and R10 one-way equilibrium rates of 0.005 each, their capacities bound net ASuc accumulation by $2\times3\times0.005=0.030$ µmol/g/s, or **2.4** µmol/g by 80 s.

Six of the 18 matched follow-ups violate the inventory bound. Five still do when scaling each follow-up amount by $\exp(0.101t/3600)$ to test dry-mass sensitivity. All eight early samples exceed the rate bound under both assumptions. This is a conditional contradiction involving the hidden precursor amounts, closed inventories and equal recovery. It cannot distinguish a missing biochemical destination from an assay discrepancy.

## Transient gases

The publication associates Figure 3c with a single interruption and 3d with repeating nine-minute cycles ([§2.3](https://www.mdpi.com/2218-1989/12/3/263)). In the complete [V1 file named 3c, non-adapted](https://dataverse.nl/api/access/datafile/223639), oxygen rates at 3.46, 12.45 and 21.45 min are 17.171, 17.044 and 17.206 mmol/L/h. Repeating troughs continue across the file. The [file named 3d, adapted](https://dataverse.nl/api/access/datafile/223642) spans −120.56 to 353.45 min for oxygen. The histories appear inconsistent with the file labels. Preserve the deposited labels and exclude both traces until the assignment is verified. Even with verified histories, direct comparison needs biomass per volume, gas transfer, accumulation and instrument lag.

## Next discriminating evidence

[M6](homeostasis.md) tests RNA as one possible adenylate destination, compares assay conventions and revisits the aspartate constraint.

Prioritize paired adenylate recovery and normalization information, adenylosuccinate and cytosolic precursor constraints, and carbon incorporation or by-product measurements. These address the failed inventory and exchange assumptions directly. Revisit demand and salvage capacities only after checking whether the revised inventories admit the measured changes.
