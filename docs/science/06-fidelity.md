# 6 · When greater fidelity earns its cost

**Select resolution per mechanism and observable [A].** A detailed mitochondrial model can coexist with a single well-mixed cytosol. A spatial bud can coexist with an aggregate proteome. A finer model earns its cost when it changes an independently measurable prediction, corrects an invalid physical approximation or narrows an important uncertainty. A larger state vector alone supplies no evidence.

## 6.1 Fidelity levels

| Level | Scientific capability and examples | What remains outside the claim |
|---|---|---|
| **F0 · Feasibility** | Stoichiometric balances, constrained steady fluxes, resource budgets, thermodynamic direction checks. Screen impossible demands and locate missing exchange. | No kinetic timing, concentration prediction or autonomous life cycle. |
| **F1 · Reduced dynamics** | Amount-based compartments with reversible grouped steps, explicit cofactors and finite capacities. First candidate for nutrient transients. | Unresolved branches and maintenance costs have fitted ranges. No spatial or single-cell distribution claims. |
| **F2 · Mechanistic compartments** | Explicit transport, potential, buffering, enzyme control, biosynthesis, turnover and regulatory states where required. Add stochastic expression or checkpoint events selectively. | Well-mixed regions can miss local depletion, polarity and contact dependence. |
| **F3 · Selective space** | Mother–bud exchange, membrane patches, organelle positions, local reaction–diffusion and selected discrete cargo. | Geometry, rates and boundaries require localization data. Detailed regions can dominate runtime. |
| **F4 · Reference studies** | Particle encounter models, filament mechanics or atomistic studies of a small domain to estimate transfer laws and test reductions. | Outputs are conditional estimates [I] with model and sampling error. A full-cell atomistic trajectory is outside the interactive plan. |

Start the first energy question at F1 with a targeted F2 mitochondrial and adenylate comparison. Promote resolution within one system at a time. Preserve the same amounts, observation model and boundary forcing when comparing tiers. If the fine model adds hidden states, document how each coarse state is distributed among them. Changing resolution mid-trajectory requires an independently validated, conservative mapping. Otherwise choose it before the experiment.

## 6.2 Method selection and cost

The [equations and physical references](05-mathematical-framework.md) define the methods below. Costs are analytical estimates [A] for the specified operations. Let **s** be continuous state size, **r** reaction count, **k** the number of nonzero stoichiometric entries, **m** spatial sites, **p** particles or agents and **e** realized events. Assume bounded local rate-law complexity. Total cost also includes time steps, nonlinear iterations, communication, random sampling and replicates.

| Method | Where it helps and where it fails | Leading work or cost driver |
|---|---|---|
| Chemical reaction networks and mass action | Exact species accounting, binding and elementary transformations. Explicit enzyme states can multiply rapidly. | A sparse rate and balance evaluation takes order r + k. Storage tracks species, reactions and nonzeros. |
| Michaelis–Menten, reversible and allosteric kinetics | Reduces enzyme intermediates when separation holds. Hidden saturation or inhibition can confound capacity estimates. | Often constant work per fixed-size rate law. Calibration grows with the number of interacting parameters. |
| Compartment ODEs and DAEs | Large populations and well-mixed regions. An algebraic fast limit can remove stiffness but can also erase a transient. | Sparse balances plus linear solves. Dense factorization scales as s³ and storage as s². Sparse cost depends on fill and conditioning. |
| Stochastic chemical kinetics | Rare template transitions, bursts and partition noise. Exact well-mixed sampling is expensive for frequent turnovers. | Direct recomputation over r channels costs order e × r. Dependency updates can reduce work per event. Repeated paths are required. |
| Spatial compartments | Exchange through a neck or two membrane faces without a mesh. Geometry inside each compartment disappears. | State grows with local species × compartments. Coupling grows with transported species × interfaces. |
| PDEs and deterministic reaction–diffusion | Fields, moving boundaries and local gradients at sufficient occupancy. Mesh diffusion and unresolved boundary layers can bias results. | Fixed local stencil work scales with m per field per step, plus local reaction cost. Implicit solves couple sites. |
| Spatial stochastic reactions and Brownian dynamics | Local binding, search and encounter statistics. Mesh or encounter radius can alter effective kinetics. | Lattice methods pay for diffusion jumps as well as reactions. Particle methods cost order p plus nearby pairs with spatial bins, up to p² for all pairs. |
| Agent-based models | Track discrete organelles, motors, vesicles and cargo with explicit lifecycles. Rules require physical rates and capacity checks. | At bounded neighbour density work can scale with p and actual contacts. Global pair searches cost order p². |
| Molecular dynamics | Probe a particular structure, barrier or interaction. Force-field dependence and limited sampling constrain the inference ([review](https://pmc.ncbi.nlm.nih.gov/articles/PMC6209097/)). | Short steps for atomic motion. Even efficient local forces, long-range interactions and solvent must be evaluated repeatedly. |
| Flux balance analysis | Feasibility, alternate routes and resource bounds. A chosen objective cannot identify a unique physiological time course. | One constrained optimization per objective and update. Full min/max variability across r reactions can require 2r optimizations. |
| Electrochemical and thermodynamic models | Directionality, membrane work and coupled transport. Unknown activities, free fractions or leak can dominate. | Local reaction-energy sums scale with k. Speciation, potential, uncertainty and spatial field solves add cost. |
| Mechanical and elastic models | Wall yielding, turgor, cytoskeletal forces and division. Material laws may be poorly identified. | Local element or fibre work plus constraints, contacts and global force balance. Stiff springs can restrict explicit steps. |
| Hybrid multiscale simulation | Fast chemical drift plus discrete or spatial events. Exchange errors can mimic feedback. | Sum of accepted substeps, synchronization, rejected work and event searches. Benchmark coupled observables. |

## 6.3 Quantitative checks before committing to space

**Illustration [A].** Take a cubic box of side 5 µm, 100 soluble fields, 8 bytes per field value and a test diffusivity of 10 µm² s⁻¹. These round numbers define a numerical exercise, without asserting a measured size or diffusivity for CEN.PK113-7D. For a uniform three-dimensional grid, the explicit forward Euler update with six neighbours weights each neighbour by $D\Delta t/h^2$ and the centre by $1-6D\Delta t/h^2$. Nonnegative weights require $\Delta t\le h^2/(6D)$ for diffusion alone.

| Spacing $h$ | Sites in full box | One state array | Maximum step by this test | Site × field updates per biological second at that step |
|---|---:|---:|---:|---:|
| 0.10 µm | 125,000 | 100 MB | 167 µs rounded | 75 billion |
| 0.05 µm | 1,000,000 | 800 MB | 41.7 µs rounded | 2.4 trillion |

These are decimal MB. The update counts use the unrounded bounds. Halving the spacing multiplies site count by eight, explicit diffusion steps by four and work by 32. Geometry masks, reactions, buffers, extra solver storage, parallelism and implicit methods change the numbers. For comparison, 100 pools each in four well-mixed volumes need 3,200 bytes for the plain state vector. They cannot answer the same local questions.

**Two more scale checks.** Under the illustrative assumption of a 2 fs molecular-dynamics step, one biological second requires $5\times10^{14}$ steps before accounting for system size or replicate trajectories. The permissible step depends on the integration and bond constraints ([molecular simulation practices](https://pmc.ncbi.nlm.nih.gov/articles/PMC6884151/)). Conversely, for a hypothetical 1 µM species in 1 fL, $10^{-6}\times10^{-15}N_A\approx602$ molecules on average, using the [SI definition](https://www.bipm.org/en/measurement-units/si-defining-constants). In a subvolume one hundredth as large, uniform mixing gives about six. A field approximation can become questionable *as resolution increases*. Copy number, nonlinear sensitivity and the observation window jointly determine when noise matters.

## 6.4 Consumer-hardware decision [A]

Propose a first engineering benchmark of **one biological second per wall second** for one F1–F2 cell on a specified consumer CPU without requiring a discrete GPU. The target remains unbenchmarked. Also report [accelerated throughput and accuracy](21-gpu-compute.md). A lineage study may require much faster progress than real time. Separate uncertainty ensembles and F4 studies from single-trajectory timing.

Use R1 baseline, feed interruption, recovery and a subsequent osmotic challenge as distinct workloads. Measure elapsed time per biological second, longest and high-percentile delays, peak resident memory, rejected steps and numerical residuals. Record CPU, available cores, memory, optional GPU, precision, tolerance and replicate count. Compare each reduced result with a converged reference under the same inputs. [Published research workloads](02-state-of-the-art.md) illustrate why extrapolating from GPU counts alone is unreliable.

If cost exceeds the target, first remove spatial fields that leave the target observables unchanged, then test quasi-steady reductions, reduced reaction groups or validated surrogates. Preserve resource accounting, uncertainty and event order. If no reduction passes, report the slower speed and narrower use case. Never alter biological rate constants to satisfy a timing objective.
