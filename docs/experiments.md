# InnerCosmos experiments

Choose [Live cell](http://127.0.0.1:4173/#explorer) to inspect the budding yeast cell. The [regulated yeast model](regulated-cell.md) drives reactions, pumps, ribosome occupancy, cargo traffic, damage, growth and division. Switch the inspector from **Anatomy** to **Glucose** or **Oxygen** to see the spatial fields. Try **Steady feed** to explore projected descendants. Choose **Tour** or double-click a structure for a closer look. [Metabolism](lower.md) and [Cell cycle](life.md) remain separate reference experiments.

Open [Research Lab](http://127.0.0.1:4173/lab.html) for paired R1 charts, checkpoints and exports. Its [Diffusion tab](http://127.0.0.1:4173/lab.html#diffusion) shows how a [tracer](field.md) spreads and binds inside the cell.

Open [Molecular Cinema](http://127.0.0.1:4173/cinema.html) from Live cell to follow the same condition and accepted second. The [seven close-ups](explorer.md#molecular-cinema) follow transport, ATP synthesis, translation, DNA unwinding, proton pumping, protein recycling and vesicle fusion. All seven use [published structures](molecular-cinema.md). Transport uses a vertebrate myosin V proxy for the yeast motor head. Molecular motion is illustrative. The model overestimates ATP during the interruption and cannot predict viability.

## Metabolism studies

Choose **Regulated · 3D** in the Lab’s coupled cell section to inspect [nutrient signals, machinery and spatial chemistry](regulated-cell.md). Steady feed also shows a three-generation projection. The population experiment compares WebGPU with a CPU reference. The regulated model still predicts substantially more ATP than measured during the interruption.

The [coupled cell experiment](coupled-cell.md) connects M9 chemistry to spatial glucose, proton pumps, ATP use, cargo, protein renewal, growth and one late-bud division. In the Lab, choose **Can the bud finish dividing?** to compare steady supply, interruption, scarcity and refeeding. The model misses the measured early ATP decline. Its division thresholds are experimental assumptions.

The [Rust engine and R1 comparison](experiment.md) run locally. The [browser lab](../web/README.md) uses the same Rust code through Wasm, TypeScript and WebGPU rendering. [M5](calibration.md) constrains carbon uptake and respiration. [M6](homeostasis.md) tests RNA turnover, aspartate availability and ATP demand. [M7](supply.md) tests 16 combinations of ATP supply mechanisms. [M8](onset.md) tests 60 combinations of glucose timing and upper glycolytic regulation. All 60 predict an ATP rise at 10 s, when the measured mean falls.

[M9](lower.md) tests lower glycolysis, pyruvate consumption and NADH oxidation. **All 16 cases predict a rise in PEP at 10 s. All three cultures show a decline.** Select **M9 · Lower glycolysis** and **Run to 10 s** to inspect paired amounts and rates. Use **Resume** to see the failed ATP recovery. Research Lab still defaults to M3 for the original comparison.

## Native commands

Run these from the repository root with the [Rust toolchain](../scripts/README.md#rust-workspace-checks).

```sh
cargo run --locked --release -p vita-cli -- audit
cargo run --locked --release -p vita-cli -- verify
cargo run --locked --release -p vita-cli -- run m3 interruption
cargo run --locked --release -p vita-cli -- compare
cargo run --locked --release -p vita-cli -- calibrate
cargo run --locked --release -p vita-cli -- homeostasis
cargo run --locked --release -p vita-cli -- run m6 interruption
cargo run --locked --release -p vita-cli -- supply
cargo run --locked --release -p vita-cli -- run m7 interruption
cargo run --locked --release -p vita-cli -- onset
cargo run --locked --release -p vita-cli -- run m8 interruption
cargo run --locked --release -p vita-cli -- lower
cargo run --locked --release -p vita-cli -- run m9 interruption
cargo run --locked --release -p vita-cli -- recovery
cargo run --locked --release -p vita-cli -- cell interruption
cargo run --locked --release -p vita-cli -- regulated interruption
cargo run --locked --release -p vita-cli -- regulation
cargo run --locked --release -p vita-cli -- lineage
cargo run --locked --release -p vita-cli -- population interruption
```
