# 3 · Cellular systems atlas

This is a functional hierarchy for vegetative, haploid *Saccharomyces cerevisiae* CEN.PK113-7D. The A-numbers identify scientific responsibilities across the report. A compartment can participate in many responsibilities. A reaction that serves several purposes enters the material balance once. For example, a single flux into glycerol affects carbon, reducing equivalents and osmotic pressure.

The linked sources establish mechanisms or observations. Unless specifically identified as CEN.PK113-7D evidence, they provide **species-level hypotheses for this strain**. Each *Test* is a proposed discriminating observation [A], with thresholds and measurement models pending. Molecules listed are representatives. Exact reactions, kinetic laws and initial populations belong in subsequent specifications.

For the [first experiment, R1](01-reference-cell.md), start with exchange in A01, volume in A02, ATP demands in A03 and the metabolic routes in A04–A07. Include existing cellular work as bounded demand until A08–A15 can explain how that work changes. For example, time-resolved protein synthesis would replace a component of demand. Adding it to the same unchanged aggregate would charge the cell twice.

<a id="a01"></a>
## A01 · Environment and exchange

- **Medium and gas boundary.** Track accessible glucose, nitrogen source, phosphate, sulfate, essential ions, vitamins, dissolved oxygen, inorganic carbon, extracellular buffer, water and exported metabolites. Distinguish gas transfer, dilution and sampling from cell exchange. [CEN.PK113-7D pulse balances](https://pmc.ncbi.nlm.nih.gov/articles/PMC1472385/), [nutrient metabolism](https://pmc.ncbi.nlm.nih.gov/articles/PMC3296254/) and [vitamin requirements](https://pmc.ncbi.nlm.nih.gov/articles/PMC7187267/) inform the inventory.
- **Cell surface.** Distinguish bulk medium, wall/periplasm and membrane. Resolve the Hxt hexose transporter family, glycerol transport and nutrient permeases as capacity data become available. Include ethanol, acetate, glycerol and CO₂ in the exchange budget. [Sugar and glycerol transport](https://pubmed.ncbi.nlm.nih.gov/26721273/) and [pulse observations](https://pmc.ncbi.nlm.nih.gov/articles/PMC1472385/) constrain these interfaces.

*Test.* Reconcile uptake with respiratory gases, excreted products and intracellular accumulation. In an imposed bath, record the material supplied to hold its composition fixed.

<a id="a02"></a>
## A02 · Geometry, wall and crowding

- **Anatomical hierarchy.** Resolve mother, neck and bud when present. Within each, distinguish cytosol, nucleus and nucleolus, mitochondria, vacuoles, ER, Golgi cisternae, endosomes, vesicles, lipid droplets and peroxisomes. Separate lumen, aqueous exterior and membrane surface. Assign the nucleolus a subdomain within the nucleus. Use [yeast tomography](https://pmc.ncbi.nlm.nih.gov/articles/PMC363052/), [ER reconstructions](https://pmc.ncbi.nlm.nih.gov/articles/PMC3080256/) and [ribosome biogenesis](https://academic.oup.com/nar/article/42/3/1509/1060807) as spatial evidence.
- **Wall and internal material.** β-glucans, chitin and mannoproteins support shape under turgor. Wall deposition and remodelling couple to exocytosis, stress signalling and division. [Cell wall architecture](https://pmc.ncbi.nlm.nih.gov/articles/PMC3522159/). Ribosome concentration changes the mobility of mesoscale particles. Applying the same correction to small ions would extrapolate beyond [the tracer measurements](https://pmc.ncbi.nlm.nih.gov/articles/PMC10080728/).

*Test.* Compare external volume, organelle fractions, aqueous volume and size-dependent tracer mobility separately. Prevent overlapping volumes when adding a new subdomain.

<a id="a03"></a>
## A03 · Membranes, ions, pH and water

- **Electrochemical work.** Pma1 exports protons at the plasma membrane. V-ATPase acidifies vacuolar and secretory compartments. Couple ATP use to voltage, proton leaks, counterions, weak acids, buffering and proton-coupled nutrient uptake. [Fungal proton transport](https://pmc.ncbi.nlm.nih.gov/articles/PMC5957285/).
- **Ion distribution.** Include Trk-mediated K⁺ uptake, Na⁺ extrusion, Mg²⁺ binding, counteranions, Ca²⁺ entry, vacuolar sequestration and release, and Ca²⁺–calmodulin–calcineurin signalling. Distinguish free and total pools. [Cation regulation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3583992/) and [alkali transport](https://pmc.ncbi.nlm.nih.gov/articles/PMC2832347/).
- **Osmotic balance.** Couple water exchange to solute activity, pressure, wall elasticity and glycerol production/retention through the HOG stress response. [Quantitative osmotic stress study](https://pmc.ncbi.nlm.nih.gov/articles/PMC3677637/).

*Test.* Measure volume loss and recovery, glycerol, cytosolic and vacuolar pH, and membrane potential independently. A buffered cytosol may hide a substantial proton flux.

<a id="a04"></a>
## A04 · Carbon metabolism and fermentation

- **Glycolysis.** Distinguish ATP investment in upper glycolysis, hexose phosphate accumulation, triose processing, inorganic phosphate demand, NADH formation and substrate-level ATP production. Track ATP, ADP and AMP individually. [Curated yeast pathway](https://pathway.yeastgenome.org/YEAST/NEW-IMAGE?object=GLUCFERMEN-PWY) and [strain-specific transient balances](https://pmc.ncbi.nlm.nih.gov/articles/PMC1472385/).
- **Adenylate turnover.** In [R1, Fig. 6](https://www.mdpi.com/2218-1989/12/3/263), energy charge recovers while total adenylates remain depleted. Distinguish transfer of phosphate among adenylates from transfer of purine units into IMP, inosine and hypoxanthine. Share a single purine inventory with A06. [Glucose addition experiments](https://pmc.ncbi.nlm.nih.gov/articles/PMC2824524/) support a role for AMP deamination and salvage. The fluxes during withdrawal remain to be inferred [U].
- **Branches and reserves.** Partition carbon into the oxidative and nonoxidative pentose phosphate pathways, NADPH and ribose supply, glycerol, glycogen and trehalose. Glycerol synthesis links cytosolic NADH oxidation to A03. [Carbon flux measurements](https://pmc.ncbi.nlm.nih.gov/articles/PMC1291395/), [pentose phosphates](https://www.kegg.jp/pathway/sce00030) and [glycerol physiology](https://pmc.ncbi.nlm.nih.gov/articles/PMC9428294/).
- **Pyruvate and alternative fuels.** Couple pyruvate decarboxylation to acetaldehyde, CO₂ and NADH-dependent ethanol production. Include acetate formation, cytosolic acetyl-CoA supply, anaplerosis and mitochondrial entry. Ethanol reuse, gluconeogenesis and the glyoxylate cycle expand the glucose-depletion regime. [Central carbon network](https://pmc.ncbi.nlm.nih.gov/articles/PMC9600970/) and [diauxic shift time series](https://pmc.ncbi.nlm.nih.gov/articles/PMC3693829/).

*Test.* Predict adenylate decline and recovery after interrupted feeding. In a separate glucose pulse, predict the relative timing of phosphate trapping, adenylate changes and ethanol output. Allow simultaneous fermentation and oxygen consumption, as observed in [glucose-limited cultures](https://www.nature.com/articles/s41467-022-30513-2).

<a id="a05"></a>
## A05 · Mitochondria and respiration

- **Substrates and matrix.** Distinguish outer membrane, intermembrane space, inner membrane including cristae, and matrix. Connect pyruvate import, pyruvate dehydrogenase, acetyl-CoA and the citric acid cycle to CO₂, reducing equivalents and biosynthetic withdrawals. Resolve phosphate transport and ADP/ATP exchange. [Yeast mitochondrial carriers](https://pmc.ncbi.nlm.nih.gov/articles/PMC8395155/) and [carbon fluxes](https://pmc.ncbi.nlm.nih.gov/articles/PMC1291395/).
- **Respiratory chain.** Budding yeast lacks respiratory complex I. Matrix-facing Ndi1 and externally facing Nde1/Nde2 transfer electrons to ubiquinone without pumping protons. Include succinate dehydrogenase, complexes III and IV, cytochrome c, oxygen reduction, proton translocation, leak and ATP synthase. Keep membrane voltage and pH difference distinct. [Dehydrogenase study](https://doi.org/10.1002/yea.3086) and [respiratory complexes](https://pubmed.ncbi.nlm.nih.gov/38529880/).
- **Organelle renewal.** Couple mitochondrial DNA maintenance and translation, import of nuclear-encoded proteins, complex assembly, fusion, fission and inheritance. [Mitochondrial biogenesis](https://pmc.ncbi.nlm.nih.gov/articles/PMC3512135/) and [network dynamics](https://pmc.ncbi.nlm.nih.gov/articles/PMC3785940/).

*Test.* Compare oxygen use, membrane potential, adenylates and fermentation together. Require a mechanistic explanation for altered ATP yield when transport or leak changes.

<a id="a06"></a>
## A06 · Anabolism, lipids and peroxisomes

- **Building blocks.** Link ammonium assimilation through glutamate/glutamine to amino acids and nucleotides. Include sulfate assimilation, sulfur amino acids, one-carbon transfers, nucleotide salvage, deoxynucleotide supply and activated sugars for the wall. Charge ATP, carbon skeletons and reducing equivalents to each route. [YeastBook metabolism](https://pmc.ncbi.nlm.nih.gov/articles/PMC3296254/), [sulfate assimilation](https://pathway.yeastgenome.org/YEAST/NEW-IMAGE?object=PWY-781) and [wall synthesis](https://pmc.ncbi.nlm.nih.gov/articles/PMC3522159/).
- **Lipids and reserves.** Distinguish fatty acid synthesis, ER lipid assembly, phospholipids, sphingolipids, ergosterol, lipid droplet triacylglycerols and steryl esters. Route fatty acid β-oxidation to peroxisomes and account for peroxide handling and acetyl-unit transfer. [Lipid metabolism](https://pubmed.ncbi.nlm.nih.gov/24520995/) and [droplets and peroxisomes](https://pmc.ncbi.nlm.nih.gov/articles/PMC3527239/).

*Test.* Compare biomass composition, lipid classes and membrane area. A prolonged oxygen restriction requires a separate lipid supply model. CEN.PK113-7D grew without added unsaturated fatty acids in [tested anaerobic conditions with ergosterol](https://pubmed.ncbi.nlm.nih.gov/31425603/). Avoid an unconditional requirement.

<a id="a07"></a>
## A07 · Redox and cofactor balance

- **Electron carriers and defence.** Keep NADH/NAD⁺ and NADPH/NADP⁺ pools compartment-specific. Resolve electron transfer by named routes. Couple superoxide, peroxide, dismutases, catalases, peroxiredoxins, thioredoxin and glutathione to oxidant generation and reductant demand. [Compartment-specific redox genetics](https://pmc.ncbi.nlm.nih.gov/articles/PMC549330/) and [carrier specificity](https://pmc.ncbi.nlm.nih.gov/articles/PMC8395155/).
- **Micronutrients.** Track synthesis, salvage or uptake of vitamin-derived cofactors, heme, iron–sulfur cluster assembly and metal allocation. Include Fe, Cu, Zn and Mn when limiting. Distinguish cofactor occupancy from total enzyme abundance. [Iron regulation](https://pmc.ncbi.nlm.nih.gov/articles/PMC7509046/), [cation regulation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3583992/) and [vitamin biosynthesis](https://pmc.ncbi.nlm.nih.gov/articles/PMC7187267/).

*Test.* Pair redox reporters with oxidative damage and recovery. Distinguish a change in carrier oxidation fraction from a change in total carrier abundance.

<a id="a08"></a>
## A08 · Signalling and adaptation

- **Nutrient decisions.** Connect glucose sensing, Ras/cAMP–PKA, Snf1, TORC1–Sch9, amino acid starvation control and the PHO phosphate response to enzyme activity, transcription, translation and recycling. [Nutrient sensing](https://pubmed.ncbi.nlm.nih.gov/24483210/) and [phosphate homeostasis](https://pmc.ncbi.nlm.nih.gov/articles/PMC7381174/).
- **Stress and identity.** Distinguish HOG–Hog1 osmotic signalling, cell wall integrity, heat and oxidative responses and Ca²⁺-dependent transcription. Reserve pheromone response and mating for a separate scenario. [MAP kinase pathways](https://pmc.ncbi.nlm.nih.gov/articles/PMC2031910/), [heat shock](https://pmc.ncbi.nlm.nih.gov/articles/PMC3372250/) and [cation signalling](https://pmc.ncbi.nlm.nih.gov/articles/PMC3583992/).

*Test.* Compare rapid kinase responses and nuclear localization against slower expression changes. The [CEN.PK113-7D genome](https://doi.org/10.1186/1475-2859-11-36) carries Cyr1 K1876M. This allele [impairs the glucose-induced cAMP transient while preserving basal cAMP](https://pubmed.ncbi.nlm.nih.gov/10411752/). Calibrate these properties separately.

<a id="a09"></a>
## A09 · Genome maintenance

- **Nuclear chromosomes.** Separate chromatin accessibility, origin licensing, origin firing, fork progression, histone deposition, sister cohesion and telomere maintenance. Link copying to dNTP supply and the replication checkpoint. [Chromosome duplication](https://pmc.ncbi.nlm.nih.gov/articles/PMC4937469/) and [telomere biology](https://academic.oup.com/genetics/article/191/4/1073/5935097).
- **Lesions and recovery.** Distinguish damaged bases, mismatches, stalled forks and breaks. Include excision, damage bypass, recombination, end joining and checkpoint delays. In a haploid, make sister-template availability depend on replication. Maintain a separate mitochondrial genome inventory coordinated with A05. [DNA repair](https://pmc.ncbi.nlm.nih.gov/articles/PMC3606085/), [mitotic recombination](https://academic.oup.com/genetics/article/198/3/795/6075655) and [mitochondrial genome maintenance](https://pmc.ncbi.nlm.nih.gov/articles/PMC98995/).

*Test.* Compare DNA content, replication completion and checkpoint release. A completed copy can still carry a mutation. Preserve that distinction when evaluating daughter viability.

<a id="a10"></a>
## A10 · Gene expression and ribosome production

- **Nucleus and nuclear pores.** Connect promoter occupancy, chromatin and transcription factors to polymerase recruitment, elongation and termination. Account for NTP use, capping, splicing where applicable, polyadenylation, RNA surveillance and export. [Yeast gene expression review](https://pmc.ncbi.nlm.nih.gov/articles/PMC12169046/).
- **Selective exchange.** Distinguish passive passage through pores, Ran-dependent protein transport and bulk mRNA export. A protein can change nuclear concentration through transport without any change in total copy number. [Yeast nucleocytoplasmic transport map](https://www.kegg.jp/pathway/sce03013) and [yeast transport experiments](https://pmc.ncbi.nlm.nih.gov/articles/PMC85797/).
- **Nucleolus and translation machinery.** Track rRNA synthesis and processing, ribosomal protein import, subunit assembly and export, tRNA maturation and aminoacylation. Distinguish immature, free, translating and stalled ribosomes. [Ribosome biogenesis](https://pmc.ncbi.nlm.nih.gov/articles/PMC3813855/) and [tRNA processing](https://academic.oup.com/genetics/article/194/1/43/6076260).
- **Cytosolic and ER-associated translation.** Allocate charged tRNAs, ATP, GTP and ribosomes across mRNAs. Include initiation, elongation, termination, recycling, RNA decay and stress-dependent sequestration. Separate mitochondrial translation in A05. [Protein synthesis](https://academic.oup.com/genetics/article/203/1/65/5930354), [processing bodies and stress granules](https://pmc.ncbi.nlm.nih.gov/articles/PMC2575786/) and [proteome allocation measurements](https://www.nature.com/articles/s41467-022-30513-2).

*Test.* Compare transcript turnover, ribosome occupancy, protein synthesis and allocation to respiratory, biosynthetic and translation machinery across growth conditions. Measure delays between these outputs.

<a id="a11"></a>
## A11 · Protein quality and turnover

- **Maturation and repair.** Partition nascent proteins among productive folding, chaperone-bound intermediates, aggregates and degradation. Include targeting, modifications, subunit assembly and cofactor insertion before assigning catalytic capacity. [Yeast chaperones](https://pmc.ncbi.nlm.nih.gov/articles/PMC3372250/) and [excess subunit degradation](https://pmc.ncbi.nlm.nih.gov/articles/PMC4501358/).
- **Surveillance.** Couple ER folding load to the Ire1–Hac1 unfolded protein response and ER-associated degradation. Track ubiquitin tagging, proteasomal breakdown, peptide hydrolysis and amino acid reuse separately from vacuolar degradation. [ER stress response](https://pmc.ncbi.nlm.nih.gov/articles/PMC4076835/) and [nuclear and cytoplasmic quality control](https://pmc.ncbi.nlm.nih.gov/articles/PMC8698790/).

*Test.* Compare total protein, enzymatic activity, soluble fraction, aggregate burden and recovery after a transient stress. Constrain the cost of refolding and replacement.

<a id="a12"></a>
## A12 · Endomembranes and recycling

- **Sorting and membrane flow.** Distinguish ER entry, glycosylation, COPII export, Golgi processing, COPI retrieval, Rab/SNARE-dependent targeting and fusion, polarized secretion, endocytosis, endosomal sorting and recycling. Include nonvesicular exchange at ER–mitochondria contacts. [Yeast membrane traffic](https://pmc.ncbi.nlm.nih.gov/articles/PMC4307317/) and [contact-dependent lipid exchange](https://pmc.ncbi.nlm.nih.gov/articles/PMC4074283/).
- **Vacuole.** The yeast vacuole supplies lysosome-like degradation and stores amino acids, ions and polyphosphate. Track acidification through A03, hydrolysis, solute export and polyphosphate synthesis/mobilization. [Vacuolar functions](https://pmc.ncbi.nlm.nih.gov/articles/PMC2906225/), [hydrolysis and efflux](https://pmc.ncbi.nlm.nih.gov/articles/PMC6333459/) and [phosphate storage](https://pmc.ncbi.nlm.nih.gov/articles/PMC7381174/).
- **Autophagy.** Separate bulk sequestration, selective mitophagy and pexophagy, vacuolar delivery and recovery of usable metabolites. [Carbon-dependent autophagy](https://pmc.ncbi.nlm.nih.gov/articles/PMC6462502/), [mitophagy](https://pmc.ncbi.nlm.nih.gov/articles/PMC10586778/) and [Atg36-dependent pexophagy](https://pmc.ncbi.nlm.nih.gov/articles/PMC3494598/).

*Test.* Compare cargo arrival, disappearance and product release. Accumulated vesicles alone cannot distinguish increased formation from impaired clearance.

<a id="a13"></a>
## A13 · Mechanics and polarity

- **Bud formation and delivery.** Connect Cdc42 polarity, actin cables and patches, myosin transport, septin organization, localized secretion, wall yielding and neck geometry. Resolve cargo attachment and ATP-driven movement only where localization is measured. [Morphogenesis](https://pmc.ncbi.nlm.nih.gov/articles/PMC3249366/) and [wall integrity signalling](https://pmc.ncbi.nlm.nih.gov/articles/PMC3241422/).
- **Force transmission and partitioning.** Couple spindle pole bodies, microtubules, kinetochores and spindle positioning to chromosome segregation. Coordinate the actomyosin ring with septum synthesis, constriction and separation. [Spindle mechanics](https://pmc.ncbi.nlm.nih.gov/articles/PMC2867665/), [mitotic checkpoints](https://pmc.ncbi.nlm.nih.gov/articles/PMC7074328/) and [cytokinesis](https://pmc.ncbi.nlm.nih.gov/articles/PMC5474357/).

*Test.* Compare bud emergence, local expansion, spindle orientation and neck closure separately. A model with the correct total volume can still place growth at the wrong pole.

<a id="a14"></a>
## A14 · Growth and division

- **Growth and commitment.** Derive dry mass from net synthesis and turnover. Track water, membrane and wall growth independently. Couple nutrient state and size to Start, cyclins, Cdc28 and inhibitors. Test competing size-control hypotheses, including [Whi5 dilution](https://www.nature.com/articles/nature14908) and [evidence challenging simple accumulation models](https://pmc.ncbi.nlm.nih.gov/articles/PMC7321981/).
- **Cell cycle and inheritance.** Couple replication, closed mitosis, spindle checks, anaphase-promoting complex activity and mitotic exit to A09 and A13. Partition the nucleus, mitochondria, ER, vacuoles, peroxisomes, reserves and damaged cargo across mother and daughter. [Cell-cycle control](https://pmc.ncbi.nlm.nih.gov/articles/PMC98944/), [mitotic architecture](https://pmc.ncbi.nlm.nih.gov/articles/PMC4278198/), [organelle inheritance](https://pmc.ncbi.nlm.nih.gov/articles/PMC10887072/) and [asymmetric division](https://pmc.ncbi.nlm.nih.gov/articles/PMC4270926/).

*Test.* Compare paired birth volumes, inheritance fractions, division times and subsequent reproductive competence. A partition rule must conserve material even when daughter composition differs from the mother's.

<a id="a15"></a>
## A15 · Damage, ageing and fate

- **Damage and defence.** Distinguish membrane failure, oxidized proteins, persistent aggregates, genome lesions, mitochondrial dysfunction and impaired vacuolar function. Route repair and replacement through A05–A12. Include metabolic byproduct detoxification and ATP-coupled xenobiotic export when relevant. [Methylglyoxal clearance](https://pathway.yeastgenome.org/YEAST/NEW-IMAGE?object=PWY-901), [Pdr5 transport](https://www.nature.com/articles/s41467-021-25574-8), [aggregate inheritance](https://elifesciences.org/articles/6197) and [vacuole–mitochondria coupling](https://pmc.ncbi.nlm.nih.gov/articles/PMC3521838/).
- **Age and arrest.** Separate replicative lifespan, measured by daughters produced, from chronological survival during nondividing culture. Track reversible quiescence independently. Treat nucleolar and mitochondrial decline as candidate trajectories whose prevalence must be measured in the selected background. [Ageing review](https://pubmed.ncbi.nlm.nih.gov/24842537/), [single-cell trajectories](https://pmc.ncbi.nlm.nih.gov/articles/PMC7437498/) and [quiescence](https://pmc.ncbi.nlm.nih.gov/articles/PMC11694697/).
- **Death.** Distinguish accidental lysis from regulated death hypotheses, including apoptotic and necrotic phenotypes. Require independent mechanistic evidence before assigning a pathway. A mammalian caspase cascade would need a different reference organism. [Yeast death nomenclature and assay guidance](https://pmc.ncbi.nlm.nih.gov/articles/PMC5772036/).

*Test.* Report membrane integrity, metabolic activity and ability to resume division after restoration of favourable conditions separately. Keep unresolved cases unclassified. A transient low ATP measurement cannot by itself establish death.

## Coverage boundary

These branches cover the proposed vegetative cell and its immediate environment. They leave room for finer mechanisms, including individual chromatin states, protein conformations and contact-site geometry. A mating or [meiotic sporulation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3213374/) scenario would require explicit life-cycle and ploidy assumptions. Multicellular colonies would additionally require environmental fields and cell–cell exchange. Neither scenario is assumed in the starting cell.
