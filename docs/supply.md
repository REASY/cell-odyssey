# M7 · Timing of ATP supply during the R1 interruption

**Result.** ATP investment falls first in every case. At 80 s the 16 predictions span 7.962–8.820 µmol/g dry mass against **3.194 measured**. The combined M7 replay improves the early carbon score and fails the restart. Reject this replay for quantitative prediction. The experiment discriminates between specific model assumptions, without identifying the cellular cause.

## Reproduce the experiment

```sh
cargo build --release --locked -p vita-cli
mkdir -p target/r1
target/release/vita-cli supply > target/r1/supply.json
target/release/vita-cli run m7 control > target/r1/m7-control.json
target/release/vita-cli run m7 interruption > target/r1/m7-interruption.json
```

The [study](../crates/vita-engine/src/validation/supply.rs) emits the full factorial comparison as `vita.supply.v1`. The `replay` object identifies the matching entry in `cases` by its four named settings. Each case has two terminal ledgers, 20 budget snapshots per arm (all assay times plus restart), carbon scores, ATP residuals, matched model levels and the first rate crossings. The [browser lab](../web/README.md) replays **M7 · ATP supply** with all four factors enabled. Each arm exports 541 samples under `r1-f1-supply-v1`. The M3 default and older checkpoints retain their own definitions. All predictions below come from this version. Amounts are µmol per gram of fixed dry biomass, time is in seconds and rates are µmol/(g·s).

## Question and fixed design

[M6](homeostasis.md) spent less ATP on glucose phosphorylation well before production slowed enough to offset the saving. Can endogenous regulation, buffering or substrate access reverse that ordering? The R1 outcomes have already been inspected. This study is retrospective.

Run all 16 combinations of four binary changes with paired constant-glucose and interrupted arms. Use [M5](calibration.md) carbon partition and transfer parameter 0.2, M6 persistent load and RNA cycle, the same observed glucose interpolation and the same initial analytical inventories. Preserve the reference flux of every reaction. No retuning, new parameter search, ATP or redox fit, or transient gas score. Use the all-off case to reproduce M6 and the all-on case for the fixed M7 replay. Neither is selected on outcome.

The following magnitudes are assumptions. The mechanistic references motivate the questions. They do not identify the R1 constants.

| Factor | Change from M6 | Interpretation and limitation |
|---|---|---|
| Cooperative pyruvate kinase | Replace the G10 multiplier $0.5+r/(1+r)$ by $2r^2/(1+r^2)$, where $r$ is FBP relative to baseline. | [Xu et al., Fig. 5](https://pmc.ncbi.nlm.nih.gov/articles/PMC3472130/) measured Hill slopes of 2.4 and 1.6 at two PEP levels. The exponent 2 and half-activation at baseline are a sensitivity test. Upper glycolysis keeps its T6P and adenylate regulation. |
| Finite phosphate binding | Keep 12 µmol/g total cytosolic Pi initially. Add 12 µmol/g neutral binding sites with amount-equivalent dissociation constant 6 µmol/g, so 6 µmol/g Pi is initially free. Use relative free Pi throughout. | [Van Heerden et al.](https://pubmed.ncbi.nlm.nih.gov/24436182/) studied glycolytic imbalance during glucose startup. The buffer here is hypothetical. R1 does not resolve free Pi or polyphosphate turnover. |
| Reserve mobilization | Multiply trehalase S05 and glycogen phosphorylase S07 mobilities by $2/(1+r)$ with $r$ the G6P ratio. Keep the existing synthesis reactions, finite substrates and phosphate cost. | [Suárez-Méndez et al.](https://doi.org/10.1186/s12934-017-0778-6) traced storage cycling in a different feeding regime. G6P here is a proxy for carbon availability. This does not establish direct enzyme regulation. |
| Restricted TCA inventory | Allow one quarter of the assigned matrix citrate, isocitrate and malate amounts to turn over. Hold the rest chemically unchanged and count it once in the analytical ledger. | Test buffering of respiratory substrate by the largest assigned TCA stocks. Whole extracts do not resolve their exchangeable fraction. Other matrix species and uptake kinetics keep the M6 assumptions. This does not test oxygen limitation. |

## Comparisons fixed before simulation

- Report the original M5 normalized absolute errors for the early and recovery carbon windows separately, with no optimization. Compare assay-time ATP changes, minimum and absolute errors. Check the 80 s budget against the paired control. For each factor, average its on-minus-off contrast over the eight matching settings of the others and show the range.
- Resolve investment, payoff and mitochondrial ATP rates. Compare their first 5% falls below the corresponding control, on the one-second grid. This threshold is a descriptive timing convention. Evaluate the integrated balance from extents independently of display rates.
- Compare paired culture changes in lower glycolytic stocks, pyruvate, trehalose, NADH, total NAD and reduced fraction at 10, 80 and 100 s. Use complete intersections per quantity. Do not impute missing assays. Keep ATP and redox outside the carbon objective. [Minden et al.](https://www.mdpi.com/2218-1989/12/3/263) and [V1 data](science/data/README.md) define the experiment.
- Check carbon, work, ATP, adenylates, compartmental NAD, phosphate and reserve balances, constant-input drift and sensitivity to tighter integration. Keep every combination visible even if another has a smaller discrepancy.

## Accounting and interpretation

The [kinetic alternatives](../crates/vita-engine/src/supply.rs) multiply the full reversible rate. They preserve the sign of the chemical drive and scale dissipation by the same factor. The cooperative law shuts G10 off at zero FBP, including the reverse reaction. This is a strong limiting assumption. The reference active stock defines unit activity within each case. The constructed reference potentials and capacities stay fixed. Changing the available fraction therefore tests pool elasticity at a common steady flux. It cannot determine an absolute binding affinity or a formation energy.

For free cytosolic phosphate $f$, total $P$, sites $B$ and amount-equivalent $K$, the fast equilibrium satisfies $(P-f)K=f(B-P+f)$. The [network](../crates/vita-engine/src/network.rs) solves the positive root at every trial. All Pi-dependent reactions, including ATP demand and mitochondrial transport, use $f/f_0$. Feedback can change realized demand even though the demand law is fixed. The analytical Pi row counts free plus bound once. Occupied sites carry the ligand charge. For each binding pair, the fixed-volume chemical work uses the sum of mixing functions for free ligand, occupied sites and free sites, with $m(n,n_0)=n\ln(n/n_0)-n+n_0$. Differentiation along the equilibrium constraint gives $\ln(f/f_0)$ because the free and occupied site terms satisfy mass action. The immobile TCA inventory has zero change. Only the active part enters the mixing work and the nonnegative solver state.

Using the signed [R1 reaction columns](science/data/r1-stoichiometry.tsv), the instantaneous supply before other ATP loads is

$$
J = (v_{G07}+v_{G10}) + (v_{T07}+3v_{W05}) - (v_{G01}+v_{G03}).
$$

This is evaluated at the accepted state. It can be negative. W06 only moves ATP between compartments. For the whole-cell balance, integrate $J+v_{R01}-v_{R06}-v_{R09}-v_{S08}-v_{D03}-v_{U01}$ using the solver's reaction extents. The [M6 budget](homeostasis.md) and the additional reductions below provide independent checks. With PG denoting 2PG plus 3PG, Pyr summed across compartments, and $\xi$ the net extent since baseline, the active subset implies

$$
\begin{aligned}
\Delta(PG+PEP)&=\xi_{G07}-\xi_{G10},\\
\Delta(PG+PEP+Pyr)&=\xi_{G07}-\xi_{F01}-\xi_{T02},\\
\Delta NADH_c&=\xi_{G06}-\xi_{W02},\\
\Delta NADH_m&=\xi_{T02}+\xi_{T05}+\xi_{T06}+\xi_{T10}-\xi_{W01}.
\end{aligned}
$$

PG plus PEP constrains the **difference** of two ATP-producing extents. ATP payoff depends on their **sum**. Likewise, a lower NADH amount can reflect either lower production or faster oxidation. Extra active branches would require revising these identities.

## What changed

The carbon score uses [M5's four analytes](calibration.md) and the same 96 early and 119 recovery pairs. Lower is better. ATP errors are mean absolute differences over 18 post-baseline means from complete [Figure 6a](https://dataverse.nl/api/access/datafile/223641) triples. ATP minima use those actual assay times. The number of cultures can vary across times. There was no ATP measurement at restart (120 s).

| Case | Early carbon | Recovery carbon | ATP at 80 s | Sampled minimum (time) | ATP at 540 s | ATP error |
|---|---:|---:|---:|---:|---:|---:|
| Measured | — | — | 3.194 | 3.194 (80) | 5.967 | — |
| M6, all off | 0.17974 | 0.29142 | 8.765 | 4.877 (220) | 7.985 | 2.521 |
| Cooperative pyruvate kinase only | 0.15632 | 0.57149 | 8.151 | 0.016 (300) | 0.153 | 3.727 |
| Phosphate binding only | 0.17693 | 0.28524 | 8.820 | 5.169 (220) | 8.050 | 2.622 |
| Reserve mobilization only | 0.17876 | 0.23580 | 8.727 | 6.381 (190) | 8.099 | 2.932 |
| Restricted TCA only | 0.17794 | 0.41072 | 8.732 | 1.246 (250) | 7.832 | 2.846 |
| **M7, all on** | **0.15706** | **0.64737** | **8.065** | **0.083 (160)** | **0.252** | **3.873** |

The combined case gets the direction wrong at 10–60 s, then falls below baseline at the 80 and 100 s assays. Its ATP error exceeds the constant 8.233 baseline error of 3.302. The AMP error rises from 0.433 to 4.170. A lower early carbon score alone would have missed the failure.

### Timing and integrated ATP budget

| First rate at or below 95% of paired control | Investment | Payoff | Mitochondrial | Net supply |
|---|---:|---:|---:|---:|
| M6 (s) | 7 | 45 | 96 | 106 |
| M7 (s) | 7 | 36 | 74 | 77 |

By 80 s, the interrupted M7 arm has saved 7.607 µmol/g in investment and lost 4.257 in payoff and 2.677 in mitochondrial production relative to control. Its **integrated supply is still 0.673 higher**. The remaining ATP terms contribute −0.841, giving a change of −0.168 against the measured mean change of −5.039. All 16 integrated supply differences remain positive at 80 s.

For each factor, the following are mean on-minus-off changes over eight matched comparisons. The ranges span model backgrounds. No probability or confidence level is implied.

| Factor | Early carbon error | Recovery carbon error | Net supply through 80 s | ATP at 80 s (range of changes) |
|---|---:|---:|---:|---:|
| Cooperative pyruvate kinase | −0.02038 | +0.30452 | −2.425 | −0.656 (−0.807 to −0.531) |
| Phosphate binding | −0.00126 | −0.00385 | −0.024 | +0.039 (+0.016 to +0.055) |
| Reserve mobilization | +0.00002 | −0.05968 | −0.026 | +0.014 (−0.040 to +0.086) |
| Restricted TCA | −0.00122 | +0.09069 | −0.324 | −0.104 (−0.203 to −0.029) |

The cooperative G10 change improves early carbon error in all eight comparisons and worsens recovery in all eight. Its effect on ATP at 540 s ranges from −7.985 to −7.578 µmol/g. In the combined case, FBP falls to about 0.00010 µmol/g while PEP reaches 10.79 and matrix NADH approaches zero. The G10 multiplier becomes very small. Free cytosolic Pi rises from 6.000 to 7.770 µmol/g by 80 s, so the assumed buffer provides no support for early Pi depletion.

The one-second M7 trace reaches 0.065 µmol/g ATP at 155 s. Sampling only at the assay times gives the higher minimum at 160 s in the table. The simulated mitochondrial potential first becomes nonnegative at 167 s and reaches +30.0 mV at 540 s. This sign reversal is an extrapolation of the [fixed capacitor and reservoir assumptions](experiment.md). R1 provides no voltage measurement here. This failure is specific to the implemented law and network. It gives no evidence of cell death.

### Which measurements discriminate between mechanisms?

[Figure 4](https://dataverse.nl/api/access/datafile/223644) and [Figure 5](https://dataverse.nl/api/access/datafile/223640) give the following changes from baseline. The individual FBP and PEP changes are additional checks made after inspecting the replay. The [pairing code](../crates/vita-engine/src/validation/supply/contrasts.rs) requires every component in the same culture at both times. Values are means ± descriptive sample SD. The reduced fraction is dimensionless and calculated within each culture. Derived sums share inputs and receive no additional fitting weight.

| Time (s) | Change | Cultures | Measured | M6 | M7 |
|---:|---|---|---:|---:|---:|
| 10 | FBP | B,C | −0.1601 ± 0.0905 | −0.0010 | −0.0011 |
| 10 | PG + PEP | A,B,C | −0.1925 ± 0.0788 | +0.0069 | +0.0077 |
| 10 | PG + PEP + Pyr | A,B,C | −0.4775 ± 0.2221 | −0.0004 | −0.0002 |
| 10 | NADH | B,C | −0.0429 ± 0.0192 | −0.0001 | −0.0001 |
| 80 | Pyr | A,B,C | −0.5308 ± 0.1510 | −0.2829 | −0.5305 |
| 80 | PG + PEP + Pyr | B,C | −0.4946 ± 0.1387 | −0.0630 | +1.6735 |
| 80 | Trehalose | B,C | −4.6239 ± 3.6432 | −1.0802 | −1.5111 |
| 80 | NADH | B,C | −0.0783 ± 0.0064 | −0.0463 | −0.0604 |
| 80 | NADH / (NAD⁺ + NADH) | B,C | −0.0209 ± 0.0023 | −0.0122 | −0.0159 |
| 100 | FBP | B,C | −0.4437 ± 0.0664 | −0.4543 | −0.4421 |
| 100 | PEP | B,C | +0.0715 ± 0.1278 | +0.0597 | +3.9486 |

The close M7 pyruvate match at 80 s hides excess PEP. At 100 s FBP is close but PEP is still strongly overpredicted. The archive has no 80 s FBP or 10 s trehalose measurement. Their missing changes remain null. Glycogen has a repeated A baseline label, so the model reports its own change without assigning a new culture identity.

The model conserves NAD⁺ + NADH separately in each compartment. The paired B,C extract total changes by +0.324 µmol/g at 10 s and −0.085 at 100 s. Recovery, normalization and additional cofactor chemistry remain unresolved. [Canelas et al.](https://pubmed.ncbi.nlm.nih.gov/18383140/) distinguish free cytosolic redox from whole extracts. Neither the measured ratio nor the analytical amounts identify free mitochondrial NADH.

### Numerical checks and next question

Across the 16 cases, maximum terminal control drift is below $10^{-10}$ µmol/g. The additional balance checks at the reporting times stay below $2\times10^{-10}$ µmol/g. Terminal carbon residuals stay below $10^{-10}$ µmol C/g and energy residuals below $2\times10^{-6}$ mJ/g. Tightening both tolerances tenfold and halving the maximum step changes M7 interrupted ATP by at most $3.37\times10^{-8}$ µmol/g, net supply by $3.47\times10^{-6}$ µmol/(g·s), and free Pi and NADH by less than $2\times10^{-9}$ µmol/g each across 541 samples. These tests address numerical error only.

**Follow-up.** [M8](onset.md) compares five glucose histories with twelve upper glycolytic models. It tests whether the early FBP, lower glycolysis and NADH changes are compatible with those histories and checks the full recovery. Keep the failed M7 law as a comparator and [transient gases](calibration.md#transient-gases) excluded pending resolution of the history labels.
