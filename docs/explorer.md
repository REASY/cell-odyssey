# M10–M17 · Exploring a budding yeast cell

[Build and run](../web/README.md#build-and-run) · [Choose a scene](http://127.0.0.1:4173/#home) · [Open Live cell](http://127.0.0.1:4173/#explorer) · [Open Research Lab](http://127.0.0.1:4173/lab.html) · [Open Diffusion](http://127.0.0.1:4173/lab.html#diffusion)

**Start with the mitochondrial network.** Open Live cell, rotate the cell, select the orange tubules and focus the camera. Use **Cutaway** to move a plane through the cell. Under **Explore reactions**, select W05 for ATP synthase or W06 for adenine nucleotide exchange. Pause at 10 s, compare the two feed conditions and use the lab to check the model against observations.

The [reference organism](science/01-reference-cell.md) is *Saccharomyces cerevisiae* CEN.PK113-7D. Choose **Live cell** on the opening screen to follow the regulated model. Metabolism and Cell cycle share the main explorer. Diffusion opens in the separate lab file. All three reference experiments retain their own clocks and inventories. Selecting a new experiment returns to its initial state. Open **About the models and controls** to pause, read assumptions and inspect the current numerical state.

| Experiment | What determines the displayed state? | What can be tested? |
|---|---|---|
| Live cell | One accepted [regulated cell](regulated-cell.md) supplies both the explorer and the molecular close-ups. | Compare interruption, steady feed, sustained scarcity and refeeding. The model buffers ATP too strongly during interruption. |
| Metabolism | The [lower glycolysis model (M9)](lower.md) compares steady glucose supply with a feed interruption. | Track signed rates and pools through the 120 s restart. Compare 0–540 s in the lab. M9 misses the early phosphoenolpyruvate decline and subsequent ATP recovery. |
| Diffusion | A separate [three-dimensional tracer](field.md) has a permeable outer boundary, two excluded volumes, two binding regions and a mobile product. | Change the bath, transport or processing. Where does product first accumulate? Does net entry reverse? |
| Cell cycle | A [resource budget](life.md) updates a growing bud, finite reserve, adaptation, damage and repair each minute. | Switch medium during the cycle. Compare recovery, first separation and terminal damage in the model. |

## Live cell

Start with **Feed interruption** and pause at 80 s. The model predicts 8.756 µmol ATP/g dry mass, compared with the R1 assay mean of 3.194. Select **Vesicles** for busy motors and fused packet equivalents or **Ribosomes** for occupancy and translation work. Try **Starvation** and **Refeeding** on either side of 120 s. The former reaches 540 s without division. Refeeding restores the glucose supply. An unmet checkpoint at the horizon gives no evidence of cell death.

The [Rust stream](../crates/vita-engine/src/network/cell/report/scene.rs) checks a ledger at each whole second. [Playback](../web/src/scene.ts) accepts contiguous batches with matching condition, reaction identities, vector sizes, packet order and checkpoint status. Seeking ahead waits for the requested state or the biological endpoint. Seeking backward reads the same archive. Camera moves and quality changes never step the solver. The inspector shows whole-second values. The [scene projection](../web/src/space/cell-motion.ts) blends motion between already accepted frames.

| Visible feature | Input and display assumptions |
|---|---|
| Mint, pink and gold streams | G00, T01 and W06 rates control counts and direction. Signed cumulative transfers advance the markers. The reaction diagram uses the selected reaction’s absolute extent and signed rate. |
| Mitochondria and membranes | Voltage controls mitochondrial brightness. Violet dots follow W04 oxygen reduction. Cyan pulses follow cumulative ATP paid by the plasma membrane and vacuolar pumps. |
| Translation and damage | The occupied fraction of 200,000 ribosomes sets representative ER counts. Translation ATP advances the foreground highlights. The red damage markers saturate at 40 µmol C/g₀ of damaged protein. This is a display scale. |
| Cargo and recycling | Each twelfth FIFO packet midpoint supplies a stable ID, capped at 48 glyphs. The cumulative packing, dispatch, docking and fusion boundaries determine stage and position. Transit shows two motors per glyph. Recycled carbon advances cortical patch animation. Separation removes the three routes. |
| Glucose and oxygen | Choose a species in the inspector. The legend gives the current range in µmol/g₀ per site. Hue spans that range and opacity also depends on absolute amount. The [texture](../web/src/space/volume.ts) interpolates the 3 × 3 × 3 sites with x fastest and masks the illustrated mother cytosol. The mask and finer texels have no chemical inventory. |
| Size and division | Total volume less bud volume sets the scale of the mother ellipsoid. An equal-volume sphere sets the bud radius. DNA progress guides schematic nuclear placement. The nuclei and camera framing move smoothly between accepted samples, one second apart for the founder and one minute apart for descendants. Only a checked partition separates the cells. The neck and organelle positions are illustrative. |

**Steady feed** supplies a daughter after division at 351 s. The inspector then offers seven projected cycles through three rounds of division. Cell 1 starts at the daughter’s birth. Select a cell to replay its growth from birth in minutes. **Lineage time** counts from Cell 1’s birth. The final minute shows the two child IDs. The [projection](../crates/vita-engine/src/network/cell/report/lineage.rs) supplies carbon allocation, construction ATP and genome progress under fixed capacities. It uses constant carbon density for size. Biochemical overlays, reaction animations and traffic stop in this mode. Opening Cinema from a descendant returns to the detailed founder’s separation.

## Molecular cinema

Open [Molecular Cinema](http://127.0.0.1:4173/cinema.html) from Live cell for seven interactive close-ups. Both links carry the experiment and last accepted whole second. A new worker deterministically replays the run and pauses at the linked second, including in the offline HTML file. The [camera controls](../web/README.md#molecular-cinema) belong to each view.

| Scene | What to follow |
|---|---|
| [Transport](../web/src/cinema/transport.ts) | The camera travels with a secretory vesicle. Its cutaway shows cargo and the two leaflets at the rim. Follow the coiled arms of the Myo2 motor to its two heads, which alternate contact with the turquoise actin filament. |
| [ATP synthesis](../web/src/cinema/synthesis.ts) | The cut membrane exposes bent lipid tails and the rotor ring. Follow the cyan proton markers and watch the shaft rotate inside the gold and orange head. The violet stalk stays fixed as the three pockets open in turn. |
| [Translation](../web/src/cinema/translation.ts) | Look for paired RNA backbones on the ribosome and the ring-shaped bases on the messenger RNA. Green transfer RNAs move through the gap between subunits as the orange peptide emerges. |
| [DNA unwinding](../web/src/cinema/replication.ts) | Follow the gold template into CMG and the green template around the outside of the motor. |
| [Proton pump](../web/src/cinema/pump.ts) | Orbit above Pma1 to see the six subunits. Watch for cyan flashes at their separate proton exits. |
| [Proteasome](../web/src/cinema/proteasome.ts) | Look through the cutaway at the motor pulling a protein down into the chamber where short fragments appear. |
| [Fusion](../web/src/cinema/fusion.ts) | Follow the turquoise leaflet from the vesicle lumen through the pore as cargo leaves the cell. |

[Model-driven motion](../web/src/cinema/live.ts) follows the [quantity assigned to each scene](molecular-cinema.md#what-advances-a-scene). Chapter changes retain the current biological time. Playback stops at the same endpoint as Live cell. One second of film at 1× covers 25 biological seconds. The guided camera retains its 12-second loop. A change of condition discards the earlier stream. Choose **Illustration** to loop without a simulation worker.

Select **Scene notes and sources** to see the evidence behind the view. **Protein backbone** shows traces from [deposited structures in all seven scenes](molecular-cinema.md), including RNA in the ribosome. The motor head in Transport uses a vertebrate myosin V proxy. Approximate surfaces, colours, motion, counts and timing are artistic choices [A]. The [lens](../web/src/cinema/lens.ts) focuses at the camera target and weights neighbouring samples by depth. WebGPU adds contact shading and bloom. In **Ultra**, a directional light casts moving shadows across the machinery. [Background clusters](../web/src/cinema/immersion.ts) drift behind the focal plane and follow the same 12-second clock. The [molecular meshes](../web/src/cinema/molecules.ts) have three levels of detail. Projected size determines which level each group of molecules uses in a live frame or an exported image.

Use the same [quality controls](#resolution-and-png-export) in Cinema and the cell explorer. The Cinema download button and **Save PNG** both capture the current time and camera pose without captions or controls. Playback holds during rendering and then returns to its previous state. The filename records the location and time in milliseconds. Both viewers use the same [display](../web/src/space/display.ts) to recover on WebGL 2 after WebGPU device loss.

## M10–M12 · Spatial representation and inspection

The [reference frame](../web/src/space/geometry.ts) uses micrometres, with the mother at the origin and the initial camera looking in from slightly off the positive z axis. The [catalog](../web/src/space/catalog.ts) assigns twelve stable structure IDs to the [procedural anatomy](../web/src/space/anatomy.ts). IDs connect the same material group to a label, a ray intersection, the inspector and a visibility switch. Labels and rings are projected from 3D anchors. They can be obscured or omitted to avoid overlaps. The scale bar gives length in the plane through the orbit target. Perspective changes the apparent size of objects at other depths.

The ellipsoid semiaxes are (2.55, 2.28, 2.22) µm [A]. The nuclear centre and radius are (−0.73, 0.42, 0.18) and 0.79 µm [A]. For the spherical vacuole exclusion in **Diffusion**, the centre and radius are (0.87, −0.56, 0.04) and 0.78 µm [A]. The bud lies along the normalized (0.86, 0.51, 0) direction [A]. [Traffic](traffic.md) specifies its position and size as it separates. The [mask check](../web/tests/geometry.spec.mjs) enumerates all 32³ candidate voxel centres and compares every included coordinate in order with Rust's independently constructed domain.

These coordinates describe a synthetic specimen. No segmented CEN.PK113-7D image or fitted organelle distribution was available [U]. The display emphasizes recognizable morphology [I] and uses assumed positions, counts, membrane separations, colours and surface details [A]. Meshes can intersect. M9 retains its [own volumes and electrical boundaries](science/12-compartments.md). Neither camera changes nor mesh volumes enter its equations.

| Biological observation | Display choice and limits [A] |
|---|---|
| [Single-cell phenotyping](https://pubmed.ncbi.nlm.nih.gov/26543200/) shows the diversity of budding yeast morphology. The [wall](https://pmc.ncbi.nlm.nih.gov/articles/PMC3522159/) and [vacuole](https://pmc.ncbi.nlm.nih.gov/articles/PMC2906225/) have distinct roles. | A layered wall, one vacuole and a [nucleus](../web/src/space/nucleus.ts) with pore rings, bundled chromatin and a granular nucleolus. A single arrangement omits cell-to-cell variation. |
| [3D imaging of yeast mitochondria](https://pmc.ncbi.nlm.nih.gov/articles/PMC122530/) reveals a changing tubular network. [Inheritance experiments](https://pmc.ncbi.nlm.nih.gov/articles/PMC2248338/) track entry into the bud. | Branched tubules with open strips reveal folded inner surfaces. Fold number and spacing are illustrative. Daughter landmarks grow with the bud. Fission, fusion and active inheritance pathways remain unresolved. |
| The [ER](https://pmc.ncbi.nlm.nih.gov/articles/PMC99604/) has perinuclear and cortical regions. [Yeast Golgi cisternae](https://pmc.ncbi.nlm.nih.gov/articles/PMC2148216/) are dispersed. | Curved sheets, representative attached and free ribosomes, separated pink cisternae and vesicles. The arrangement illustrates translation. Individual ribosomes and protein products have no simulated inventories. |
| [Carrier tracking and actin experiments](traffic.md#biological-basis-and-evidence) and [imaging of nuclear segregation](life.md#biological-motivation) motivate directed movement and staging. | The scene displays cable-bound cargo, cortical patches, an inherited nucleus and a contracting neck ring. The paths and inheritance timing are imposed. |

Drag to orbit, use the wheel or pinch for continuous zoom, and double-click an organelle to focus. Keyboard controls on the canvas are the arrows, plus, minus, Home and Space. **Transparency** changes wall opacity. **Cutaway** clips in the viewing direction and updates hit testing. Neither option removes a boundary from the solver. The browser uses Three.js with WebGPU or WebGL 2. A separate [chart lab](../web/README.md#lab-controls) remains available with SVG.

### Inspecting fine structure

In **Live cell** or **Metabolism**, choose **Tour** to take a [camera path](../web/src/space/tour.ts) through the cell. The camera visits the mitochondrial folds, nucleus, lipid droplets, vacuole, Golgi apparatus and bud, skipping hidden structures. It returns to the whole cell after about 35 seconds with all layers visible. Drag, scroll, press Esc or use **Stop tour** to take control at any point. The tour runs only on request. It uses the colour view, turns off auto-rotation and temporarily restores the default wall opening. The experiment keeps playing or stays paused as before. Press Space with the canvas focused to change playback independently.

On desktop, **Expand scene** hides the panels and labels. Press Space with the cell focused to pause or resume, and Esc to restore the panels and your previous label setting. Rotate the [mitochondrial network](../web/src/space/mitochondria.ts) to look through the openings at the folds, or focus on the [endoplasmic reticulum](../web/src/space/cisternae.ts) to see the ribosomes on its surface.

Scroll over a feature to zoom toward it. Inside the nucleus, the [double membrane](../web/src/space/envelope.ts) has 106 open channels. Eight spokes surround each channel, with a basket on the nuclear side. Look for paired strands wound around chromatin cores. The [renderer](../web/src/space/assemblies.ts) switches to more detailed meshes as their projected size grows. This reveals the ribosomal subunits on rough ER, the lobes and stalks of ATP synthases on the mitochondrial folds, paired lipid heads and tails at the cut edges, and pumps on the vacuole. The molecular shapes and counts are illustrative [A].

In **Ultra**, look for the fine arms on the cytoplasmic side of each [nuclear pore](https://pubmed.ncbi.nlm.nih.gov/14960378/) and the rows of tubulin extending from the [spindle pole body](https://pmc.ncbi.nlm.nih.gov/articles/PMC3317796/). In the mitochondria, the raised inner membrane folds carry [V-shaped ATP synthase pairs](https://pubmed.ncbi.nlm.nih.gov/22864911/) along their ridges. The broader faces show an illustrative arrangement of [respiratory complexes III and IV](https://www.nature.com/articles/s41594-018-0172-z). The spacing, abundance and placement of the complexes are artistic choices [A].

Use the layer list to select a structure, then choose **Focus**. These close-ups also work with playback paused.

| Structure | What to look for in Ultra |
|---|---|
| Lipid droplets | One row of heads at the cut edge. Three tails extend from each short backbone in the exposed oil. |
| Peroxisomes | A green [membrane cutaway](../web/src/space/sections.ts) with two rows of heads and clusters of folded enzymes. Hide this layer independently of the vesicles. |
| Vesicles | Paired struts meet at raised hubs on the pink [carriers](../web/src/space/carriers.ts). The amber carriers have projecting arms. During playback the bright moving cargo has a two-headed motor until it docks. |
| Ribosomes | The gold strand of [messenger RNA](../web/src/space/polysomes.ts) passes between the subunits. Follow it toward the longer peptide chains. |
| Endoplasmic reticulum | Look for gaps through the overlapping blue sheets and short curved rods on the [exit buds](../web/src/space/er-exit.ts). |
| Nucleus | Branching RNA strands follow the rose crescent. On the opposite side, trace the cyan fibres from the [spindle pole](../web/src/space/spindle.ts) to the small rings near chromatin. |
| Mitochondria | Follow the gold and turquoise DNA strands around a protein cluster between two folds. |
| Cell wall & membrane | Look along the silhouette for [branched sugars](../web/src/space/brush.ts) projecting through the shorter brush. |

The cutaways, molecular packing, strand lengths and chromatin contacts are illustrations [A]. The camera targets these sites for inspection. They add no biochemical state or independent simulation clock.

Double-click **Golgi apparatus** to inspect the [curved sacs](../web/src/space/cisternae.ts). Orbit to see how the membrane folds back through each opening. Follow the rims to small buds with partial protein cages. The individual sacs sit at different angles in loose groups so the transport routes remain visible [A].

Double-click **Vacuole** to look through the [illustrated cutaway](../web/src/space/tonoplast.ts). Two rows of lipid heads trace the membrane edge. The artistically enlarged section exposes suspended bodies, folded cargo and short chains representing polyphosphate [A]. The window turns with the vacuole. Diffusion uses the original spherical exclusion.

Follow the [braided filaments](../web/src/space/cytoplasm.ts) to the **Bud**. Look for paired filaments in the collar, then follow the [blue ER network](../web/src/space/bud-er.ts) along the cortex. The attached ribosomes face inward. Hide the ER in the layer panel to see the actin patches underneath. The [fine structures](../web/src/space/detail.ts) use the coordinates of their parent structures and many proteins are enlarged for visibility [A].

The moving glints in nuclear pores, along nucleolar strands, at mitochondrial folds, on peroxisomes and on the vacuole illustrate transport [A]. Their phase follows the same accumulated activity as the animated traffic. Pause stops them and seeking restores their positions. The solver does not count these particles or use them to calculate rates. The blurred cells in the background are part of the lighting illustration. Diffusion suppresses the fine particle layer so the tracer colours remain visible.

The [outer wall](../web/src/space/exterior.ts) follows the growing bud through separation. The opening turns with the camera. **Cutaway** replaces this opening with a movable plane. Slicing, hiding the bud or envelope, and switching to fluorescence or diffusion restore separate translucent surfaces so the layers can be inspected independently. These changes leave the tracer domain and the cell’s volume budget intact.

In **Live cell**, **Metabolism** or **Cell cycle**, use **SEM** to orbit the intact surface in monochrome. Double-click to zoom. Press **SEM** again or select an internal structure to return to the interior. The scar rims and depressions draw on [scanning electron micrographs, Fig. 5, control row](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0128611#pone-0128611-g005) and [atomic force microscopy profiles, Fig. 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC3925996/). The [thin section of heat-shocked yeast in the Cell Image Library](https://www.cellimagelibrary.org/images/50826) provided a visual reference for the neck and crowded interior. The shapes, scar count and contrast are artistic choices [A]. This view simulates the appearance of microscopy without modelling the instrument or reconstructing a particular specimen.

**Fluorescence** highlights the selected structure in false colour and dims its neighbours. Only one lens can be active at a time. Both pause in **Diffusion** to preserve tracer colours. The [surface textures and stains](../web/src/space/optics.ts) are illustrative [A]. Brightness depends on selection, lighting and viewing angle. Use the inspector for quantitative values.

### Reading the microscopy references

The colour cutaway combines evidence at different scales. No single acquisition resolves this entire view. The links identify the features that informed the geometry. Colours, light emission, placement, repetition and magnification of small features are visual choices [A].

| What to look for | Evidence and interpretation |
|---|---|
| **Peroxisomes** | [Peroxisome biology](https://pmc.ncbi.nlm.nih.gov/articles/PMC6322382/) motivates the separate enzyme-filled compartments. The four cutaways are fixed landmarks. Neither enzyme abundance nor a response to carbon source is inferred. |
| **Nucleolus and spindle** | The branching pattern borrows from [Miller spreads of yeast rDNA](https://pmc.ncbi.nlm.nih.gov/articles/PMC3813855/). Its placement on the exposed crescent is illustrative. [Yeast kinetochore structures](https://pubmed.ncbi.nlm.nih.gov/29724956/) inform the rings around the microtubules. The display attaches them to nearby chromatin samples without assigning chromosome identities. |
| **ER exit sites** | [COPII coat structures](https://pubmed.ncbi.nlm.nih.gov/17604721/) motivate the curved rods and four-way contacts. The partial cage uses a simplified geometric pattern. |
| **Vacuole and lipid droplets** | [Soft X-ray tomography of budding yeast, Figs. 5 and 6](https://pmc.ncbi.nlm.nih.gov/articles/PMC12509287/) shows variation in vacuolar curvature, local depressions and droplets near the nucleus and vacuole. The [display mesh](../web/src/space/storage.ts) uses a single lobed vacuole and a small group of amber droplets near this interface. [Droplet structure](https://pubmed.ncbi.nlm.nih.gov/38566530/) motivates the distinct core and surface shading. The [vacuole review](https://pmc.ncbi.nlm.nih.gov/articles/PMC2906225/) informs the illustration of material delivered for degradation. The exact cargo, folding and abundance are artistic choices. The droplets have no simulated lipid turnover. Diffusion restores the spherical exclusion and hides droplets. |
| **Paired heads on the mitochondrial folds** | [Cryo-electron tomography of yeast ATP synthase](https://pubmed.ncbi.nlm.nih.gov/22864911/) resolves V-shaped dimers in rows along curved crista ridges. The [paired stalks](../web/src/space/mitochondria.ts) use the reported 86° included angle. The heads are enlarged for visibility. Their count does not set the ATP synthesis rate. [Respiration-associated constrictions](https://www.nature.com/articles/s41467-025-60658-9) depend on growth conditions. Mild variations in tube width here are fixed, with no inferred transition during glucose interruption. |
| **ER and Golgi** | [Yeast ER tomography](https://pubmed.ncbi.nlm.nih.gov/21502358/) informs the sheets and branching tubules at the cortex. [Tomograms of yeast Golgi compartments](https://onlinelibrary.wiley.com/doi/10.1111/tra.12192) show openings in individual cisternae. [Live imaging of clathrin at the yeast trans-Golgi network, Fig. 7](https://www.frontiersin.org/journals/cell-and-developmental-biology/articles/10.3389/fcell.2024.1324906/full) motivates the coated buds. The polygonal cages borrow the geometry of [clathrin coats seen by cryo-ET](https://pubmed.ncbi.nlm.nih.gov/17095010/). Their shape and coverage are illustrative. |
| **Bud and neck** | [Septin orientation in the neck](https://pubmed.ncbi.nlm.nih.gov/17006515/) informs the lengthwise filaments. The collar is an illustration of the attached state. The [branched actin patches](https://pmc.ncbi.nlm.nih.gov/articles/PMC2172413/) follow the existing traffic clock. |
| **Outer edge** | [Yeast wall surface studies](https://pmc.ncbi.nlm.nih.gov/articles/PMC7389267/) motivate the contrast between the outer mannoprotein layer and inner glucan-rich material. The [fine brush](../web/src/space/brush.ts) samples surface patches on both lobes. Individual strokes have no molecular identity. The short [curved lattices](../web/src/space/eisosomes.ts) inside the mother cell illustrate the half-pipe shape of [eisosomes](https://www.nature.com/articles/s41586-024-07720-6). |

### Resolution and PNG export

The explorer and Molecular Cinema share [structural layers](../web/src/space/structure.ts). The three fixed presets build on each other. The additional structures are illustrative [A]. Changing presets keeps the camera, clock, selected organelle and model state intact. In Diffusion and simulated SEM, presets adjust resolution only.

| Preset | Cell interior | Molecular Cinema |
|---|---|---|
| Eco | Main organelles, major chromatin fibres, cristae and moving cargo | Motor, vesicle cutaway, rotating ATP synthase, ribosome and moving RNA |
| High | Nucleolar branches, ER exit buds, polysomes, vesicle cages, respiratory complexes, bud ER and cutaway lipid heads | Vesicle channels, lipid tail bends, side-chain markers and diffusing protein clusters |
| Ultra | Paired DNA strands, pore filaments, tubulin rows, branched wall sugars, membrane channels, eisosomes, bud ER ribosomes, septin pairs, vesicle arms, enzyme folds and lipid tails | Selected exterior atom sites, folded cargo, more soluble protein clusters and additional lipid detail |

Check **Limit live resolution to 1×** to compare these layers at the same pixel dimensions. This caps the live render at one pixel per CSS pixel across presets. Mesh refinement still follows projected size as you zoom. PNG exports use the selected structural layers and their own sampling budget.

Open the quality menu in the lower right to see the live and saved pixel dimensions. **Auto** adjusts live resolution and switches between Eco and High structure as frame times change. The renderer lowers its target after sustained slow frames and waits for several seconds of headroom before raising it. Pauses and PNG exports are excluded from the timing window.

**Phones** start in Auto. A coarse primary pointer and a short screen or viewport edge of 640 CSS pixels or less select the phone profile at startup. Portrait and landscape use the same meshes. The renderer caps presentation at 60 frames per second. Eco, High and Ultra target 1×, 2× and 2.75× respectively. The live area limit is 1.3 megapixels, or 2 megapixels in Ultra. A phone PNG uses one exposure up to 2,048 pixels on the long edge and 3 megapixels.

Phone geometry uses fewer samples along the same mitochondrial branches, cristae and membrane sheets. The cell builds nuclear pore complexes, ATP synthase rows and other fine machinery as they become large enough to see. Cinema limits the tessellation of batches of repeated molecules. These choices affect the illustration only. The model clocks, tracer exclusions and simulation data are unchanged.

**Desktop** starts in High. **Eco** targets one pixel per CSS pixel. **High** follows the screen density, with a minimum scale of 1.35× on WebGPU and 1.15× on WebGL 2. **Ultra** targets the larger of 2.25× and 1.5 times the screen density. The [resolution limits](../web/src/space/resolution.ts) keep the live frame within the device's texture size and a budget of 16.8 megapixels on WebGPU or 9.4 megapixels on WebGL 2.

Choose **Save PNG** to capture the current camera, lens and layers without labels or controls. The experiment and camera hold still until the export completes or you cancel. On desktop WebGPU, the [exporter](../web/src/space/capture.ts) renders overlapping tiles up to a combined 7,680 pixels on the long edge and 40 megapixels. **Ultra** renders each tile at twice its output width and height before downsampling. **High** and **Eco** save the same dimensions faster. On desktop WebGL 2 the export uses a single frame up to 5,120 pixels on the long edge within the live pixel budget.

### Lighting and focus

Double-clicking or double-tapping adjusts framing to the size of the target. Reduced motion makes this focus change instant. The desktop WebGPU renderer uses shadow mapping and a [high dynamic range rendering pass](../web/src/space/lighting.ts). A 16-sample filter weights nearby pixels by their depth relative to the focal plane. The phone pipeline uses five lens samples and half-resolution ambient occlusion. Phone shadow maps are 1,024 pixels square and enabled in High and Ultra for the cell and in Ultra for Cinema. The depth buffer resolves the nearest opaque surface, so overlapping transparent membranes can share an approximate blur. The filter draws on [AMD's depth-of-field treatment](https://gpuopen.com/manuals/fidelityfx_sdk/techniques/depth-of-field/). Highlight compression uses a shared gain across colour channels, inspired by [Khronos PBR Neutral](https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral). SEM bypasses the colour and bloom passes. WebGL 2 keeps the geometry with simpler lighting. If the WebGPU display device fails, the viewer tries WebGL 2 while keeping the current experiment and camera.

Both viewers use [surface relief](../web/src/space/relief.ts) attached to the local coordinates of each membrane or protein. Fine relief fades as it becomes smaller than a pixel. In the colour view, **Ultra** uses [screen-space indirect lighting](../web/src/space/indirect.ts) on desktop WebGPU devices with renderable packed HDR textures. This approximates shadows and reflected colour from visible neighbours. Live views trace indirect light at half the width and height, then use the full-resolution depth buffer to keep outlines sharp. PNG tiles trace at full resolution. Surfaces hidden from the camera or outside a rendered tile cannot contribute. The filter uses a single frame so replaying a moment gives the same lighting. Other WebGPU configurations keep the ambient occlusion pass. Fluorescence, SEM and Diffusion keep their own lighting.

Granule drift and [scattered light in the surrounding medium](../web/src/space/medium.ts) are visual cues for depth [A]. Their movements follow the display clock and carry no information about diffusion rates.

## M13 · Metabolism reference trajectory (M9)

The [Rust network](../crates/vita-engine/src/network/inspect.rs) returns the identities, equations and signed instantaneous rates of the 61 active M9 entries, including unresolved transfers. The [worker](../web/src/space/metabolism.worker.ts) checks that both handles have the same manifest, then reads rates at the same accepted seconds as the stocks. The [archive](../web/src/space/sources.ts) rejects mismatched run, sequence, time, vector size or nonfinite values. Seeking waits for the requested sample. The inspector shows the last completed second, with no interpolation of chemical state.

- Amounts are µmol/g dry biomass and rates are µmol/(g dry biomass · s). The written forward direction is positive. A zero rate means zero **net** flux. It says nothing about gross forward and reverse turnover.
- The [reaction selector](../web/src/space/reactions.ts) searches identities, names and molecular equations. The diagram follows a representative location in the selected compartment. The terms keep the same order as the written net equation. Mint terms are consumed, gold terms are produced and the arrow changes direction if the rate reverses. At zero net rate all terms turn grey and the moving dots stop. Their speed is a visual cue [A]. Position and speed carry no subcompartment localization or kinetic evidence.
- Mint markers show G00 glucose transport, pink markers show T01 pyruvate transport and yellow markers show W06 adenine nucleotide exchange. Their direction follows the sign. Each short tail extends back along the current path and disappears with its marker. Tail length does not measure speed or concentration. The number of markers is proportional to magnitude up to display caps of 32, 12 and 12 at 0.32, 0.22 and 1.9 µmol/(g dry biomass · s), respectively [A]. Small nonzero rates can round to zero markers. Read the signed value in the inspector.
- Brightness scales with the negative inner membrane potential relative to 150 mV [A]. The marker clock integrates the held energy charge over every crossed sample interval. Rewinding rebuilds the accumulated motion. A dot is neither an individual tracked molecule nor an extra reaction.

This is an [F1 compartment trajectory](science/06-fidelity.md) in a 3D view. Local ATP, pyruvate and oxygen gradients remain unknown. A single simulated shape cannot establish individual behaviour from the R1 population assays.

## M14–M15 · Interacting solutes

In **Diffusion**, watch turquoise dots spread around the nucleus and vacuole. The two clusters bind tracer (gold rings) and release mobile product (violet diamonds). Select any symbol in the key to isolate its layer, then select it again to show all three. Disable Processing and restart to see binding without product formation.

After a few seconds on High substrate, switch to Low substrate. The arrows show the current direction of free tracer exchange across the membrane patch. They disappear when Transport is off. Net change since start includes the loss of product across the entire membrane.

Each site label shows the percentage of its binding capacity in use. The playback bar shows the fraction of all intracellular tracer that is bound. Select a label to move the white ring and read the local concentrations in µM. The inspector also shows whole-cell amounts in zmol, with 1 µM·µm³ = 1 zmol.

[Field equations, controls, convergence and checks](field.md) specify a fixed mother-only domain. The bud and other internal structures are absent from this experiment. Its 12,199 voxels have a 0.16 µm pitch and 0.01 s step. The [volume](../web/src/space/volume.ts) composites interpolated slices from a padded 3D texture. Colour, opacity and channel mixing are display functions. Read numerical concentrations at the probes. Hiding the nucleus leaves the impermeable exclusion in place.

The compute worker can use WebGPU independently of the renderer. Rust replays every candidate interval in binary64 and checks local concentrations and the signed global balance before acceptance. Failure retires GPU computation and permits CPU retry. A checked GPU path costs additional work. No speedup or [hardware qualification](science/21-gpu-compute.md) is claimed.

## M16–M17 · Reference traffic, damage and division

[Three paths](traffic.md) run from a Golgi region through the neck to the bud cortex. In **Metabolism**, select **Vesicles** to see the running speed and cumulative deliveries. Actin markers assemble and recede independently of cargo delivery. In **Cell cycle**, the paths resize with the bud and close when separation begins. One model minute drives one second of representative marker motion at full energy so individual trips remain visible. The delivery counter still accounts for all 60 seconds of each completed minute.

The [one-cycle model](life.md) starts with an attached bud. Try 20 minutes of starvation followed by rich medium, then compare with uninterrupted starvation. Costs compete for a limited supply. Structural growth, reserve and spent material must close an integer balance each minute. Red marks scale with the damage score. Nuclear segregation, organelle landmarks and separation use prescribed geometry. The model stops at the first division or terminal damage. The resource units, thresholds and model minutes are assumptions. No ATP is charged to M9, no organelle mesh creates inventory, and the daughter has no independent next cycle.

During playback, the viewer previews the next minute on a copy of the model. The bud, nuclei, damage markers, lighting, camera and growth bar move between samples. The clock, phase, numerical readings and diagnostics show the last completed minute. Pause holds the current pose. Step advances to the next whole minute. Changing the medium redirects the animation from its visible position and applies the new medium to the next step.

On slow displays the viewer processes up to one second of active cell-cycle playback per frame, independently of camera motion. At 30× that covers up to 30 one-minute steps. Every step still runs in order, even when only the final pose reaches the screen.

## What still needs experimental validation?

1. Select one measured solute and define a volume, membrane area, permeability and diffusivity with uncertainties under the same conditions. Replace its lumped pool with a conservative spatial allocation. Retain an explicit map back to the whole-cell measurement.
2. Require agreement with the compartment model in the fast-mixing limit and check spatial convergence, membrane fluxes, charge and numerical error. Measure end-to-end GPU and CPU cost at matched accuracy.
3. Before attributing division to metabolism, identify a growth law, material composition, ATP costs, organelle inheritance and a conservative partition between daughter and mother. Test held-out recovery and reproductive viability. Keep the illustrative cycle available as a separate experiment.

See [browser verification](../web/README.md#verification), [engine checks](../scripts/README.md#rust-workspace-checks) and the [evidence convention](science/07-data-and-standards.md).
