# InnerCosmos M6 · Adenylate homeostasis

**Result for `r1-f1-turnover-v1`.** During the interruption the simulator initially saves more ATP in upper glycolysis than it loses in production. All six M6 hypotheses predict ATP above baseline at the eight early sample times. The measured mean was below baseline each time. The chemistry and numerical checks pass. Withhold quantitative use.

## Reproduce the investigation

Select **M6 · Adenylate turnover** in the [browser lab](../web/README.md) or run the native study from the repository root.

```sh
cargo build --release --locked -p vita-cli
mkdir -p target/r1
target/release/vita-cli homeostasis > target/r1/homeostasis.json
target/release/vita-cli run m6 control > target/r1/m6-control.json
target/release/vita-cli run m6 interruption > target/r1/m6-interruption.json
```

The [study command](../crates/vita-engine/src/homeostasis.rs) returns a JSON report. Its `assay` and `constraints` sections audit the observations. The `m5`, `replay` and `alternatives` sections contain paired controls, interruption scores and cumulative reaction budgets at the 19 assay times. Each replay trajectory has 541 samples. The sample fields `rna_adenylate_umol_g` and `purine_balance_error_umol_g` occur only for M6. Earlier outputs retain their original schemas and checkpoint identities.

## Retrospective experiment plan

Use the frozen [M5 carbon calibration](calibration.md), including its failed ATP prediction. Keep the data and time grid unchanged. This is an investigation of specific hypotheses using previously inspected observations. No post-baseline outcome sets a rate, activity, sink or time-dependent correction.

1. Compare the two archived assay conventions on matched extracts. Retain missingness. Bound how far the measured purines can move into adenylosuccinate (ASuc) at each time and between samples. Test sensitivity to the cytosolic share of the reported whole-cell aspartate.
2. Add a finite RNA adenylate inventory, an incorporation step and a hydrolytic return to AMP. Use the [Yeast9 v9.0.0 model](https://github.com/SysBioChalmers/yeast-GEM/blob/v9.0.0/model/yeast-GEM.xml) for amount and ATP cost scales only. Anchor gross turnover to one growth-equivalent as a hypothesis and test ten equivalents. Keep control turnover balanced. Charge the new cycle once.
3. Replay the reference with a saturating ATP load for the growth-associated fraction. Compare M5, turnover alone, reduced biosynthetic demand, and impaired RNA recycling. Also test the upper accessible Asp limit. Preserve the chosen reference regardless of the errors.
4. Check stock, elemental, charge, energy and purine balances, paired control stability and numerical refinement. Report measured-time ATP, ADP and AMP errors, direction, integrated deficit, RNA changes, adenylosuccinate and other purines. Require agreement on the sign and magnitude of both ATP and inventory changes before considering quantitative use. No statistical threshold or claim of independent validation is implied.

## What the measurements permit

All amounts below are µmol per g dry biomass, with time in seconds. [Minden et al., §§2.6, 4.9 and Appendix B](https://www.mdpi.com/2218-1989/12/3/263) and [DataverseNL V1](https://doi.org/10.34894/LOOQ71) are the R1 sources. The [assay audit](../crates/vita-engine/src/homeostasis/assay.rs) pairs by culture and time. It keeps both reported and recomputed quantities.

Of 57 culture/time records, 52 have a full ATP, ADP, AMP triple with the archived sum and charge. Across that subset the zero-intercept slope of archived sum minus ATP and ADP against AMP is 0.824499. Maximum absolute error using that slope is 0.000131 after rounding upward. The simple component sum differs from the archive by up to 0.2051. Recomputing charge with the archived denominator leaves a maximum absolute discrepancy of 0.000056. [Chapter 18](science/18-integration.md) reports a slightly different slope on the larger 154-record archive. The paper reports AMP normalization by a factor of 1.21. The data do not establish where normalization entered processing. No multiplier is applied to the chemistry or original observations.

**Matched culture C, 0–80 s.** In [Figure 6a](https://dataverse.nl/api/access/datafile/223641), ATP + ADP + AMP decreases by 3.9910. IMP + inosine + hypoxanthine increases by 0.0025, leaving **3.9885** unexplained by those three pools alone. Using the archived adenylate sum increases the six-component shortfall to 4.0287. The four distinct [Figure 5](https://dataverse.nl/api/access/datafile/223640) species NAD⁺, NADH, NADP⁺ and NADPH each carry one adenine moiety. Their combined gain is only 0.0430, leaving 3.9455 if included. This separate diagnostic does not assign measured cofactor changes to a specific flow. The simulated cofactor totals remain closed.

### An inventory bound is conditional on accessibility

At reference M5 and M6 settings, the four-carbon precursor pools Asp, OAA, fumarate and malate can jointly give at most 3.5 to ASuc. **Table A2 reports whole-extract aspartate of 22.9 ± 5.7**, whereas the model allocates 1.0 to its accessible cytosolic pool. Holding the other three pools at a combined 2.5, allocating at least 1.4885 or 6.5% of the mean Asp would remove the 80 s inventory contradiction alone if all four pools could be exhausted. Treating the entire extract as accessible gives a ceiling of 25.4. Neither calculation measures cytosolic access, reaction direction or the amount committed to ASuc.

The kinetic restriction still matters. The [M5 ASuc turnover ceiling](calibration.md#a-structural-limit-on-purine-redistribution) is 0.030 per second. By 80 s it allows at most 2.400, even with ample Asp. Under equal recovery and fixed dry mass, an additional net 1.5885 must leave the measured pools through other processes, or 1.6287 using the archived sum. At fixed M5 capacity the corresponding single-factor sensitivities are an end/start mass ratio of at least 1.2593 or a common recovery ratio at most 0.7941. These are hypothetical thresholds. They do not estimate assay efficiency.

### A shared bound across the time series

For each culture let $P_i$ be the measured six-pool sum and $x_i$ unmeasured ASuc. A fall $d_i=P_{i-1}-P_i$ requires signed transfer $d_i-(x_i-x_{i-1})$ outside these seven pools. Minimize the sum of the absolute transfers over one trajectory, subject to $0\le x_i\le3.53$, $x(0)=0.03$ and $|x_i-x_{i-1}|\le0.03\Delta t_i$. Allow any reachable ASuc amount at the first complete sample if baseline is missing. The audit propagates the interval of optimal amounts and the minimum cost, so a single store cannot be emptied or filled twice without an intervening transfer.

| Culture | Complete six-component samples | First sample | Minimum cumulative absolute transfer, components | Archived sum basis |
|---|---:|---:|---:|---:|
| A | 10 | 60 s | 7.0407 | 6.9850 |
| B | 17 | 20 s | 20.0304 | 19.9645 |
| C | 19 | 0 s | 7.5356 | 7.5124 |

These conditional minima cover different observation windows. They measure tension between exact observations and the restricted M5 model. Sample noise, differential extraction or population changes could contribute. They cannot identify which unobserved destinations gained material. The report lists missing fields and gives each interval's bound separately.

## M6 model changes

### Chemistry and accounting

The [RNA extension](../crates/vita-model/src/rna.rs) audits two extra columns against the frozen [V1 chemistry](science/data/README.md). RNA_A is an internal adenosyl residue with formula C₁₀H₁₁N₅O₆P and charge −1 in the reference convention. Assume constant chain ends. For a reduced model, both steps share a cytosolic inventory and omit transport between nucleus and cytosol.

| ID | Reference transformation | Interpretation |
|---|---|---|
| U01 | ATP → RNA_A + PPi | One adenosyl addition, following [EC 2.7.7.6](https://iubmb.qmul.ac.uk/enzyme/EC2/7/7/6.html) |
| U02 | RNA_A + H₂O → AMP + H⁺ | One effective hydrolytic return to a mononucleotide, motivated by [yeast RNase evidence](https://pubmed.ncbi.nlm.nih.gov/7049246/) |

This represents only the adenylate contribution. Sequence, other nucleotides, transcript identity, turnover intermediates and machinery are unresolved. RNA_A is finite and excluded from extractable ATP, ADP and AMP. If $J$ denotes signed integrated extent, its amount changes by $J_{U01}-J_{U02}$. The audited conserved sum is

$$
ATP_{c+m}+ADP_{c+m}+AMP_c+IMP_c+Ino_c+Hx_c+ASuc_c+RNA\_A.
$$

Use the [M5 rate framework](experiment.md#parameter-provenance-and-equations) and the positive RNA amount relative to its initial value as effective activity. Assign the residue a constructed reference potential of −2 RT. Include its chemical storage change and ten carbons per residue in the independent ledgers. Rejected trials cannot overdraw the inventory. These assumptions allow a reversible consistency check without identifying actual RNA free energies.

**Turnover and ATP allocation.** The pinned [Yeast9 XML](https://github.com/SysBioChalmers/yeast-GEM/blob/v9.0.0/model/yeast-GEM.xml) has coefficient 0.0445348319234424 for AMP in R_r_4049 and one RNA unit plus 55.3 ATP in R_r_4041. See the [Yeast9 paper](https://doi.org/10.1038/s44320-024-00060-7) and the [file checksum](science/data/README.md). Transfer the resulting scale of 44.5348 µmol RNA adenylate/g and 55.3 mmol ATP/g biomass as model priors. With the R1 dilution rate 0.101 h⁻¹, define a reference gross turnover $q=44.5348\times0.101/3600=0.00124945$ µmol/g/s and an aggregate growth-associated budget $L=55.3\times0.101/3.6=1.55147$ µmol/g/s. Neither is a measured turnover rate. U01 and U02 initially run at equal net rates $q$, giving zero initial RNA accumulation at fixed mass.

The exact column identity $U01+U02+S09-R01=2D03$ sets the initial cost. Add $q$ to S09 and subtract $q$ from signed R01. Remove $2q$ from D03 and its allocated growth load. Each time course then follows its own kinetics. No second energy charge is applied to RNA. Unresolved carbon transfers remain the same as M5. This tests turnover and demand without claiming net biomass synthesis.

### Demand and alternatives

Let $X$ be relative free cytosolic ATP and $Y$ the product of relative ADP and phosphate at clamped water and proton activity. Allocate fraction $w=(L-2q)/(D03_0-2q)$ of the revised load to growth-associated work, where $D03_0$ is the M5 reference flux. The [persistent-load model](../crates/vita-engine/src/homeostasis/turnover.rs) multiplies the complete revised D03 rate and its dissipation by

$$
1-w+w f\frac{1.1(1+X+Y)}{3(0.1+X)}.
$$

The relative half-saturation 0.1 is a sensitivity assumption. This expression equals one at baseline and preserves the sign of the coupled drive. In the replay $f=1$. Turnover alone keeps the M5 mobility. For reduced synthesis, apply the [M5 response variable](calibration.md#kinetics-and-alternatives) with 30 s lag to the growth load and U01. Impaired recycling applies the lag to U02 alone while maintaining the growth load. The fast case uses ten times the reference $q$ with costs rebalanced. Whole-extract Asp changes only the initial accessible Asp and its reference activity scale.

### Is RNA fast enough?

For the reference, U01 forward flux cannot exceed its capacity. U02 reverse flux cannot exceed its capacity times the reverse thermodynamic prefactor. Their sum times 80 s gives at most **0.29987** additional RNA adenylate. Even if ASuc gained its full 2.4, the six-pool loss in C would leave at least **1.28863 µmol/g** outside these destinations under the model assumptions. The whole-extract Asp scenario has the same rate limit. The tenfold turnover case has a different ceiling. Observed nicotinamide changes are a separate accounting exercise.

## Results and interpretation

The following scores are from `vita-cli homeostasis`. The reference was fixed before comparison. Component mean absolute errors use the 18 post-baseline matched means of [Figure 6a](https://dataverse.nl/api/access/datafile/223641). Minima refer to sampled times. There is no ATP sample at the 120 s feed restart.

| Model | ATP at 80 s | Lowest ATP | Time (s) | ATP error | ADP error | AMP error | RNA change by 80 s |
|---|---:|---:|---:|---:|---:|---:|---:|
| Observations | 3.194 | 3.194 | 80 | — | — | — | — |
| M5 | 8.710 | 7.648 | 190 | 3.299 | 0.377 | 0.170 | — |
| **M6 persistent load** | **8.765** | **4.877** | **220** | **2.521** | **0.733** | **0.433** | **−0.0083** |
| Turnover alone | 8.714 | 7.656 | 190 | 3.305 | 0.379 | 0.170 | −0.0072 |
| Reduced synthesis | 9.568 | 7.952 | 300 | 3.870 | 0.622 | 0.251 | −0.0335 |
| Impaired recycling | 8.754 | 4.863 | 220 | 2.508 | 0.717 | 0.425 | +0.0131 |
| Tenfold turnover, impaired recycling | 8.702 | 4.844 | 220 | 2.429 | 0.593 | 0.349 | +0.1213 |
| Whole-extract Asp | 8.765 | 4.880 | 220 | 2.521 | 0.730 | 0.431 | −0.0083 |

The persistent load reduces ATP error but increases both ADP and AMP errors. Its sampled integrated ATP deficit is 665.57 versus 1,788.74 µmol·s/g observed. End-point adenylates are 10.330 versus 7.732 measured. Increasing Asp changes the supply bound substantially and the simulated trajectory only slightly. Faster assumed turnover still fails to reproduce the early decline. None of these comparisons establishes the biochemical location of the missing purines.

### Why ATP initially rises in the model

Subtracting the paired control from the interrupted arm at 80 s gives the following cumulative contributions to the ATP change. Positive values raise ATP relative to control. All values derive from the same integrated extents. Internal mitochondrial ATP export cancels across compartments.

| ATP contribution | Interrupted minus control (µmol/g) |
|---|---:|
| Lower glycolytic investment, −G01 − G03 | +8.19059 |
| Lower glycolytic payoff, G07 + G10 | −2.81156 |
| Lower mitochondrial production, T07 + 3 W05 | −1.92439 |
| Adenylate kinase, R01 | −0.16349 |
| Other nucleotide costs, −R06 − R09 − S08 | +0.07507 |
| Residual ATP use, −D03 | −2.83281 |
| Incorporation, −U01 | −0.00159 |
| **ATP change** | **+0.53183** |

The corresponding measured mean fell by 5.039. The model delays the decline in ATP supply while upper glycolytic investment falls quickly. An increased demand alone cannot change the number of adenylate molecules. The [reaction tests](../crates/vita-engine/src/tests.rs) independently project the audited ATP rows, and the study checks both ATP and total adenylate identities at all assay times.

### Numerical and experimental limits

Control terminal pool drift remained below $10^{-9}$ µmol/g in the M6 reference. The maximum absolute purine residual across both replay arms was below $5\times10^{-14}$ µmol/g. At the interrupted endpoint, carbon and energy residuals were below $10^{-10}$ µmol C/g and $10^{-6}$ mJ/g respectively. Tightening tolerances tenfold and halving the maximum step changed the sampled ATP trajectory by at most $2.39\times10^{-7}$ µmol/g and RNA by less than $10^{-10}$ µmol/g. The report distinguishes these numerical checks from the discrepancies with R1.

**Follow-up.** [M7](supply.md) tests how quickly ATP supply falls relative to glucose phosphorylation. It compares glycolytic regulation, phosphate binding, stored carbon mobilization and respiratory substrate availability against the existing carbon and NAD(H) series. Keep transient gas scores withheld until the [history labels and observation model](calibration.md#transient-gases) are resolved. For the purine discrepancy, the [R1 paper, §2.6](https://www.mdpi.com/2218-1989/12/3/263) identifies a branch from IMP toward guanine nucleotides. Guanylate changes, purine release and extraction recovery remain unresolved. Do not assign the entire residual to a selected destination.
