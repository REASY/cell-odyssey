# InnerCosmos R1 · Scientific data tables

These UTF-8 tab-separated files accompany [Chapters 12–18](../README.md#report) and are unchanged since revision 0.2. The [engine specification](../19-engineering.md) uses both as audit inputs. They separate the proposed chemistry from the experiment. The [PDF build](../../../scripts/README.md) renders the Markdown and SVG figures. It does not regenerate these tables or recalculate the statistics. Keep the source chapters, tables and [response figure](../r1-response.svg) together when revising the science.

## Reaction matrix

[**r1-stoichiometry.tsv**](r1-stoichiometry.tsv) is the expanded F1 representation of [Chapter 14](../14-reactions.md). Its first three fields give the `state` as token.domain, the reference `formula` and the signed integer `charge` number. The remaining columns are reaction identifiers in catalogue order. Each integer is the net amount of that state produced per unit molar extent. Consumption has a negative sign. A zero includes cancellation of a state present on both sides.

The [M6 extension](../../homeostasis.md) checks two additional reactions separately against the V1 reference species and an RNA residue. The [M7 study](../../supply.md) retains both events and tests regulation and access to existing pools. The [M8 study](../../onset.md) reuses the Figure 2b and Figure 4 rows to test glucose histories and compares partial inventories within cultures. The [M9 study](../../lower.md) compares within-culture changes in 2/3PG, PEP, pyruvate and NADH from Figures 4 and 5 at 10 and 20 s. Its sensitivity analysis leaves the archived observations unchanged. The base matrix, its rank and the data digests remain unchanged.

### Reconstruction

1. Read the [chemical dictionary](../13-inventory.md). Its 70 numbered entries refer to [Yeast9 v9.0.0 SBML](https://github.com/SysBioChalmers/yeast-GEM/blob/v9.0.0/model/yeast-GEM.xml), SHA-256 `0e120b0d4015048ef2edaf86ea039c533a72827ff00a34ca35d9fbe87a2781e5`. Split grouped entries in token order. Use §13.3 for the additional ions, conjugate forms, polymers and carriers. X and Y are formal conserved scaffolds for cytochrome c and buffer, respectively. They carry no assigned elemental mass. The cytochrome charges are relative. Sodium is a possible background ion with no reaction in this table.
2. Apply the row's default domain unless an explicit suffix overrides it. Subtract each left coefficient and add each right coefficient, including water and H. For F1 merge p into c for shared solutes only. Keep CytO.p, CytR.p, Q.i and QH2.i distinct. Retain e for the bath and v and m for vacuole and matrix. See the [compartment definitions](../12-compartments.md).
3. Include optional reactions, transport and B01–B05. The full matrix has 119 states, 102 reactions and 391 nonzero coefficients. Its exact rank is 93. Multiplication by every element count, scaffold count and the charge vector must give zero for every column. The [conservation chapter](../15-conservation.md) gives additional tests.

This is a proposed reduction. Column directions set signs, not irreversibility. No activities, rates, fitted parameters, clamping choices or residual biomass flows are encoded. Project fast binding and fixed reservoirs as specified in [Chapter 18](../18-integration.md) before interpreting dynamical balances.

## Observations

[**r1-observations.tsv**](r1-observations.tsv) contains 1,797 rows derived from Steven Minden's [DataverseNL release V1](https://doi.org/10.34894/LOOQ71), published 21 March 2022 under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). See the [article](https://www.mdpi.com/2218-1989/12/3/263) for sample preparation and the [version record](https://dataverse.nl/api/datasets/223638/versions/1.0) for file names, formats and checksums. All seven downloaded source files matched the recorded SHA-1 values. The deposit includes processed figure data and simulations.

| Figure and source | Selection in original time units, inclusive | Rows |
|---|---|---:|
| [2a](https://dataverse.nl/api/access/datafile/223643) | Simulated glucose history, excluded | 0 |
| [2b](https://dataverse.nl/api/access/datafile/223645) | Experimental glucose only, 0–9 min, pooled histories | 19 |
| [3c](https://dataverse.nl/api/access/datafile/223639) | Labelled non-adapted, −1 to 9 min, excluded from scoring | 20 |
| [3d](https://dataverse.nl/api/access/datafile/223642) | Labelled adapted, excluded | 0 |
| [4](https://dataverse.nl/api/access/datafile/223644) | Non-adapted carbon series, 0–540 s | 1,030 |
| [5](https://dataverse.nl/api/access/datafile/223640) | Non-adapted redox series, 0–540 s | 292 |
| [6a](https://dataverse.nl/api/access/datafile/223641) | Non-adapted energy carriers and purines, 0–540 s | 436 |

**Gas assignment unresolved.** The original file names and source labels remain intact. The full 3c file repeats nine-minute cycles. Section 2.3 of the [article](https://www.mdpi.com/2218-1989/12/3/263) associates those cycles with the adapted condition. The [M5 audit](../../calibration.md#transient-gases) therefore withholds both traces pending identification of their histories.

### Field definitions and transformations

- `figure` and `source_line` locate the observation in the tab-delimited original, counting the header as line 1. Retain source order within each file. No interpolation, imputation or averaging is applied to these rows.
- `time` and `time_unit` use the original minute stamps in 2b and 3c and the first, seconds column in 4–6a. Rounding of the supplied minute stamps matters when comparing different series.
- `state` identifies the history or the pooled glucose series. A blank `replicate` denotes a supplied aggregate. A blank `sd` denotes an individual value without a supplied SD. Neither blank is a zero.
- `observable` preserves source names with outer whitespace removed. The 2b column is named `external glucose`. Its denominator differs from the dry-mass basis in Figure 4. Retain both Figure 4 baseline glycogen entries labelled A. Their identity is unresolved.
- `value` and `sd` preserve supplied numeric strings. `unit` is µmol/L for 2b, mmol/(L h) for 3c and µmol/gDMB for amounts per gram dry biomass in Figures 4–6a. The two nicotinamide ratios and adenylate energy charge have unit 1.

### Reproducing the comparisons

[§13.4](../13-inventory.md) uses available baseline values for each measured analyte. For the [§18.2 table and plot](../18-integration.md), group Figure 6a by history, seconds and replicate. Use complete ATP, ADP and AMP triples. Within each triple compute the sum and divide ATP plus half of ADP by that sum. Compute means and sample SDs across the available triples at each time. This gives 52 triples at 19 time points. Keep the archive's aggregate and charge as separate observations. At 120 s there is no such triple.

The normalization check uses the **full original 6a file** across both histories and all times. Among 154 complete records, let x be AMP and y be the archived sum minus ATP and ADP. Compute the zero-intercept slope as the sum of xy divided by the sum of x². The resulting coefficient near 0.824474 describes the deposited numbers. Its origin remains unresolved. Do not apply it as a biological correction. The endpoint purine comparison in §18.2 instead uses the six component measurements of non-adapted replicate C at 0 and 540 s.
