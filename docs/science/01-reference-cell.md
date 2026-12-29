# 1 · Reference cell and experimental boundary

**Recommendation [A]** — Start with a respiration-competent, haploid *Saccharomyces cerevisiae* CEN.PK113-7D cell in vegetative growth. Start from a glucose-limited, aerated culture. Represent one cell at a time and compare ensembles to population assays. The first prediction concerns energy recovery after transient nutrient loss. Producing a viable daughter is a later milestone.

## Why this organism

Prioritize a perturbation with multiple readouts in the same genetic background, then coverage of the requested biology, then the number of additional boundary conditions needed. These are project judgments. The alternatives become attractive under different priorities.

| Candidate and evidence | Educational value and feasibility judgment [A] | When to choose it |
|---|---|---|
| **Budding yeast**. [Metabolic dynamics](https://www.mdpi.com/2218-1989/12/3/263), [genome assembly](https://www.ncbi.nlm.nih.gov/bioproject/393501), [organelle tomography](https://pubmed.ncbi.nlm.nih.gov/21360734/) and [integrated growth model](https://doi.org/10.1371/journal.pcbi.1013296) across several experimental contexts. | Mitochondria, nutrient control, wall, vacuolar storage and asymmetric division offer a path from energy homeostasis to inheritance. The bud makes spatial division harder. | Preferred for a single free-living eukaryote. |
| **Fission yeast, *Schizosaccharomyces pombe***. [Medial fission in a rod-shaped cell](https://doi.org/10.1371/journal.pbio.0030225) and [cell cycle proteomics](https://pubmed.ncbi.nlm.nih.gov/24763107/). | Attractive geometry for growth, size control and septation. Requires a separate metabolic and regulatory baseline for equivalent tests. | Prefer if symmetric division and size are the first scientific questions. |
| **Human hTERT-RPE1**. [Diploid assembly](https://www.nature.com/articles/s41467-025-62428-z) and [documented immortalization](https://www.cellosaurus.org/CVCL_4388). | Direct route to animal organelles, mitosis and apoptosis. Attachment, growth factors, lineage and culture history add inputs. An immortalized line is an imperfect proxy for primary tissue. | Prefer for human-specific physiology or pathology. |
| **Arabidopsis leaf mesophyll**. [Day and night metabolism](https://pmc.ncbi.nlm.nih.gov/articles/PMC5086045/) and [multi-tissue allocation](https://doi.org/10.3389/fpls.2018.00884). | Photosynthesis and photorespiration add rich bioenergetics questions, alongside light forcing, plastids and tissue exchange. Mature mesophyll is a poor starting choice for repeated vegetative division. | Prefer for a photosynthetic project. |
| **Minimal bacterium JCVI-syn3A**. [Spatial cell-cycle model](https://doi.org/10.1016/j.cell.2026.02.009). | Valuable integration benchmark. The target requires nuclear and mitochondrial compartments and the eukaryotic secretory system. | Use to study methodology. |

### Strain is part of the hypothesis

Use the [CEN.PK assembly project](https://www.ncbi.nlm.nih.gov/bioproject/393501) for sequence identity, retaining nuclear, mitochondrial and possible plasmid records separately. The [strain comparison by Nijkamp and colleagues](https://link.springer.com/article/10.1186/1475-2859-11-36) reports differences from S288C including adenylate cyclase **CYR1** and the **ENA** locus. Map S288C annotations by gene and allele. Record actual stock, respiratory competence and plasmid status before stock-specific claims. The [impaired glucose-triggered cAMP response](https://pubmed.ncbi.nlm.nih.gov/10411752/) makes reserve mobilization an especially poor candidate for unqualified transfer.

Yeast lacks respiratory complex I. Ndi1 and Nde1/2 feed electrons into ubiquinone from different sides of the inner membrane without pumping protons at that step ([respiratory evidence](https://pubmed.ncbi.nlm.nih.gov/26173916/)). A mammalian proton budget would therefore misstate ATP supply. Preserve the yeast vacuole, wall, polarized bud and yeast-specific death terminology in the [atlas](03-cellular-atlas.md). An animal extension needs separate stoichiometry, architecture, calibration and fate criteria.

## Reference experiment R1

Use the non-adapted cohort in [Minden et al., 2022, §§2.1–2.6, 4.1–4.3, Tables 1–2 and Figures 2–6](https://www.mdpi.com/2218-1989/12/3/263). This is a published benchmark. Values below retain their original mass basis. Uncertainties here are the authors’ standard deviations. Acceptance limits on simulation error need separate justification.

| Quantity | Evidence and intended use |
|---|---|
| Background and environment | Haploid prototroph, defined glucose-limited medium with ammonium, phosphate, sulfate, K, Mg, trace nutrients and vitamins. Air supplied, 30 °C, external pH 5.00, **0.3 bar overpressure**. Those are experimental settings. Their use as fixed cell boundary conditions is [A]. |
| Reference steady state | Reported dilution rate 0.101 ± 0.001 h⁻¹ [I]. The **culture** is at steady state. Individual cells may grow or bud. |
| Exchange before interruption | Glucose uptake 1.13 ± 0.01, oxygen uptake 2.52 ± 0.01 and CO₂ release 2.71 ± 0.02, all in mmol per g dry biomass per h [I, balance estimates, positive magnitudes]. Dry biomass yield 0.494 ± 0.005 g per g glucose [I]. |
| Forcing | At time zero, medium feed stops for 120 s, then resumes. Use the observed residual extracellular glucose trajectory over the first 9 min. The feed concentration and an instantaneous jump to zero would both give wrong boundary conditions. Figure 2b pools two exposure histories. Preserve that uncertainty. |
| Response to predict | The authors report a fall from 8.12 ± 0.72 to 3.56 ± 0.16 µmol ATP per g dry biomass during the interruption. This summary differs from the [archived replicate means](18-integration.md), with no ATP sample exactly at 120 s. AMP rises and adenylate energy charge later recovers while the total adenylate pool remains depressed. Track ATP, ADP and AMP separately. |
| Additional constraints | Test direction and timing of glycolytic pool changes, NADH decline and recovery, and purine intermediates. Replicate coverage varies by analyte and time. Gas transfer and measurement lag need a separate observation model. |

The published ATP response is a **known benchmark**. Freeze the model and data split before fitting. Reserve post-interruption adenylates as a within-study prediction conditional on the forcing and initial values. For an independent test, the [short glucose excess experiment](https://pmc.ncbi.nlm.nih.gov/articles/PMC1472385/) reverses perturbation direction at a different dilution rate. Reconstruct its own prehistory and medium, including ethanol co-feed. Its calculated ATP budget assumes a phosphorylation yield and cannot independently verify that yield.

## What is inside the simulation

**First boundary [A].** A finite cell exchanges matter with a prescribed, well-mixed local bath. Record each transfer even when the external concentration is clamped. Keep glucose, oxygen, CO₂, water, protons, ions, nitrogen, phosphate, sulfur, trace requirements and excreted products distinct. Use a buffered, oxygen-replete exterior for R1 and test sensitivity to unknown local dissolved oxygen. Prescribed gas pressure alone cannot fix it. Other cells and apparatus enter through measured forcing. A later finite bath must account for supply, consumption, gas transfer and outflow.

**First internal resolution [A].** Distinguish cytosol, mitochondrial matrix and the external face of the inner mitochondrial membrane. Initially allow fast exchange between intermembrane space and cytosol for specified permeants only. Keep the proton sides and the two mitochondrial membranes distinct in the transport map. Represent vacuolar stores as a bounded pool. Assign other organelles excluded volumes and aggregate demands. This reduction cannot predict cristae gradients or local reporter values.

**Initialization [A, U].** Match ensemble totals and net exchanges at balanced growth. Draw plausible cell mass, bud status, accessible water and compartment fractions jointly, subject to geometry, assay totals, redox, charge and osmolarity. Use [tomographic distributions](https://pubmed.ncbi.nlm.nih.gov/21360734/) as transferred priors [I] until matched measurements exist. Infer feasible enzyme capacities, free fractions and compartment splits as ranges. Whole-cell extraction cannot uniquely determine those splits. Start the first *lineage* experiment with a newly separated daughter, keeping the R1 population asynchronous.

**Limits of fixed geometry.** At constant specific growth equal to the reported dilution rate, exponential growth over 9 min would add about 1.5% dry mass [I, exp(0.101 × 9/60) − 1]. This scale check motivates a fixed-geometry comparison for R1. It neither bounds fast osmotic volume changes nor licenses deletion of biosynthetic demand. Track biomass incorporation and the assay denominator even during that comparison. Relax the approximation if it materially changes the prediction.

Exclude sustained anoxia, meiosis, mating, spores, community ecology, tissue mechanics and host responses from initial validity. Oxygen removal raises separate sterol and lipid supply questions, with [strain-dependent anaerobic growth evidence](https://pubmed.ncbi.nlm.nih.gov/31425603/). The roadmap states when each prediction becomes defensible.
