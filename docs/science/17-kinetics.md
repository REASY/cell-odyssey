# 17 · Enzyme kinetics and regulation

**Prediction target [A].** Can ATP production catch up with consumption during the [R1 interruption and recovery](01-reference-cell.md), while reproducing the individual adenylate, glycolytic and purine trajectories? Use the [reaction catalogue](14-reactions.md) for signed extents, [inventory](13-inventory.md) for accessible forms and [thermodynamics](16-thermodynamics.md) for driving forces. This chapter specifies candidate rates. A jointly calibrated CEN.PK113-7D parameter set remains [U].

## 17.1 Rate convention

For a soluble reaction $r$ in domain $j$, $v_r=V_j u_r$ in mol of reaction per second. Here $u_r$ is mol m⁻³ s⁻¹ and $V_j$ is the reacting volume in m³. Read $c_i=n_i^{\rm free}/V_i^{\rm accessible}$ in mol m⁻³, numerically mM. Use [the pooled domain](12-compartments.md) for named freely exchanging species on the $p$ face. Membrane capacities are already whole-cell mol s⁻¹ or a surface flux multiplied by active area. An enzyme capacity $C_r^+=k_{\rm cat}^+ n_{E,r}$ uses s⁻¹ and mol of active catalytic sites. A fitted aggregate capacity includes the enzyme abundance. Do not multiply it by abundance again.

Write reactant and product coefficients as $\alpha_i,\beta_i\ge0$ with $S_{ir}=\beta_i-\alpha_i$. Use the complete balanced event, including cofactors, proton sides and coupled work. For elementary dilute chemistry in one volume use

$$
u_r=k^+\prod_i c_i^{\alpha_i}-k^-\prod_i c_i^{\beta_i}.
$$

Each rate constant has units $(\mathrm{mol\,m^{-3}})^{1-\text{order}}\,\mathrm{s^{-1}}$. Use mass action for resolved binding or interconversion. Treat a mass-action approximation to a multistep enzyme as a local reduction [A], valid only over the demonstrated saturation range. For a fast-relaxing enzyme with negligible reverse flux, one varying substrate and saturated cosubstrates, use $v=C^+ c_S/(K_M+c_S)$ locally. Restore reverse dependence before extrapolating through equilibrium. See [enzyme time-scale separation](https://pubmed.ncbi.nlm.nih.gov/27613486/) and [modular rate laws](https://pubmed.ncbi.nlm.nih.gov/20385728/).

## 17.2 A reversible default with a testable sign

This proposed closure [A] adapts [convenience kinetics](https://pmc.ncbi.nlm.nih.gov/articles/PMC1781438/) and [common modular kinetics](https://pubmed.ncbi.nlm.nih.gov/20385728/). For each participant define $x_i=a_i/\kappa_i$ with dimensionless activity $a_i$ and positive dimensionless kinetic scale $\kappa_i$. In an ideal solution $\kappa_i=K_i/c^\circ$ and $x_i=c_i/K_i$. The scale is a fitted binding or saturation parameter. Its equivalence to a published apparent $K_M$ requires matching the assay rate law.

$$
X=\prod_i x_i^{\alpha_i},\qquad Y=\prod_i x_i^{\beta_i},\qquad
\mathcal D_r=\prod_i(1+x_i)^{\alpha_i}+\prod_i(1+x_i)^{\beta_i}-1 .
$$

Let $K_r=\exp[-\Delta_r G^\circ/(RT)]$ for the same chemical species, $Q_r=\prod_i a_i^{S_{ir}}$, and $\omega$ the remaining signed electrical or imposed work per mole divided by $RT$. Thus $G_r/(RT)=\ln(Q_r/K_r)+\omega$. Apply the Haldane constraint to positive capacities before the electrical correction. With $[\omega]_+=\max(\omega,0)$ and common activity factor $0\le g_r\le1$, take

$$
\frac{C_r^+}{C_r^-}=\frac{K_r}{\prod_i\kappa_i^{S_{ir}}},\qquad
v_r=\frac{g_r}{\mathcal D_r}\left(C_r^+X e^{-[\omega]_+}-C_r^-Y e^{-[-\omega]_+}\right).
$$

The ratio of the two positive terms is $(K_r/Q_r)e^{-\omega}$. Consequently $v_r=0$ at equilibrium and $-v_rG_r\ge0$. For $A\rightleftharpoons B$ without work this reduces to $(C^+x_A-C^-x_B)/(1+x_A+x_B)$ at $g_r=1$, with $K_r=C^+\kappa_B/(C^-\kappa_A)$. Derive $K_r$ from shared potentials to close cycles. The work split is a bounded phenomenological choice with a kink at zero work. It constrains direction but leaves voltage sensitivity to be tested [U].

Evaluate the product form at zero substrate. If both directions lack a reactant both terms vanish. Shared regulation and positive alternative denominators preserve the sign proof. Saturation of each stoichiometric participant is a strong approximation, especially for repeated protons or lumped pathways. For fixed solvent activity keep its numerator factor and omit solvent binding from $\mathcal D_r$ [A]. Retain variable proton activities in the drive. ATP⁴⁻ and ADP³⁻ in balances differ from Mg-bound enzyme substrates. Use explicit rapid binding equilibria or a consistent conditional law at the indicated free Mg and pH. Mixing transformed equilibrium constants with explicit proton factors breaks the proof.

## 17.3 Rate assignments and falsifiable reductions

All equations here are proposed reductions [A]. Assign the reversible default to each active enzyme column unless a replacement is stated. Every omitted numerical capacity, affinity, Hill exponent, basal fraction or relaxation time is [U]. For regulation use $H(s;K,h)=s^h/(K^h+s^h)$, $h>0$, and $A(s)=b+(1-b)H(s;K,h)$ with $0\le b\le1$. Each effector has independent parameters. $h$ controls response shape only.

**Glucose entry.** For neutral facilitated exchange $e\to c$ at equal standard states use the symmetric approximation

$$
v_{\rm HXT}=\sum_\ell C_\ell\frac{x_{e,\ell}-x_{c,\ell}}{1+x_{e,\ell}+x_{c,\ell}} .
$$

Use identical affinity scales on both sides of each transporter. This gives zero net uptake at equal activities and allows efflux. Challenge with [single-transporter measurements](https://pubmed.ncbi.nlm.nih.gov/12702270/). At the [reported extracellular minimum](https://www.mdpi.com/2218-1989/12/3/263) of 0.022 mM, assume ideal activities, zero internal glucose and the Hxt7 scale of 1.9 mM [A, I]. Its predicted net rate fraction is $0.022/(1.9+0.022)=0.0114$ [I]. The [smallest deposited experimental mean](18-integration.md) is 0.0264 mM, which gives 0.0137 under the same assumptions. Each value is an upper bound for this single component at its respective exterior concentration in the proposed law. It cannot determine absolute cellular uptake. Estimate the transporter mixture independently of hexokinase.

**Investment.** For each hexokinase replace the substrate-side glucose factor in $\mathcal D_r$ by $1+x_{\rm Glc}+c_{\rm T6P}/K_I$. Keep the numerator unchanged. Sum isozyme rates, omitting inhibition for glucokinase. This represents competition by [trehalose 6-phosphate](https://pubmed.ncbi.nlm.nih.gov/8354408/). Use reversible phosphoglucose isomerase. For phosphofructokinase retain ATP as substrate and test

$$
g_{\rm PFK}= A_{\rm AMP} A_{\rm F26BP}
\left[1+(c_{\rm ATP,reg}/K_{\rm inh})^{h_I}\right]^{-1}.
$$

This factor approximates [AMP and fructose 2,6-bisphosphate activation](https://pubmed.ncbi.nlm.nih.gov/6219673/) and [ATP inhibition in R1's interpretation](https://www.mdpi.com/2218-1989/12/3/263). The regulatory ATP form and F26BP trajectory are uncertain. Use a bounded latent activity if F26BP is unresolved. Test a multistate alternative against [complex PFK kinetics](https://pubmed.ncbi.nlm.nih.gov/161131/) if the approximation fails substrate titrations.

**Payoff.** Keep aldolase and triose isomerase separate. GAPDH consumes free phosphate and oxidized NAD, coupling carbon throughput to redox recycling. For this reaction $X=x_{\rm GAP}x_{\rm Pi}x_{\rm NADox}$ and $Y=x_{\rm BPG}x_{\rm NADH}x_{\rm H}$. Phosphoglycerate kinase needs ADP. Retain the intervening mutase and enolase unless their relaxation is shown to be fast. For Cdc19 use $g_{\rm PYK}=A(c_{\rm FBP})$ and test the timing of phosphoenolpyruvate accumulation after withdrawal, as motivated by [glucose-removal data](https://pubmed.ncbi.nlm.nih.gov/22902555/). FBP denotes the 1,6-isomer, distinct from the 2,6-isomer F26BP. Triose production stoichiometry already sets the possible downstream throughput.

**Competing branches.** Apply the same rule to pyruvate decarboxylase and alcohol dehydrogenase, glycerol production, reserve mobilization, pentose phosphate reactions and mitochondrial pyruvate delivery wherever resolved. Each uses its own reactants and shares only the corresponding local pools. Never prescribe a constant carbon split. Bound storage release by available polymer and accessible ends. Treat unmeasured enzyme activation as a sensitivity analysis. [Storage-cycle modelling](https://www.mdpi.com/2218-1989/13/1/88) motivates testing reserve cycling against trehalose, glycogen, phosphate and ATP together. For matrix pyruvate dehydrogenase test fixed versus variable active fraction given [phosphorylation control](https://pubmed.ncbi.nlm.nih.gov/18180296/). Keep CoA, NAD and TCA redox carriers finite.

**Adenylate redistribution and recovery.** In any compartment with adenylate kinase, for positive direction $2\,\mathrm{ADP}\to\mathrm{ATP}+\mathrm{AMP}$ use

$$
v_{\rm ADK}=\frac{C^+x_{\rm ADP}^2-C^-x_{\rm ATP}x_{\rm AMP}}
{(1+x_{\rm ADP})^2+(1+x_{\rm ATP})(1+x_{\rm AMP})-1}.
$$

Use a [metal-dependent](https://pubmed.ncbi.nlm.nih.gov/6245882/) capacity. Replace this flux with an equilibrium constraint only after relaxation tests. For AMP deaminase test ATP activation and phosphate inhibition via $g=A(c_{\rm ATP,reg})/(1+c_{\rm Pi}/K_I)$ using [enzyme evidence](https://pubmed.ncbi.nlm.nih.gov/2687280/) and [yeast IMP phosphatase work](https://febs.onlinelibrary.wiley.com/doi/10.1111/febs.17093). Follow IMP, inosine and the catalogue's return routes separately. Charge PRPP or GTP at the reactions consuming them. Test against [R1 Figure 6](https://www.mdpi.com/2218-1989/12/3/263) and the [independent glucose-addition study](https://pmc.ncbi.nlm.nih.gov/articles/PMC2824524/). A fitted source restoring ATP would bypass the biological question.

**Respiration and work.** Apply the reversible law to each complete carrier or coupled redox event. [Yeast NADH entry](https://pubmed.ncbi.nlm.nih.gov/26173916/) has no complex-I pump. Distinguish matrix and external NADH, reduced quinone supply, downstream acceptors and oxygen. For synthase proton entry $p\to m$ contributes $hF(\psi_m-\psi_p)/(RT)$ to $\omega$ per ATP, with $h$ from the chosen coupling stoichiometry. Proton activity enters $Q_r$. For a full rotation scale the entire event, including work and capacity units, consistently. For export of matrix ATP in exchange for ADP use $\omega=F\Delta\psi/(RT)$ and for electroneutral phosphate uptake use $\omega=0$. Apply [§16.3's linear leak](16-thermodynamics.md) only near its reference force. Test stall and reversal of tightly coupled steps. A positive sign test alone cannot validate absolute turnover.

**Demand.** Charge proton pumps and explicit synthesis once. For residual dissipative ATP hydrolysis only, use $v_{\rm res}=\max(0,v_{\rm hyd})$ with the default hydrolysis law and a separately inferred residual capacity. This one-way bound excludes recovery of useful work from that load. It loses smoothness at stall. Test constant versus glucose-responsive Pma1 affinity and capacity given [distinct regulatory sites](https://pubmed.ncbi.nlm.nih.gov/26019146/). A pump must use the complete coupled drive. Reject fits requiring negative residual demand.

**Time dependence.** For an independently supported lag, compare constant activity with $\dot f=(f_\infty(s)-f)/\tau$, $\tau>0$ in seconds, $f_\infty\in[0,1]$, initialized at the pre-interruption state [A]. Interpolate between two complete, individually admissible rates as $v=(1-f)v_0+fv_1$. This preserves the sign and avoids arbitrary changes to the Haldane ratio. This reduction cannot predict a phosphorylation budget. A resolved kinase cycle must pay its own ATP cost. If a catalyst is shared across columns, constrain its occupied fractions to sum to at most one and account for spare enzyme.

## 17.4 Quantitative starting evidence

[Van Eunen et al., 2010, Tables 2–4 and methods](https://febs.onlinelibrary.wiley.com/doi/10.1111/j.1742-4658.2009.07524.x) report CEN.PK113-7D grown aerobically under glucose limitation at dilution 0.1 h⁻¹, external pH 5. The following cell-free activities [M for the assay, I for R1] use their cytosol-like medium at pH 6.8, 30 °C, nominal free Mg²⁺ 2 mM, without phosphatase inhibitors. Values are means ± SEM in mmol min⁻¹ per g total extracted protein from extracts of one chemostat culture.

| Assayed direction | Activity | Interpretation |
|---|---:|---|
| Hexokinase | 0.80 ± 0.06 | Combined isoenzymes |
| PFK with 10 mM F6P | 0.80 ± 0.10 | High substrate assay |
| Aldolase | 1.2 ± 0.1 | Fructose bisphosphate cleavage |
| GAPDH reverse | 3.2 ± 0.1 | Constrain reverse rate only |
| Phosphoglycerate kinase reverse | 9.4 ± 0.3 | Constrain reverse rate only |
| Pyruvate kinase | 3.1 ± 0.1 | Test activation separately |
| Pyruvate decarboxylase | 1.5 ± 0.1 | Fermentation capacity |

For activity $q_E$ and cell protein mass $m_P$ in kg, the assay-equivalent rate is $q_E m_P/60$ mol s⁻¹ [I]. Thus hexokinase gives $0.0133\,m_P$ mol s⁻¹ when $m_P$ is entered numerically in kg. Compare the rate law under assay conditions before inferring capacity. Extraction recovery, active fraction and protein per cell remain [U].

| Additional constraint [I] | Assay and transfer limit |
|---|---|
| Hxt7 apparent glucose $K_M$ 1.9 ± 0.1 mM | [Initial uptake in intact single-transporter cells](https://pubmed.ncbi.nlm.nih.gov/12702270/). The R1 mixture remains unresolved. |
| T6P $K_I$ 0.20 mM for Hxk1 and 0.040 mM for Hxk2 | [Isozyme inhibition measurements](https://pubmed.ncbi.nlm.nih.gov/8354408/). Test both contributions. |
| GAPDH apparent NAD⁺ $K_M$ 2.84 ± 0.15 mM | [Cytosol-like assays and model comparison](https://journals.plos.org/ploscompbiol/article?id=10.1371/journal.pcbi.1002483). The older model used 0.09 mM. Reassess the full law before substituting. |
| Ndi1 apparent NADH $K_M$ 0.0094 mM | [DCPIP assay](https://pubmed.ncbi.nlm.nih.gov/11370674/). Ping-pong kinetics and an artificial electron acceptor limit transfer to native quinone. |

**Release criterion [A].** Require unit, equilibrium, sign, depletion and closed-cycle checks, reproduce assay curves within stated uncertainty, then evaluate held-out trajectories with [Chapter 7's observation rules](07-data-and-standards.md). Test capacity, regulation, phosphate availability and demand jointly. If multiple combinations fit equally well, report the prediction envelope and withhold claims that a particular enzyme controls recovery.
