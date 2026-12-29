# 4 · Cellular subsystem dependency graph

**Read each arrow as a dependence of the destination on the source.** A two-ended arrow indicates feedback or reciprocal exchange. The label names the main interaction. Some influences are mediated through another system. For example, the environment affects glucose metabolism through transport. An arrow never authorizes a second copy of a chemical flux.

![Selected exchanges among the fifteen systems, described in the table below](dependencies.svg)

*Figure 1.* Selected paths through the proposed model [A]. Blue groups physical systems, green groups metabolism, violet groups information and the cell cycle, and amber groups turnover and fate. The table adds longer-range dependencies. The common accounting rules below apply throughout.

## Incoming dependencies and outputs

Each row expands the graph by naming upstream systems. The linked atlas entries give the biological evidence. The split into modules, choices of shared variables and feedback approximations are proposals. A dependency can be a concentration, a physical constraint, a molecular transfer or a change in a rate law.

| System | Principal inputs from other systems | Effect on the rest of the cell |
|---|---|---|
| [A01 Environment](03-cellular-atlas.md#a01) | External forcing, A03 transport, A04–05 products, A15 leakage | Supplies substrate activities, gas and ionic conditions. A prescribed bath disables feedback on bath concentration. |
| [A02 Geometry](03-cellular-atlas.md#a02) | A03 water and pressure, A06 wall material, A12–14 delivery and deformation | Defines accessible volumes, areas, excluded space, crowding and mechanical resistance. |
| [A03 Membranes](03-cellular-atlas.md#a03) | A01–02 gradients and area, A04–05 ATP, A06 lipids, A08 regulation, A12 transporter placement | Establishes uptake, electrical work, pH, volume and calcium signals. |
| [A04 Carbon](03-cellular-atlas.md#a04) | A01 via A03, A05 redox capacity, A06 demand, A07 cofactors, A08 control | Allocates carbon to ATP production, reserves, fermentation, mitochondrial substrates and biosynthesis. |
| [A05 Mitochondria](03-cellular-atlas.md#a05) | A01 oxygen, A03 exchange, A04 substrates, A06–07 cofactors and lipids, A10–12 import and turnover | Supplies ATP, precursor and redox fluxes. Potential constrains import. Damage feeds A15. |
| [A06 Biosynthesis](03-cellular-atlas.md#a06) | A03–05 nutrient, precursor and ATP supply, A07 reducing power, A11–12 salvage | Supplies monomers, lipids, cofactors and wall precursors. Sequesters mass in polymers and storage. |
| [A07 Redox](03-cellular-atlas.md#a07) | A03 metals, A04–06 production and use, A11 and A15 repair demands | Sets local donor availability, detoxification capacity and redox signals. |
| [A08 Signalling](03-cellular-atlas.md#a08) | A01–04 nutrients, turgor and pH, A07 redox, A09–11 stress, A15 damage | Modulates transport, allocation, transcription, turnover, polarity and cycle entry with finite latency. |
| [A09 Genome](03-cellular-atlas.md#a09) | A06 nucleotides, A10–11 machinery, A13–14 spindle and licensing, A15 lesions | Changes gene dosage and checkpoint state. Replication and repair consume substrates. |
| [A10 Expression](03-cellular-atlas.md#a10) | A04–06 energy and monomers, A08–09 regulatory and template states, A11 quality control | Generates RNA, ribosomes and proteins. Enzymes return catalytic capacity to every metabolic system. |
| [A11 Quality control](03-cellular-atlas.md#a11) | A04–05 ATP, A07 redox, A10 nascent chains, A12 disposal, A14–15 turnover cues | Governs active enzyme fraction, regulator lifetime, recycled monomers and aggregate load. |
| [A12 Trafficking](03-cellular-atlas.md#a12) | A03 gradients, A06 membrane material, A08 and A11 cargo decisions, A13 tracks | Moves proteins, lipids, ions and lumenal cargo, recycles organelles, supplies growing surfaces. |
| [A13 Mechanics](03-cellular-atlas.md#a13) | A02 loads, A04–05 energy, A08 polarity, A12 cargo, A14 cycle state | Supplies directed transport, spatial force, spindle position and bud-neck geometry. |
| [A14 Growth and division](03-cellular-atlas.md#a14) | A02 size, A06 incorporation, A08–09 signals and checkpoints, A10–13 machinery | Changes demand, surface area, dosage, partition and lineage identity. |
| [A15 Damage and fate](03-cellular-atlas.md#a15) | A03 integrity, A05 and A07 oxidant burden, A08–12 response and repair, A14 history | Changes active capacity, loss through leakage, arrest and prospects for recovery. |

## Coupling rules [A]

1. **Matter and charge.** Identify a molecular form by chemical identity, compartment and state. One stoichiometric column transfers it between sides of a membrane. A03 records plasma membrane transport, A05 mitochondrial transport and A12 vesicle transfer. Other modules read the resulting amounts. If the same pump changes voltage and pH, both updates follow the same signed transfer.
2. **Chemical work.** A04 and A05 supply compartment-specific ATP. Each user proposes a reaction including its products. Shared balances determine the realized rates simultaneously. Aggregate ATP hydrolysis covers only unrepresented demand. Every promotion to explicit transport, synthesis or repair retires that portion of the aggregate demand and triggers a new fit.
3. **Information.** A08 can change an enzyme's activity without consuming it. A phosphorylation that causes this change must debit its donor and move the target between modification states. A gene copy is a template. Ribosomes, polymerases and chaperones bound to one client are unavailable to others.
4. **Mechanical work.** A02 defines area and load. A13 returns displacements and forces. A12 supplies material for irreversible surface expansion. Deformation changes transport area, membrane capacitance, concentrations and spatial rates together. Motor work must be supported by nucleotide turnover.
5. **Partition.** A14 creates two inventories from one. Subtract each inherited amount once, keep chromosomes and organelles discrete where required, and account for residual extracellular material. Maintain the discharged daughter's inventory even when only the mother is followed.

## Loops to test before increasing detail

| Coupled question | Mechanistic alternatives and discriminating evidence |
|---|---|
| Can more glucose transiently impair energy supply? | ATP investment, phosphate sequestration, lower glycolysis and reserve cycling can produce different outcomes for the same steady state. Compare sugar phosphate, ATP and regrowth time courses ([Van Heerden et al.](https://doi.org/10.1126/science.1245114)). |
| Can energy charge recover with less ATP available? | Distinguish adenylate interconversion from purine diversion and re-entry. Measure total adenylates and IMP/inosine alongside the ratio ([R1](https://www.mdpi.com/2218-1989/12/3/263), [Walther et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC2824524/)). |
| Can a pump maintain the pH required for its own ATP supply? | ATP drives proton extrusion. pH and voltage change transport and metabolism. Compare cytosolic pH, potassium and voltage under the same perturbation ([yeast cation model](https://pmc.ncbi.nlm.nih.gov/articles/PMC4729481/)). |
| Does volume recover because of glycerol retention or synthesis? | Turgor loss, Hog1 activation, altered glycerol flux and water recovery close a loop. Joint volume, glycerol and Hog1 observations constrain different steps ([Muzzey et al.](https://doi.org/10.1016/j.cell.2009.04.047)). |
| How does the cell build the machinery needed for growth? | Capacity depends on ribosomes and membrane occupancy, which themselves require biosynthesis. Compare a fixed proteome with resource allocation using held-out protein fractions, respiration and size distributions ([pcYeast](https://doi.org/10.1038/s41467-022-28467-6), [iMeGroCy-2](https://doi.org/10.1371/journal.pcbi.1013296)). |
| Why might recovery fail? | A decline in respiratory function may constrain repair, or damage may accumulate independently of supply. Track integrity, damage markers and regrowth after relief. A low energy state alone cannot distinguish these hypotheses ([yeast death guidelines](https://doi.org/10.15698/mic2018.01.607)). |

These are hypotheses to discriminate. Oscillations, thresholds, hysteresis, ageing and death qualify as emergent predictions only when they persist under numerical refinement, parameter uncertainty and an appropriate independent test. A prescribed switch can serve as a labelled baseline.
