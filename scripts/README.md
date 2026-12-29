# Build the InnerCosmos discovery report

Run these commands from the repository root. The first installs the locked KaTeX dependency. The second builds the PDF and can be repeated after Markdown or stylesheet edits.

```sh
npm ci --prefix scripts
uv run scripts/build-report.py
```

The output is `docs/science/InnerCosmos-scientific-discovery.pdf`. Git ignores this file. The script replaces it only after the contents page numbers agree with the rendered chapter destinations.

## Requirements

- Python 3.10 or newer. `uv run` installs the pinned Python-Markdown dependency in an isolated environment. If Markdown 3.10.2 is already installed, `python3 scripts/build-report.py` works directly.
- Node.js 22.12 or newer and npm for local KaTeX rendering.
- Chrome or Chromium with headless PDF printing and CSS page margin support. Set `CHROME` to the browser executable path if it is outside the usual search path.
- Poppler's `pdfinfo` for reading PDF destinations, plus the Lato and Noto Sans fonts for the reference layout. On Debian or Ubuntu the packages are `poppler-utils`, `fonts-lato` and `fonts-noto-core`.

The original 39-page edition used Chrome 159 on Linux and KaTeX 0.16.22. The build pins KaTeX 0.19.4, which changes some equation spacing slightly. Browser and font versions can affect pagination. PDF creation timestamps change across builds.

## Editing the report

- The [science README](../docs/science/README.md) provides the cover and the chapter table. Content between the `repo-only` comments stays out of the PDF.
- Keep one numbered Markdown file per chapter under [docs/science](../docs/science). Use two-digit prefixes and list the files in the same order in the README table. Keep the atlas anchors and the relative SVG link intact.
- Use dollar delimiters for inline TeX and double dollars for display equations. `render-math.cjs` renders them with KaTeX before printing.
- `vita-print.css` controls page layout, including the running revision and date. Update those along with the science README for a new edition. Heading-specific page breaks are listed in `build-report.py`.

## Rust workspace checks

Use rustup and Python 3.11 or newer. The [toolchain file](../rust-toolchain.toml) selects Rust 1.101.0 with Clippy and rustfmt. From the repository root, install the Wasm target once for that toolchain and run the same checks as CI.

```sh
rustc --version
rustup target add wasm32-unknown-unknown
python3 scripts/check-rust.py
cargo test --workspace --release --locked
```

The check requires each workspace member to set `workspace = true` under `[lints]`. It runs rustfmt, native Clippy for all targets and features, and Wasm Clippy for libraries with default features. The [workspace manifest](../Cargo.toml) sets lint levels. The [Clippy configuration](../clippy.toml) blocks direct process termination so the host can preserve failure evidence. See the [engineering contracts](../docs/science/20-engineering-contracts.md) for design and review requirements.

## Native and browser agreement

With the [web prerequisites](../web/README.md) installed, compare the generated Wasm binding in Node with the release CLI. Run from the repository root using the default Cargo target directory.

```sh
cargo build --release --locked -p vita-cli
npm run bindings --prefix web
node scripts/check-wasm.mjs
```

The check compares matrix audits, solver events, restart and failure handling. It checks all 541 samples for each of the sixteen R1 trajectories covering [M1–M3](../docs/experiment.md), [M5](../docs/calibration.md), [M6](../docs/homeostasis.md), [M7](../docs/supply.md), [M8](../docs/onset.md) and [M9](../docs/lower.md). Times, restart flags and field names must match exactly. Continuous fields must agree within `1e-6 × max(1, abs(native value))` in their declared reporting units. This is a cross-target regression budget. The browser tests separately exercise rendering, worker messaging, resource failures and the export path.
