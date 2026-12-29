# 15 · Conservation laws and balance tests

**Purpose.** Separate identities that any trajectory must satisfy from biological hypotheses about pools that might change. The tests here use the [written reaction columns](14-reactions.md), the [reference chemical forms](13-inventory.md) and the [R1 compartment reduction](12-compartments.md). Counts and coefficients below are derived from those tables [I]. They are independent of a kinetic parameter fit.

## 15.1 Exact audit of the proposed chemistry

The accompanying table **r1-stoichiometry.tsv** gives the expanded F1 matrix. For this audit retain all bath rows and all optional reactions. Merge the listed p solutes into c. Keep the two cytochrome states at p and the two quinones at i. There are **119 species-location rows, 102 reaction columns and 391 nonzero coefficients**. The rows comprise 12 external, 71 pooled or cytosolic, 2 intermembrane, 24 matrix, 2 inner membrane and 8 vacuolar entries. These are bookkeeping coordinates. Equilibrium constraints and clamped states reduce the number of dynamical unknowns.

For chemical composition matrix $E$, charge vector $z$ and stoichiometry $S$, the closed-column tests are

$$
ES=0,\qquad z^\mathsf{T}S=0 .
$$

**Result.** All 102 columns pass integer balances for C, H, O, N, P, S, K, Cl, Mg, the two conserved placeholder scaffolds and total charge. The scaffolds denote unchanged cytochrome and buffer backbones. Their absolute mass and background charge still need assignments for volume or electrostatic initialization. No other element is changed by the present columns. The audit covers represented reactions, including membrane movements and water. It does not certify unspecified growth ports or unrepresented compounds.

For reproducibility, parse each coefficient as products minus reactants, include chemical protons and evaluate each elemental dot product separately. For example, R06 releases one H and R08 releases two with these reference ions. Dropping either contribution breaks both charge and H balance. The corresponding [Yeast9 v9.0.0](https://github.com/SysBioChalmers/yeast-GEM/blob/v9.0.0/model/yeast-GEM.xml) reactions are R_r_0916 and R_r_0153.

Exact rational elimination gives rank 93, hence 26 independent left-null directions and 9 right-null directions for this particular matrix. These numbers change if ports, inactive columns or clamped rows change. Right-null directions are algebraic cycles. A feasible cycle also needs direction, capacity and free-energy checks. The [energy-cycle literature](https://doi.org/10.1371/journal.pcbi.1005494) shows why elemental balance alone is insufficient.

## 15.2 Open-system balances

Let $n$ include only the rows being solved, $b$ include every signed boundary contribution to them, and $\xi_r=\int_0^t v_r\,dt$ denote net mol of reaction. For any weight vector $w$ calculate the residual

$$
\epsilon_w(t)=w^\mathsf{T}\left[n(t)-n(0)-S\xi(t)-\int_0^t b(u)\,du\right].
$$

Use the same row projection on $S$ and $n$. A transport column already present in the projected matrix contributes no additional $b$ term. Include each discrete transfer once in the extents or as an explicit jump. Check both individual rows and aggregate invariants. A balance error can cancel across two metabolites. Record absolute residual, initial scale and gross turnover. Require exact algebra at specification time and convergent numerical errors smaller than the allocated observation error later [A].

For the open cell, include a signed reservoir counter for each imported, excreted or exchanged chemical. Count water, gas, acid/base titration, bound metals and salt alongside organic carbon. A clamped extracellular concentration can remain constant while its cumulative delivery grows. For a fixed pH approximation, preserve the equivalent acid uptake by the buffer. A physical electroneutral titrant also contributes countercharge. Any unavailable accounting remains a stated residual.

**Dry mass.** The cell's total elemental inventory includes solvent, stored material and omitted biomass. Dry mass excludes the operationally removed solvent fraction. Use the experimental dry-mass convention for comparison. Intracellular conversion between free and polymeric material partitions existing mass, with water or other coproducts accounted separately. A chemostat dilution term belongs to the culture balance. It does not remove a fraction of each molecule from an individual cell.

## 15.3 Which pools can change?

For the following statements, close residual ports and hold catalysts and unrepresented pools fixed. Count every free, protonated and complexed form once by its constituent moiety. For the explicit columns this includes MgATP in total ATP. A missing term in a larger model requires re-deriving the invariant.

| Pool in the reduced network | Exact condition or rate of change |
|---|---|
| ATP + ADP + AMP summed across the cell, denoted $A$ | $\dot A=-v_{\rm R02}+v_{\rm R10}$. Kinase, carrier and ATPase turnover alone conserve $A$. |
| $A+$ IMP + Ino + Hx + ASuc | Constant. This counts the tracked adenylate-derived purine rings. It excludes independently conserved guanine and cofactor rings. RNA turnover, purine export or de novo synthesis open this pool. |
| Matrix ATP + ADP including bound forms | Constant with only the AAC exchange in the catalogue. Both a net nucleotide carrier and mitochondrial nucleic acid production would change this conclusion. |
| NADox + NADH | Constant separately in c and m. External NADH oxidation changes reduction state without importing a nucleotide. |
| NADPox + NADPH | Constant in c for this reduction. Challenge that assumption with total extracted pools and assay uncertainty. |
| CoA + AcCoA + SucCoA | Sum in each domain over forms actually present. Acetyl-group withdrawal must recover free CoA or record its removal. |
| UTP + UDP + UDG, and GTP + GDP | Two independent constants. A nucleoside diphosphate kinase transfers phosphate between families and conserves each nucleotide family. |
| Q + QH2, and CytO + CytR | Two separate carrier totals. Amounts are fixed while the reduced fractions can approach either bound. |
| GSH + 2 GSSG | Constant in the defence branch. Two glutathione backbones are present in each disulfide. |
| Bf + HBf, and Mg + MgATP | Local totals, per domain in which those binding steps exist. Add any further ligand-bound Mg to the metal balance. |
| Total phosphorus | Sum every P atom including the phosphates in cofactors, nucleotide sugars, PPi, Poly and residual biomass. Cytosolic free Pi is a variable. |

For example, R02 transfers AMP into IMP while releasing ammonium. R03 moves one phosphate to Pi. R04 uses Pi in phosphorolysis. R06–R10 return a purine ring at a cost in ATP, GTP and aspartate. Their net effect on $A$ depends on the intermediate accumulation. The [Minden archive](https://doi.org/10.34894/LOOQ71) does not measure every ring destination. A decrease in normalized adenylates alone cannot localize the missing material.

### Reducing equivalents

As an independent diagnostic under the chosen reference-ion convention define

$$
\gamma_i=4C_i+H_i-2O_i-3N_i+5P_i+6S_i-z_i .
$$

Letters on the right count atoms. This is a chosen degree-of-reduction reference [A], with nitrogen assigned to ammonium and sulfur to sulfate. For the stated reactions the expression is a linear combination of already conserved rows. For redox-inert K⁺, Cl⁻ and Mg²⁺ subtract the contribution from their fixed ionic valences equivalently by adding K + 2 Mg − Cl to $\gamma$. This gives zero for isolated spectator ions and leaves MgATP with the ATP count. The common cytochrome scaffold cancels. CytR carries one more electron equivalent than CytO. NADH carries two more than NADox, and O₂ contributes −4 per molecule.

Check $\dot n_{\rm QH2}=v_{\rm T08}+v_{\rm W01}+v_{\rm W02}-v_{\rm W03}$ and $\dot n_{\rm CytR}=2v_{\rm W03}-4v_{\rm W04}$. No equality of sequential rates is required during a transient. Oxygen uptake can also feed D07 or unrepresented chemistry. Fermentation restores NADox while retaining carbon and electron equivalents in ethanol.

## 15.4 Charge and mechanical work

With inward current positive into each named compartment, division by $F$ gives mol of charge per second. For the F1 columns the membrane current identities are

$$
I_m/F=-2v_{\rm W03}-8v_{\rm W04}+10v_{\rm W05}+v_{\rm W06}+v_{\rm W08},
$$

$$
I_v/F=2v_{\rm D02}-v_{\rm V02}+v_{\rm V05}-v_{\rm V06}-v_{\rm V09},
$$

$$
I_{\rm PM}/F=-v_{\rm D01}+v_{\rm E08}+v_{\rm E09}
+v_{\rm V01}+v_{\rm V03}-v_{\rm V04}.
$$

Here PM counts charge entering the entire cell. The complementary c and p region has rate $I_{\rm PM}-I_m-I_v$. W03 and W04 individually include cytochrome charge changes on the p side. With two W03 and one W04 the net loss from the matrix is twelve positive charge equivalents per O₂ reduced. W07 is electroneutral. These coefficients follow from $z^\mathsf{T}S$ restricted to each side. If a reference stoichiometry changes, recompute the currents.

For each capacitance use $Q=C_m A_m\Delta\psi$ with the chosen side inside. Use $dQ/dt=I$ or its justified quasi-steady limit. The field energy is $Q^2/(2C_m A_m)$ at fixed linear capacitance per area. Varying area introduces a mechanical term. Track the corresponding pressure–volume and surface work consistently with [§5.4](05-mathematical-framework.md). Do not deduct proton-gradient work twice from ATP.

## 15.5 Net-reaction tests for any replacement module

These are sums of the named columns with common terms cancelled. All H and Pi use the dictionary convention. They define expected results under forced extents for verification, independently of physiology.

| Extents | Required net result |
|---|---|
| G01–G05 once, G06–G10 twice | Glc + 2 ADP + 2 Pi + 2 NADox → 2 Pyr + 2 ATP + 2 NADH + 2 H + 2 W |
| Above plus F01 and F02 twice each | Glc + 2 ADP + 2 Pi + 2 H → 2 EtOH + 2 CO2 + 2 ATP + 2 W |
| P01–P03 three times each, P04 once, P05 twice, P06–P08 once | 3 G6P + 6 NADPox + 3 W → 2 F6P + GAP + 3 CO2 + 6 NADPH + 6 H |
| S02 and S06–S09 once | ATP + W → ADP + Pi + H. Glycogen is unchanged while ATP is spent. |
| T03–T10 once | AcCoA + 2 W + 3 NADox + ADP + Pi + Q → CoA + 2 CO2 + 3 NADH + 2 H + ATP + QH2 |
| W05 once, W06 and W07 three times each | 3 ADP.p + 3 Pi.p + 16 H.p → 3 ATP.p + 3 W.m + 13 H.m. This is three chemical syntheses with 13 inward gradient equivalents. |

Finally, close all chemical and electrical drives and remove externally imposed work. Allow finite ATP, stored compounds and gradients to relax. A sustained positive dissipative load at stationary state without a compensating input is a failure. The signed free-energy tests in [Chapter 16](16-thermodynamics.md) and the kinetic direction checks in [Chapter 17](17-kinetics.md) are required in addition to the successful algebraic checks above.
