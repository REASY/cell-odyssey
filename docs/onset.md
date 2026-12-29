# M8 · The first ten seconds of glucose interruption

**Result.** All 60 cases predict a small ATP rise while the experimental mean falls. At 10 s the largest simulated decline in the combined phosphoglycerate, PEP and pyruvate stock is 0.0111 µmol/g dry biomass. The smallest measured decline across three cultures is 0.3077. Changing glucose timing, glucose 6-phosphate availability and the tested upper glycolysis kinetics leaves a large discrepancy. Withhold quantitative use.

## Reproduce the experiment

```sh
cargo build --release --locked -p vita-cli
mkdir -p target/r1
target/release/vita-cli onset > target/r1/onset.json
target/release/vita-cli run m8 control > target/r1/m8-control.json
target/release/vita-cli run m8 interruption > target/r1/m8-interruption.json
```

The [study](../crates/vita-engine/src/validation/onset.rs) writes `vita.onset.v1`. Match `replay` to the corresponding `cases[].plan` for the frozen trajectory `r1-f1-onset-v1`. The two run files contain one sample per second from 0 to 540 s. In the [browser lab](../web/README.md#inspect-the-first-10-seconds-in-m8-and-m9), select **M8 · First 10 seconds** and **Run to 10 s**. **Resume** continues the experiment. **Show 10 s** recalls that pair from the current recording.

Unless specified otherwise, stocks and cumulative transfers use µmol/g dry biomass, rates use µmol/(g·s) and signed changes are relative to baseline. The archive and reference matrix are unchanged. All computed results below come from the commands above.

## Question and frozen comparison

Why do the [M6](homeostasis.md) and [M7](supply.md) trajectories lose so little lower glycolytic carbon and NADH before the first post-baseline intracellular assay? Compare the following 60 hypotheses with no refit. The historical series have already been inspected. The magnitude and time scale of each new kinetic change are assumptions. These cases do not exhaust the plausible mechanisms.

Start from M6. Preserve the [M5 carbon allocation and transfer coefficient](calibration.md), reference fluxes, analytical inventories, RNA reactions and persistent ATP demand. Keep M7's failed cooperative pyruvate kinase replay as a separate comparator. Cross five glucose histories with two G6P availability models, two phosphoglucose isomerase (PGI) drives and three phosphofructokinase (PFK) responses. Replay the non-adapted history with finite G6P binding, PGI nearer equilibrium and a two-second PFK response. This choice tests a combined hypothesis and is independent of the outcome scores.

### Boundary histories

The [Figure 2b deposit](https://dataverse.nl/api/access/datafile/223645) gives a pooled concentration series. The [figure caption](https://www.mdpi.com/2218-1989/12/3/263) describes merged histories with six biological replicates. The [Figure 4 deposit](https://dataverse.nl/api/access/datafile/223644) reports extracellular glucose per gram dry biomass. Its non-adapted trajectories have measurements at 0 and 20 s and no 10 s value. The adapted series includes the 10, 30 and 50 s observations. The union of Figure 4 sampling times through 540 s reproduces the minute stamps of Figure 2b when rounded to one decimal place. That coincidence suggests an alternative time grid. It does not identify the exact sampling instant or which cultures contributed to each pooled SD.

| Profile | Piecewise-linear boundary in µmol/L |
|---|---|
| Literal | Keep all 19 archived minute stamps. The first post-baseline mean is 119.9 at 12 s. |
| Nominal | Assign the 19 means to the candidate grid 0, 10, 20, 30, 40, 50, 60, 80, 100, 130, 160, 190, 220, 250, 300, 350, 400, 470, 540 s. |
| Early low and high | Shift only the nominal 10 s concentration by one reported SD, ±7.3. These are sensitivity cases, without an assigned probability. |
| Non-adapted | At each of the 16 available Figure 4 times average A, B and C amounts divided by each culture's own baseline. Multiply that dimensionless mean by the common 145.5 µmol/L reference. This assumes stable dry biomass per volume for converting relative changes. |

Use the same constant 145.5 µmol/L control for all profiles at each kinetic setting. Infer no additional forcing knot at restart. Every 10 s bath value used here is either an interpolation or a scenario assumption. The bath is a prescribed reservoir. It cannot independently validate the uptake rate.

### Kinetic contrasts

- **G6P availability.** Compare fully available G6P to rapid reversible binding with neutral site total equal to baseline G6P and amount-equivalent dissociation constant equal to one twelfth of that total. The [M7 equilibrium and mixing work](supply.md#accounting-and-interpretation) then give one quarter free initially. All reactions see the same relative free activity. The assay and carbon balance count the full analytical stock. The bound stock can return. Separately check the minimum exchangeable fraction required by the data if a stock were permanently unavailable.
- **PGI exchange.** Compare the original synthetic G02 reference cost of −2 RT to −0.1 RT by increasing the F6P reference potential by 1.9 RT. Apply that shift also to G03 and chemical work and recompute capacities to retain the original net rates. This changes forward and reverse turnover together. Neither reference cost is an R1 measurement.
- **PFK activity.** Preserve the original AMP and ATP factors. Compare no further regulation to a proxy multiplier $2f$ applied to both directions of G03. With $r$ the relative intracellular glucose amount, take $f_*=r/(1+r)$ and use either $f=f_*$ or $df/dt=(f_*-f)/(2\,\mathrm{s})$ from $f(0)=1/2$. [Yeast PFK assays](https://pubmed.ncbi.nlm.nih.gov/6237646/) motivate testing allosteric control. [R1 §2.4](https://www.mdpi.com/2218-1989/12/3/263) lacks fructose 2,6-bisphosphate measurements. The proxy represents a possible activity response. It models neither a specific effector concentration nor a phosphorylation budget.

### Readouts and comparison rules

Compare within-culture changes from 0 to 10 s. Use the observed minimum and maximum changes for each of FBP, 2/3PG + PEP + pyruvate, NADH and the partial carbon inventory below as descriptive ranges. Report whether a single scenario lands in all four ranges. Do not treat these small samples as confidence intervals or use them to optimize the replay. Keep ATP, redox and transient gases outside fitting. Check the original early and recovery carbon scores and assess ATP through 540 s. Preserve all profiles and failed cases. Verify the mass, energy and ATP budgets and rerun the replay at tighter tolerances.

## Which stocks constrain the response?

The [assay projection](../crates/vita-engine/src/validation/onset/inventory.rs) uses [Figure 4](https://dataverse.nl/api/access/datafile/223644) carbon amounts and [Figure 5](https://dataverse.nl/api/access/datafile/223640) NADH. It first computes changes within each culture. Each individual comparison uses all labels with complete records for that quantity at both times. The joint comparison uses B and C only. Culture A lacks baseline FBP and UDP-glucose, and the NADH series covers B and C. The Figure 4 label Hex6P means **G1P + F6P**, with G6P reported separately. PG combines 2PG and 3PG. Pyruvate sums the cytosol and matrix.

Define a partial stock in µmol of three-carbon equivalents per g dry mass. Count only the glucosyl part of UDP-glucose (UDG). T6P contributes four three-carbon units. The chosen inventory omits extracellular and intracellular free glucose, stores such as trehalose and glycogen, and unmeasured intermediates.

$$
M=2(G6P+Hex6P+FBP+UDG)+4T6P+DHAP+PG+PEP+Pyr.
$$

The [active reaction columns](science/data/r1-stoichiometry.tsv) give the following identities for net extents $\xi$ measured from baseline.

$$
\begin{aligned}
\Delta(PG+PEP+Pyr) &= \xi_{G07}-\xi_{F01}-\xi_{T02},\\
\Delta(M+GAP+BPG) &= 2\xi_{G01}-\xi_{F01}-\xi_{T02}
                     -2(\xi_{S06}-\xi_{S07})-4\xi_{S04}.
\end{aligned}
$$

The first identity constrains the imbalance between phosphoglycerate production and pyruvate removal. The second closes the partial model inventory only after including GAP and BPG. No R1 measurements identify their changes. Adding new branches, for example a pentose phosphate pathway, requires updating the identities. A loss of $M$ cannot by itself determine glucose uptake, storage flux or total carbon release.

### The measured and simulated changes from 0 to 10 s

| Quantity | Cultures | Observed mean ± sample SD | Observed range | Range across 60 cases | M8 replay |
|---|---|---:|---:|---:|---:|
| FBP | B, C | −0.1601 ± 0.0905 | −0.2241 to −0.0961 | −0.0790 to −0.0009 | −0.0422 |
| PG + PEP + Pyr | A, B, C | −0.4775 ± 0.2221 | −0.7289 to −0.3077 | −0.0111 to −0.0004 | −0.0051 |
| NADH | B, C | −0.0429 ± 0.0192 | −0.0565 to −0.0293 | −0.0048 to −0.0001 | −0.0024 |
| Partial stock $M$ | B, C | −2.2066 ± 0.6343 | −2.6551 to −1.7581 | −0.4153 to −0.2107 | −0.2875 |

None of the four model ranges overlaps the respective observed range. These comparisons share metabolites and cannot be counted as four independent tests. The most informative combined constraint is the lower glycolytic stock. Under the active network the observed mean implies an average $v_{G07}-v_{F01}-v_{T02}$ of −0.04775 µmol/(g·s). The M8 replay gives −0.00051. Individual reaction rates remain unresolved.

Two additional sign checks help locate the discrepancy. All three cultures lost PEP (mean −0.0888) and gained DHAP (mean +0.0206). Every case predicts the opposite for both. G6P itself is more variable. Culture A gains 0.0290, while B and C lose 0.3860 and 0.5143. A joint B,C change cannot be replaced by the three-culture mean when reconstructing $M$.

For a **permanently inaccessible** amount and exact observations, each culture requires an initial accessible fraction of at least $\max_t(0,1-n(t)/n(0))$. For G6P the largest of the three bounds is 5.62% using only the first ten seconds and 73.25% over the full series (C at 130 s). These are conditional inventory checks. The M8 reversible sites can release G6P as the free amount falls. An initially 25% free stock can therefore have more than 25% available over the experiment.

## Discriminating the hypotheses

Hold the M8 replay kinetics fixed while changing the bath. The [compiled profiles](../crates/vita-engine/src/onset/bath.rs) retain source lines, reported times and SDs separately from candidate knots. The concentration uses µmol/L, uptake is instantaneous, and the remaining columns give stock changes through 10 s.

| Bath | Glucose at 10 s | Uptake at 10 s | ΔFBP | Δ(PG + PEP + Pyr) | ΔNADH | ΔM |
|---|---:|---:|---:|---:|---:|---:|
| Literal | 124.167 | 0.27265 | −0.03707 | −0.00449 | −0.00210 | −0.25306 |
| Nominal | 119.900 | 0.26419 | −0.04474 | −0.00542 | −0.00254 | −0.30445 |
| Early low | 112.600 | 0.24954 | −0.05806 | −0.00705 | −0.00331 | −0.39297 |
| Early high | 127.200 | 0.27862 | −0.03167 | −0.00383 | −0.00180 | −0.21668 |
| Non-adapted | 121.309 | 0.26699 | −0.04220 | −0.00511 | −0.00240 | −0.28746 |

At the non-adapted boundary with the binding and PGI changes enabled, the extra PFK response changes the predicted FBP drawdown from 0.00618 without the proxy to 0.05724 with instantaneous regulation and 0.04220 with the two-second lag. Even the instantaneous change leaves the lower glycolytic drawdown at only 0.00799. A direct PFK signal or an identified response time cannot be inferred from this experiment.

### Why simulated ATP still rises

By 10 s the replay imports 2.9050 µmol/g glucose, against 3.1389 in the control. Reduced G01 and G03 investment saves 0.20863 µmol/g ATP. Glycolytic payoff falls by 0.03997 and mitochondrial production by 0.05005. The other [ATP budget terms](homeostasis.md) contribute −0.05875, leaving **+0.05986**. Across the 60 cases, ATP at 10 s spans 8.270–8.318. The [Figure 6a](https://dataverse.nl/api/access/datafile/223641) mean from complete triples in A and C falls from 8.233 to 6.727. Only C overlaps the two cultures used for the joint carbon and NADH comparison.

| Model | Early carbon error | Recovery carbon error | ATP at 10 s | ATP at 80 s | Sampled ATP minimum (time) | ATP at 540 s | ATP MAE |
|---|---:|---:|---:|---:|---:|---:|---:|
| Measured | — | — | 6.727 | 3.194 | 3.194 (80) | 5.967 | — |
| M6 | 0.17974 | 0.29142 | 8.276 | 8.765 | 4.877 (220) | 7.985 | 2.521 |
| M7 | 0.15706 | 0.64737 | 8.276 | 8.065 | 0.083 (160) | 0.252 | 3.873 |
| **M8** | **0.22583** | **0.39176** | **8.293** | **7.333** | **1.477 (250)** | **7.440** | **2.355** |

The [M5 carbon scores](calibration.md) use 96 early and 119 recovery pairs. The ATP mean absolute error uses 18 post-baseline assay means. M8 lowers that error relative to M6 but worsens both carbon scores, ADP error (0.733 to 1.042) and AMP error (0.433 to 1.584). Its ATP change still has the wrong sign at 10, 20, 30 and 40 s. An improvement in the aggregate ATP error would be a poor criterion for selecting a mechanism.

### Verification and next investigation

The literal bath with baseline kinetics reproduces the M6 residuals. Across all cases terminal control drift is below $10^{-10}$ µmol/g, and partial inventory residuals at 10, 80, 120 and 540 s are below $3\times10^{-11}$ µmol C3 equivalents/g. Terminal energy residuals are below $2\times10^{-7}$ mJ/g. Tightening both integration tolerances tenfold and halving the maximum step changes the 541 replay samples by at most $1.08\times10^{-7}$ µmol/g ATP and $7.07\times10^{-6}$ µmol/(g·s) net ATP supply. Numerical agreement cannot resolve the measurement and mechanism uncertainties.

**[M9 investigation](lower.md).** Determine which lower glycolytic and pyruvate flux imbalances are compatible with the simultaneous PG, PEP, pyruvate and NADH changes. Check sensitivity to within-culture recovery and timing before changing rate laws. Use carbon and redox balances to test candidate explanations and retain the full restart challenge. The current model omits competing pyruvate fates, lacks compartment-specific redox observations and assigns substantial glucose to the [unresolved carbon inventory](calibration.md#one-feasible-allocation). Those uncertainties limit causal claims.
