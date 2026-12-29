# 7 · Scientific data, evidence and modelling standards

**Start with an observable and its measurement method.** A bulk extraction, a fluorescence ratio and an inferred pathway flux can all constrain the same state in different ways. Their units, spatial support and uncertainty determine which comparisons are meaningful. This chapter proposes a curation and validation policy [A]. The linked studies establish what was actually observed.

## 7.1 What qualifies as evidence

Apply the tag to a **quantity in a stated use**. Preserve the original observation alongside every derived value.

| Tag | Meaning in InnerCosmos | Example and required record |
|---|---|---|
| [M] | Measured for the specified strain, condition, scale and observable | A calibrated extracellular glucose assay at a stated sampling time. Record the sample, assay, uncertainty and detection limits. |
| [I] | Inferred, converted or transferred | A gas exchange rate reconstructed from off-gas analysis, a per-cell conversion, or an abundance borrowed from another medium. Preserve the source, transformation, assumptions and propagated uncertainty. |
| [A] | Assumption or design choice | Uniform concentration throughout a compartment. Record the consequence, range of use and an observation that could reject it. |
| [U] | Unresolved | Matrix free ATP given only a whole-cell extract. List the missing constraint and the predictions it prevents. An unresolved required input blocks quantitative claims that depend on it. |

Use separate fields for **role** (initialization, prior, calibration, held-out prediction, external challenge) and **evidence**. For example, one run can provide a measured initial pool and an inferred rate. A held-out rate from the same mass balance offers limited independent evidence. Record the common source. If a paper gives only a plotted mean, tag a digitized value [I] and retain figure, axis transformation and digitization error.

## 7.2 Which datasets answer which questions

### The first experiment

Treat [reference experiment R1](01-reference-cell.md) and the adapted cycles in [Minden et al., 2022, Tables 1–2, Figures 2–6 and Appendix A](https://www.mdpi.com/2218-1989/12/3/263) as linked observations. Preserve the reference steady state, first feed interruption and later adapted cycles as distinct conditions. Figure 2b pools extracellular glucose observations from adapted and non-adapted cultures. Preserve analyte-specific replicate coverage. The [V1 dataset](https://doi.org/10.34894/LOOQ71) has seven files under CC0. All seven were checked. The [R1 audit](18-integration.md) distinguishes available time points from the paper summary and documents an unresolved normalization difference.

**Worked consistency check.** In [Table 2](https://www.mdpi.com/2218-1989/12/3/263), the reference oxygen uptake magnitude and carbon dioxide output are respectively 2.52 ± 0.01 and 2.71 ± 0.02 mmol per gram of dry biomass per hour (means and SDs across three biological replicates). Classify these balance-derived specific rates as [I]. Their ratio of reported means gives an apparent respiratory quotient of 2.71/2.52 ≈ 1.08 mol CO₂ per mol O₂ [I]. Use this as a sign and unit check. Fitting both rates and counting the ratio as a third independent observation would overweight the same evidence. Estimating the uncertainty of the ratio requires the paired data or a stated covariance assumption.

### Complementary experiments

The proposed uses below are [A]. Until the documented context matches the reference, parameter transfers from these experiments are [I]. A successful external challenge tests a prediction under the **source study's** boundary conditions.

| Question | Experimental basis | Proposed comparison and limits |
|---|---|---|
| Does metabolism recover across repeated changes in substrate supply? | [Suarez-Mendez et al., 2014](https://www.mdpi.com/2218-1989/4/2/347) measured intracellular and extracellular pools in CEN.PK113-7D over repeated 400 s cycles. Gas rates used a dynamic estimator. | Reserve the cycle as an external challenge. Predict pool extrema, phase and return to baseline. Reproduce the input history and allow adaptation. Separate headspace and tubing delays from cellular delay. |
| Can the model distinguish parallel routes through central carbon metabolism? | [Van Winden et al., 2005](https://academic.oup.com/femsyr/article/5/6-7/559/528297) measured isotope patterns in CEN.PK113-7D and fitted glycolytic and pentose phosphate fluxes. The feed included labelled ethanol as well as glucose. | Compare predicted isotope fractions when atom mappings are available. Until then compare flux estimates [I] under the original feed, retaining the authors' network assumptions. |
| How do enzyme and ribosome allocations vary with growth? | [Xia et al., 2022, Methods and Data availability](https://www.nature.com/articles/s41467-022-30513-2) report multi-omics across glucose-limited dilution rates at pH 4.5. Their accessions include PRJNA523289 for RNA, PXD012891 for protein and phosphoprotein data and MTBLS697 for metabolomics. | Use abundance trends as priors and hold out entire growth conditions. Reconcile the pH difference with the reference. Record the labelled internal standard separately from experimental cells. Distinguish total protein, active enzyme and catalytic flux. |
| What cell-to-cell variation is observable? | [Microfluidic glucose switching, 2026](https://link.springer.com/article/10.1186/s12934-026-03029-3) includes CEN.PK113-7D cells with ATP and fructose-1,6-bisphosphate reporters. A [yeast biosensor study](https://www.frontiersin.org/journals/microbiology/articles/10.3389/fmicb.2021.802169/full) also examines cytosolic pH. | Compare reporter distributions at the recorded cadence, with calibration and normalization to the study controls. GlyRNA senses a metabolite used as a flux proxy. A reporter change alone cannot uniquely specify a flux. |
| Which volumes and localizations are defensible? | [Soft X-ray tomography](https://pubmed.ncbi.nlm.nih.gov/21360734/) measured cell and organelle volumes. [Dynamic organellar mapping](https://www.nature.com/articles/s41467-025-66946-8) examined protein redistribution under ER stress. | Use conditional geometry priors and localization alternatives. Account for cell stage, strain and imaging method. A location assignment alone cannot fix the active fraction in each compartment. |
| Does osmotic feedback couple signalling to mechanics? | [Single-cell Hog1 and volume measurements](https://pubmed.ncbi.nlm.nih.gov/23758973/) accompany population transcriptional data after osmotic perturbation. | Test the joint time course of volume recovery and nuclear enrichment. Compare transcription after aggregation to the experimental scale. |
| Are division and ageing predictions distinguishable? | [Spellman expression series](https://spell.yeastgenome.org/search/dataset_details/2856) follows synchronized cells. [Janssens and Veenhoff, 2016](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0167394) track individual mothers, cell size, divisions and lifespan. | Test expression order under the synchronization protocol, then joint size, interdivision time and lifespan distributions in the lineage setting. Treat loss from observation as censoring unless death was established. |

## 7.3 Mapping molecules to model states

1. **Anchor genotype.** Record a versioned assembly from [BioProject PRJNA393501](https://www.ncbi.nlm.nih.gov/bioproject/393501) and the stock provenance. [Salazar et al.](https://academic.oup.com/femsyr/article/17/7/fox074/4157789) describe an incompletely resolved ribosomal DNA locus and structural variation. Mark unresolved copy numbers [U]. Cross-reference [SGD](https://academic.oup.com/genetics/article/224/1/iyac191/6968283) loci, [UniProtKB](https://www.uniprot.org/help/uniprotkb) sequence records and [Complex Portal component stoichiometries](https://www.ebi.ac.uk/complexportal/complex/CPX-45). Check the strain and sequence behind each annotation. Retain ambiguous mappings explicitly.
2. **Anchor reactions.** Select a dated [yeast-GEM release](https://github.com/SysBioChalmers/yeast-GEM/releases) and trace each retained reaction to compartment, direction and gene association using the [Yeast9 reconstruction](https://link.springer.com/article/10.1038/s44320-024-00060-7). Cross-check identities against [Rhea and ChEBI](https://www.rhea-db.org/help/chebi-in-rhea). Rhea uses major microspecies at pH 7.3. Reconcile that convention with explicit ions, binding states and any transformed biochemical equations before balancing. Database pH conventions do not set cytosolic or vacuolar pH.
3. **Separate chemical identity from location.** Each state key needs the entity, compartment or membrane side, binding or modification state, and pool definition. A whole-cell total is a derived observable when component pools exist. Keep biomass and maintenance reactions in an explicit replacement register so mechanistic processes can take over their demands exactly once.
4. **Choose kinetic evidence.** Search [SABIO-RK](https://pmc.ncbi.nlm.nih.gov/articles/PMC3245076/) for complete rate laws and [BRENDA](https://academic.oup.com/nar/article/54/D1/D527/8315798) for enzyme records. Trace candidates to original assays using [STRENDA reporting fields](https://www.beilstein-institut.de/en/projects/strenda/guidelines/). Preserve enzyme preparation, active amount, direction, substrate forms, effectors, buffer, temperature and pH. [Van Eunen et al.](https://pubmed.ncbi.nlm.nih.gov/20067525/) illustrate why standardized yeast assay conditions matter. Carry assay-to-cell extrapolations as [I].
5. **Constrain thermodynamics.** Use [eQuilibrator](https://pmc.ncbi.nlm.nih.gov/articles/PMC8728285/) estimates [I] with the stated standard state, pH, ionic strength and magnesium treatment. Retain [covariance between reaction energies](https://equilibrator.readthedocs.io/en/latest/covariance.html) when testing alternative directions. A direction unresolved within uncertainty stays open unless an independent constraint resolves it.

## 7.4 From an observation to a falsifiable comparison

For a bulk assay of amount per dry mass, propose the ideal observation model [A]

$$
\widehat y_i(t)=
\frac{\sum_j\sum_{c\in C_i} n_{ijc}(t)}
     {\sum_j m_{\mathrm{dry},j}(t)} .
$$

Here $j$ indexes sampled cells, $C_i$ the disjoint pools recovered as analyte $i$, $n$ amount in mol and $m$ dry mass in g. This is the definition of the pooled mol/g ratio under equal, complete recovery. Introduce recovery factors, sampling windows or calibration curves if the assay needs them. Even perfect agreement leaves many possible compartment and single-cell distributions. Do not divide the entire extract by cytosolic volume to infer free cytosolic concentration.

Before fitting, reserve whole perturbations or independent cultures and record which data informed model selection. Keep biological, technical and repeated observations distinct. Fit only combinations constrained by the observations. Use [profile likelihood](https://pubmed.ncbi.nlm.nih.gov/19505944/) to identify poorly constrained directions, report prediction intervals and propagate uncertainty from shared denominators and transferred parameters. Compare alternative mechanisms on held-out traces with the same error model and a prespecified discrepancy measure. Establish tolerances from assay precision and the intended scientific decision. Report failed observables and untested predictions individually.

## 7.5 Exchange and reproducibility

These are prospective specifications [A]. A format choice alone cannot establish numerical or biological equivalence.

| Record | Recommended standard and acceptance check |
|---|---|
| Biological meaning | Follow [MIRIAM](https://www.nature.com/articles/nbt1156). Use [Identifiers.org](https://docs.identifiers.org/pages/faq.html) references and [BioModels qualifiers](https://co.mbine.org/standards/) to distinguish identity, component and broader relationships. Verify the target record resolves to the intended entity. |
| Model | Use [SBML Level 3 Core](https://sbml.org/documents/specifications/) for supported reaction systems. Consider [packages](https://sbml.org/documents/specifications/level-3/packages/) for composition, flux constraints and spatial processes. Document hybrid scheduling, force laws, stochastic partitioning and unsupported semantics separately. Check that units, events, invariants and reference trajectories survive exchange. |
| Calibration | Use [PEtab](https://journals.plos.org/ploscompbiol/article?id=10.1371%2Fjournal.pcbi.1008646) for supported conditions, observations, noise models and parameters. Pin the specification version, bounds, data split and parameter transformations. Reproduce the objective value for a reference parameter set. |
| Simulation experiment | Apply [MIASE](https://journals.plos.org/ploscompbiol/article?id=10.1371%2Fjournal.pcbi.1001122). Describe tasks and outputs in [SED-ML with KiSAO](https://co.mbine.org/standards/) where supported. Record initial conditions, boundary history, algorithms, tolerances, randomization, replicate counts and all postprocessing. |
| Release | Bundle permitted assets and provenance in a [COMBINE archive with OMEX metadata](https://co.mbine.org/standards/). Record release identifiers, checksums, licensing, source locations, transformations and limitations. Use [MEMOTE](https://www.nature.com/articles/s41587-020-0446-y) checks on genome-scale metabolic subsets alongside independent dynamic and conservation tests. |

**Acceptance rule [A].** A quantitative claim must trace from the published observation through every conversion to the model observable and its error criterion. If a link is missing, narrow the claim to what the evidence supports and name the missing measurement.
