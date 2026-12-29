# 14 · Balanced reaction and transport network

**Design [A].** The following tables specify the sparse stoichiometric matrix for a short carbon perturbation. They preserve explicit chemical protons, water, phosphate, nucleotide and redox partners. Their coverage is intentionally smaller than [Yeast9](https://doi.org/10.1038/s44320-024-00060-7). All nonzero entries in each internal column are given, including the energetic cost of exchange. Growth beyond the represented chemistry requires measured boundary flows or the additional synthesis reactions defined in §14.8.

**Reading the tables.** In each row subtract reactants and add products with the indicated coefficients. A blank coefficient means one. The arrow defines positive extent in mol of the written reaction. It does not assert irreversibility. The domain column supplies a default. A suffix overrides it, so ATP.m is matrix ATP and H.p is a proton on the intermembrane side. The [dictionary](13-inventory.md) supplies formulae and charge. In F1 merge the specified p solutes with c after assigning sides. Q.i and QH2.i belong to the inner membrane. CytO.p and CytR.p remain separate face states. For W05 one event is a complete rotation. The rate of ATP formation there is three times its extent rate.

## 14.1 Entry, glycolysis and pyruvate fates

The [yeast glycolysis map](https://pathway.yeastgenome.org/YEAST/NEW-IMAGE?object=GLYCOLYSIS), [kinetic reconstruction](https://doi.org/10.1016/j.ymben.2023.03.005), [ethanol metabolism](https://pathway.yeastgenome.org/YEAST/NEW-IMAGE?object=PWY3O-4300) and [Yeast9 v9.0.0](https://github.com/SysBioChalmers/yeast-GEM/blob/v9.0.0/model/yeast-GEM.xml) constrain this selection. Each flux is shared across competing processes. Never add a second net glucose-to-ATP reaction.

| ID | Domain | Signed transformation | Process |
|---|---|---|---|
| G00 | c | Glc.e → Glc | Hxt transport |
| G01 | c | Glc + ATP → G6P + ADP + H | Hexokinases and glucokinase |
| G02 | c | G6P → F6P | Isomerase |
| G03 | c | F6P + ATP → FBP + ADP + H | Phosphofructokinase |
| G04 | c | FBP → GAP + DHAP | Aldolase |
| G05 | c | DHAP → GAP | Triose isomerase |
| G06 | c | GAP + Pi + NADox → BPG + NADH + H | GAP dehydrogenase |
| G07 | c | BPG + ADP → PG3 + ATP | Phosphoglycerate kinase |
| G08 | c | PG3 → PG2 | Mutase |
| G09 | c | PG2 → PEP + W | Enolase |
| G10 | c | PEP + ADP + H → Pyr + ATP | Pyruvate kinase |
| F01 | c | Pyr + H → Ald + CO2 | Pyruvate decarboxylase |
| F02 | c | Ald + NADH + H → EtOH + NADox | Alcohol dehydrogenase |
| F03 | c | Ald + NADPox + W → Ac + NADPH + 2 H | NADP-dependent aldehyde oxidation |
| F04 | c | Ac + ATP + CoA → AcCoA + AMP + PPi | Acetyl-CoA synthetase |
| F05 | c | DHAP + NADH + H → GroP + NADox | Glycerol phosphate dehydrogenase |
| F06 | c | GroP + W → Gro + Pi | Glycerol phosphatase |

Keep cytosolic AcCoA distinct from mitochondrial AcCoA. F04 produces AMP and diphosphate. Its energetic burden differs from hydrolysis to ADP. F05 competes with glycolysis for a triose and with F02 for cytosolic reducing power. Ethanol use and secretion share the signed F02 and exchange fluxes.

## 14.2 Pentose phosphates and reserves

Use the [yeast pentose phosphate map](https://www.kegg.jp/pathway/sce00030), [trehalose pathway](https://pathway.yeastgenome.org/YEAST/NEW-IMAGE?object=TRESYN-PWY&type=PATHWAY), [storage cycling model](https://www.mdpi.com/2218-1989/13/1/88) and [nucleotide diphosphate kinase](https://www.uniprot.org/uniprot/P36010). P01–P03 generate two NADPH per G6P oxidized. P04–P08 allow pentose carbon to return to glycolysis.

| ID | Domain | Signed transformation | Process |
|---|---|---|---|
| P01 | c | G6P + NADPox → Lac6 + NADPH + H | Glucose 6-phosphate dehydrogenase |
| P02 | c | Lac6 + W → PG6 + H | Lactone hydrolysis |
| P03 | c | PG6 + NADPox → Ru5 + CO2 + NADPH | Oxidative decarboxylation |
| P04 | c | Ru5 → R5 | Isomerase |
| P05 | c | Ru5 → X5 | Epimerase |
| P06 | c | X5 + R5 → GAP + S7 | Transketolase |
| P07 | c | S7 + GAP → F6P + E4 | Transaldolase |
| P08 | c | X5 + E4 → F6P + GAP | Transketolase |
| S01 | c | G6P → G1P | Phosphoglucomutase |
| S02 | c | G1P + UTP + H → UDG + PPi | UDP-glucose activation |
| S03 | c | UDG + G6P → T6P + UDP + H | Trehalose phosphate synthesis |
| S04 | c | T6P + W → Tre + Pi | Phosphatase |
| S05 | c | Tre + W → 2 Glc | Trehalase |
| S06 | c | UDG → Gly + UDP + H | Glycogen elongation |
| S07 | c | Gly + Pi → G1P | Glycogen phosphorolysis |
| S08 | c | UDP + ATP → UTP + ADP | UTP regeneration |
| S09 | c | PPi + W → 2 Pi + H | Inorganic pyrophosphatase |

S06–S07 assume pre-existing chains and accessible ends [A]. They omit initiation, branching, hydrolytic debranching and granule geometry. Net storage can remain flat while synthesis and breakdown consume ATP. Share the capacity of transketolase between P06 and P08 and of nucleotide diphosphate kinase between S08 and R09.

## 14.3 Nitrogen and purine redistribution

[Walther et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC2824524/), [yeast salvage pathways](https://pathway.yeastgenome.org/YEAST/NEW-IMAGE?object=PWY3O-1&orgids=YEAST), [Pgm3](https://www.sciencedirect.com/science/article/pii/S0014579312007648) and [nitrogen metabolism](https://pmc.ncbi.nlm.nih.gov/articles/PMC3296254/) motivate this specific route. Its turnover during R1 is a question to test. The return through adenylosuccinate uses aspartate and GTP.

| ID | Domain | Signed transformation | Process |
|---|---|---|---|
| R01 | c | 2 ADP → ATP + AMP | Adenylate kinase |
| R02 | c | AMP + H + W → IMP + NH4 | AMP deaminase |
| R03 | c | IMP + W → Ino + Pi | IMP phosphatase |
| R04 | c | Ino + Pi → Hx + R1P | Purine nucleoside phosphorylase |
| R05 | c | R1P → R5 | Phosphoribomutase |
| R06 | c | R5 + ATP → PRPP + AMP + H | PRPP synthetase |
| R07 | c | Hx + PRPP → IMP + PPi | Hypoxanthine salvage |
| R08 | c | IMP + Asp + GTP → ASuc + GDP + Pi + 2 H | Adenylosuccinate synthase |
| R09 | c | GDP + ATP → GTP + ADP | GTP regeneration |
| R10 | c | ASuc → AMP + Fum | Adenylosuccinate lyase |
| N01 | c | CO2 + W → Bic + H | Carbon dioxide hydration and ionization |
| N02 | c | Pyr + Bic + ATP → OAA + ADP + Pi + H | Pyruvate carboxylase |
| N03 | c | OAA + NADH + H → Mal + NADox | Cytosolic malate dehydrogenase |
| N04 | c | AKG.m + Mal.p → AKG.p + Mal.m | Oxodicarboxylate exchange |
| N05 | c | AKG + NH4 + NADPH + H → Glu + NADPox + W | Reductive amination |
| N06 | c | Glu + OAA → Asp + AKG | Aspartate aminotransferase |
| N07 | c | Fum + W → Mal | Cytosolic fumarase |

The malate exchange N04 is a candidate [A]. [Reconstituted yeast carriers](https://pubmed.ncbi.nlm.nih.gov/11013234/) accept malate less effectively than some alternative counter-substrates. Treat rate, transport dominance and the associated carbon split as unresolved. Purine synthesis from scratch, alternative ammonia assimilation, RNA turnover and matrix adenylate kinase are excluded until separately balanced.

## 14.4 Matrix carbon oxidation

These columns follow [pyruvate carrier evidence](https://www.vetmeduni.ac.at/fileadmin/v/biophysik/Tavoulari_2019.pdf), [Yeast9](https://github.com/SysBioChalmers/yeast-GEM/blob/v9.0.0/model/yeast-GEM.xml) and the [ADP-forming succinyl-CoA ligase](https://pathway.yeastgenome.org/YEAST/NEW-IMAGE?object=EC-6.2.1.5&type=EC-NUMBER). Use one proton per pyruvate as a testable coupling assumption [A]. T04 cancels the intermediate cis-aconitate and bound water over a complete isomerization.

| ID | Domain | Signed transformation | Process |
|---|---|---|---|
| T01 | m | Pyr.p + H.p → Pyr + H | Pyruvate carrier |
| T02 | m | Pyr + CoA + NADox → AcCoA + CO2 + NADH | Pyruvate dehydrogenase |
| T03 | m | AcCoA + OAA + W → Cit + CoA + H | Citrate synthase |
| T04 | m | Cit → Icit | Aconitase |
| T05 | m | Icit + NADox → AKG + CO2 + NADH | NAD-dependent isocitrate oxidation |
| T06 | m | AKG + CoA + NADox → SucCoA + CO2 + NADH | 2-Oxoglutarate dehydrogenase |
| T07 | m | SucCoA + ADP + Pi → Succ + CoA + ATP | Succinyl-CoA ligase |
| T08 | m | Succ + Q.i → Fum + QH2.i | Succinate dehydrogenase |
| T09 | m | Fum + W → Mal | Hydration |
| T10 | m | Mal + NADox → OAA + NADH + H | Malate dehydrogenase |

T08 belongs to both the cycle and respiratory chain. Record it once. T03–T10 at equal extents regenerate OAA. During withdrawal of intermediates, the rates need not be equal. N02–N04 provide one replenishment route. No yield per pyruvate can be imposed when carbon is diverted.

## 14.5 Respiratory work and oxidative phosphorylation

The [yeast NADH dehydrogenases](https://pubmed.ncbi.nlm.nih.gov/26173916/), [quinone cycle](https://pmc.ncbi.nlm.nih.gov/articles/PMC9777548/), [cytochrome oxidase reaction](https://www.rhea-db.org/rhea/11436), [rotor structure](https://doi.org/10.1038/nsmb.2284) and [carrier energetics](16-thermodynamics.md) determine the idealized stoichiometry. W04 uses one whole oxygen molecule. W03 transfers two electrons per extent. Use two W03 per W04 for a stationary cytochrome pool.

| ID | Domain | Signed transformation | Process |
|---|---|---|---|
| W01 | m | NADH + H + Q.i → NADox + QH2.i | Ndi1 |
| W02 | p | NADH + H + Q.i → NADox + QH2.i | Nde1/2 |
| W03 | m | QH2.i + 2 CytO.p + 2 H → Q.i + 2 CytR.p + 4 H.p | Complex III |
| W04 | m | 4 CytR.p + O2 + 8 H → 4 CytO.p + 2 W + 4 H.p | Complex IV |
| W05 | m | 3 ADP + 3 Pi + 10 H.p → 3 ATP + 3 W + 7 H | ATP synthase rotation |
| W06 | m | ATP + ADP.p → ADP + ATP.p | AAC |
| W07 | m | Pi.p + 2 H.p → Pi + 2 H | Phosphate carrier |
| W08 | m | H.p → H | Inner membrane leak |

W05 consumes three chemical matrix protons while ten arrive through the rotor. Net H production in the matrix is seven. Its inward charge is **ten**, after including nucleotide and phosphate charge changes. W07 transfers two **reference proton equivalents** with divalent Pi and has zero net current. Do not assign H pumping to W01 or W02.

## 14.6 Work, redox defence and external exchange

Choose one proton per plasma membrane ATP and two per vacuolar ATP as illustrative coupling tests [A]. [Pma1 regulation](https://pubmed.ncbi.nlm.nih.gov/7642655/) and [vacuolar pump measurements](https://pmc.ncbi.nlm.nih.gov/articles/PMC1303676/) argue against universal effective ratios. D01–D02 incorporate the proton released by ATP hydrolysis. The formal transported count is recovered by adding hydrolysis and transport before cancelling common terms.

| ID | Domain | Signed transformation | Process |
|---|---|---|---|
| D01 | c | ATP + W → ADP + Pi + H.e | Pma1 |
| D02 | c | ATP + W + H → ADP + Pi + 2 H.v | Vacuolar ATPase |
| D03 | c | ATP + W → ADP + Pi + H | Residual cytosolic work |
| D04 | m | ATP + W → ADP + Pi + H | Residual matrix work |
| D05 | c | GSSG + NADPH + H → 2 GSH + NADPox | Glutathione reductase |
| D06 | c | 2 GSH + Per → GSSG + 2 W | Effective peroxide demand |
| D07 | c | NADH + H + O2 → NADox + Per | Optional oxidant source |
| D08 | c | Ac + H → Ha | Weak acid association |
| E01 | c | O2.e → O2 | Dissolved oxygen entry |
| E02 | m | O2.p → O2 | Matrix oxygen entry |
| E03 | m | CO2 → CO2.p | Matrix carbon dioxide exit |
| E04 | c | CO2 → CO2.e | Carbon dioxide release |
| E05 | c | EtOH → EtOH.e | Ethanol exchange |
| E06 | c | Gro → Gro.e | Glycerol exchange |
| E07 | c | Ha → Ha.e | Neutral acid exchange |
| E08 | c | NH4.e → NH4 | Effective ammonium import |
| E09 | c | Pi.e + 3 H.e → Pi + 3 H | Proton-linked phosphate uptake |

D05–D07 constitute a sensitivity branch [A]. D07 is an effective electron loss upstream of respiration, without a claim about the enzyme or site. D06 is a net chemical equivalent. Yeast has overlapping [thioredoxin and glutathione systems](https://pubmed.ncbi.nlm.nih.gov/19951944/). Disable D07 in the baseline and avoid any quantitative ROS prediction. E08 models one charge entering with nitrogen [A]. E09 tests uptake of dihydrogen phosphate with two additional protons, one net positive charge [A]. [Pho84 evidence](https://pubmed.ncbi.nlm.nih.gov/9693717/) supports proton coupling. The carrier mix and actual stoichiometry for R1 remain [U]. Vary the complete carrier event, including its electrical cost, when testing alternatives.

## 14.7 Finite stores, passive paths and rapid equilibria

These columns make boundary assumptions explicit. Enable only paths with an assigned permeability or capacity. K and Cl stand for candidate passive conductances [A]. Active ion transport requires separate coupled events. The optional V09–V10 reduction follows [VTC-dependent polymerization](https://www.uniprot.org/uniprot/P47075) and keeps terminal groups fixed. Keep both off for the frozen-store baseline. A vacuolar Pi export mechanism and its counterions must be identified before attributing cytosolic Pi recovery to that store.

| ID | Domain | Signed transformation | Process |
|---|---|---|---|
| V01 | c | H.e → H | Plasma membrane leak |
| V02 | c | H.v → H | Vacuolar leak |
| V03 | c | K.e → K | K conductance |
| V04 | c | Cl.e → Cl | Anion conductance |
| V05 | c | K → K.v | Vacuolar K conductance |
| V06 | c | Cl → Cl.v | Vacuolar anion conductance |
| V07 | c | W.e → W | External water |
| V08 | c | W → W.v | Vacuolar water |
| V09 | c | ATP → ADP + Poly.v | Storage increment |
| V10 | v | Poly + W → Pi + H | Terminal cleavage |
| V11 | m | W.p → W | Matrix water |
| B01 | c | Bf + H → HBf | Cytosolic buffering |
| B02 | m | Bf + H → HBf | Matrix buffering |
| B03 | v | Bf + H → HBf | Vacuolar buffering |
| B04 | c | Mg + ATP → MgATP | Cytosolic Mg association |
| B05 | m | Mg + ATP → MgATP | Matrix Mg association |

B01–B05 are a minimal binding basis. Use equilibrium constraints or explicit kinetics, never both. For prediction beyond the fixed-buffer approximation add measured protonation and metal binding for ADP, phosphate and other ligands per [§16.2](16-thermodynamics.md). In F1 record the implied water exchange required by clamped solvent volumes. In F2 solve the flow using water chemical potentials and pressure as in [§5.4](05-mathematical-framework.md).

## 14.8 The remaining cell is an explicit boundary

The chemistry above cannot synthesize a whole growing cell. For each unmodelled use, transfer the **same reference species** from the reacting domain to a residual inventory with identical formula and charge. Examples include Glu for protein, R5 for nucleotides, UDG for wall precursors and AcCoA for lipids. Return coproducts such as CoA or UDP only through a separately balanced transformation. Reserve existing RNA, protein and lipid masses and all unmeasured coproducts in that inventory. Its internal composition and replenishment during R1 are [U].

Define each port by its signed extent $b_i$ in mol s⁻¹, measurement or bound, compartment, energy cost, returned species and fate. These transfers partition biochemical responsibility **within** a compartment. They create no membrane current. The receiving inventory is finite and part of elemental, charge and dry-mass accounting. Transferring existing molecules between inventories does not create dry mass. Any postulated incorporation must also obey the measured net uptake budget. With no measured port set, run the closed-port case as a consistency test and bracket alternative demands. A residual store cannot serve as an unlimited source of ATP, purines or carbon.

D03 and D04 pay aggregate ATP costs only for omitted work. Adding an explicit pump or polymerization cost removes its previous allocation. Test feed interruption only over the interval for which these approximations are supported. The reduced columns alone cannot establish balanced long-term growth.
