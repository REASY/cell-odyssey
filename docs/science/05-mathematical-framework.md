# 5 · Physical and mathematical framework

**Default [A]** — Use a compartmental reaction network with amount balances, reversible kinetics and explicitly driven transport. Add discrete events, spatial gradients and mechanical degrees of freedom when the target observation requires them. The equations below are standard laws, definitions or stated reductions of them. They specify signs and interfaces. They do not supply yeast-specific rate constants.

## 5.1 State and units

| State or symbol | Internal convention [A] |
|---|---|
| $n_{ic}, N_{ic}$ | Amount of chemical form $i$ in compartment $c$ in mol, or integer molecule count. $N=N_A n$ for a realized count. Do not independently integrate both. |
| $V_c, A_m, c_{ic}$ | Accessible volume in m³, membrane area in m², $c_{ic}=n_{ic}/V_c$ in mol m⁻³, numerically equal to mM. Membrane species use mol m⁻² or counts. |
| $S_{ir},v_r,J_i$ | Products positive. $S$ is mol species per mol reaction, $v$ mol reaction s⁻¹, $J$ mol m⁻² s⁻¹ in the named direction. A volumetric rate becomes $v$ only after multiplying by volume. |
| $T,P,t$ | K, Pa and s. Use the [R1](01-reference-cell.md) temperature and external pressure context. Treat temperature as prescribed and internal pressure as relative to the bath. No heat prediction at this tier. |
| $a_i,z_i,\psi,\widetilde\mu_i$ | Dimensionless activity relative to a declared standard state, signed charge number, potential in V and electrochemical potential in J mol⁻¹. Choose one potential reference. |
| $m_d,D_i,\mathbf f$ | Dry mass in kg internally, diffusivity in m² s⁻¹ and mechanical force in N. Preserve dry-mass assay units during comparison. |

Use [SI defining constants](https://www.bipm.org/en/measurement-units/si-defining-constants) with $R=N_A k_B$ and $F=N_A e$. A reported specific uptake magnitude $q$ in mmol g⁻¹ h⁻¹ corresponds to $q\,m_d/3600$ mol s⁻¹ when $m_d$ is in kg. The two factors of a thousand cancel. Applying a population-specific rate to one cell is an inferred scaling assumption [I].

## 5.2 Amounts, constraints and stoichiometry

Stack species *by compartment*. For continuous amounts and a signed external supply $b$ in mol s⁻¹,

$$
\dot n=S v+b,\qquad
\dot c_{ic}=\frac{\dot n_{ic}}{V_c}-c_{ic}\frac{\dot V_c}{V_c}.
$$

The second equation is the derivative of the concentration definition. No extra dilution term belongs in the amount equation for an individual cell. A chemostat removes whole cells, independently of intracellular dilution. Transport across an internal face contributes $-A_m J_i$ on one side and $+A_m J_i$ on the other. External exchange appears either through explicit bath rows or through $b$. Keep growth products in biomass or polymer pools with defined composition. A collection of unconstrained sinks would conceal mass loss. See [dynamic yeast balances](https://pmc.ncbi.nlm.nih.gov/articles/PMC1472385/) and [stoichiometric constraints](https://www.nature.com/articles/nbt.1614).

For a closed set of chemical forms let $E$ count atoms per species and $z$ list charges. Require $ES=0$ and $z^\mathsf{T}S=0$ for internal chemical and transport columns summed over all sides. Test every represented element, including phosphorus, sulfur and bound metals. Reconcile implicit water, proton and metal reservoirs before applying this test to transformed reactions. For each candidate conserved pool $w$, check $w^\mathsf{T}S=0$ **in the active network**. Then its change is exactly the integrated external contribution $w^\mathsf{T}b$. Check reduction equivalents and bound cofactors independently as diagnostics.

**Worked counterexample.** In a biochemical shorthand, adenylate kinase exchanges $2\,\mathrm{ADP}\rightleftharpoons\mathrm{ATP}+\mathrm{AMP}$. The coefficients sum to zero for total adenylates and conserve phosphate groups. AMP transfer into IMP changes the adenylate total. Purine atoms still need a destination and nitrogen release must be counted. The diagnostic

$$
\mathrm{AEC}=\frac{n_\mathrm{ATP}+\tfrac12 n_\mathrm{ADP}}
{n_\mathrm{ATP}+n_\mathrm{ADP}+n_\mathrm{AMP}}
$$

uses matched pools and is undefined at a zero denominator. It stays unchanged if all three amounts are scaled together. Compare whole-cell extracts by forming the ratio after pooling, with separate checks on the denominator and individual analytes. [Walther et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC2824524/) and [R1, Fig. 6](https://www.mdpi.com/2218-1989/12/3/263) motivate the distinction.

## 5.3 Rates and thermodynamics

For elementary, well-mixed dilute chemistry, a forward mass-action rate density takes the form $k^+\prod_i c_i^{\alpha_i}$, with reactant stoichiometries $\alpha_i$ and order-dependent units on $k^+$. Subtract the reverse rate for a reversible step. An irreversible Michaelis–Menten approximation $k_{\rm cat}[E]_{\rm active}[S]/(K_M+[S])$ assumes a suitable fast enzyme-complex relaxation and negligible back reaction. It fails as a generic equilibrium law. Check [enzyme timescale separation](https://pubmed.ncbi.nlm.nih.gov/27613486/) and use [thermodynamically constrained modular rates](https://pubmed.ncbi.nlm.nih.gov/20385728/) when products, reversibility or multiple substrates matter. Require the forward and reverse constants to imply the correct equilibrium constant. Use allosteric occupancy or explicit conformations if measured. A fitted Hill slope alone does not establish molecular stoichiometry.

For individual chemical species at common temperature, using a local standard state at the specified pressure,

$$
\widetilde\mu_i=\mu_i^\circ+RT\ln a_i+z_i F\psi_i,\qquad
\Delta_r G=\sum_i S_{ir}\widetilde\mu_i.
$$

For a complete passive or tightly coupled dissipative reaction, $-v_r\Delta_rG\ge0$ in watts. Test the combined reaction when an uphill step is coupled to a downhill one. For a reversible elementary pair with local detailed balance, $\ln(v_r^+/v_r^-)=-\Delta_rG/(RT)$ at positive activities. A coarse rate with hidden intermediates needs a separate justification. Enforce cycle consistency. A steady driven cell can sustain currents while a closed equilibrated system cannot supply continuous work. See [Rao and Esposito](https://doi.org/10.1103/PhysRevX.6.041064) and [energy-generating cycle tests](https://doi.org/10.1371/journal.pcbi.1005494).

**Choose a proton convention at every interface.** Explicit species include protonation, buffer and Mg binding. A transformed biochemical reaction uses a conditional $\Delta_rG^{\circ\prime}$ and grouped reactants at stated pH, pMg, ionic strength and temperature. Document exchanged protons and metals with their reservoirs. Do not charge them again in the transformed free energy. Update conditional energies when those conditions change or resolve binding explicitly. See [IUBMB recommendations](https://iubmb.qmul.ac.uk/thermod2/BiochemThermodynamics.pdf) and [eQuilibrator](https://pmc.ncbi.nlm.nih.gov/articles/PMC8728285/).

**Global work test [A].** Compare free energy imported minus exported with change in stored chemical, capacitive, osmotic and elastic free energy, exported work and dissipation at fixed bath temperature and pressure. Use one consistent potential for the specified reservoirs. Count electrical work through electrochemical transfers or through the change in field energy with corresponding chemical terms. Counting both as separate losses duplicates the same transfer. External clamps can supply work. Record their contribution. A full first-law heat balance also needs enthalpies and heat exchange, which the proposed isothermal core leaves unresolved. No fixed energy per ATP or fixed ATP per oxygen is assumed.

## 5.4 Membranes, pH, water and forces

Define transfer from side $a$ to $b$ as positive, with $\Delta\psi=\psi_b-\psi_a$. A mole of ion $i$ transferred between equivalent standard states costs

$$
\Delta G_{a\to b}=RT\ln(a_{i,b}/a_{i,a})+z_iF\Delta\psi .
$$

This follows by subtraction in §5.3. A passive ion has zero net drive at the Nernst potential obtained by setting this expression to zero. For protons the cost is $F\Delta\psi-RT\ln(10)(\mathrm{pH}_b-\mathrm{pH}_a)$. Set $a$ to the intermembrane side and $b$ to matrix. A more negative, more alkaline matrix makes both terms favour proton entry. Test ATP synthesis against $\Delta G_{\rm synthesis}+h\Delta G_{\rm H^+,in}$ for a tightly coupled synthase with ratio $h$ [U until specified]. Account separately for phosphate uptake, adenine nucleotide exchange and leak. Include oxygen reduction, chemical protons and pumped protons with the correct sidedness. Derive the net cytosolic yield from realized fluxes. Respect [yeast-specific respiratory entry](https://pubmed.ncbi.nlm.nih.gov/26173916/) and [carrier mechanisms](https://pmc.ncbi.nlm.nih.gov/articles/PMC8395155/).

**Charge.** For an isolated two-sided capacitor with capacitance per area $C_m$ in F m⁻² and positive current entering side $b$,

$$
Q_b=C_m A_m\Delta\psi,\qquad
\frac{dQ_b}{dt}=F A_m\sum_i z_iJ_i+I_{\rm ext}.
$$

Use the derivative of the full product for changing area. In nested compartments sum the signed charges on *all* adjacent faces, with fixed macromolecular charges, buffer ions and initial offsets reconciled. A bulk electroneutral reduction can eliminate fast charge dynamics by a compatible current constraint. Exact neutrality and an independent finite net compartment charge cannot both be imposed on the same inventory. Resolve electric double layers only for a local question. These are physical transfers from [electrodiffusion models](https://pmc.ncbi.nlm.nih.gov/articles/PMC3704314/) with [yeast-specific transport](https://pmc.ncbi.nlm.nih.gov/articles/PMC4729481/).

**pH.** Use $\mathrm{pH}=-\log_{10}a_{\rm H^+}$. Solve proton-equivalent balance with acid-base speciation and buffers. As a local fixed-volume approximation, $\dot{\mathrm{pH}}=-r_{\rm acid}/\beta$ for added acid equivalents per volume per second and positive buffer capacity $\beta$ in mol m⁻³ per pH unit. A constant capacity extrapolated across pH or volume changes can give false recovery. Test against [yeast pH and potassium modelling](https://doi.org/10.1371/journal.pcbi.1002548).

**Osmosis.** In the dilute, fully reflected solute limit, take inward solvent flow as positive. With inside minus outside differences,

$$
\dot V_{\rm water}=A L_p(\Delta\pi-\Delta P),\qquad
\Delta\pi\simeq RT\sum_i (c_{i,\rm in}-c_{i,\rm out}).
$$

$L_p$ has units m Pa⁻¹ s⁻¹. Nonideal activities, partial permeability, bound water and wall elasticity need separate evidence. Solve for turgor from volume and a measured wall relation. Treat irreversible wall deposition separately from reversible stretching. Use a reduced shell or local force balance for bud shape only when global pressure and volume fail. Check against [yeast biophysical data](https://doi.org/10.1007/s00249-010-0612-0) and [single-cell growth and osmolyte models](https://www.nature.com/articles/s41540-019-0111-6).

**Mechanics.** An overdamped approximation for a coordinate $x$ is $\zeta\dot x=-\partial U/\partial x+f_{\rm active}+f_{\rm load}$ with elastic energy $U$ in J and friction $\zeta$ in N s m⁻¹. Inertia, stochastic forces and other coordinates are omitted here [A]. Balance equal and opposite forces at contacts. For constant mobility in a thermal bath a free Brownian displacement has variance $2D\Delta t$ per coordinate. Thermal and actively driven fluctuations require different evidence. [Cytoskeletal Langevin dynamics](https://doi.org/10.1088/1367-2630/9/11/427) and [particle reaction dynamics](https://www.smoldyn.org/andrews/papers/Andrews_2012.pdf) motivate these reductions.

## 5.5 Space, stochastic events and flux constraints

**Spatial resolution.** For an ideal dilute species with diffusivity $D_i$ and solvent velocity $\mathbf u$, use local conservation with an electrodiffusive flux,

$$
\partial_t c_i=-\nabla\cdot\mathbf J_i+\sum_r S_{ir}\rho_r,\quad
\mathbf J_i=-D_i\left(\nabla c_i+\frac{z_iF}{RT}c_i\nabla\psi\right)+c_i\mathbf u .
$$

Here $\rho$ denotes volumetric rates. For a neutral solute with no flow this reduces to reaction–diffusion. A moving interface with velocity $\mathbf w$ uses the normal component of $\mathbf J_i-c_i\mathbf w$. Set that relative flux to zero at a reflecting wall, or equate it to the same transporter flux used on the opposite side. Surface reactions require a surface balance. Integrating over a compartment must recover §5.2. Resolve potentials with a compatible electroneutral or Poisson formulation. See [Kirchhoff–Nernst–Planck](https://pmc.ncbi.nlm.nih.gov/articles/PMC6191143/).

Compare the order-of-magnitude mixing time $L^2/D$ with local reaction or forcing time. A small ratio supports, but cannot prove, a well-mixed approximation in the presence of localized sources or barriers. First test two connected volumes. Promote to a field only if measured localization, arrival times or response differ. In a lattice stochastic model, mesh refinement can change encounter kinetics. Check the physical reaction radius and convergence against a particle reference ([Isaacson](https://pubmed.ncbi.nlm.nih.gov/23927237/)).

**Discrete events.** An elementary stochastic channel has propensity $\lambda_r$ in s⁻¹. An event changes counts by its integer stoichiometric vector and continuous amounts by the corresponding stoichiometry divided by $N_A$ for molecules taken from those pools. Use combinatorial propensities for repeated reactants. Never use the same rate again as deterministic drift. For a piecewise deterministic process, survival to time $t$ conditional on no earlier event is $\exp[-\int_0^t\sum_r\lambda_r(s)\,ds]$. Update hazards when concentrations or external forcing change. Choose the channel in proportion to its instantaneous hazard. Approximate batches of firings only when propensities barely change and low counts are protected. See [Gillespie](https://pubmed.ncbi.nlm.nih.gov/17037977/) and [hybrid methods](https://pmc.ncbi.nlm.nih.gov/articles/PMC2638628/).

**Flux balance analysis (FBA).** For fast internal rows only, impose $S_f v=0$ with measured or inferred bounds $\ell\le v\le u$. An optional objective $\max d^\mathsf{T}v$ is a hypothesis. Use feasible ranges and alternate optima before interpreting a flux. A dynamic interface integrates slow rows from the same $v$ and updates bounds. A metabolite cannot be assigned zero accumulation and independently integrated at a conflicting flux. Avoid growth maximization as a behavioural rule for sudden stress. Use [FBA](https://www.nature.com/articles/nbt.1614) for feasibility and missing demands first.

## 5.6 Synchronizing a hybrid model [A]

1. At initialization solve geometry, speciation, conserved totals and electrical constraints jointly. Identify infeasible combinations before fitting. Define a positive scale and absolute tolerance for each state.
2. Integrate strongly coupled fast variables together, for example membrane current, proton handling, ATP and transport. Use an implicit stiff ODE formulation or differential-algebraic equations (DAEs) for validated fast constraints. Check consistent initial derivatives and constraint rank. [CVODE](https://sundials.readthedocs.io/en/latest/cvode/Mathematics_link.html) and [IDA](https://sundials.readthedocs.io/en/latest/ida/Mathematics_link.html) document relevant numerical methods.
3. End the interval at the earliest imposed change, stochastic firing or located threshold crossing. Exchange **integrated reaction extents**, with identical withdrawals and deposits. Couple competing rates before consuming a scarce resource. Reject and shorten an infeasible interval. Untracked clipping of negative state variables creates matter.
4. At events, update molecular, geometric and regulatory states atomically. Re-solve constraints and restart affected rates. For simultaneous events define priorities from physical causality or compare admissible orders as uncertainty. Retain consistent stochastic clocks through rejected steps.
5. Repeat with tighter solver tolerances, shorter exchange intervals, reversed split order and a refined spatial reference. Compare balances, extrema, event times and distributions. Check multiple independent realizations for stochastic results. Stop attributing a difference to biology when it is comparable to numerical or sampling uncertainty.

The acceptable timescale split depends on the perturbation. A slow enzyme abundance can stay fixed while its activity changes rapidly. A cell-cycle event can invalidate a previous geometry in one step. Simulation time always advances in physical units, independent of display frequency or playback speed.

### What sets the time resolution?

A sample interval is a property of an assay. A numerical time step is a property of the equations and required accuracy. A phase transition is a biological event. Record all three separately.

| Observation window | Consequence for the proposed coupling |
|---|---|
| Immediate membrane response | For a locally linear membrane with total conductance $g$ and capacitance $C$, the passive relaxation time is $C/g$ by the capacitor balance. Both are [U] here. Compare it with the fastest imposed change before imposing a zero-current constraint. |
| Seconds of carbon perturbation | The [glucose addition experiment](https://pmc.ncbi.nlm.nih.gov/articles/PMC1472385/) reports strong changes within its first 50 s. A coupling interval chosen from a cell-cycle model alone could miss that transient. Resolve flux and ATP extrema with step refinement. |
| Minutes of recovery | [R1](https://www.mdpi.com/2218-1989/12/3/263) follows a 2 min interruption and the next 7 min of refeeding. Its gas and metabolite responses also show slower changes. Preserve state history beyond the first apparent recovery. |
| Growth and inheritance | At constant population growth equal to the reference dilution rate, the biomass doubling time in the absence of washout would be ln(2)/0.101 ≈ 6.86 h [I]. This is a scale estimate derived from [R1, Table 2](https://www.mdpi.com/2218-1989/12/3/263). A single mother or daughter requires its own division-time observations. |
