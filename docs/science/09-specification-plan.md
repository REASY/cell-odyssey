# 9 · Recommended specification structure

This discovery report proposes a hierarchy of scientific records. The records describe biological models, their evidence and the conditions under which conclusions are warranted. They remain independent of rendering, presentation and gameplay.

## Project-wide records [A]

| Record | What belongs there |
|---|---|
| Scope and experiments | Reference stock, compartment map, external controls, admissible perturbations, exclusions, assay definitions and target claims. Keep a versioned record of R1, each external challenge and each proposed extension. |
| Entity and compartment dictionary | Chemical form, location, membrane side, binding state, identity mappings, elemental formula, charge convention, amount basis, molecular mass, accessible volume and geometry. Declare totals and aliases derived from other states. |
| Reaction and exchange catalogue | Signed stoichiometry, transport topology, catalysts, direction, drive, external sources, composite reaction derivation and accountable process. Document what each aggregate reaction replaces. |
| Shared physics | Unit system, potentials, buffers, mechanics, water, thermal and pressure assumptions, conservation tests, numerical errors and event semantics from [Chapter 5](05-mathematical-framework.md). |
| Evidence register | Values with [M], [I], [A] or [U] status in context, unit conversions, covariance, evidence source, figure or table, version, provenance, reuse status and applicability. Follow [Chapter 7](07-data-and-standards.md). |
| System specifications | One parent record for each of [A01 through A15](03-cellular-atlas.md). Split by question when needed, for example carbon entry, glycolytic investment, lower glycolysis and purine exchange within A04. Reference shared quantities by identity. |
| Integration and validation | Coupled experiment definitions, alternative mechanisms, data splits, uncertainty propagation, reduced-versus-reference comparisons, negative results and approved prediction domain. |
| Decision and change history | Which evidence motivated a revision, what became invalid, which aggregate costs were retired and which tests must be repeated. |

## Template for every subsystem

1. **Claim and scope.** State a falsifiable question, biological purpose, organism, strain, developmental state, medium, time window, boundary and explicit exclusions.
2. **Anatomy.** List compartments, interfaces, dimensions, membrane sidedness, structures, material properties and evidence for the assumed mixing or spatial scale.
3. **Inventory.** Define species, complexes, modification states, discrete entities, conserved groups, derived observables, units and dependencies on common pools.
4. **Inputs and outputs.** Specify sources, destinations, signs, matter and charge transfers, work, regulatory information, forces and competing resource users. Name the process that records each transfer.
5. **Chemistry.** Give balanced reactions, stoichiometric and charge matrices, reversible steps, cofactors, proton and magnesium conventions, standard states, free energies and coupling ratios. Explain boundaries and pseudo-reactions.
6. **Dynamics.** State equations, rate laws, algebraic constraints, transport and boundary laws, delays, stochastic propensities, event ordering, geometry updates and assumptions behind each reduction.
7. **Parameter evidence.** Give units, range or distribution, joint constraints, assay context, original and converted values, source locator, [M/I/A/U] status, uncertainty and applicability. Document unknowns without assigning convenient defaults.
8. **Initial and physiological states.** Distinguish observations from feasible reconstructions. Record distributions, correlations, reference ranges, buffered versus free amounts, fast equilibration and criteria for rejecting an inconsistent initial state.
9. **Regulation and coupling.** Specify signed influences, lags, activation versus abundance, feedback, competing substrates and circular dependencies. State which other modules need simultaneous solution.
10. **Failure and recovery.** Identify possible biological dysfunctions, recovery tests, lethal or reversible interpretations and out-of-domain conditions. Distinguish these from solver or data failures.
11. **Resolution and computation.** Define temporal and spatial scales, fidelity alternatives, lost observables, resource scaling, reduction error, numerical convergence tests and expected limitations on consumer hardware.
12. **Discriminating experiments.** Identify primary data, measurement transformations, parameter estimation versus prediction, controls, acceptance limits, sensitivity, identifiability, alternative mechanisms and results that would reject the specification.
13. **Audit.** Link all significant claims and quantities to sources or derivations. List outstanding questions, revision, evidence conflicts and downstream tests affected by a change.

## Example of a first inquiry, deliberately incomplete

**A04 and A06 · Why does energy charge recover before the pool?** Use the [R1 adenylate and purine measurements](https://www.mdpi.com/2218-1989/12/3/263) as target evidence. Define the assay as the total recovered per dry mass. Compare a model with only adenylate interconversion against one allowing temporary purine transfer. Include biosynthetic incorporation, dry-mass change and recovery bias as competing explanations. Test the additional model against both total adenylates and the direction and timing of IMP and inosine. [Independent evidence for salvage after glucose addition](https://pmc.ncbi.nlm.nih.gov/articles/PMC2824524/) supports considering the route. Its magnitude and compartment distribution during feed interruption remain [U].

Pure interconversion cannot change the cell's total number of adenylates. That algebraic result is testable before parameter fitting. A decrease per gram alone needs the changing mass denominator checked first. The downstream query is whether the additional route improves held-out predictions enough to justify its parameters. This is the standard of specificity for the next phase.
