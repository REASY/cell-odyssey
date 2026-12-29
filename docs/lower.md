# M9 · Lower glycolysis, pyruvate and NADH turnover

**Result.** All sixteen cases predict a rise in phosphoenolpyruvate (PEP) at 10 s. All three cultures show a fall. Even the largest model loss of combined phosphoglycerates, PEP and pyruvate is less than 8% of the smallest measured loss. Strengthening substrate saturation in both pyruvate sinks also prevents ATP recovery in every tested combination. **Withhold quantitative use.**

## Reproduce the study

```sh
cargo build --release --locked -p vita-cli
mkdir -p target/r1
target/release/vita-cli lower > target/r1/lower.json
target/release/vita-cli run m9 control > target/r1/m9-control.json
target/release/vita-cli run m9 interruption > target/r1/m9-interruption.json
```

The [native study](../crates/vita-engine/src/validation/lower.rs) writes `vita.lower.v1`. The [assay analysis](../crates/vita-engine/src/validation/lower/assays.rs) supplies `observed.by_culture`. In `cases`, match `plan` to `replay` for the trajectory `r1-f1-lower-v1`. Each `interruption_by_second` snapshot contains an instantaneous sample, signed cumulative extents, amount changes and ATP accounting. The two run files cover 0–540 s at one-second intervals. All model numbers and data reductions below follow from these commands and the [frozen R1 inputs](science/data/README.md).

In the [browser lab](../web/README.md#inspect-the-first-10-seconds-in-m8-and-m9), select **M9 · Lower glycolysis** and **Run to 10 s**. Compare adjacent rates within each arm. Switch to **ATP and glucose** for the same instant. **Resume** continues to the end of the experiment.

## Question and comparison rules

[M8](onset.md) predicts very little net loss of phosphoglycerates, PEP, pyruvate or reduced NAD in the first ten seconds of glucose interruption. Which imbalances do the observations require? Can changes to exchange in lower glycolysis, saturation of pyruvate consumption or saturation of NADH oxidation reproduce them together?

Use µmol per gram dry biomass for amounts and signed cumulative net extents $\xi_j=\int_0^t v_j\,dt$, and µmol/(g·s) for rates. Changes are relative to each baseline. From the [active R1 columns](science/data/r1-stoichiometry.tsv), let $P=2PG+3PG$, $Y=Pyr_c+Pyr_m$, $L=P+PEP+Y$ and $H=NADH_c+NADH_m$. Then

$$
\begin{aligned}
\Delta BPG &= \xi_{G06}-\xi_{G07},\\
\Delta P &= \xi_{G07}-\xi_{G09},\\
\Delta PEP &= \xi_{G09}-\xi_{G10},\\
\Delta Y &= \xi_{G10}-(\xi_{F01}+\xi_{T02}),\\
\Delta L &= \xi_{G07}-(\xi_{F01}+\xi_{T02}),\\
\Delta H_c &= \xi_{G06}-\xi_{W02},\\
\Delta H_m &= \xi_{T02}+\xi_{T05}+\xi_{T06}+\xi_{T10}-\xi_{W01}.
\end{aligned}
$$

G08 interconverts the two measured phosphoglycerates. T01 moves pyruvate across the mitochondrial boundary. Both cancel in their respective aggregates. The [M5 partition](calibration.md) excludes F02 and other branches. An additional pyruvate sink or NADH route would require revising these identities. Neither a G06 flux inferred by assuming constant unmeasured BPG nor a partition of F01 versus T02 is identified by these measurements.

### Observation diagnostics

Read paired non-adapted samples by label at 0, 10 and 20 s from [Figure 4](https://dataverse.nl/api/access/datafile/223644) and [Figure 5](https://dataverse.nl/api/access/datafile/223640). Assess the unadjusted 10 s changes first. Compare a common positive multiplier $k$ on the follow-up extract with a separate multiplier for pyruvate. [Minden et al. §4.9](https://www.mdpi.com/2218-1989/12/3/263) report a separate derivatization and reverse-phase assay for pyruvate. The paper's adenylate corrections do not establish corrections for these compounds. No correction is applied to the data or dynamics.

For each culture, $x_i$ is its measured baseline plus the model's predicted change and $y_i$ its positive follow-up measurement. The smallest possible worst absolute discrepancy over a shared factor, for nonnegative targets, is

$$
\min_{k\geq 0}\max_i |k y_i-x_i| =
\max_{i<j}\frac{|x_i y_j-x_j y_i|}{y_i+y_j}.
$$

At discrepancy $e$, the intervals $[(x_i-e)/y_i,(x_i+e)/y_i]$ must overlap for every pair. Equating the largest lower endpoint with the smallest upper endpoint gives the bound. Evaluate it for $P,PEP,Y$ together and for $P,PEP$ alone when pyruvate recovery is free. These are sensitivity bounds, without an error distribution. Separate factors for every analyte would make this comparison uninformative.

Compare $H/(NAD^++H)$ within the same extract, and ask what factor would conserve total NAD(H). A common multiplier cancels from that ratio. [Canelas et al.](https://pubmed.ncbi.nlm.nih.gov/18383140/) showed that free cytosolic redox can change within seconds even when whole-cell totals change little in another yeast perturbation. Use the whole-cell assay as an observation only. Keep oxidized plus reduced NAD conserved independently in each model compartment.

### Fixed design

Preserve the M8 replay's interpolated non-adapted glucose history, upper glycolysis, initial stocks, carbon allocation, reference net rates and persistent demand. Cross four binary assumptions. All off reproduces M8. All on defines the M9 replay regardless of score. Numerical choices below are synthetic stress tests. No ATP, redox, purine or transient gas fitting is performed.

1. Move both G06 (GAPDH) and G07 (PGK) from reference cost −4 to −0.1 RT. Add 3.9 RT to the BPG potential and 7.8 RT to 3PG, 2PG and PEP.
2. Move both G08 (mutase) and G09 (enolase) from −2 to −0.1 RT. Add 1.9 RT to 2PG and 3.8 RT to PEP.
3. Test increased occupancy by local pyruvate in F01 (cytosolic decarboxylation) and T02 (matrix dehydrogenase).
4. Test increased occupancy by local NADH in W01 (matrix) and W02 (cytosolic side).

The first two changes increase reversible exchange near the reference state. G10 absorbs the compensating drive. The total reference cost from G06 through G10 stays −16 RT. Use the same potentials in the energy ledger and recompute capacities to preserve reference fluxes. For either occupancy change replace the [reference mobility](experiment.md) $C/(1+X+Y')$ by $4C/(1+X+Y'+9r)$ where $X,Y'$ are substrate and product activity monomials and $r$ is the local substrate activity relative to its reference. At $X=Y'=r=1$ the mobility is unchanged. The extra term accounts for three quarters of the new reference denominator. It approximates substrate binding without a measured affinity or explicit enzyme inventory. Both directions share one positive multiplier, retaining stall and dissipation sign.

Assess the observed ranges of changes in $P,PEP,Y,L,H$ at 10 s. These are dependent descriptive checks on a previously inspected archive. Compare model times 8 and 12 s as a sensitivity test around the 10 s target, without inferring an assay timing error. Compare actual 20 s observations separately. Retain all sixteen paired control and interruption experiments through the 120 s restart and 540 s horizon. Report early and recovery carbon scores, ATP response, integrated balances and tighter integration for the replay.

## What the measurements determine

Each culture loses all three lower carbon pools by 10 s. Under the active stoichiometry and taking the raw changes literally, their signed net extents must satisfy

$$
\xi_{G07}<\xi_{G09}<\xi_{G10}<\xi_{F01}+\xi_{T02}.
$$

Write $p=\xi_{G07}/t$. The average enolase, pyruvate kinase and pyruvate consumption rates equal $p$ plus the first three offsets in the table. The data leave $p$ free. For any proposed common reference rate, at least one of the four rates must differ from it by at least half the spread of the four offsets, counting PGK's offset of zero. This follows by placing the reference midway between the extremes. The last column uses the NADH balance separately.

| Label, 0–10 s | Enolase − PGK | PYK − PGK | Consumption − PGK | Minimum largest departure | NADH oxidation − formation |
|---|---:|---:|---:|---:|---:|
| A | 0.00852 | 0.01233 | 0.03960 | 0.019800 | — |
| B | 0.00568 | 0.01760 | 0.03077 | 0.015385 | 0.00565 |
| C | 0.01691 | 0.02782 | 0.07289 | 0.036445 | 0.00293 |

These are conditional differences in µmol/(g·s). Decreased production, persistent consumption and changes in unrepresented pathways can give the same stock change. The [R1 authors](https://www.mdpi.com/2218-1989/12/3/263) also flag high variance in pyruvate. These comparisons have no assigned significance levels.

## Ten-second changes

| Amount | Measured mean | Measured range | M8 | Range across 16 cases | M9 replay |
|---|---:|---:|---:|---:|---:|
| 2PG + 3PG | −0.10370 | −0.16910 to −0.05680 | −0.00759 | −0.01360 to +0.00386 | +0.00100 |
| PEP | −0.08880 | −0.11920 to −0.03810 | +0.02070 | +0.00313 to +0.02123 | +0.00753 |
| Pyruvate | −0.28503 | −0.45070 to −0.13170 | −0.01821 | −0.02396 to −0.01788 | −0.02396 |
| Combined $L$ | −0.47753 | −0.72890 to −0.30770 | −0.00511 | −0.02276 to −0.00341 | −0.01543 |
| NADH | −0.04290 | −0.05650 to −0.02930 | −0.00240 | −0.00626 to −0.00226 | −0.00607 |

No model range overlaps its corresponding measured range. The carbon means use A, B and C. NADH uses B and C. ATP at 10 s uses A and C, the two complete adenylate triples in [Figure 6a](https://dataverse.nl/api/access/datafile/223641). Only C contributes to all three comparisons.

The combined replay gives net PGK, enolase, PYK and pyruvate consumption extents of 3.19379, 3.19279, 3.18526 and 3.20922 µmol/g. Consumption exceeds PYK while PYK lags enolase. This explains how pyruvate can fall while PEP rises. G06 supplies 3.19851, increasing BPG by 0.00472 µmol/g. NADH formation and oxidation reach 11.82710 and 11.83317, both below their control of 11.84259. The NADH decrease therefore coexists with **slower** oxidation in this model.

For comparison, at exactly 10 s the replay's instantaneous PYK and consumption rates are 0.31395 and 0.31998 µmol/(g·s). Multiplying their difference by ten would predict a loss near 0.0603 µmol/g. Integration gives 0.02396. The [balance audit](../crates/vita-engine/src/validation/lower/balance.rs) uses solver-integrated extents at every reporting checkpoint.

### Recovery and timing sensitivity

The strict ordering depends on measurement scale. The first sign to change as a common $k$ increases is PEP in A at 1.0190, PG in B at 1.0533 and PEP in C at 1.0557. Pyruvate as a fraction of $L$ falls in A from 0.231 to 0.181, B from 0.164 to 0.138 and C from 0.192 to 0.096. This survives shared scaling but can change with separate recovery.

| Culture | Smallest worst M9 error, one factor (µmol/g) | With separate pyruvate recovery | Separate pyruvate factor needed for exact agreement |
|---|---:|---:|---:|
| A | 0.17556 | 0.04252 | 1.375 |
| B | 0.05928 | 0.01311 | 1.242 |
| C | 0.35249 | 0.07579 | 2.377 |

Independent pyruvate scaling reduces the residual considerably. Even unconstrained positive rescaling of the two groups cannot match all three amounts exactly. Actual analyte-specific error distributions are unknown. These bounds do not establish an extraction error or rule one out.

The reduced fraction of NAD(H) falls from 0.05132 to 0.03457 in B and 0.03910 to 0.02813 in C. Recomputed total NAD(H) **increases** by 0.1736 and 0.4735 µmol/g, inconsistent with interpreting both measured species as exact observations of a conserved model total. Enforcing conservation by rescaling the endpoint would require $k=0.95554$ and $0.89128$, increasing the apparent NADH losses to 0.06250 and 0.04262. Conserving NADP(H) instead would require 0.93802 and 0.94064. No common factor enforces both totals exactly in either culture.

At 8 and 12 s every case still predicts a PEP increase. The largest loss of $L$ at 12 s is 0.03666. At the actual 20 s sample the model losses span 0.01857–0.14032 against observed losses of 0.3162, 0.5856 and 0.6861. A's PEP and C's NADH have now risen above baseline. The early ordering cannot be assumed to persist. The M8 bath at 10 s remains an interpolation between 0 and 20 s.

## Recovery after feed restart

| Model | Early carbon error | Recovery carbon error | ATP at 10 s | ATP at 80 s | Sampled minimum ATP (s) | ATP at 540 s | ATP MAE |
|---|---:|---:|---:|---:|---:|---:|---:|
| Measured | — | — | 6.727 | 3.194 | 3.194 (80) | 5.967 | — |
| M8 | 0.22583 | 0.39176 | 8.293 | 7.333 | 1.477 (250) | 7.440 | 2.355 |
| M9 | 0.19936 | 0.58273 | 8.291 | 7.471 | 0.079 (350) | 0.289 | 3.391 |

The [M5 scoring protocol](calibration.md) uses 96 early and 119 recovery carbon pairs. The ATP error uses 18 post-baseline assay means. M9 improves the early carbon score while worsening recovery. Every case predicts ATP above the initial 8.233 at 10 s. The replay has the wrong ATP change sign at 10, 20, 30 and 40 s.

The eight cases with stronger pyruvate saturation end at 0.230–0.291 µmol/g ATP and positive matrix potentials of about +30 mV. The other eight end at 7.440–7.892 and near −130 mV. In the replay, the first one-second sample below 1 µmol/g ATP occurs at 220 s, pyruvate falls below 0.01 at 315 s and the voltage becomes nonnegative at 389 s. At 540 s the prescribed bath has returned to 155.32 µmol/L but PGK is delivering only 0.00017 µmol/(g·s). Treat this as a failed model recovery. The simulation lacks a validated viability criterion.

### Numerical checks and next investigation

All sixteen cases start from the same M8 inventories and rates. Terminal control drift stays below $7\times10^{-10}$ µmol/g. The independent balances at 8, 10, 12, 20, 80, 120 and 540 s close within $1.3\times10^{-10}$ µmol/g. The largest terminal energy residual is below $1.2\times10^{-7}$ mJ/g. The M9 interruption uses 340,816 right-hand-side evaluations versus 82,188 for M8. Moving reactions closer to equilibrium can increase the numerical cost of this explicit solver.

After observing the recovery split, we extended the replay refinement check to **all 16 interruptions**. Reducing absolute and relative tolerances tenfold and halving the maximum step changes sampled ATP by at most $1.32\times10^{-7}$ µmol/g and the five new rates by at most $4.20\times10^{-6}$ µmol/(g·s). Both recovery groups persist. This checks numerical reproducibility only.

**Proposed M10.** Isolate the recovery failure before adding further regulatory factors. Separate F01 from T02, trace where glucose goes after restart, and test how much the unresolved M5 carbon transfer competes with glycolysis at low ATP. Track adenylate redistribution, respiratory work and voltage against the same control, early and restart observations. [Yeast flux measurements](https://pmc.ncbi.nlm.nih.gov/articles/PMC2507709/) support a competing pyruvate carboxylase branch in other conditions. [External NADH dehydrogenase studies](https://pubmed.ncbi.nlm.nih.gov/9733747/) also support alternative redox routes. Neither source supplies an R1 transient rate. Require explicit material, cofactor and energy accounting before attributing the discrepancy to a missing branch.
