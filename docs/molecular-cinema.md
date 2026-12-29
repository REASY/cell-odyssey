# Molecular Cinema in budding yeast

Each chapter follows one mechanism in *Saccharomyces cerevisiae*. Choose **Scene notes and sources** (ⓘ) to pause and see the evidence for the current view. Choose **Illustration** to inspect a repeating 12-second sequence independent of any simulation. Orbit and zoom to see past the cut faces. On a phone, swipe the chapter strip or tap either arrow.

## Reading the seven scenes

### Cargo transport

[Open the actin cable](http://127.0.0.1:4173/cinema.html#illustration?scene=transport). The main track repeats the yeast actin monomer from [9GO5](https://www.rcsb.org/structure/9GO5) on a helical path with 13 subunits per repeat. The cargo-binding domain comes from [2F6H](https://www.rcsb.org/structure/2F6H). The lever repeats the two-IQ fragment and associated light chains of [1N2D](https://www.rcsb.org/structure/1N2D).

The **motor head is a vertebrate myosin Va proxy** for yeast Myo2. Its converter and light chain move between fits to the [rigor](https://www.rcsb.org/structure/7PLV) and [strong-ADP](https://www.rcsb.org/structure/7PM9) structures, aligned on actin. The [motor study](https://doi.org/10.7554/eLife.73724) describes the recovered conformations. The lever construction, relative domain scales, attachments, hand-over-hand movement, neighbouring filaments and vesicle are illustrative.

### ATP synthesis

[Open the mitochondrial rotor](http://127.0.0.1:4173/cinema.html#illustration?scene=synthesis). The yeast ATP synthase uses 5,056 protein landmarks from [7TK6](https://www.rcsb.org/structure/7TK6). The shaft and C-terminal segments of the catalytic β subunits use rigid fits between this catalytic state and [7TK2](https://www.rcsb.org/structure/7TK2), a binding state, aligned on the three α subunits. These are backbone models from the [ATP synthase study](https://www.nature.com/articles/s41467-022-29893-2). The full rotations and site timing repeat the fitted movements schematically.

Cyan markers approach one half-channel near aGlu223, follow cGlu59 sites on the ten-membered ring and emerge near aGlu162 on the matrix side. The markers disappear between release and uptake. The [proposed two-channel mechanism](https://pmc.ncbi.nlm.nih.gov/articles/PMC5948177/) guides this path. Positions of individual protons and ATP release trajectories have been added for clarity.

### Translation

[Open the ribosome](http://127.0.0.1:4173/cinema.html#illustration?scene=translation). A section through the yeast 80S particle reveals the two green tRNAs. The artwork uses 16,497 protein and RNA landmarks before sectioning from [8YLR, state S6](https://www.rcsb.org/structure/8YLR). Alignment to [8YLD, state S4a](https://www.rcsb.org/structure/8YLD) uses 25S rRNA. The 18S rRNA defines the small-subunit movement. Separate fits move the two tRNAs. The [in situ study](https://doi.org/10.1038/s41594-024-01454-9) describes the full set of states.

The scene omits elongation factors. Messenger RNA, peptide, the connecting motion and the short return to the next codon are illustrative. The fits cannot capture local deformation or the independent motion of every RNA domain.

### DNA unwinding

[Open the replication fork](http://127.0.0.1:4173/cinema.html#illustration?scene=replication). Follow the incoming duplex to the six Mcm subunits. The gold leading-strand template passes through the CMG motor and the green lagging-strand template takes an outside path. **Protein backbone** exposes the individual folds. The model stops advancing the fork when the copied fraction stops changing. The camera continues its orbit.

The CMG scaffold uses 5,325 protein landmarks from [8KG6, yeast replisome state I](https://www.rcsb.org/structure/8KG6), author chains 2–7 and A–E. The [2023 replisome study](https://www.nature.com/articles/s41467-023-41506-0) describes CMG and its interaction with polymerase ε. This scene isolates CMG. It omits the polymerases, primase, accessory factors and newly synthesized strands. The DNA curves, base colours, small motor strokes and fork position are artistic choices. The incoming duplex is right-handed with 10.5 pairs per turn.

### Proton pumping

[Open the Pma1 cutaway](http://127.0.0.1:4173/cinema.html#illustration?scene=pump). Orbit above the membrane to see six heads. Each pump moves protons toward the exterior through its own transmembrane region. The central lipid patch lies between the six transport paths. Compare the direction of energy conversion with the separate mitochondrial ATP synthesis scene.

The hexamer uses 4,608 protein landmarks from [7VH6, active Pma1](https://www.rcsb.org/structure/7VH6), chains A–F. The [2021 structure and activation study](https://www.nature.com/articles/s41467-021-26782-y) informed the domain arrangement and proposed transfer path. The cyan markers pass near Glu162, Asp730 and Asp140. They indicate direction. The positions of individual protons, the moving domain boundaries, the timing across subunits and the lipid distribution are illustrative.

### Protein recycling

[Open the 26S proteasome](http://127.0.0.1:4173/cinema.html#illustration?scene=proteasome). Follow the warm chain from the regulatory cap through the Rpt motor ring and the α gate into the β chamber. Turn the assembly around to see the back of the 20S core. A longitudinal cut removes portions of the front rings and cap, including some whole subunits.

The scaffold uses 13,498 protein landmarks before sectioning from [6J2C, translocation-competent state C3-a](https://www.rcsb.org/structure/6J2C). The [original study](https://doi.org/10.1016/j.molcel.2019.01.018) describes the structural states. [Work on substrate engagement by the Rpt pore loops](https://www.nature.com/articles/s41467-026-70426-y) informs the motor illustration. The chain, its movement, the cleavage flashes and fragments are added here. Ubiquitin recognition, removal and peptide exit lie outside the scene. Bulk protein turnover includes processes the model cannot assign to a specific protease.

### Vesicle fusion

[Open the bud cortex](http://127.0.0.1:4173/cinema.html#illustration?scene=fusion). In Illustration, pause near five seconds to see cargo crossing the pore. Look at the turquoise leaflet on the lumenal side of the vesicle and follow it to the outside of the plasma membrane. The purple leaflet faces the cytoplasm. The open wedge facing the camera is a viewing cut.

The closed bundles use the four helices of [3B5N](https://www.rcsb.org/structure/3B5N), chains A–D. Their spreading apart at the membrane-facing ends and their membrane anchors are schematic. The two example bundles each contain one Snc helix, one Sso helix and two Sec9 helices, following the [yeast SNARE architecture](https://pmc.ncbi.nlm.nih.gov/articles/PMC3733360/) and [2024 exocyst study](https://www.nature.com/articles/s41594-024-01388-2). The scene begins after targeting. It omits the exocyst, the cell wall and recycling. Bundle count, membrane shapes, the transition to an open pore and the arrival of another vesicle are illustrative. The renderer resamples the lipids and cargo for display and does not update the model's membrane or carbon inventories.

## What advances a scene

[Playback](../web/src/cinema/live.ts) uses the accepted cell timeline. At 1×, one film second covers 25 simulated seconds. Each row gives the amount represented by one visual loop. These scales make motion legible. They cannot be used to infer single-molecule rates, event counts or stoichiometry. The symbol g₀ denotes one gram of initial dry mass.

| Chapter and link key | Model quantity per loop | Further reading |
|---|---|---|
| Transport · `transport` | 0.1 µmol motor ATP/g₀ | [Yeast secretion timeline](https://pmc.ncbi.nlm.nih.gov/articles/PMC9671497/) |
| ATP synthesis · `synthesis` | 500 µmol net synthase ATP/g₀ | [Rotary catalysis and strain](https://www.nature.com/articles/s41467-022-29893-2) |
| Translation · `translation` | 150 µmol translation ATP/g₀ | [Eukaryotic ribosome dynamics in situ](https://www.nature.com/articles/s41594-024-01454-9) |
| DNA unwinding · `replication` | 4% of a genome copied | [CMG](#dna-unwinding) |
| Proton pump · `pump` | 38 µmol Pma1 ATP/g₀ | [Pma1](#proton-pumping) |
| Proteasome · `proteasome` | 10 µmol C/g₀ of bulk protein turnover | [26S](#protein-recycling) |
| Fusion · `fusion` | 25 µmol C/g₀ of fused cargo | [SNAREs](#vesicle-fusion) |

Changing chapters preserves model time. Only motion interpolates between accepted samples. The readouts use the last accepted second. All seven combine structural models with illustrative colours, relative magnifications, lighting and motion.

Append `#cinema?scene=pump&arm=interruption&t=80` to the portable HTML file URL to open a paused sample, or `#illustration?scene=fusion` for an independent animation. The viewer, structure data and notes work offline. Opening a research link requires internet access.

## Solvent, membranes and light

[Soluble particles and vesicle contents](../web/src/cinema/thermal.ts) use seeded Gaussian displacements with the Stokes–Einstein scale `D = kBT / (6πηr)` and per-axis step variance `2DΔt`. Each path is a confined Brownian bridge sampled at 96 intervals. The endpoints coincide so dragging the timeline back to the same frame reproduces the same motion. The 303 K temperature, effective viscosity of 6 mPa·s, 40 ns span per loop, magnifications and confinement radii are visualization choices. Real [diffusion in yeast](https://pmc.ncbi.nlm.nih.gov/articles/PMC4347614/) depends on the local environment. The crowd is depth-filtered to keep the main subject visible. It has no calibrated volume fraction or collision solver.

[Membrane patches](../web/src/cinema/bilayer.ts) use distances from projected transmembrane residues to exclude overlapping lipid sites. Head groups near the protein tilt and move less. Long waves carry opposing leaflets together. Gold sterol markers, a cytoplasmic bias for [phosphatidylserine](https://pmc.ncbi.nlm.nih.gov/articles/PMC4234269/) and outer sphingolipid markers distinguish the plasma membrane. Four-tail [cardiolipin](https://pmc.ncbi.nlm.nih.gov/articles/PMC8755574/) appears in the inner mitochondrial membrane. Relative abundance, local enrichment and the distance rule are artistic parameters. No binding energies, lipid identities or membrane forces are inferred from these contacts.

For lighting comparisons, pause the film and enable **Limit live resolution to 1×**. High and Ultra share the depth-of-field response and contact shading. Desktop WebGPU adds a soft directional shadow and, on supported devices, one indirect bounce in Ultra. The same contact visibility is used for both paths. The [browser test](../web/tests/cinema.spec.mjs) checks linear luminance in the same crop of every scene, along with repeatability after switching quality.

## Maintaining the molecular artwork

The [renderer](../web/src/cinema/structure.ts) builds smoothed surfaces from Cα and side-chain centroids for proteins, and C4′ and base centroids for RNA. **Protein backbone** connects consecutive landmarks with breaks at missing residues and cut faces. Ultra adds a selection of non-hydrogen atom positions to the surfaces. The ten base structures contain 47,234 landmark records and 215,932 candidate atom positions before sectioning, instancing or mobile thinning. Each coordinate is part of a deposited model. Map resolution and model completeness vary. For example, the 7 Å proteasome map does not establish the position of every side-chain atom independently.

The checked-in [coordinate data](../web/src/cinema/structures.ts) come from the [CC0 wwPDB archive](https://www.rcsb.org/pages/usage-policy). The [conversion script](../scripts/cinema-structures.py) records author chain selections, source SHA-256 digests, origins and right-handed view transforms. A 14-byte header stores chain code, residue number, landmark and centroid offset in tenths of an ångström, local crowding and an atom count. Up to five four-byte records per landmark store offsets and element codes. A neighbourhood heuristic selects those sites. The script fits matched residues in three additional structures by least squares, disallows reflections and reports the residual for each moving part. Rigid interpolation uses the fitted rotations and translations. It cannot reproduce an atomistic trajectory. The web build needs no scientific Python packages or structure downloads.

To regenerate the data from the repository root, use Python 3.10 or later in a development environment with Gemmi, NumPy and SciPy installed.

```sh
mkdir -p /tmp/cinema-pdb
for id in 8KG6 7VH6 6J2C 9GO5 2F6H 1N2D 7PLV 7PM9 7TK6 7TK2 8YLR 8YLD 3B5N; do
  curl --fail --location "https://files.rcsb.org/download/$id.cif.gz" --output "/tmp/cinema-pdb/$id.cif.gz"
done
python3 scripts/cinema-structures.py /tmp/cinema-pdb
npm run build --prefix web
```

A changed source archive stops regeneration before the output is replaced. Review the deposition, selections and residue landmarks before accepting any revised archive.
