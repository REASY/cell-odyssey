# Third-party credits

The [Apache-2.0 license](LICENSE) applies to A Cell Odyssey's original code. Third-party software, data and publications retain their own terms.

## Scientific material

- The [observation tables](docs/science/data/README.md#observations) derive from Steven Minden's [DataverseNL V1 deposit](https://doi.org/10.34894/LOOQ71), released under CC0. The tables document the selected rows, units and transformations.
- The [reaction matrix](docs/science/data/README.md#reaction-matrix) uses identifiers described in the [chemical dictionary](docs/science/13-inventory.md). The reference model and data sources are listed there.
- [Molecular Cinema](docs/molecular-cinema.md) uses structural landmarks derived from [Protein Data Bank](https://www.wwpdb.org/) coordinates (CC0). Each chapter lists the structure identifiers, studies, substitutions and illustrative movements. The [extraction script](scripts/cinema-structures.py) records how those landmarks were selected.

## Software

The browser app uses [Three.js](https://github.com/mrdoob/three.js) and [Zod](https://github.com/colinhacks/zod). The scientific report uses [KaTeX](https://github.com/KaTeX/KaTeX) for typesetting. The [Rust](Cargo.lock), [browser](web/package-lock.json) and [report](scripts/package-lock.json) lockfiles record the versions.

The browser build collects runtime license texts in `web/dist/licenses.txt` and embeds them in both portable HTML files.
