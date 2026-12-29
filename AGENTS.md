# InnerCosmos engineering contracts

Use [Conventional Commits](docs/science/20-engineering-contracts.md#206-commit-messages) for every commit, including amendments and squashes. Write a subject such as `fix(renderer): smooth nucleus motion`.

Follow [Chapter 20](docs/science/20-engineering-contracts.md) for simulator changes.

- Design deep modules. Put each invariant and the operations needed to preserve it behind one small public interface.
- Use distinct domain types for identifiers, quantities and units. Keep mutable storage and model-local indices private.
- Parse external or untrusted inputs once at the receiving boundary. Pass invariant-preserving types to the rest of the system.
- Return named domain errors. Preserve causes, source locations, IDs, units and relevant run state through the CLI, Wasm and worker boundaries.

Inherit workspace lints in every Cargo member. Run `python3 scripts/check-rust.py` for Rust changes and exercise the affected contracts with positive and negative tests. See the [toolchain setup](scripts/README.md#rust-workspace-checks).
