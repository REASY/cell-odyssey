# 16 · Thermodynamics and mitochondrial work

**R1 question.** Which flux directions are physically possible during glucose withdrawal and refeeding, and when can mitochondria deliver ATP to the cytosol? Apply the tests below to each candidate state of the [reaction network](14-reactions.md). A favourable free energy permits a direction. Enzyme availability, regulation and [kinetics](17-kinetics.md) determine whether the reaction runs at an appreciable rate.

## 16.1 Chemical state and reaction direction

Use [R1](01-reference-cell.md) at 303.15 K [A], the experimental set point from [Minden et al.](https://www.mdpi.com/2218-1989/12/3/263). Resolve local bath $e$, cytosol $c$, intermembrane face of the inner mitochondrial membrane $p$, matrix $m$ and vacuole $v$. In the [first compartment approximation](12-compartments.md), equate $\psi_p=\psi_c$ and share activities across $p,c$ for declared freely exchanging solutes [A]. Keep sided labels for reactions. Choose $\psi_e=0$. Neither $p$ nor $v$ inherits bath pH. Assume common pressure for solute standard potentials [A]. Retain pressure work for water when osmotic and mechanical states vary.

Use the [inventory](13-inventory.md) chemical forms, abbreviated here as $A=\mathrm{ATP}^{4-}$, $D=\mathrm{ADP}^{3-}$, $P=\mathrm{HPO_4}^{2-}$, $H=\mathrm H^+$, $w=\mathrm{H_2O}$, $N=\mathrm{NAD_{ox}}^{-}$ and $B=\mathrm{NADH}^{2-}$. In compartment $x$, set $a_{i,x}=\gamma_{i,x}c_{i,x}/c^\circ$ for dissolved species, with $c^\circ=10^3$ mol m⁻³ [A]. Use pure liquid as the water reference. Specify a consistent membrane standard state for quinones. For cytochrome c on the zero-volume face $p$, use its reduced and oxidized fractions as ideal activities [A] with a compatible redox standard. Use dissolved oxygen activity in the reaction quotient. Converting gas pressure to that activity requires a solubility and transfer model.

For products-positive stoichiometry $S$ define the signed **cost** $G_r$ in J mol⁻¹ of reaction and affinity $-G_r$ as in [§5.3](05-mathematical-framework.md).

$$
\widetilde\mu_{i,x}=\mu^\circ_{i,x}+RT\ln a_{i,x}+z_iF\psi_x,
\qquad
G_r=\sum_{i,x}S_{(i,x),r}\widetilde\mu_{i,x}.
$$

For each autonomous reversible step at positive activities, require $v_r G_r\leq 0$ and zero net rate at equilibrium. Forward and reverse elementary fluxes satisfy $v_r^+/v_r^-=\exp(-G_r/RT)$ under [local detailed balance](https://doi.org/10.1103/PhysRevX.6.041064). Apply the sign test to the entire tightly coupled turnover, including its fuel. Resolve zero substrates by the one-sided limiting rates. Adding an arbitrary concentration floor changes the driving force.

For illustration, glucose phosphorylation in the cytosol gives the following quotient for neutral glucose and dianionic glucose 6-phosphate by chemical and charge balance.

$$
Q_{\rm HK}=\frac{a_{\rm G6P,c}a_{D,c}a_{H,c}}
{a_{\rm glucose,c}a_{A,c}},\qquad
G_{\rm HK}=RT\ln(Q_{\rm HK}/K_{\rm HK}).
$$

Apply the same construction to lower glycolysis, fermentation, pyruvate use, redox shuttles and the citric acid cycle. Distinct chemical reactions may share an enzyme capacity. Their equilibrium constants belong to the chemistry. For facilitated glucose entry with equal standard states the cost is $RT\ln(a_{\rm glucose,c}/a_{\rm glucose,e})$. For an ATPase exporting $b$ protons from $c$ to $y=e$ or $v$, the cost per ATP is $-s_c+b(\widetilde\mu_{H,y}-\widetilde\mu_{H,c})$ using $s_c$ below. Assign each pump its own supported stoichiometry and regulatory state [U].

## 16.2 Binding, water and transformed data

Resolve free activities from analytical totals using acid dissociation, magnesium association, buffer and metal balances. For example, sum free ATP, protonated species and Mg complexes once each, imposing $a_{\rm MgATP}=K_{\rm assoc}a_{\rm Mg^{2+}}a_A$ for the indicated association. A carrier using free ATP and an enzyme using MgATP read different species from this common balance. Ionic strength and activity corrections must match the equilibrium-constant convention. Compare ideal activities [A] with justified nonideal corrections. Avoid applying a second correction to constants already conditional on ionic strength.

[Biochemical thermodynamics recommendations](https://iubmb.qmul.ac.uk/thermod/th1t3.html) distinguish chemical species from transformed reactant groups. For a local transformed reaction evaluate $G'_r=G_r^{\circ\prime}(T,\mathrm{pH},\mathrm{pMg},I)+RT\ln Q'_r$ using the same group definitions. Omit buffered proton and magnesium factors already absorbed in the transformation. Recalculate as free ion conditions change. Still count actual buffer and metal exchanges in [conservation](15-conservation.md). For transport, reconstruct the chemical expression on both sides or verify the corresponding [multicompartment transformation](https://pmc.ncbi.nlm.nih.gov/articles/PMC8728285/) against it. A single fixed-pH transformation cannot represent a moving proton gradient.

## 16.3 Inner-membrane coupling

Define $\Delta\psi=\psi_m-\psi_p$ in V, $\Delta\mathrm{pH}=\mathrm{pH}_m-\mathrm{pH}_p$ and positive proton flow from $p$ to $m$. For common standard states the following costs follow by subtraction. The local synthesis reaction is $D_x+P_x+H_x\rightleftharpoons A_x+w_x$.

$$
g=\widetilde\mu_{H,m}-\widetilde\mu_{H,p}
=F\Delta\psi-RT\ln(10)\Delta\mathrm{pH},
\qquad
s_x=\mu^\circ_{\rm syn}+RT\ln\frac{a_{A,x}a_{w,x}}{a_{D,x}a_{P,x}a_{H,x}} .
$$

Here $\mu^\circ_{\rm syn}$ denotes the standard reaction Gibbs energy for these chemical forms. The local electrical terms cancel. A negative, more alkaline matrix favours proton entry. Use a signed cost for each distinct process.

| Forward turnover | Cost and charge entering matrix |
|---|---|
| ATP synthase, one ATP made in $m$ with $h$ protons entering | $G_F=s_m+h g$. Charge $+h$ in elementary charge units per turnover on average. Chemical consumption of $H_m$ is already in $s_m$. |
| Adenine nucleotide carrier (AAC), $A_m+D_p\to A_p+D_m$ | $G_A=RT\ln[(a_{A,p}a_{D,m})/(a_{A,m}a_{D,p})]+F\Delta\psi$. Charge $+1$. |
| Phosphate carrier, $P_p+2H_p\to P_m+2H_m$ | $G_P=RT\ln(a_{P,m}/a_{P,p})-2RT\ln(10)\Delta\mathrm{pH}$. Charge zero. |
| Passive proton leak, $H_p\to H_m$ | $G_L=g$. Charge $+1$. A local linear approximation $v_L=-L g$, $L\geq0$, dissipates $L g^2$ W for $L$ in mol² J⁻¹ s⁻¹ [A, magnitude U]. |

**Coupling evidence.** The [yeast rotor structure](https://doi.org/10.1038/nsmb.2284) and three catalytic sites imply $h=10/3$ [I] given one proton per rotor site and three ATP per revolution [A]. A complete revolution has integer stoichiometry. [Petersen et al., Fig. 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC3396544/) inferred $2.9\pm0.2$ from reconstituted yeast synthase near equilibrium. Preserve that discrepancy as a sensitivity case. Neither value directly measures in vivo R1 coupling.

Use [electrogenic exchange](https://pmc.ncbi.nlm.nih.gov/articles/PMC40109/) for AAC and distinguish the [yeast ATP-Mg/phosphate carrier](https://pubmed.ncbi.nlm.nih.gov/19460304/). Model [Mir1 with possible Pic2 contribution](https://pubmed.ncbi.nlm.nih.gov/14756774/) as electroneutral $\mathrm{H_2PO_4^-}+H^+$ entry [A, [carrier review](https://pmc.ncbi.nlm.nih.gov/articles/PMC8539049/)]. Acid equilibrium on both sides gives the table's two proton equivalents per $P$. One corresponds to phosphate protonation. Charging two independent proton currents would violate electroneutrality.

**Exact sum.** Cancel matrix intermediates over one turnover of each productive step. With $\Delta\mu_w=\mu_{w,m}-\mu_{w,p}$,

$$
G_F+G_A+G_P=s_p+(h+1)g+\Delta\mu_w .
$$

One net additional gradient equivalent pays for both carriers together. The water term disappears at equal water chemical potentials [A]. If F2 resolves different pressures, include the local pressure correction to each chemical potential in the synthesis costs as well as in the water difference. Use this identity as an audit. The three rates can differ during a transient, and an overall favourable sum cannot drive an independently uphill component.

## 16.4 Respiration and yield

[Yeast Ndi1 and Nde1/2](https://pubmed.ncbi.nlm.nih.gov/26173916/) reduce quinone without pumping, using NADH on side $x=m$ or $p$, respectively. For a complete ideally coupled pair of electrons traversing the [quinone cycle](https://pmc.ncbi.nlm.nih.gov/articles/PMC9777548/) and [yeast cytochrome oxidase](https://pmc.ncbi.nlm.nih.gov/articles/PMC7196763/), cancellation of quinone and cytochrome intermediates gives [I]

$$
B_x+H_x+\tfrac12\mathrm O_{2,m}+6H_m
\longrightarrow N_x+w_m+6H_p .
$$

Its cost is $G_{\rm redox,x}-6g$, where $G_{\rm redox,x}$ is the cost of the displayed chemistry without the six outward transfers. Retain the chemical proton on the donor side. A stronger inward gradient opposes respiration. Apply separate force tests to resolved complexes, including carrier redox activities. The sum is valid per completed sequence even though intermediate pools can accumulate.

With only this source and a steady, leak-free export cycle, charge balance gives $6/(10/3+1)=18/13\approx1.385$ delivered ATP per oxygen atom reduced [I]. The synthase-only arithmetic $6/(10/3)=1.8$ excludes delivery costs. For an observation window report net oxidative ATP delivered divided by twice the integrated respiratory oxygen consumption in mol, undefined at zero denominator. Separate substrate-level ATP, matrix use, pool changes, reverse exchange, other oxygen sinks and gradient storage. If oxidative attribution is ambiguous, report the signed AAC exchange and oxygen extents separately. [R1 whole-cell assays](01-reference-cell.md) alone cannot identify this ratio.

## 16.5 Reversal and sensitivity check

Use [SI constants](https://www.bipm.org/en/measurement-units/si-defining-constants), giving $F\approx96.485$ kJ V⁻¹ mol⁻¹ and $RT\ln10\approx5.804$ kJ mol⁻¹ at R1 temperature. For an algebraic test [A], let $\Delta\mathrm{pH}=0.5$, $s_m=52$ kJ mol⁻¹, equal water and phosphate activities across the membrane, and the free ATP/ADP activity ratio on side $p$ ten times that in $m$. Then $s_p=52+0.5RT\ln10\approx54.90$ kJ mol⁻¹. These are constructed inputs, with R1 values [U].

| $\Delta\psi$ | $g$ | $G_F$ | $G_A$ | $G_P$ | Sum of productive costs |
|---|---:|---:|---:|---:|---:|
| −150 mV | −17.37 | −5.92 | −8.67 | −5.80 | −20.39 |
| −120 mV | −14.48 | +3.73 | −5.77 | −5.80 | −7.85 |

Costs in kJ mol⁻¹, rounded independently. At fixed chemical state, synthase stalls at $\Delta\psi_*=(RT\ln(10)\Delta\mathrm{pH}-s_m/h)/F\approx-131.6$ mV. At −120 mV hydrolysis coupled to pumping is favourable if enabled. At −150 mV a tenfold increase in free matrix ATP at fixed other activities adds 5.80 kJ mol⁻¹ to $G_F$ and subtracts it from $G_A$. Alternatively changing only $h$ to 2.9 gives $G_F\approx+1.61$ kJ mol⁻¹. The sign is sensitive to both speciation and coupling.

## 16.6 Acceptance and unresolved evidence

For a proposed forward flux with positive activities require $S_r^\mathsf{T}\widetilde\mu\leq0$. Reverse the inequality for a proposed negative flux. At fixed standard energies and activity coefficients these are linear inequalities in log concentrations and potentials. Check them jointly with the nonlinear amount and binding constraints. Independently feasible directions can conflict when several enzymes share one ATP/ADP ratio. If direction is measured and conflicts with the feasible region, report the offending measurements and assumptions before refitting rates.

Sample formation energies jointly using [component-contribution covariance](https://pmc.ncbi.nlm.nih.gov/articles/PMC8728285/), with compatible temperature corrections, binding constants and measured totals. Keep missing values [U]. Require zero summed cost for every cycle restoring all pools, fields and reservoirs. Reject states needing persistent uphill passive flux. If admissible costs cross zero, retain both directions and report the conditional range. Compare the two sides of the exact sum before rounding. Pass signed extents and dissipated power to [integration](18-integration.md), counting field work once.

[Yeast measurements at distinct mitochondrial locations](https://pmc.ncbi.nlm.nih.gov/articles/PMC7007565/) motivate testing the common $p,c$ approximation. If observed ATP delivery conflicts with computed local forces, first recheck free nucleotide ratios, pH localization, voltage, binding and assay timing. Compare a separate intermembrane or crista compartment before changing coupling stoichiometry. Bulk R1 adenylates cannot resolve that choice.
