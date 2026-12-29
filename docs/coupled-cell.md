# Coupling metabolism to a budding cell

**Status** · Two retrospective experiments run on the same Rust chemistry. The recovery study isolates a failure in M9. The coupled experiment asks whether a cell already in S phase can complete its current division under a given glucose supply. Its synthetic physiology misses the early ATP decline in [Minden et al.](https://www.mdpi.com/2218-1989/12/3/263). Withhold quantitative predictions of division time and viability.

In the **Lab**, scroll to **Can the bud finish dividing?**, select a condition and choose **Simulate cell**. Click the ATP trace or move the sample slider to inspect the inventories and remaining checkpoints. **Download report** saves the full JSON including the terminal ledger and any separated pair. The same experiment runs in the standalone HTML. The existing 3D tracer, traffic and life illustrations keep their own inputs and clocks. Their dots, frame counts and resource indices never enter this model.

```sh
cargo run --locked --release -p vita-cli -- recovery > recovery.json
cargo run --locked --release -p vita-cli -- cell control > control.json
cargo run --locked --release -p vita-cli -- cell interruption > interruption.json
cargo run --locked --release -p vita-cli -- cell starvation > starvation.json
cargo run --locked --release -p vita-cli -- cell refeed > refeed.json
```

The Wasm functions are `recovery()` and `coupled_cell(experiment)`. Both return JSON. The interactive lab launches the chosen cell experiment in a separate worker. No playback, viewport or rendering parameter affects the answer. The paired M1–M9 experiment and its checkpoints remain separate.

## 1. What prevents ATP recovery?

[The recovery study](../crates/vita-engine/src/validation/recovery.rs) preserves the [M9 replay](lower.md) and its initial exchange rates. It varies the extra substrate occupancy terms for cytosolic pyruvate decarboxylase F01 and matrix pyruvate dehydrogenase T02 independently. A third switch multiplies the mobility of the [M5 glucose transfer](calibration.md) by $2a/(1+a)$, with $a$ the free ATP activity relative to baseline. This is an assumed regulatory dependence. The transfer still moves one neutral glucose molecule, has no ATP coefficient and cannot reverse. Its biochemical identity is unknown.

Each of eight cases has a matched control, interruption and tighter interruption. The JSON reports all three comparisons, the original early and recovery carbon errors and the assay residuals. The `control` and `interruption` arrays contain consecutive interval differences in the solver's integrated reaction extents. The additional `control_after_restart` and `forced_after_restart` cover the entire 120–540 s interval. Do not add these overlapping windows together.

| F01 | T02 | ATP gate | G01 | Glucose transfer | W06 | ATP at 540 s | Matrix mV | ATP MAE |
|---|---|---|---:|---:|---:|---:|---:|---:|
| off | off | off | 67.712 | 65.737 | 601.138 | 7.892 | −131.93 | 2.307 |
| on | off | off | 10.676 | 71.698 | 110.571 | 0.281 | +29.77 | 3.412 |
| off | on | off | 73.999 | 64.560 | 668.275 | 8.087 | −135.59 | 2.239 |
| on | on | off | 13.284 | 71.477 | 130.983 | 0.289 | +29.63 | 3.391 |
| off | off | on | 85.838 | 55.034 | 749.744 | 8.145 | −138.76 | 2.166 |
| on | off | on | 84.548 | 51.314 | 711.201 | 8.114 | −136.17 | 2.162 |
| off | on | on | 86.099 | 56.155 | 763.543 | 8.166 | −141.12 | 2.271 |
| on | on | on | 85.081 | 52.753 | 726.559 | 8.157 | −137.43 | 2.143 |

G01, transfer and W06 are signed amounts over 120–540 s in µmol/g dry mass. ATP and its mean absolute error over the 18 post-baseline assays use µmol/g. The [observed endpoint](science/18-integration.md) is 5.967 µmol/g.

Within this design, F01 saturation suffices for collapse when the glucose transfer remains independent of ATP. The T02 change alone preserves negative voltage. Adding ATP dependence to the full M9 replay reduces the receiver share of net glucose consumption from 84.3% to 38.3%. The matched steady control has a 41.0% share. W05 output rises from 114.26 to 650.90 µmol ATP/g during recovery. Every gated case overshoots the observed endpoint. All eight cases give the wrong ATP sign at 10 s. This isolates an interaction between model assumptions. The data do not identify a specific missing enzyme or prove a causal mechanism in yeast.

Independent interval checks include

$$
\begin{aligned}
\Delta Glc_c &= \xi_{G00}+2\xi_{S05}-\xi_{G01}-\xi_{transfer.Glc.c},\\
\Delta PEP &= \xi_{G09}-\xi_{G10},\\
\Delta Pyr_c &= \xi_{G10}-\xi_{F01}-\xi_{T01},\\
\Delta Pyr_m &= \xi_{T01}-\xi_{T02},\\
\Delta ATP_m &= 3\xi_{W05}+\xi_{T07}-\xi_{W06}.
\end{aligned}
$$

Here $\xi$ is signed interval extent. The cytosolic balance counts W06 once with the opposite sign. One W05 extent is one rotation. The report leaves the share undefined when net consumption is nonpositive or G01 runs backward.

## 2. One trial for chemistry, transport and growth

[The coupled experiment](../crates/vita-engine/src/network/cell.rs) uses the all-on variant to test feedback around both pyruvate sinks. It adds the following hypotheses. Every rate reads one trial at one physical time. An adaptive substep can be rejected. Only successful whole-second boundaries can trigger separation. The emitted frames cover every 10 s, available R1 assay times and the terminal event. Minimum ATP and voltage reversal are assessed every second.

All internal amounts are scaled to **one gram of initial dry mass** ($g_0$). With assumed initial mass 15 pg, 1 µmol/$g_0$ corresponds to 0.015 fmol per cell. The model begins with a 45 fL cell, a 12 fL bud and a partially copied genome. These values describe a late cycle test case. They do not represent a measured cell from the R1 culture. Each chemical activity uses its own initial amount and a common relative accessible volume $v=V/45$ with $V$ in fL. Fast binding uses a dissociation amount proportional to $v$.

### Pumps, pH and ATP demand

[The physiology module](../crates/vita-engine/src/network/cell/physiology.rs) replaces the M9 aggregate growth modulation. Up to 14% of the D03 hydrolysis capacity supports Pma1, 6% supports vacuolar ATPase, 25% supports basal demand and 55% is available to a shared work queue. Unrequested ATP stays available. The engine checks the imported [reaction columns](science/14-reactions.md) before using D01 minus D03 to transport one proton to the bath and D02 minus D03 to transport two into the vacuole. The pump costs are already included in D03.

For a pump to run, ATP hydrolysis must pay the electrochemical cost $RT\ln(a_{H,dst}/a_{H,src})+F(\psi_{dst}-\psi_{src})$ per proton. Passive returns follow the signed drive. Let $E$ and $L$ be cumulative net proton transfers into the bath and vacuole. A linear buffer gives

$$
pH_c=7-(\Delta H_c^{chem}-E-L)/70,\qquad pH_v=5.6-L/16.
$$

The H.c row is the chemical production counter. The buffer uses that counter and both transport remainders. The resulting proton activity feeds back into the reaction network. The plasma capacitor receives K influx minus $E$. The vacuolar capacitor receives $L$. Each has its own initial potential, area scaling and passive current. Mitochondrial voltage follows its original independent current balance. [Yeast cation homeostasis](https://pmc.ncbi.nlm.nih.gov/articles/PMC3583992/) motivates glucose-dependent pumps. The coefficients, conductances, buffers and partition fractions are assumed.

### Spatial metabolism

Three equal accessible volumes replace uniform cytosolic glucose in this experiment. G00 acts on the outside zone. G01, trehalase release and the receiver act on the inner zone. The inner amount is the remainder of the audited Glc.c inventory. This prevents a second spendable bulk copy. Adjacent zones exchange $J_{ij}=60(n_i-n_j)/v^{2/3}$ in µmol/($g_0$ s). The assumed mixing rate is in s⁻¹. A uniform field gives zero diffusion. Diffusion contributes $J_{ij}\ln(n_i/n_j)$ to dissipation in thermal units. The chemical energy includes the entropy of the three-zone distribution and the change in accessible volume. The moving-volume work is integrated at each substep. This model resolves one spatial species. It does not infer molecular gradients from the generic 32³ graphics tracer.

### Molecular machinery and protein economy

The glucose receiver supplies six carbon equivalents per incoming glucose. Its carbon inventory has explicit precursor, protein, damaged protein, secretory cargo, deposited membrane, wall and replication pools. The original receiver ledger remains the record of entry into this domain. Counting the receiver again as stored glucose would duplicate that carbon.

- Secretion moves packaged material from Golgi through transit and docking to fusion. The motor budget assumes two motors, 56 steps each and 100,000 carbon atoms per packet. Each step costs one ATP. At fusion 40% of the packet carbon enters membrane and 60% enters wall. Recycling returns lipid carbon to precursor. The [traffic evidence](traffic.md) does not determine these packet, load or motor parameters.
- Existing U01 and U02 extents change the finite RNA adenylate stock. The stock scales translation capacity. Translation spends four ATP equivalents per assumed 4.5 protein carbons. Stress damages active protein. Repair restores capacity and proteolysis returns precursors. Active protein changes selected glycolytic, pyruvate and respiratory reaction capacities.
- All productive demands compete proportionally for a single ATP allowance. The driver for motor activity is normalized Mg-bound ATP from the binding model. Each hydrolysis changes ATP, ADP and phosphate in the same chemical trial. RNA synthesis retains its own original nucleotide costs.
- These are carbon allocations and ATP-equivalent costs. The simulation lacks a resolved amino acid sequence, gene-specific expression, nitrogen incorporation, dNTP synthesis and polymer chemistry. Chemical energy closes at the receiver boundary with pump work reported separately. It does not certify a free energy balance for all material inside the receiver.

### Growth and reproduction

Retained carbon is glucose uptake minus carbon exported in carbon dioxide, ethanol and the aldehyde transfer, with molecular carbon coefficients applied. Initial dry biomass is assumed to contain 40,000 µmol C/$g_0$. Current dry mass is inferred from this inventory. The assay projection divides extractable ATP by the current-to-initial mass ratio. Intracellular redistribution does not create dry mass.

Osmotic pressure includes changes in free solutes, K, precursor and dilution. Water influx follows the difference between osmotic pressure and turgor. The wall has elastic resistance and a yield pressure. Irreversible expansion needs deposited wall and membrane area, using the spherical bud relation $dV/dA=r/2$. [Yeast growth mechanics](https://www.nature.com/articles/s41540-019-0111-6) motivate this reduction. The geometry, elastic and permeability coefficients remain synthetic.

Replication begins at 84% with an assumed requirement of 26.6 µmol C/$g_0$ per genome. A small nucleotide surplus remains available after segregation. The first whole second with all five conditions admits division.

1. The copied genome has enough material for one complete haploid copy.
2. New incorporated carbon reaches 300 µmol C/$g_0$.
3. The bud reaches 12.30 fL.
4. Added membrane area reaches 0.50 µm².
5. Cytosolic MgATP reaches 1 µmol/$g_0$ and pH reaches 6.6.

These are test thresholds. Each offspring receives one genome. The daughter receives new bud membrane and wall. Other molecular inventories split by the bud volume fraction, the mother retaining the exact remainder. The output includes per-cell fmol, fmol C, pg and fL. Reservoir exchanges and historical work stay with the experiment. The simulation stops at the pair. It has no multi-generation continuation or explicit spindle mechanics.

## 3. Starvation, adaptation and what the outcomes mean

The control holds bath glucose constant. Interruption uses the M9 R1 forcing. The synthetic scarcity protocols approach 1% of baseline with a 12 s relaxation time. Refeeding restores the target at 120 s with the same time constant. A 45 s lag represents adaptation to relative glucose deficit, affecting uptake, transcription, damage and synthesis. Scarcity is strictly positive so reservoir chemical work remains defined.

| Experiment | Last second | Minimum ATP, µmol/g | Terminal pH.c | Terminal dry mass, pg | Outcome within the model |
|---|---:|---:|---:|---:|---|
| control | 350 | 8.188 | 7.008 | 15.103 | Separated |
| interruption | 462 | 7.350 | 6.868 | 15.099 | Separated |
| starvation | 540 | 0.288 | 6.638 | 14.939 | Incomplete replication, no separation |
| refeed | 515 | 5.976 | 6.802 | 15.110 | Separated |

**A direct failure against the data** occurs at 80 s in the interruption arm. The coupled hypothesis gives 9.290 µmol/g ATP versus 3.194 measured. The mean absolute error over the 16 matched post-baseline observations before separation is 3.579 µmol/g. These 16 comparisons have a different horizon from the 18 in the recovery study. The report compares directions over 0–80, 100–130 and 80–250 s. No observation is invented at 120 s.

The per-sample `atp_balance_umol_g0` shows why the early trajectory moves in the wrong direction. For the first 80 s, compare integrated ATP amounts in µmol/$g_0$.

| ATP budget | Steady control | R1 interruption |
|---|---:|---:|
| Glycolytic payoff less investment | 21.500 | 19.708 |
| Respiratory synthesis and TCA | 158.500 | 146.463 |
| Total of these supplies | 180.000 | 166.172 |
| D03 hydrolysis | 175.423 | 160.346 |
| Of which membrane pumps | 36.734 | 29.662 |
| Of which secretion and translation | 92.192 | 78.437 |

D03 falls by 15.077 versus a supply decrease of 13.829. Adenylate kinase, other nucleotide costs and RNA incorporation account for the remaining differences. W06 transfers existing ATP and contributes zero to the whole-cell sum. The assumed reduction in pump and biosynthetic demand is a specific target for independent flux or activity observations. Fitting an extra sink to the ATP deficit alone could conceal a supply error.

The scarcity run reaches nonnegative matrix potential at 353 s. Treat that as a model warning. No separation by the horizon cannot establish irreversible arrest. [Single-cell work on yeast quiescence](https://rupress.org/jcb/article/192/6/949/36204/Metabolic-status-rather-than-cell-cycle-signals) uses outgrowth and colony formation to assess proliferation after refeeding. R1 contains population extracts without those lineage outcomes. Viability therefore remains unresolved in every arm. A strain- and condition-matched outgrowth assay would be needed to assess survival.

## Verification

Run `python3 scripts/check-rust.py` and `cargo test --release --locked --workspace`. Tests preserve the frozen M9 replay, verify independent balance equations and compare all four arms at tighter tolerances. They reject duplicate receiver carbon, negative local inventories, unpaid motor motion, premature partition and invalid experiment IDs. They check pump stall, glucose localization, binding, ATP sharing, individual molecular and carbon partition, and matched pre-refeed history. The browser tests in `web/tests/cell.spec.mjs` exercise the hosted and offline versions, the assay gap, export and small viewport.
