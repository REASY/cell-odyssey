# A Cell Odyssey

[A Cell Odyssey](http://127.0.0.1:4173/) opens with four scene previews. Hover over a name, use the arrow keys, swipe the specimen or choose a dot. Click or tap a scene name to enter. With the keyboard, press Enter on a focused scene. The orbit logo in the explorer and Cinema returns to the menu. [Research Lab](http://127.0.0.1:4173/lab.html) and [Diffusion](http://127.0.0.1:4173/lab.html#diffusion) share a separate page.

The menu highlights your last scene while its 3D preview loads. You can open any scene immediately. The loading indicator disappears after the first frame, and the FPS counter appears when the preview starts. If the device cannot render the preview, the menu keeps the still image and scene links.

Enable **Skip intro next time** to open the most recently visited scene on startup. This remembers the scene only. Each experiment starts at its initial state unless a link supplies a time. If the browser blocks local storage, the menu still works and the preference cannot be saved.

The [previews](src/preview.ts) share one renderer and an independent clock. They illustrate morphology and movement. Captured frames appear while the GPU starts and remain available without 3D support. To refresh the [stills](public/previews) after changing the artwork, build once, run `node web/previews.mjs` with WebGPU-capable Chrome installed, then build again.

On WebGPU browsers with transferable canvas support, the [preview worker](src/preview.worker.ts) builds the scene and renders directly to the canvas. A blocked worker or unavailable transfer falls back to rendering on the page. The menu uses Eco and High, so its renderer skips Ultra-only strand meshes. Opening a scene starts the full viewer with its own quality settings.

To profile a cold visit, record a reload with the browser cache disabled in the Performance panel. The `innercosmos-menu-ready` mark follows installation of the menu controls. The `innercosmos-preview-ready` mark records the first successful preview draw reported to the page. Inspect the `preview` worker track for geometry and rendering costs. The portable HTML sends the controls before the still images, renderer and simulation data. A server that buffers the entire response can delay this early startup.

Choose **Live cell** to open the [3D explorer](../docs/explorer.md). Orbit with the pointer, zoom with the wheel or a pinch, then select a structure to inspect it. Use **Cutaway** and **Transparency** to reveal internal surfaces. On narrow screens the layer button opens the inspector. Reduced motion starts playback paused.

Open the quality menu at the lower right of the cell to change [structural detail and render resolution](../docs/explorer.md#resolution-and-png-export). **Eco** keeps the main shapes and motion. **High** adds molecular surfaces and strands. **Ultra** adds paired chromatin strands, nuclear pore filaments and tubulin rows. Double-click **Mitochondria** to see the paired ATP synthases along the folds. On supported desktop WebGPU devices, Ultra also adds reflected colour between nearby surfaces. Scroll over a feature to zoom toward it.

For a close-up, select **Peroxisomes** in the layer list and choose **Focus**. Compare the two rows of lipid heads on the green membrane with the single row around the exposed **Lipid droplets** core. Focus on **Ribosomes** to trace the gold message between subunits, or **Mitochondria** to find the folded DNA between cristae. The [inspection guide](../docs/explorer.md#inspecting-fine-structure) lists the details visible in Ultra.

Double-click **Golgi apparatus** to see the openings in the pink membrane sacs. Select **Vacuole** and zoom toward the two rows of lipid heads at the cut edge. In **Bud**, follow the blue ER branches and look for the paired filaments around the neck. The positions and colours illustrate cell structure.

For maximum detail, select **Ultra** and leave **Limit live resolution to 1×** unchecked. Check it if you need more FPS during playback. Try switching presets on a paused frame with this option checked to compare geometry at the same resolution. **Save PNG** retains the selected structures and renders without the controls at up to 7,680 pixels on the long edge on desktop WebGPU or 2,048 pixels on phones.

**FPS** counts the frames rendered in the last second. The preview, explorer and Molecular Cinema count live scene draws, including camera movement while paused. The lab counts chart redraws. An idle view settles at 0 FPS. PNG exports are excluded.

In **Live cell** or **Metabolism**, choose **Tour** to fly through the cell. The camera moves even when the model is paused. Drag, zoom or press Esc to take control at the current stop. Double-click an organelle to focus on its internal details. Try **Fluorescence** to isolate a structure in false colour or **SEM** to rotate the textured cell surface in monochrome. Both are illustrative views. On desktop, **Expand scene** hides the panels and labels until you press Esc. [Rendering details](../docs/explorer.md#inspecting-fine-structure) cover the WebGPU effects and WebGL 2 fallback.

| Experiment | Try this | Clock |
|---|---|---|
| Live cell | Inspect **Vesicles**, choose a glucose or oxygen overlay, or compare **Starvation** with **Refeeding**. Under steady feed, use the lineage menu to follow a descendant. | [Regulated model](../docs/regulated-cell.md), accepted seconds to division or 540 s. Descendant projections use minutes. |
| Metabolism | Select **Explore reactions** and search for G00. Compare feed interruption with steady feed at 10 s. | M9, 0–540 s at 1 s observation intervals |
| Cell cycle | Try starvation, then switch back to rich medium before damage reaches the threshold. | [One bud](../docs/life.md), 1 min steps |

The experiments share the scene. Switching experiments resets the time and inventories. Use **About the models and controls** to pause and inspect runtime details, including the rendering and compute backends. The explorer needs WebGPU or WebGL 2 for 3D. Diffusion has an independent CPU fallback. The chart lab can display SVG if neither renderer is available.

## Using a phone

Open the [hosted app](#hosted-version) on your phone. Drag with one finger to orbit, pinch to zoom, or move two fingers together to pan. Tap an organelle to inspect it or double-tap to focus. In portrait, drag the inspector handle up for more room or down to dismiss it. Tap **Expand scene** for a larger cell view and tap it again to return. Cinema has a similar **Hide controls** button.

Phones start in **Auto**. Watch the resolution in the quality menu as the renderer responds to sustained changes in frame time. **Eco**, **High** and **Ultra** set fixed targets. Phone presets use lighter geometry and cap the number of pixels per frame. Zoom toward a structure to see finer machinery. [Rendering budgets](../docs/explorer.md#resolution-and-png-export) apply independently of the simulation.

## Molecular cinema

Select **Molecular Cinema** in Live cell to open the current condition paused at the last whole second. **Cell explorer** takes the chapter’s condition and second back to the cell. Opening [Cinema](http://127.0.0.1:4173/cinema.html) directly starts the feed interruption. All [seven chapters](../docs/molecular-cinema.md) share one timeline. At 1× the film plays 25 biological seconds per second. The model sets the pace through ATP transfers, DNA replication progress, bulk protein turnover or cumulative fused cargo. Switch to **Illustration** for the independent 12-second loop. Reduced motion starts playback paused.

Drag to orbit, pinch or scroll to zoom, and use **Reset camera** to return to the moving shot. Turn on **Structure labels** to identify the moving parts. Tap **Scene notes and sources** to pause and see the evidence for a chapter. Toggle **Protein backbone** in any scene to see the Cα traces beneath the surface. Translation also shows RNA backbone paths. Swipe the chapter strip on a phone. Drag the timeline to freeze a frame. Press **H** to hide the controls and **Esc** to bring them back. With the canvas focused, Space toggles playback, arrows rotate the camera and Home resets it.

Open the quality menu next to the playback controls to see the live and exported pixel dimensions. With **Ultra**, zoom in on individual exterior atom sites, the lipid head groups surrounding Pma1 and the exposed transfer RNAs in the ribosome. Watch the shadows move over the membrane on WebGPU and orbit to see the drifting protein clusters behind the main subject. **Limit live resolution to 1×** keeps those structures and leaves the PNG settings unchanged. Use **Save frame as PNG** or **Save PNG** to export the current pose without overlays. The [same limits as the cell explorer](../docs/explorer.md#resolution-and-png-export) apply. Press **Esc** during export to cancel.

## Research Lab

Open `cell-odyssey-lab.html` or the hosted [lab](http://127.0.0.1:4173/lab.html). The chart study opens first. Save a checkpoint before switching tabs to resume your chart run later. The lab leaves the main menu’s startup preference unchanged.

Select **Diffusion** to open the [3D tracer experiment](../docs/field.md). Compare how quickly sites A and B fill. Select **Product** to see what they release, then select it again to restore all layers. The tracer advances in 0.01 s steps and starts fresh on every visit.

Run two local Rust/Wasm simulations of the [R1 glucose interruption](../docs/science/18-integration.md) alongside the observed yeast responses. **M3 is the default.** M1–M3 are illustrative and uncalibrated.

- **M5 · Carbon-constrained** uses only steady exchange and early carbon measurements as constraints. Post-baseline ATP is held out for comparison.
- **M6 · Adenylate turnover** assumes RNA turnover and regulated ATP demand at fixed dry mass. No parameters were fitted to ATP.
- **M7 · ATP supply** combines all four changes in the [ATP supply study](../docs/supply.md). Use the native study to isolate each effect. It retains M6 turnover diagnostics. No parameters were fitted to ATP or redox measurements.
- **M8 · First 10 seconds** replays the [M8 study](../docs/onset.md) using a glucose estimate derived from non-adapted cultures. The 10 s bath estimate interpolates between 0 and 20 s. The observed ATP mean uses only complete assay triples at the displayed time. It reports the same diagnostics as M7 with unbuffered free cytosolic phosphate, plus glucose uptake and three carbon pools. No parameters were fitted to ATP or redox measurements.
- **M9 · Lower glycolysis** replays the combined hypothesis in the [M9 study](../docs/lower.md). It compares pyruvate supply and consumption, then NADH production and oxidation, in the two arms. It misses the early PEP decline and later ATP recovery. No parameters were fitted to ATP or redox measurements.

M5–M9 are retrospective, unvalidated hypotheses. A trace that misses the observations is a model discrepancy. Numerical solver checks do not establish biological validity.

## Build and run

Use the repository Rust toolchain, Node.js 24 and npm. From the repository root, prepare the bindings with the same wasm-bindgen version as [vita-wasm](../crates/vita-wasm/Cargo.toml).

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.131 --locked
npm ci --prefix web
npm run build --prefix web
```

Each build recompiles the Rust/Wasm library, regenerates the bindings and checks the TypeScript host. It produces two ways to run the same simulation.

### Portable HTML files

Double-click either file in `web/dist/` or copy it to another computer. Each contains its own styles, scripts, workers and Rust/Wasm engine. Neither file needs a server or a network connection. Optional dataset, literature and protein structure links open external sites.

| File | Default view | Direct links to append to the file URL |
|---|---|---|
| `cell-odyssey.html` | A Cell Odyssey | `#home`, `#about`, `#explorer`, `#metabolism`, `#cycle`, `#cinema` |
| `cell-odyssey-lab.html` | Research Lab | `#lab`, `#diffusion` |

The `#lab` and `#diffusion` fragments in `cell-odyssey.html` redirect to `cell-odyssey-lab.html` when both files are in the same folder. For a standalone lab copy, open it directly.

Open [About & Science](http://127.0.0.1:4173/#about) for the model limitations, experimental data and original structures. This page works without graphics acceleration and bypasses the startup preference.

Use `#home` to open the menu regardless of the startup preference. The menu opens Cinema at ATP synthesis. The plain `#cinema` link keeps its cargo transport opening. Use `#illustration?scene=fusion` to open vesicle fusion without running the model. Existing `#m9` links still open Metabolism. A link such as `#explorer?arm=refeed&t=120` replays a selected moment in the regulated model. Navigation starts a new worker and restores the linked biological time. Save a lab checkpoint before leaving the lab if you want to resume. Checkpoints use browser storage, which may be restricted for local files or change when you move the file. Use **Export JSON** to keep a separate record of a run.

### Hosted version

Run `npm run serve --prefix web` with Python 3 and open [the opening scene](http://127.0.0.1:4173/) or [Research Lab](http://127.0.0.1:4173/lab.html). For static deployment, serve the contents of `web/dist/` over HTTPS or loopback with the Wasm MIME type `application/wasm`. You can omit both `cell-odyssey.html` and `cell-odyssey-lab.html` from a hosted deployment. The separate `index.html` and `lab.html` pages load module workers through the server.

For phone installation, serve the hosted build over HTTPS, including `sw.js`, `app.webmanifest`, both icons and the `pkg/` files. Open it online first and use the browser’s install or **Add to Home Screen** action. The [service worker](service-worker.js) caches the three pages, preview images, scripts, styles and Wasm for offline use. After an update downloads, close all open A Cell Odyssey windows to use the new version on the next launch. Both portable files are independent of this cache. Save checkpoints separately if you want to continue an experiment.

### Release packages

Run `npm run release --prefix web` from the repository root. This rebuilds the app and writes three archives in `web/dist/`.

| Archive | Use |
| --- | --- |
| `cell-odyssey-web.zip` | Extract at the web root for the split app, Research Lab and service worker. |
| `cell-odyssey-site.zip` | Extract at the web root for the portable viewer as `index.html` and its share image. |
| `cell-odyssey-offline.zip` | Extract both portable HTML files for offline use. |

The package list excludes recordings, screenshots and stale build files. The split site includes `licenses.txt`. Both standalone HTML files carry the same notices inline.

### Sharing A Cell Odyssey

The public title and social metadata come from [index.html](public/index.html). The portable build copies the same tags. For the single-file deployment at `https://cellodyssey.com/`, publish `web/dist/cell-odyssey.html` as `index.html` and place `web/dist/cell-odyssey.jpg` beside it. Only link previews need the JPEG. The portable viewer works without it. For the split deployment, keep the generated `index.html` and include the JPEG with the runtime files. When hosting under another domain, change the canonical and image URLs in the source before building.

To refresh the 1200 × 630 share image from a WebGPU capture, build once, run `node web/launch-media.mjs` with Chrome installed and build again to copy the new image.

Run `node web/launch-media.mjs --trailer` with FFmpeg and libx264 on the path to record the silent 20-second, 1080p trailer. This produces both `web/dist/cell-odyssey.mp4` and the smaller `web/dist/cell-odyssey-social.mp4` from the same frames. The opening runs Live cell at 1×. Only the Cinema shots seek by milliseconds on the illustration clock. Recording leaves the share image unchanged. Neither website deployment needs the videos.

## Lab controls

- Select a stage before running. Both arms start at 0 s. The interrupted arm uses the measured extracellular glucose history. The control holds the baseline supply. Rust applies the feed restart at 120 s and ends at 540 s.
- **Step 1 s** advances to the next sampled second. **Run** requests bounded batches. Speed sets the desired wall-clock pacing, subject to compute and browser scheduling. **Pause** takes effect after the current batch. A hidden tab requests pause and saves the accepted boundary. Returning to the tab does not advance the scientific clock.
- Select ATP, ADP, AMP, total adenylates or energy charge in **Readouts**. The orange markers show [means over matched replicates](../docs/science/data/README.md) at their actual sampling times. The table provides a numeric alternative. The bath and membrane readouts refer to the interrupted arm. M1 has no membrane voltage.
- M6–M9 add interrupted-arm readouts for RNA adenylate and signed purine balance error in µmol/g dry mass. These are model diagnostics. The JSON export retains both `rna_adenylate_umol_g` and `purine_balance_error_umol_g` for each arm at every accepted second.
- In M7 the three readouts below the playback controls also refer to the interrupted arm. Net ATP supply adds glycolytic payoff, TCA cycle ATP and oxidative phosphorylation, then subtracts glycolytic investment. Other ATP loads act separately. A negative value means that investment exceeds these sources. The export records this signed rate as `net_atp_supply_umol_g_s` in µmol/(g dry mass · s). It also records free cytosolic inorganic phosphate (`cytosolic_pi_umol_g`) and whole-cell NADH (`nadh_umol_g`) in µmol/g dry mass for both arms. The five selectable traces remain unchanged.
- **Export JSON** preserves the current series, both arms, their units, solver verification, model identity and observations. Export before changing stages, restarting or restoring. The scientific stream is held in memory for this session.
- **Save checkpoint** writes both opaque continuation records to one origin-local browser storage slot. Automatic saves on hiding a running tab also replace that slot. **Restore** verifies both records before replacing either run. The chart and export then start at the restored second. Clearing site data removes the checkpoint. Storage denial or suspension before acknowledgement can prevent persistence.

### Inspect the first 10 seconds in M8 and M9

Choose **Run to 10 s** below the playback controls. The worker advances one accepted second at a time, independently of the speed selector, then pauses at 10 s. **Resume** continues to 540 s. Ordinary **Run** can also go straight through the full experiment.

The paired table compares both arms at the displayed second. After 10 s, **Show 10 s** recalls that exact pair while the chart, other readouts, exports and checkpoints keep their current time. **Show current** returns the table to live updates. A checkpoint restored after 10 s starts a new series without the earlier pair. Restart to collect it again.

The M8 table includes ATP, net ATP supply, free cytosolic phosphate and whole-cell NADH. It also shows signed G00 glucose uptake (`glucose_uptake_umol_g_s`, µmol/(g dry mass · s)), cytosolic glucose 6-phosphate (`g6p_umol_g`), cytosolic fructose 1,6-bisphosphate (`fbp_umol_g`) and whole-cell pyruvate (`pyruvate_umol_g`). Amounts use µmol/g dry mass. Both arms retain every value in the export.

M9 opens **Lower glycolysis**. Select **ATP and glucose** to see the M8 measurements at the same second. Switching views leaves the simulation and export unchanged. The lower glycolysis view adds combined 2- and 3-phosphoglycerate (`pg_umol_g`) and phosphoenolpyruvate (`pep_umol_g`). Compare adjacent rows within each arm before comparing the two arms. All five rates are signed and use µmol/(g dry mass · s).

| Rate | Reaction sum | Export field |
| --- | --- | --- |
| Phosphoglycerate kinase | G07 | `pgk_umol_g_s` |
| Pyruvate supply from pyruvate kinase | G10 | `pyk_umol_g_s` |
| Pyruvate consumption | F01 + T02 | `pyruvate_consumption_umol_g_s` |
| NADH production | G06 + T02 + T05 + T06 + T10 | `nadh_production_umol_g_s` |
| NADH oxidation | W01 + W02 | `nadh_oxidation_umol_g_s` |

## Lab execution boundaries

A dedicated worker initializes the generated Wasm package, checks the synthetic solver fixtures, validates run identities and owns both handles. Load, restore and cancellation invalidate the prior generation. Host and worker validate commands and results at runtime. Each request acknowledges the last stored second. Only one scientific chunk is outstanding. Every accepted second in both arms reaches the archive, including when no display slot is available. If an advance fails, the worker attempts paired recovery at the previous chunk boundary.

Exports identify M1–M3 as `r1-f1-illustrative-v1`, M5 as `r1-f1-carbon-v1`, M6 as `r1-f1-turnover-v1`, M7 as `r1-f1-supply-v1`, M8 as `r1-f1-onset-v1` and M9 as `r1-f1-lower-v1`. The original M1–M3 checkpoint format keeps its hypothesis inside each Rust record. M5–M9 also require their own hypothesis tag on the paired checkpoint. Restore checks the stage, hypothesis, revision, scenario and time of both records. A mismatched pair leaves the active experiment intact.

A batch contains at most eight **sample intervals**. The worker checks a 4 ms soft budget between pairs. Individual Wasm calls can exceed it. Rust controls adaptive steps, retries and physical stops. The host never chooses a solver time step.

The host uses the full-precision series for history and the latest validated display projection for the current marker. Three transferable slots carry binary32 values and validity bytes in the order ATP, ADP, AMP, total and charge for the interrupted arm then the control. The host copies the projection before returning the slot. No transferred buffer aliases Wasm memory. WebGPU renders the chart on the main thread into an OffscreenCanvas. The host calls transferToImageBitmap and presents the resulting image through the visible canvas bitmaprenderer. This keeps GPU devices local to the renderer and avoids an observed blank canvas with direct headless Vulkan presentation. A missing adapter or a failed renderer falls back to SVG while the CPU experiment remains available. A failed Wasm initialization stops the experiment and exposes an error. No substitute trajectory is generated.

## Verification

For the independent high-accuracy matrix experiment, see the [Ozaki II benchmark instructions](ozaki/README.md) and [measurements](../docs/ozaki/README.md). The benchmark uses its own Wasm module and runs outside the viewer.

From the repository root with bindings and npm packages prepared, install the Playwright browsers once. Linux may also require the system packages recommended by Playwright.

```sh
cd web
npx playwright install chromium firefox webkit
npm test
npm test -- --project=chromium
```

`npx playwright test standalone.spec.mjs` tests each portable file alone under a new name in an empty directory. It disables the network and checks navigation, the experiments, Molecular Cinema, lab exports and checkpoint restoration.

`npx playwright test cinema.spec.mjs` checks the scenes, camera, playback, exported pixels and missing graphics support. The WebGPU diagnostic below also forces device loss during a paused scene.

The suite starts a loopback server on port 4173. Close any unrelated server on this port before testing. The explorer tests cover geometry, orbit, cutaways, inspection, reaction samples, traffic, growth, diffusion and worker reset. They inject an invalid M9 rate into one arm and require both arms to remain at the last accepted second. The error must identify the request, disable playback and allow a switch to an independent experiment. Browsers without a usable graphics context skip the 3D interactions. The lab tests cover launch, solver checks, stage changes, the full time series, restart and exact continuation, mixed-hypothesis restores, stale commands, exhausted display slots, missing GPU support, responsive layout and a damaged Wasm module. The [native comparison](../scripts/check-wasm.mjs) separately exercises the stage and scenario combinations.

On a compatible Linux host with Google Chrome, use the following optional rendering and compute diagnostic. It enables the [headless Vulkan settings](../docs/science/19-engineering.md) and allows initial GPU discovery time. It requires a WebGPU device and checks the captured chart for observed and simulated pixels. It also checks the 3D scene, dispatches the tracer shader and compares a full GPU trajectory against CPU results. This is a qualification probe. Ordinary users require no GPU flags.

```sh
WEBGPU=1 npm test -- --project=chromium
```

Headless browser results apply only to the tested browser, driver and launch settings. Verify visible compositing on target hardware separately. A successful WebGPU submission alone cannot prove the graph was visible.


### Local coverage

On 28 December 2026 the Playwright checks passed on Linux in headless Chromium 156.0.8078.4, Firefox 157.0 and WebKit 27.2 with the chart lab using the SVG fallback. All three browsers also exercised the 3D explorer. A separate Google Chrome 159.0.8154.112 run on NVIDIA Lovelace used the diagnostic Vulkan flags for WebGPU rendering and the [tracer compute checks](../docs/field.md#computation-and-checks). These results do not establish normal-launch hardware acceleration across devices.
