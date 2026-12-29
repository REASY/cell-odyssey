"""Package the current build using the exact runtime file list from offline.mjs."""

from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile


DIST = Path(__file__).resolve().parent / "dist"


def package(name: str, files: list[str], *, index: str | None = None) -> None:
    with TemporaryDirectory(dir=DIST) as temp:
        path = Path(temp) / f"cell-odyssey-{name}.zip"
        with ZipFile(path, "w", ZIP_DEFLATED, compresslevel=9) as archive:
            for source in files:
                archive.write(DIST / source, "index.html" if source == index else source)
        with ZipFile(path) as archive:
            damaged = archive.testzip()
            if damaged:
                raise ValueError(f"Invalid {path.name} entry {damaged}")
        path.replace(DIST / path.name)
        print(f"Built dist/{path.name} ({len(files)} files)")


if __name__ == "__main__":
    runtime = sys.argv[1:]
    if "index.html" not in runtime:
        raise SystemExit("Run npm run release --prefix web from the repository root.")
    package("web", [*runtime, "sw.js", "cell-odyssey.jpg", "licenses.txt"])
    package("site", ["cell-odyssey.html", "cell-odyssey.jpg"], index="cell-odyssey.html")
    package("offline", ["cell-odyssey.html", "cell-odyssey-lab.html"])
