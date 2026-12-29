# 12 · Compartments, geometry and exchange boundaries

**Question.** Where can a measured molecule reside, which membranes must it cross to participate in a reaction, and which volume determines its activity? This specification covers the [R1 feed interruption](01-reference-cell.md) in a respiration-competent haploid *Saccharomyces cerevisiae* CEN.PK113-7D. All proposed reductions are [A]. Quantities transferred from other conditions are [I] under the [evidence convention](07-data-and-standards.md).

## 12.1 System boundary

Use one cell, including an attached bud before separation, as the unit of material accounting. Represent the asynchronous culture with a distribution of such units [A]. Include wall mass in dry biomass. Locate the exchange boundary at the plasma membrane. Approximate the permeable wall and periplasm as equilibrated with the local bath for the small extracellular solutes considered here. Retain wall synthesis and mechanical support as separate obligations. This neglects diffusion resistance and wall binding ([wall architecture](https://pmc.ncbi.nlm.nih.gov/articles/PMC3522159/)). There is no tissue, host circulation, neighbouring-cell signalling or explicit reactor hydrodynamics.

For the non-adapted cohort use [Minden et al., Tables 1–2, Fig. 2 and §4](https://www.mdpi.com/2218-1989/12/3/263). Temperature is 303.15 K, extracellular pH 5.00 and reactor overpressure 0.3 bar, equivalent to 30,000 Pa above ambient [I, conversions]. This pressure describes the apparatus. Turgor is a separate intracellular pressure difference [U]. At $t=0$ feed stops, at 120 s it resumes, and follow-up runs to 540 s. Prescribe measured residual extracellular glucose with uncertainty around the pooled exposure histories. Do not force glucose uptake or the intracellular ATP response.

For other medium components prescribe concentrations or bounded activities with a source and replenishment record. Test an oxygen-replete bath [A] against finite dissolved oxygen. Gas pressure alone cannot determine the liquid trajectory. Track each net transfer into the cell as a withdrawal from the prescribed reservoir. A later dynamic bath needs volume, feed, effluent, gas transfer and cell number. Remove a concentration clamp when solving that species' bath balance.

## 12.2 Physical regions and reduced states

| Code | Location and retained state [A] | Boundary rule |
|---|---|---|
| $e$ | Prescribed adjacent extracellular solution. Activities, temperature, pH, cumulative exchange. | Potential reference $\psi_e=0$. Exclude external medium from cellular volume and metabolite totals. |
| $c$ | Cytosol, with the rapidly exchanging intermembrane solutes specified below. Glycolytic intermediates, adenylates, reducing equivalents, phosphate, buffers and ions. | Shares the plasma membrane with $e$, outer mitochondrial membrane with $p$ and vacuolar membrane with $v$. |
| $p$ | Mitochondrial intermembrane space including crista lumen, the positive face of the inner membrane. | F1 retains a face with **zero separate volume**. Retain finite oxidized and reduced cytochrome c amounts here. |
| $m$ | Matrix, the negative face of the inner membrane. Pyruvate oxidation, citric acid cycle, matrix cofactors, adenylates, buffers and ions. | Inner membrane separates $m$ from $p$. Track membrane quinone separately from aqueous pools. |
| $v$ | Combined vacuolar lumen with finite proton buffering, ions and orthophosphate/polyphosphate stores. | Bound storage by the available phosphorus, counterions and capacity. Any unresolved release rate remains [U]. |

The [yeast porin experiments](https://pubmed.ncbi.nlm.nih.gov/9435273/) establish a route for outer-membrane NADH access. They do not establish instantaneous equilibration. F1 tests equal $c,p$ activities for ATP, ADP, AMP, phosphate, pyruvate, malate, 2-oxoglutarate, NADH, NAD⁺, dissolved respiratory gases, water, H⁺ and the mobile counterions represented across this face. Set $\mathrm{pH}_p=\mathrm{pH}_c$ and $\psi_p=\psi_c$ [A]. Every $p$-side source or sink of a shared species changes its single pooled amount. Retain $\Delta\psi=\psi_m-\psi_p$ across the inner membrane. Never equilibrate the matrix through this rule.

Conserve $n_{\mathrm{cyt\,c,ox},p}+n_{\mathrm{cyt\,c,red},p}$ over R1 [A]. Use redox fractions or amounts per inner membrane area for reduced kinetics, with matching parameter units. Never divide by zero face volume. A soluble concentration law for this carrier requires finite $V_p$. [Respiratory chain organization](https://pubmed.ncbi.nlm.nih.gov/38529880/) motivates its location.

## 12.3 Volume and area ledger

Let $V_{\rm outline}$ include the wall and periplasm. Partition space before pooling. All volumes are in m³.

$$
V_{\rm outline}=V_{\rm wall+periplasm}+V_{\rm other}+V_{\rm excluded}
+W_c+W_p+W_m+W_v .
$$

$W_j$ denotes physically accessible aqueous volume for the chosen small-solute approximation. $V_{\rm other}$ includes the full volumes of unresolved nucleus, ER, Golgi, lipid droplets and other excluded organelles. $V_{\rm excluded}$ includes remaining bilayers, solids and inaccessible water within represented regions. Assign each voxel or volume component once. Keep unresolved organelle metabolites in the assay balance when extractable. Dry mass $m_d$ in kg overlaps these regions materially and is never an extra volume term.

For pooled species use $V_c=W_c+W_p$, $V_p=0$, $V_m=W_m$, $V_v=W_v$. A cytosol-restricted species uses $W_c$. Record its domain in the [inventory](13-inventory.md). Use $c_{ij}=n_{ij}^{\rm free}/V_{ij}^{\rm accessible}$ in mol m⁻³ for each freely dissolved form, with amounts in mol and the appropriate domain volume. Count bound and complexed forms separately, including Mg-bound nucleotides. Obtain pH from H⁺ activity and proton equivalents from speciation and buffering.

Keep $A_{\rm PM}, A_{\rm OM}, A_{\rm IM}, A_{\rm vac}$ in m² independent. Include cristae in $A_{\rm IM}$. Sum vacuolar areas before lumping lumens. A signed flux density $J$ in mol m⁻² s⁻¹ gives $AJ$ mol s⁻¹ across its own membrane. A whole-cell transporter capacity already includes its abundance. Applying area again duplicates the scaling.

### Quantitative constraints and their limits

| Evidence transferred to R1 [I] | Permitted use |
|---|---|
| [Klis et al., Tables 1 and 4](https://pmc.ncbi.nlm.nih.gov/articles/PMC3910951/) summarize a haploid parent of 44 µm³, estimated dry mass 16.5 pg, outer area 60 µm² and a wall-corrected plasma membrane estimate of 54 µm². | Scale check only. These equal 44 fL, $1.65\times10^{-14}$ kg, $6.0\times10^{-11}$ and $5.4\times10^{-11}$ m². A parent size cannot stand in for a complete asynchronous population. |
| [Uchida et al., Fig. 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC3404734/) report nuclear fractions of 6–11% and vacuolar fractions of 3–14% across their observations. | Test anatomical allocations jointly. These fractions include occupied space and cannot directly specify free solvent volume. |
| [CEN.PK diauxic shift study, Fig. 2 and supplement](https://pmc.ncbi.nlm.nih.gov/articles/PMC7132131/) reports cell volumes of 41.4 ± 0.98 fL during glucose growth and 21.7 ± 4.7 fL during ethanol growth. Fluorescence-based mitochondrial fractions in the reporter strain changed from 4.77% to 35.43%. | Stress-test dependence on carbon history, imaging and segmentation. Neither endpoint is an R1 matrix fraction. Neither identifies crista area. |
| [Glucose-grown yeast pH reporters](https://pubmed.ncbi.nlm.nih.gov/19118367/) gave cytosolic pH 7.2 and matrix pH 7.5. [Local yeast probes](https://pmc.ncbi.nlm.nih.gov/articles/PMC7007565/) reported 6.85 ± 0.17 at the inner boundary and 7.20 ± 0.10 near crista ATP synthase. | Use the former as one candidate pH pair. The latter challenge the uniform $p$ assumption. Avoid combining conditions into a single measured gradient. |

## 12.4 Exchange contract

Arrows give reference directions. Reverse flux requires the same stoichiometry with opposite sign and a compatible driving force. See [reactions](14-reactions.md) and [thermodynamics](16-thermodynamics.md).

| Interface | Transport and coupling [A] |
|---|---|
| Plasma membrane $e\leftrightarrow c$ | [Hxt-mediated glucose facilitation](https://pmc.ncbi.nlm.nih.gov/articles/PMC103746/), [passive ethanol exchange](https://pmc.ncbi.nlm.nih.gov/articles/PMC215790/) and [regulated Fps1 plus background glycerol permeability](https://doi.org/10.1128/jb.179.24.7790-7795.1997). Account separately for ammonium, phosphate, sulfate, minerals, vitamins and excreted acids. |
| Gas pathway $e\leftrightarrow c\leftrightarrow p\leftrightarrow m$ | Model dissolved O₂ and molecular CO₂ as passive [A]. Debit respiratory O₂ where reduced. Allow CO₂ formation in both cytosol and matrix. Keep bicarbonate chemistry separate. [R1 gas balances](https://www.mdpi.com/2218-1989/12/3/263) constrain net exchange, leaving individual permeabilities [U]. |
| Inner membrane $p\leftrightarrow m$ | [MPC](https://pmc.ncbi.nlm.nih.gov/articles/PMC4388599/) imports pyruvate with a proton in the proposed reduction. [Mir1 and AAC](https://pmc.ncbi.nlm.nih.gov/articles/PMC8395155/) mediate proton-coupled phosphate import and ADP import for ATP export. Keep electrogenic exchange, respiratory proton export, ATP synthase return, leak and counterion currents separate. External NADH oxidation transfers electrons into the chain without delivering NADH to $m$ ([yeast evidence](https://pmc.ncbi.nlm.nih.gov/articles/PMC101991/)). |
| Plasma and vacuolar membranes | [Pma1 and V-ATPase](https://pmc.ncbi.nlm.nih.gov/articles/PMC2459297/) consume cytosolic ATP to export protons to $e$ and $v$ respectively. Track [vacuolar polyphosphate](https://pmc.ncbi.nlm.nih.gov/articles/PMC5064005/) separately from free phosphate. Include K⁺, Na⁺, anions and fixed charge in [ion balances](https://pmc.ncbi.nlm.nih.gov/articles/PMC3583992/). |

For a membrane directed from $a$ to $b$, a molar flux density $J_i$ contributes $-AJ_i$ to side $a$ and $+AJ_i$ to side $b$. Its charge current into $b$ is $z_iFAJ_i$. Map face contributions into pooled states **after** establishing direction. For example, respiratory protons released into $p$ enter the shared proton-equivalent balance once. A second transfer from $p$ to $c$ would duplicate their effect. Require $0\le n_{\rm store}\le n_{\rm capacity}$ for each reserve. At a limiting boundary restrict the coupled process before it runs, preserving the [conservation laws](15-conservation.md).

## 12.5 Initialization and rejection tests

1. Condition mass, bud state, volumes and areas jointly. Reject negative residual space or a matrix larger than its organelle. Matched R1 accessible volumes, pump densities, membrane areas, buffer capacities and voltages remain [U].
2. Fit initial whole-culture measurements as ratios of summed extractable amounts to summed dry mass. For illustration [I], the [deposited R1 baseline mean](18-integration.md) of 8.233 µmol ATP per g multiplied by the example 16.5 pg gives $1.36\times10^{-16}$ mol ATP. This constrains a total. Cytosolic free ATP requires compartment allocation and binding data. At the same mass, glucose uptake of 1.13 mmol g⁻¹ h⁻¹ implies $5.18\times10^{-18}$ mol s⁻¹, or $9.59\times10^{-8}$ mol m⁻² s⁻¹ over the illustrative plasma membrane.
3. Require feasible charge, osmolarity, phosphorus, redox and energy balances before interruption. Run an unperturbed comparison to expose initialization drift. Preserve the initial extract totals and bath forcing in all resolution comparisons.
4. **F1** fixes geometry over R1, retaining biomass incorporation, dry-mass changes and chemical water accounting. Diagnose the implied solvent constraint. **F2** admits solvent flow across plasma, vacuolar and mitochondrial boundaries with osmotic and pressure differences, wall mechanics and changing concentrations per [§5.4](05-mathematical-framework.md). Restore $V_p=W_p$ by subtracting $W_p$ from the pooled $V_c$ and repartitioning shared amounts conservatively. Resolve finite outer-membrane fluxes, distinct pH and potential, then local cristae only if needed.

Reject the reduced boundary for an observable if its approximation changes that prediction beyond the prespecified error allowance or contradicts matched volume, gas, potential or compartment-pH observations. Retain uncertainty when measurements cannot distinguish the alternatives. Agreement with a bulk ATP trajectory alone cannot validate membrane geometry.
