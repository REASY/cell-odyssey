# M16 · Actin cables, secretion and cortical patches

This chapter describes the **Metabolism** and **Cell cycle** reference views. The default [Live cell](explorer.md#live-cell) uses the regulated model’s paid transport and packet inventory on these paths.

The [traffic model](../web/src/space/traffic.ts) follows representative post-Golgi carriers into a growing yeast bud. It also shows cortical actin patches assembling and moving inward at local endocytic sites. The two processes have separate trajectories. Only a completed secretory tether increments the delivery count.

**Scope [A].** This is an uncalibrated kinematic model. The host supplies elapsed simulation time, resource availability and cell geometry. Coupling is one-way. The traffic model consumes no extra ATP or membrane inventory and cannot drive growth or division. A delivery is a model event. Inferring secretion rates, ATP cost or transferred membrane area in the reference culture from this count would require further measurements.

## Biological basis and evidence

| Observation in budding yeast | Use in M16 |
| --- | --- |
| Individual Golgi cisternae are dispersed through the cytoplasm in *S. cerevisiae* ([Rossanese et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC2148216/)). Live-cell tracking links polarized vesicle transport to Myo2 ([Schott et al.](https://doi.org/10.1083/jcb.200110086)). | [A] Three paths start around one representative Golgi region. The actin cable carries a marker for a motor ensemble. |
| Classical post-Golgi carriers have diameters around 80–100 nm. Estimates for moving puncta suggest multiple Myo2 motors ([Donovan and Bretscher](https://pmc.ncbi.nlm.nih.gov/articles/PMC3725570/)). | [I] A 90 nm diameter represents this range. [A] The center sits 65 nm in front of the cable along the scene's positive z axis. Motor orientation and individual heads remain unresolved. |
| Myo2 has actin-activated ATPase activity ([biochemical assays](https://pmc.ncbi.nlm.nih.gov/articles/PMC3162397/)). The relationship between ATPase activity and processivity depends on the track and assay ([Hodges et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC3570268/)). | [A] A dimensionless resource input scales progress. [U] A strain- and condition-matched speed law involving free MgATP, load and cable composition is unavailable here. |
| [High-resolution imaging](https://doi.org/10.7554/eLife.78750) resolved about 5 s of pre-fusion tethering and early Myo2 loss during that interval. An [earlier study](https://pmc.ncbi.nlm.nih.gov/articles/PMC4508886/) reported longer tethering. | [I] The full-drive tether lasts 5 s. [A] The docked phase combines tethering and preparation for fusion. The motor coordinate still locates the attachment site. |
| Cortical actin patches participate in endocytosis and disassemble after internalization ([Kaksonen et al.](https://doi.org/10.1016/S0092-8674(03)00883-3)). Endocytic markers can move about 200 nm inward ([patch measurements](https://pmc.ncbi.nlm.nih.gov/articles/PMC2777095/)). | [A] Twelve sites form two rings on the bud. Each assembles, moves up to 180 nm inward and fades over a 16 s cycle at full drive. These sites do not remove membrane or produce tracked endosomes. |

The transferred quantities [I] provide scale. There are no matched measurements [M] for the complete three-dimensional paths or the timing of these events under the simulated conditions.

## Time, geometry and event accounting

All following choices are assumptions [A]. Coordinates use µm and elapsed intervals use seconds. A snapshot read has no effect on the simulation. For each supplied interval $\Delta t$, the resource factor $d \in [0,1]$ adds $d\,\Delta t$ to cumulative effective seconds $w$. The model has no wall clock, animation-frame counter or random draw. Zero drive stalls moving vesicles and freezes docking and patch turnover. A change in imposed geometry can still move their coordinates.

For route $i \in \{0,1,2\}$ the transit and tether durations sum to $P=3+5=8$ effective seconds. The staggered initial phases represent traffic already in progress. The completed-event count and age on each route are

$$
N_i=\left\lfloor\frac{w+iP/3}{P}\right\rfloor,\qquad
a_i=w+iP/3-PN_i.
$$

The motor advances to fraction $\min(1,a_i/3)$ of the route's chord length. The final 5 effective seconds are spent at the cortex with a nominal 10 nm membrane gap. Each completed tether replaces the carrier with a new identity at the source. The counter $\sum_i N_i$ includes deliveries skipped over by long host intervals. At constant geometry the reported speed is the mean of $d L_i/(3\ \mathrm{s})$ across route lengths $L_i$, excluding dwell. The fixed transit time makes this speed depend on bud size. The model omits individual motor stepping, detachment, vesicle queues and stochastic waiting times.

The mother ellipsoid has semiaxes $(2.55,2.28,2.22)$. The host supplies the bud radius factor $b\in[0.30,0.81]$ and separation fraction $s\in[0,1]$. The spherical bud has radius $r=2.28b$ and center along the normalized $(0.86,0.51,0)$ direction, at distance $2.42+0.75r+s(0.25r+0.35)$. Two cubic Bézier segments per cable meet with matching tangents at the neck. Each segment contributes 24 chords. Resizing preserves normalized progress and repositions docked cargo against the new cortex. Prescribed curves clear the reference nucleus and vacuole. Moving obstacles, collisions with other organelles and force balance remain outside this approximation.

Positive separation closes the intercellular route at the **start** of the supplied interval. The host should split an interval at division to credit any preceding deliveries. Remaining carriers retire without incrementing the counter. Bud patches retain their local phase and follow the departing bud. Starting another connected lineage requires a fresh traffic model.

## Verification

The [isolated tests](../web/tests/traffic.spec.mjs) check sampled envelope and organelle clearance, contact with tracks, travel and docking times, patch motion, drive and pause, large-step counts, growth, division and input rejection. From the repository root with web dependencies installed, run these tests without a rendering device or local server.

~~~sh
cd web
./node_modules/.bin/playwright test --config tests traffic.spec.mjs --workers=1
~~~

These checks establish numerical and geometric behavior. Biological validation would require independent trajectories of marked carriers, measured arrival and tether-time distributions, and patch lifetimes stratified by bud size and substrate history.
