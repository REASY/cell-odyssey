# 18 · Integrated R1 model and evidence audit

**First result.** The available data support testing whether energy charge can approach baseline while the adenylate inventory remains depressed. They also reveal a timing and normalization problem. The feed restarts at 120 s. The [deposited ATP observations](https://doi.org/10.34894/LOOQ71) bracket it at 100 and 130 s. An apparent exact ATP target at 120 s would be an invented observation. This chapter defines the coupled prediction and which comparisons are currently defensible.

## 18.1 Experimental record

Use [Minden et al., 2022](https://www.mdpi.com/2218-1989/12/3/263) and [DataverseNL V1, DOI 10.34894/LOOQ71](https://doi.org/10.34894/LOOQ71). The [public version metadata](https://dataverse.nl/api/datasets/223638/versions/1.0) lists CC0-1.0. All seven deposited files were retrieved and their checksums matched the repository records. They contain per-figure data, including processed and simulated values. Original detector signals and a complete transformation history are outside this archive.

| File and role | Rule for the scientific comparison [A] |
|---|---|
| 2b, external glucose | Keep only experimental rows from 0 to 9 min. Use the recorded minute stamps. Piecewise linear interpolation of these means is the initial forcing. Bracket alternatives through plausible values within measurement uncertainty. The supplied simulation in the same file is excluded. Figure 2a is a simulated exposure history. |
| 3c, gases | Hold both traces out of scoring. The [3c file](https://dataverse.nl/api/access/datafile/223639) labelled non-adapted repeats nine-minute cycles, which the article assigns to the adapted history. Confirm the time axes before assigning either history. Volumetric rates also require cell abundance, gas transfer, aqueous accumulation and measurement delay. |
| 4, carbon | Keep replicate identity and seconds. The external glucose entries here have a dry-mass denominator. Compare to Fig. 2b only with biomass concentration. Use grouped analytes exactly as recorded. |
| 5, nicotinamides | Only B and C contribute to the initial non-adapted series. Fit component measurements with an uncertainty model. Sums and ratios from those measurements are dependent diagnostics. |
| 6a, adenylates and purines | Use non-adapted observations in 0–540 s with their actual replicate labels. Preserve published components, sums and ratios in separate fields of interpretation. Reserve individual time series from fitting. Record all inspections as prior knowledge. |

Examples [I, from Fig. 2b] are 145.5 ± 12.7 µmol L⁻¹ at 0 min, 26.4 ± 10.7 at 1.7 min, 37.3 ± 12.2 at 2.2 min and 151.5 ± 16.4 at 9 min. The paper reports a 22 µmol L⁻¹ minimum. The smallest experimental mean in this file is 26.4. Do not force an extra observation at 2 min. A linear bridge yields 32.94 µmol L⁻¹ there [I, interpolated], which may smooth over a sharper trough. Compare an alternative with a knot at pump restart and propagate forcing uncertainty. The pooled adapted and non-adapted glucose series cannot serve as independent validation of either history.

## 18.2 A reproducible check on the ATP question

The paper's §2.6 summarizes ATP as 8.12 ± 0.72 falling to 3.56 ± 0.16 µmol per g dry biomass during the interruption. The table recalculates statistics directly from Fig. 6a [I]. Use ATP, ADP and AMP rows with matching condition, time and replicate. At each time, take the arithmetic mean and sample SD of ATP. For complete triples form $A=ATP+ADP+AMP$ and $E=(ATP+ADP/2)/A$ within each replicate. Report their arithmetic means. These sample summaries differ from pooling into a single physical extract. Model each sampled culture as in [§7.4](07-data-and-standards.md) before summarizing across cultures.

![Recomputed adenylate pool and energy charge from 0 to 540 seconds. The final mean charge is close to baseline while the mean pool remains lower.](r1-response.svg)

**Figure 18.1.** The points summarize 52 complete triples at 19 times in [Figure 6a of the V1 deposit](https://doi.org/10.34894/LOOQ71). The shaded interval marks the feed interruption. Whiskers show between-culture variation. There is no observation at the orange line. The table gives selected time points.

| Time, s | Matched labels | ATP, mean ± SD | Recomputed A | Recomputed E |
|---:|---|---:|---:|---:|
| 0 | A, C | 8.233 ± 0.987 | 10.430 | 0.881 |
| 80 | A, B, C | 3.194 ± 0.554 | 5.292 | 0.757 |
| 100 | B, C | 3.553 ± 0.112 | 6.337 | 0.730 |
| 130 | A, B, C | 3.589 ± 0.226 | 6.969 | 0.682 |
| 160 | A, B, C | 3.453 ± 0.052 | 6.290 | 0.718 |
| 540 | A, B, C | 5.967 ± 1.009 | 7.732 | 0.868 |

ATP and A use µmol per g dry biomass. E is dimensionless. Individual missing entries are not zeros. The baseline B record contains energy charge but lacks ATP and the reported sum. Composition changes across time points limit unpaired contrasts. The article summary cannot be reproduced as an exact pair of timestamped replicate means from these rows. Preserve both records. The 3.9-fold AMP response is consistent with 1.0632/0.2700 ≈ 3.94 between 0 and 130 s [I, available AMP rows].

**Normalization discrepancy.** In non-adapted A at time zero, 8.9306 + 1.6337 + 0.2459 = 10.8102, while the deposited sum is 10.7670. For the 154 complete records across both histories, regress the deposited sum less ATP and ADP on AMP through the origin. The slope is about 0.824474 [I]. With the unrounded slope the maximum absolute residual is below 0.00016 µmol g⁻¹. The reciprocal is about 1.213. [Section 4.9](https://www.mdpi.com/2218-1989/12/3/263) reports an AMP normalization factor of 1.21. The numerical agreement suggests a processing difference but cannot establish which series received which correction. Repeating the ratio with the archived denominator reproduces the archived charge to within 0.000061. Keep the original observations, calculate canonical model summaries separately and repeat comparisons on both measurement bases. Do not change biochemical stoichiometry to absorb the discrepancy.

**A mechanistic constraint from one complete pair.** Replicate C has all six relevant components at both endpoints. Its recomputed A decreases from 10.0491 to 6.8104, a loss of 3.2387 µmol g⁻¹. IMP + Ino + Hx rises only from 0.0664 to 0.0881, a gain of 0.0217. On this normalized basis the three measured pools account for about **0.67%** of the apparent loss [I]. The two observations are bulk samples of the same replicate culture. They do not track one cell. This rules out an exact account by accumulation in those three measured compounds alone under constant mass and equal recovery. It leaves flux through them, adenylosuccinate, unmeasured purine destinations, assay error, release and changing dry mass open. It does not identify a missing reaction. A pure dilution explanation at fixed adenylate amount would require a mass ratio of about 1.476 [I], well above the 1.015 constant-growth comparison in [Chapter 1](01-reference-cell.md).

## 18.3 Coupled problem

Use one species inventory per cell and a common bath. Start with fixed geometry, finite carrier totals and reversible chemistry. Preserve the [domain map](12-compartments.md), [initial observations](13-inventory.md), [matrix](14-reactions.md), [invariants](15-conservation.md), [work constraints](16-thermodynamics.md) and [rate definitions](17-kinetics.md). Let $x$ contain independent component amounts, integrated reservoir exchanges, dry mass, membrane charges and any regulatory lags. Let $y$ contain binding equilibria, free activities, potentials and other instantaneous constraints. A compact differential-algebraic specification [A] is

$$
\dot n=S_{\rm dyn}v(n,y,t)+b,\qquad
0=f_{\rm bind,buffer}(n,y,V,T),\qquad
Q_j=C_j A_j\Delta\psi_j,\qquad \dot Q_j=I_j .
$$

Use $n$ for the amount block of $x$. Project reaction rows onto conserved components when binding steps are algebraic. Remove the corresponding kinetic columns. Derive current from the same signed extents. Enforce consistency between inventory charge and capacitor charge at initialization and use the redundant relation as a residual thereafter. For F1 a clamped potential or pH requires an explicit work or material reservoir. A predicted potential requires an independently constrained capacitance and ion inventory. For F2 restore water movement, pressure, area and changing volume. A dry mass trajectory must be measured, derived from a specified composition or varied as a bounded nuisance parameter.

### ATP and redox equations as cross-checks

Let $v_k$ denote the molar extent rate of column $k$, $A_c^T$ and $A_m^T$ the respective **total ATP** amounts including bound ATP. Here $A^T$ counts ATP only, while $A$ in §18.2 counts all adenylates. With residual-port contributions $b$ explicit, the following sums are rows of the same model.

$$
\begin{aligned}
\dot A_c^T={}&v_{\rm G07}+v_{\rm G10}+v_{\rm R01}+v_{\rm W06}
-v_{\rm G01}-v_{\rm G03}-v_{\rm F04}\\
&-v_{\rm S08}-v_{\rm R06}-v_{\rm R09}-v_{\rm N02}
-v_{\rm D01}-v_{\rm D02}-v_{\rm D03}-v_{\rm V09}+b_{ATP,c},\\
\dot A_m^T={}&v_{\rm T07}+3v_{\rm W05}-v_{\rm W06}-v_{\rm D04}+b_{ATP,m}.
\end{aligned}
$$

$$
\begin{aligned}
\dot n_{\rm NADH,c} &=v_{\rm G06}-v_{\rm F02}-v_{\rm F05}-v_{\rm N03}-v_{\rm W02}-v_{\rm D07}+b_{\rm NADH,c},\\
\dot n_{\rm NADH,m} &=v_{\rm T02}+v_{\rm T05}+v_{\rm T06}+v_{\rm T10}-v_{\rm W01}+b_{\rm NADH,m}.
\end{aligned}
$$

B04 and B05 redistribute ATP between forms and cancel in the totals. W06 cancels across the cell. R01 can increase ATP while producing AMP and preserving the adenylate count. If v for W05 is expressed per rotation, the coefficient three is essential. At zero residual-port activity the total adenylate derivative must reduce to the two-column identity in [§15.3](15-conservation.md).

## 18.4 Experiment and falsification plan [A]

1. **Establish the baseline.** Choose a feasible ensemble under the non-adapted initial observations. Use R1 steady reference glucose, oxygen, CO₂ and nitrogen exchange with their reported errors. Bound missing growth ports, existing machinery costs and speciation. A sustained positive growth state with all precursor withdrawals disabled is outside this closure. Preserve distinct feasible states instead of assigning unmeasured free pools arbitrary point values.
2. **Pair a control and a perturbation.** Hold all fitted parameters, initial draws and other boundary conditions paired. For the control keep reference glucose fixed. For the perturbation use the measured 2b profile. Mark 120 s as a control change, even if interpolation is continuous. Report drift in the unperturbed control. Do not clamp ATP, oxygen uptake, ethanol release, intracellular glucose or the charge trajectory.
3. **Resolve the coupled dynamics.** Close the shared ATP, redox, H and membrane constraints together. Evaluate rate capacities before advancing extents. Stop at a discontinuity, depleted finite resource or discrete state change. Exchange integrated molar amounts, apply [the verification protocol](05-mathematical-framework.md) and refine until numerical uncertainty is smaller than the discrepancy being tested. The 119-row matrix includes bath and optional states. Its 391 nonzeros bound the sparse balance work per evaluation before binding and stiff solves.
4. **Apply the assay model.** Use actual observation times and matched labels for carbon pools, gases and adenylates. Compare within-culture ratios and component amounts, including the mass denominator. Report separate residuals for the archived and reconstructed charge. Avoid treating the same measurement twice through dependent ratios. Include a model for missing analytes and use complete-case comparisons only as a sensitivity analysis if missingness is systematic.
5. **Separate calibration and validation.** Use pre-interruption observations and matched enzyme assays for initial constraints. Fit only identifiable combinations with a declared subset of carbon trajectories. Exclude post-interruption ATP, ADP, AMP, purines, NADH and gas dynamics from that objective. These traces have been inspected in this report, so their predictions are retrospective tests. Reserve an independent [glucose excess study](https://pmc.ncbi.nlm.nih.gov/articles/PMC1472385/) with its own ethanol feed and dilution rate. Check for overlap with any source used to estimate parameters before claiming independence.

### Candidate explanations and failure criteria

| Candidate | Specific comparison | What counts against it |
|---|---|---|
| Interconversion alone | Disable R02–R10, close adenylate ports and account for changes in dry mass and recovery. | A residual change in total adenylates beyond observation error contradicts the invariant. |
| Exchange through salvage | Activate the full R-series and follow ASuc, measured purines, phosphate and ammonia. Test whether the required unmeasured inventory fits the carbon, nitrogen and purine budgets. | Correct charge with an impossible hidden accumulation or wrong purine timing rejects the proposed closure. |
| Restricted glycolytic payoff | Compare Pi-limited G06 and alternative activation of G10, keeping glucose entry constrained. | Wrong ordering of G6P, FBP, PG2 + PG3 and PEP changes or infeasible phosphate redistribution. |
| Respiratory limitation | Compare finite quinone and carrier capacities, leak and synthase reversal with joint O₂, CO₂, NADH and ATP observations. | A sustaining flux against its coupled drive is impossible. Matching ATP while missing redox or gas trajectories leaves the mechanism unsupported. |
| Changing demand | Compare fixed capacities with bounded, delayed pump and maintenance regulation under the same supply assumptions. | Negative residual demand or free adjustment of an ATP source at each time makes the explanation inadmissible. |

The baseline excludes D07 and V09–V10, clamps geometry with accounted solvent exchange, and treats unresolved F26BP activation as constant over a trial. B01–B05 use fast constraints. Test passive paths V01–V06 only with bounded permeabilities and consistent initial charge. Without these bounds, use the explicit clamp version and withhold ion-homeostasis predictions. Report fitted and unresolved capacities by column. Retain the complete work and exchange ledger in every variant.

### Decision boundary

Require exact algebraic identities, nonnegative inventories, physical signs, compatible geometry and independent control stability. Predeclare an error model for measurement uncertainty, common normalization and intervention timing. Compare component errors, sampled extrema, time of recovery, integrated deficits, and predictive intervals against both a constant baseline and the simpler nested model. Use observation time windows when the true minimum lies between samples. Do not label an unresolved trough as a measured minimum.

Only a mechanism that improves discriminating observations beyond propagated uncertainty merits selection. The small, uneven replicate counts and unresolved processing differences preclude a defensible universal percentage tolerance. Publication of an R1-specific kinetic parameter set requires independent constraints on compartmental free pools, biomass incorporation, transporter composition, respiratory coupling and effective costs. **The balance structure and data audit support a retrospective test.** M5 fits a single transfer parameter to early carbon data. M6 adds a finite RNA adenylate pool. Both models give the wrong sign for ATP changes at all eight early sample times. Neither viability nor division has been established.
