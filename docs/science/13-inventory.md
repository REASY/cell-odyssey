# 13 · Molecular inventory and initial observations

**Scope.** These are the chemical coordinates for the [R1 reaction network](14-reactions.md), with the [physical volumes](12-compartments.md) kept separate from the amounts. An inventory entry specifies identity. Its abundance, binding, localization and experimental recovery need separate evidence.

## 13.1 What constitutes one state

Identify a chemical state by token, domain and binding or modification class. Record $n$ in mol, $z$ as charge number and formula as atoms per molecule. Use free dissolved amounts for activities, totals for extraction and amounts per area or fractions for surface carriers. A reaction transfers one chemical reference form. Rapid binding and acid equilibria then redistribute forms while conserving their components. A total and its free fraction are never two spendable pools.

| Domain | Meaning and concentration denominator [A] |
|---|---|
| e | Adjacent medium with prescribed activities and signed cumulative imports. Excluded from the cell extract. |
| c | Soluble cytosolic species use $W_c$. Use $W_c+W_p$ for those shared with the intermembrane space. |
| p | For R1 pool ATP, ADP, AMP, Pi, H, NADox, NADH, Pyr, Mal, AKG, O2, CO2, W and mobile counterions at this face with c [A]. Keep cytochrome c as two finite redox states at p. Its inventory is independent of the pooled solvent approximation. |
| m | Dissolved matrix species use $W_m$. The inner membrane carrier Q uses its own membrane inventory, designated i. |
| v | Vacuole uses $W_v$. Separate free phosphate from polymerized units. Binding capacity and releasable fraction are [U]. |

**Provenance.** The formula and charge columns below transcribe specific entries in the [Yeast9 v9.0.0 SBML file](https://github.com/SysBioChalmers/yeast-GEM/blob/v9.0.0/model/yeast-GEM.xml) [I, identity mapping to this stock]. Each four-digit key denotes the suffix of an SBML species identifier, for example 0434 is M_s_0434. Keys identify representative forms even where the same formula occurs on both sides of a membrane. Locations in the reaction catalogue supersede source locations for this reduction. See [Yeast9](https://doi.org/10.1038/s44320-024-00060-7) and [Rhea's participant conventions](https://www.rhea-db.org/help/reaction-participant). These are reference ions for balancing. The dominant form may differ by compartment.

## 13.2 Chemical dictionary

The tables use plain chemical formulae to make elemental sums reproducible. Each grouped entry gives one formula **per** listed token, with source keys in token order.

### Solvent, nutrients and nucleotide carriers

| Token | Chemical identity | Formula | z | Key |
|---|---|---|---:|---|
| W | Water | H2O | 0 | 0803 |
| H | Proton | H | 1 | 0794 |
| O2 | Oxygen | O2 | 0 | 1275 |
| CO2 | Dissolved carbon dioxide | CO2 | 0 | 0456 |
| Bic | Bicarbonate | CHO3 | -1 | 0445 |
| NH4 | Ammonium | H4N | 1 | 0419 |
| Pi | Hydrogen phosphate | HO4P | -2 | 1322 |
| PPi | Hydrogen diphosphate | HO7P2 | -3 | 0633 |
| ATP | Adenosine triphosphate | C10H12N5O13P3 | -4 | 0434 |
| ADP | Adenosine diphosphate | C10H12N5O10P2 | -3 | 0394 |
| AMP | Adenosine monophosphate | C10H12N5O7P | -2 | 0423 |
| GTP | Guanosine triphosphate | C10H12N5O14P3 | -4 | 0785 |
| GDP | Guanosine diphosphate | C10H12N5O11P2 | -3 | 0739 |
| UTP | Uridine triphosphate | C9H11N2O15P3 | -4 | 1559 |
| UDP | Uridine diphosphate | C9H11N2O12P2 | -3 | 1538 |
| NADox | Oxidized NAD | C21H26N7O14P2 | -1 | 1198 |
| NADH | Reduced NAD | C21H27N7O14P2 | -2 | 1203 |
| NADPox | Oxidized NADP | C21H25N7O17P3 | -3 | 1207 |
| NADPH | Reduced NADP | C21H26N7O17P3 | -4 | 1212 |

### Sugar, fermentation and storage species

| Token | Chemical identity | Formula | z | Key |
|---|---|---|---:|---|
| Glc | D-glucose | C6H12O6 | 0 | 0563 |
| G6P, F6P, G1P | Glucose 6-, fructose 6-, glucose 1-phosphate | C6H11O9P | -2 | 0568, 0557, 0567 |
| FBP | Fructose 1,6-bisphosphate | C6H10O12P2 | -4 | 0555 |
| GAP, DHAP | Glyceraldehyde 3- and dihydroxyacetone phosphate | C3H5O6P | -2 | 0764, 0629 |
| BPG | 1,3-bisphosphoglycerate | C3H4O10P2 | -4 | 0075 |
| PG3, PG2 | 3- and 2-phosphoglycerate | C3H4O7P | -3 | 0260, 0188 |
| PEP | Phosphoenolpyruvate | C3H2O6P | -3 | 1360 |
| Pyr | Pyruvate | C3H3O3 | -1 | 1399 |
| Ald | Acetaldehyde | C2H4O | 0 | 0359 |
| EtOH | Ethanol | C2H6O | 0 | 0680 |
| Ac | Acetate | C2H3O2 | -1 | 0362 |
| GroP | Glycerol 3-phosphate | C3H7O6P | -2 | 0767 |
| Gro | Glycerol | C3H8O3 | 0 | 0765 |
| Lac6 | 6-Phosphogluconolactone | C6H9O9P | -2 | 0335 |
| PG6 | 6-Phosphogluconate | C6H10O10P | -3 | 0340 |
| Ru5, R5, X5, R1P | Ribulose, ribose, xylulose 5-phosphate and ribose 1-phosphate | C5H9O8P | -2 | 0577, 1408, 0581, 0415 |
| S7 | Sedoheptulose 7-phosphate | C7H13O10P | -2 | 1427 |
| E4 | Erythrose 4-phosphate | C4H7O7P | -2 | 0551 |
| UDG | UDP-glucose | C15H22N2O17P2 | -2 | 1543 |
| T6P | Trehalose 6-phosphate | C12H21O14P | -2 | 0409 |
| Tre | Trehalose | C12H22O11 | 0 | 1520 |
| Gly | Glycogen residue in glucose equivalents | C6H10O5 | 0 | 0773 |

### Respiration, nitrogen, salvage and defence

| Token | Chemical identity | Formula | z | Key |
|---|---|---|---:|---|
| CoA | Free coenzyme A | C21H32N7O16P3S | -4 | 0532 |
| AcCoA | Acetyl-CoA | C23H34N7O17P3S | -4 | 0376 |
| SucCoA | Succinyl-CoA | C25H35N7O19P3S | -5 | 1464 |
| OAA | Oxaloacetate | C4H2O5 | -2 | 1273 |
| Cit, Icit | Citrate and isocitrate | C6H5O7 | -3 | 0524, 0941 |
| AKG | 2-Oxoglutarate | C5H4O5 | -2 | 0182 |
| Succ | Succinate | C4H4O4 | -2 | 1460 |
| Fum | Fumarate | C4H2O4 | -2 | 0727 |
| Mal | Malate | C4H4O5 | -2 | 0068 |
| Q | Ubiquinone-6 | C39H58O4 | 0 | 1537 |
| QH2 | Ubiquinol-6 | C39H60O4 | 0 | 1535 |
| Glu | Glutamate | C5H8NO4 | -1 | 0991 |
| Asp | Aspartate | C4H6NO4 | -1 | 0973 |
| IMP | Inosine monophosphate | C10H11N4O8P | -2 | 0849 |
| Ino | Inosine | C10H12N4O5 | 0 | 0856 |
| Hx | Hypoxanthine | C5H4N4O | 0 | 0843 |
| PRPP | Phosphoribosyl diphosphate | C5H8O14P3 | -5 | 1386 |
| ASuc | Adenylosuccinate | C14H14N5O11P | -4 | 0393 |
| GSH | Reduced glutathione | C10H16N3O6S | -1 | 0750 |
| GSSG | Glutathione disulfide | C20H30N6O12S2 | -2 | 0754 |
| Per | Hydrogen peroxide | H2O2 | 0 | 0837 |

## 13.3 Additional reference forms and unresolved inventories

- **Cytochrome c.** Use CytO and CytR for the same carrier scaffold in the oxidized and reduced states. Relative charges are +1 and 0 [A], respectively, with identical nuclei. This convention represents the one-electron change in [Rhea 11436](https://www.rhea-db.org/rhea/11436). Its common background charge must be included in initial fixed charge. Yeast9 entries 0709 and 0710 use a different hydrogen convention. Importing their formulas unchanged would change the proton budget here.
- **Mobile ions.** K, Na, Cl and Mg denote K⁺, Na⁺, Cl⁻ and Mg²⁺. Use charge numbers +1, +1, −1 and +2 [chemical definitions]. In particular, Yeast9 records 1373 and 1374 use charge zero for potassium. Use the ionic charge for transport as in [yeast cation physiology](https://pmc.ncbi.nlm.nih.gov/articles/PMC3583992/). Ha denotes undissociated acetic acid, C2H4O2, charge 0, formed from Ac and H.
- **Buffers and polymers.** Bf and HBf denote a conserved buffer group and its conjugate acid with charges −1 and 0 [A]. The latter contains one extra H. MgATP contains one Mg and one ATP reference ion with net charge −2. Include analogous binding terms wherever a chemical or assay model uses them. Poly denotes one additional internal polyphosphate residue, PO3⁻, from condensation of Pi with a chain end. Preserve chain ends and associated cations separately. Gly is an internal residue, not a free osmotic particle. Chain numbers, sequestered metals and accessible ends are [U].
- **Catalysts and structure.** Keep the total and active enzyme amounts, binding site occupancy, membrane area, inaccessible fractions and excluded organelle contributions separate. A constant enzyme capacity is a short-window approximation [A]. Bound FAD, lipoate and metal centres inside lumped enzyme cycles return to their initial states per completed turnover. A blocked partial cycle or cofactor depletion requires explicit intermediate states. No free FADH₂ pool is credited for succinate oxidation.
- **Outside the reacting subset.** Include biomass already present, other nucleotide and amino acid pools, wall material, unrepresented salts, fixed charge and macromolecular osmotic effects in the initial accounting. Use a chemically specified exchange for any change to those pools. The limited model cannot infer sulfur assimilation, long-term synthesis of organelles, mitochondrial NADPH supply or the abundance of every bound ion from short metabolite traces.

## 13.4 What the starting measurements actually constrain

The following values come from the [Minden V1 deposit](https://doi.org/10.34894/LOOQ71), files for Figures 4, 5 and 6a, filtered to **non-adapted, time in seconds = 0**. Individual assay entries are [M]. The means and sample SDs below are recalculations [I] in µmol per g dry biomass, rounded for display. They are initial observation constraints for this experiment. They do not define species-wide physiological ranges or free concentrations. Replicate counts apply in token order.

| Observable | Mean ± sample SD | Available replicates |
|---|---|---|
| ATP, ADP, AMP | 8.233 ± 0.987, 1.968 ± 0.299, 0.270 ± 0.031 | 2, 3, 3 |
| IMP, Ino, Hx | 0.0341 ± 0.0016, 0.0174 ± 0.0014, 0.0124 ± 0.0043 | 3, 2, 3 |
| NADox, NADH | 3.635 ± 0.135, 0.172 ± 0.028 | 2, 2 |
| NADPox, NADPH | 0.1581 ± 0.0001, 0.1813 ± 0.0274 | 2, 2 |
| G6P, G1P + F6P, FBP | 8.146 ± 0.900, 1.794 ± 0.167, 0.616 ± 0.077 | 3, 3, 2 |
| PG6, pentose phosphate group | 0.685 ± 0.082, 0.531 ± 0.015 | 2, 3 |
| T6P, Tre, UDG | 0.210 ± 0.016, 143.90 ± 12.00, 3.102 ± 0.281 | 3, 3, 2 |
| DHAP, PG2 + PG3, PEP, Pyr | 0.364 ± 0.084, 1.110 ± 0.028, 1.978 ± 0.133, 0.757 ± 0.180 | 3 each |
| Cit + Icit, Succ, Fum, Mal | 16.55 ± 0.93, 0.832 ± 0.004, 0.518 ± 0.094, 9.415 ± 0.592 | 3, 2, 3, 3 |

Track assay groups explicitly. For example, one hexose measurement constrains G1P + F6P. Assigning that value to both doubles the measured amount. For pentoses, verify which species the assay recovers before assuming equal recovery for Ru5, X5 and R5. Include cytosolic, organellar and extractable bound contributions to citrate even if only matrix citrate is kinetically active. In the glycogen records, two baseline entries carry the same non-adapted replicate A label. Retain both as unresolved, without inventing a replicate identity. Trim trailing whitespace in the AKG labels before grouping. See [Chapter 18](18-integration.md) for the adenylate discrepancy.

For a particular inferred cell with dry mass $m_d$ in kg and a normalized amount $y$ in µmol g⁻¹, use $10^{-3}m_d y$ mol as a starting scale [I]. Allocate fractions across all matched compartments and bound forms under the [ensemble observation rule](07-data-and-standards.md). Do not scale every individual identically when fitting a distribution. Sample only allocations satisfying elemental totals, electroneutral bulk plus surface charges, osmolarity, finite carrier capacities and thermodynamic constraints. The R1 totals leave free Pi, buffer capacities, redox partition, magnesium activity, ATP/ADP compartment ratios and the quinone and cytochrome inventories unresolved [U]. Carry multiple feasible states forward.
