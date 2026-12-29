# 11 · Open questions and decisions

The first choices below allow scientific work to proceed without assuming that every later decision is settled. The alternatives and defaults are project proposals [A]. The evidence needed to revise them is part of the specification.

## Decisions that change scope

| Decision | Working choice | What would change it |
|---|---|---|
| What must the cell teach first? | Energy and redox recovery in a free-living eukaryote. Use CEN.PK113-7D. | A requirement for mammalian apoptosis, human electrophysiology or tissue interactions would reopen [organism selection](01-reference-cell.md). |
| What counts as success? | Separate transient prediction, regulated maintenance and repeated reproduction. Publish each with its validity limits. | If successful division is required for the first public scientific claim, retain phases 0–4 as internal validation stages. |
| What is observed? | Ensemble predictions for R1 and separate single-cell reporter tests. | Matched measurements of individual lineages with known bud stage could support an individual prediction domain. |
| Is time acceleration a scientific requirement? | Start with the [single-cell benchmark](06-fidelity.md) and measure the cost of accelerated growth studies separately. | A specified hardware class and required biological duration per session will determine which spatial and stochastic choices are affordable. |
| How far does the environment extend? | Driven bath for R1, finite local reservoir when depletion is an output. | Spatial gradients or interactions among cells require diffusion, flow, population accounting and new observations. |

## Questions that determine the next model

| Priority | Open question [U] | Evidence or comparison that would resolve it |
|---|---|---|
| Before assigning concentrations | What are dry mass, accessible water, organelle volumes, bud-stage distribution and assay recovery in the reference population? | Obtain condition-specific measurements or bound partitions jointly using [geometry and assay priors](07-data-and-standards.md). Report only totals if partitions remain ambiguous. |
| Before fitting energy supply | Which adenylate and phosphate pools are free, bound, sequestered or exchanged with other purines? | Joint ATP, ADP, AMP, inorganic phosphate, IMP and inosine dynamics. A sensor and an extract need different observation functions. |
| Before attributing respiratory control | How much oxygen consumption supports phosphorylation, and what fraction of the gradient is spent on transport or leak? | Combine oxygen flux, potential, pH, respiratory protein abundance, reductant supply and ATP demand. Do not estimate every component from one oxygen trace. |
| Before attributing reserve use | Is short-term stability of trehalose and glycogen due to low turnover or balanced opposing fluxes? | Compare time-resolved pool and isotope evidence under the actual CYR1 background. Net concentrations alone cannot resolve equal opposing fluxes. |
| Before assigning maintenance | How much ATP goes into ion gradients, polymer replacement, basal synthesis or unexplained turnover? | Replace one residual demand at a time with measured process budgets. Reassess its remaining uncertainty at several growth rates. |
| Before introducing spatial chemistry | Which regions fail to mix on the time window of interest? | Compare cytosol–bud exchange, organelle contact and transporter localization against the coarser alternatives under the same perturbation. |
| Before division | What makes Start and organelle inheritance predictable once resources vary? | Compare size, inhibitor concentration, synthesis capacity and checkpoint alternatives with joint mother–daughter records. Preserve failed arrest predictions. |
| Before death claims | Which damage variables predict irreversible failure beyond reversible starvation and age? | Use independent integrity, repair and regrowth observations over a declared recovery window. Keep ambiguous cells unclassified. |

**Most valuable next result.** A physically balanced model that correctly predicts an ATP decline but incorrectly predicts complete recovery of the adenylate pool would point to a missing transfer, a growth effect or a measurement problem. A model that can match every trace only by changing unrelated parameters for every condition would teach less. Preserve the discrepancies and use them to choose the next experiment.
