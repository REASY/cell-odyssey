# A Cell Odyssey

[**Explore the live cell**](https://cellodyssey.com/) · [Molecular Cinema](https://cellodyssey.com/#cinema?scene=synthesis) · [About & Science](https://cellodyssey.com/#about) · [Build locally](#run-locally)

Explore a budding yeast cell in your browser. Orbit the cell, look inside a mitochondrion and watch ATP synthase turn. Then interrupt the glucose supply and see how the model responds.

[![A 3D cutaway of a budding yeast cell with mitochondria selected and the inspector showing ATP, membrane voltage and matrix pH](docs/images/live-cell.jpg)](https://cellodyssey.com/#explorer)

## Where to start

- **Live cell** — Double-click a mitochondrion or double-tap it on a phone. Select **Tour** for a guided flight through the cell.
- **Metabolism** — Compare steady feeding with a 120-second interruption. Select **Explore reactions** to see the rates behind the animation.
- **Cell cycle** — Change the growth conditions and follow a daughter cell until separation.
- **Molecular Cinema** — Orbit seven molecular machines. Open **Scene notes and sources** to see which structures and motions come from published work.

[![ATP synthase in the mitochondrial membrane, shown in Molecular Cinema](docs/images/atp-synthase.jpg)](https://cellodyssey.com/#illustration?scene=synthesis)

## What the simulation can tell you

A Cell Odyssey uses **InnerCosmos**, an experimental simulation engine for budding yeast (*Saccharomyces cerevisiae*). One question drives the [reference experiment](docs/experiment.md). When glucose returns, how can energy charge recover while the total pool of ATP, ADP and AMP stays depleted?

The Live cell model overestimates ATP during the interruption. The Metabolism model misses the subsequent recovery. Neither predicts whether a real cell survives. The cell geometry, colors and molecular motion are illustrative. The [science report](docs/science/README.md), [experimental data](docs/science/data/README.md) and [molecular sources](docs/molecular-cinema.md) document the assumptions and evidence.

## Run locally

Install [Rust with rustup](https://rustup.rs/), Node.js 24 with npm, and Python 3.11 or newer. The repository pins the Rust toolchain. Run the following from a terminal.

```sh
git clone https://github.com/REASY/cell-odyssey.git
cd cell-odyssey
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.131 --locked
npm ci --prefix web
npm run build --prefix web
npm run serve --prefix web
```

Open [A Cell Odyssey](http://127.0.0.1:4173/) in a browser with WebGPU or WebGL 2. The separate [Research Lab](http://127.0.0.1:4173/lab.html) includes the data comparisons, checkpoints and Diffusion experiment.

For offline use, open `web/dist/cell-odyssey.html` or `web/dist/cell-odyssey-lab.html` directly. Each file includes the simulation, graphics and data it needs. Run `npm run release --prefix web` to build the [deployment and offline archives](web/README.md#release-packages).

## How it works

| Component | Role |
| --- | --- |
| [Model](crates/vita-model) and [solver](crates/vita-solver) | Define the chemical inventories and advance the equations. |
| [InnerCosmos](crates/vita-engine) | Runs the experiments and compares model outputs with observations. |
| [Command line](crates/vita-cli) and [WebAssembly](crates/vita-wasm) | Expose the same Rust engine to native and browser clients. |
| [Browser app](web/README.md) | TypeScript workers deliver accepted states to the Three.js renderer. WebGPU and WebGL 2 draw the scenes. |

The Rust crates retain their `vita-*` package names. Run the native checks and the reference audit from the repository root.

```sh
python3 scripts/check-rust.py
cargo test --workspace --release --locked
cargo run --release --locked -p vita-cli -- audit
```

See the [experiment guide](docs/experiments.md), [browser tests](web/README.md#verification) and [native and Wasm comparison](scripts/README.md#native-and-browser-agreement) for more ways to reproduce the results.

## License and attribution

The project's original source code is licensed under the [Apache License 2.0](LICENSE). See [third-party credits](THIRD_PARTY.md) for software notices, data provenance and molecular structures.
