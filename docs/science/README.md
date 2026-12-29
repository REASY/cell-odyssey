# InnerCosmos · Scientific discovery report

**A reference cell, a first experiment and a path to whole-cell simulation**<br>
Research specification · Revision 0.4 · 28 December 2026

<!-- repo-only -->
[Build the PDF](../../scripts/README.md) · [Dependency graph](dependencies.svg) · [Reaction matrix and R1 data](data/README.md)

[Simulation engine specification](19-engineering.md) · [Architecture diagram](engine-architecture.svg) · [Engineering contracts](20-engineering-contracts.md) · [GPU computation](21-gpu-compute.md) · [Rust checks](../../scripts/README.md#rust-workspace-checks)

[Run the experiments](../experiments.md) · [A Cell Odyssey](../../README.md)
<!-- /repo-only -->

## Recommendation

Begin with one vegetatively growing, respiration-competent cell of the haploid budding yeast *Saccharomyces cerevisiae* CEN.PK113-7D. Ask a question with a measurable answer first. **When glucose supply briefly falls and returns, how does the cell restore its energy charge while its total adenylate pool remains depleted?**

In the [reference experiment by Minden and colleagues](https://www.mdpi.com/2218-1989/12/3/263), whole-cell ATP fell during a 120-second interruption of medium feed. The [deposited measurements](https://doi.org/10.34894/LOOQ71) bracket feed restart at 100 and 130 seconds. Energy charge subsequently recovered even though the combined ATP, ADP and AMP pool did not fully recover within the observation window. A simulation could match the ratio and still get the available molecular inventory wrong. This makes the experiment a useful first test of the science.

The reference measurements describe a population. Predict the measured totals by aggregating simulated cells. Reserve single-cell claims for matched evidence. Begin with energy, redox, carbon, phosphate and cellular work. Add the ion, water and pH feedback needed for **regulated maintenance**. Require the cell to build and distribute its own material before claiming **reproduction**. Each advance needs a prediction that can fail.

Yeast has its own biological constraints. Its [respiratory chain](https://pubmed.ncbi.nlm.nih.gov/26173916/) lacks mammalian complex I, its [vacuole](https://pmc.ncbi.nlm.nih.gov/articles/PMC2906225/) combines storage and degradation, and its [asymmetric division](https://pmc.ncbi.nlm.nih.gov/articles/PMC4270926/) makes inheritance central. A human cell would be a separate scientific target.

**Part I** maps the scientific landscape in Chapters 1–11. **Part II** specifies the 102 balanced reactions and transport processes in Chapters 12–18. **Part III** sets out the Rust engine, browser architecture, engineering contracts and optional GPU computation in Chapters 19–21.

## Report

| Chapter | Decision or question |
|---|---|
| [01 · Reference cell and boundary](01-reference-cell.md) | Which organism, strain, environment and measurements define the starting point? |
| [02 · State of the art](02-state-of-the-art.md) | What have integrated, spatial, kinetic and constraint-based models actually demonstrated? |
| [03 · Cellular systems atlas](03-cellular-atlas.md) | Which structures, molecules and processes must be accounted for? |
| [04 · Dependency graph](04-dependencies.md) | Where do matter, charge, work, information and forces cross subsystem boundaries? |
| [05 · Physical and mathematical framework](05-mathematical-framework.md) | Which equations, units and coupling rules make the description consistent? |
| [06 · Fidelity and computational cost](06-fidelity.md) | Which detail changes predictions and what does it cost? |
| [07 · Data and standards](07-data-and-standards.md) | Which observations, identifiers, archives and standards make the work reproducible? |
| [08 · Challenges and limits](08-challenges.md) | What could give a convincing but erroneous result? |
| [09 · Specification structure](09-specification-plan.md) | What must every later subsystem specification contain? |
| [10 · Research roadmap](10-roadmap.md) | What is the minimum coherent cell and what evidence warrants each expansion? |
| [11 · Open questions](11-open-questions.md) | Which decisions remain provisional and what evidence could change them? |
| [12 · Compartments and geometry](12-compartments.md) | Which volumes and membrane faces determine substrate availability? |
| [13 · Molecular inventory](13-inventory.md) | Which chemical forms, charges and initial measurements enter the model? |
| [14 · Reaction network](14-reactions.md) | What does each of the 102 signed transformations consume and produce? |
| [15 · Conservation laws](15-conservation.md) | Which pools can change, and which balances have been checked? |
| [16 · Thermodynamics](16-thermodynamics.md) | When can the respiratory chain sustain ATP synthesis and delivery? |
| [17 · Enzyme kinetics](17-kinetics.md) | How do local activities and enzyme capacities set reaction rates? |
| [18 · Integration and R1 audit](18-integration.md) | How are the equations coupled and which observations discriminate mechanisms? |
| [19 · Simulation engine](19-engineering.md) | How can native Rust and a browser run the same experiment independently of rendering? |
| [20 · Engineering contracts](20-engineering-contracts.md) | Which module owns each invariant, and how does evidence survive a failure? |
| [21 · GPU computation and accuracy](21-gpu-compute.md) | Which calculations can WebGPU accelerate, and how do we check their results? |

## Reading the evidence

**[M]** denotes a matched measurement. **[I]** denotes an inference, transformation or transfer. **[A]** denotes a modelling assumption or proposed decision. **[U]** denotes an unresolved quantity. The same observation can move from [M] to [I] when applied to a different strain, scale or condition. Linked sources support biological observations and established methods. Project choices, worked numerical examples and proposed acceptance tests are distinguished from those observations.

The research specification describes a targeted literature review and design. The accompanying prototypes and numerical checks are documented separately. Their results do not establish a validated whole-cell trajectory. R1 is a published benchmark, already visible to the designers. The seven archived files and their CC0 designation have been checked. Free compartment concentrations, several capacities and the basis of the published adenylate sums remain unresolved. The chemical audit does not validate a cell trajectory.

## What the first experiment can tell us

An ATP molecule can lose a phosphate and become ADP. The cell has spent energy, yet it still has the same number of adenylate molecules. Conversion of AMP to IMP has a different consequence. The purine ring stays in the cell while the adenylate count falls. These mechanisms make different predictions for the same fall in ATP.

Chapter 18 reconstructs both quantities from the [archived time series](https://doi.org/10.34894/LOOQ71). For samples with all three adenylates measured, mean energy charge starts at 0.881 and reaches 0.868 after nine minutes. The corresponding mean total falls from 10.430 to 7.732 µmol per gram dry biomass. The available cultures differ between the two times. These values describe the observations and cannot resolve the fate of the missing material.

The immediate research priority is to reconcile how AMP entered the archived sums and to constrain the unmeasured purine pools. Until then, test both measurement conventions against the same chemistry. An explanation of energy recovery needs to account for the remaining molecular inventory as well.
