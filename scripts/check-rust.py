#!/usr/bin/env python3
"""Check lint inheritance, formatting and Clippy on native Rust and Wasm."""

import json
from pathlib import Path
import subprocess
import sys
import tomllib


ROOT = Path(__file__).resolve().parents[1]


def check_inheritance() -> None:
    output = subprocess.check_output(
        ["cargo", "metadata", "--locked", "--no-deps", "--format-version", "1"], cwd=ROOT
    )
    metadata = json.loads(output)
    members = set(metadata["workspace_members"])
    if not members:
        raise SystemExit("No Rust workspace members to check.")

    missing = []
    for package in metadata["packages"]:
        if package["id"] not in members:
            continue
        path = Path(package["manifest_path"])
        with path.open("rb") as manifest:
            lints = tomllib.load(manifest).get("lints", {})
        if lints.get("workspace") is not True:
            missing.append(str(path))
    if missing:
        raise SystemExit("Set workspace = true under [lints] in\n" + "\n".join(sorted(missing)))


def main() -> None:
    check_inheritance()
    subprocess.run(["cargo", "fmt", "--all", "--", "--check"], cwd=ROOT, check=True)
    targets = (
        ["--all-targets", "--all-features"],
        ["--lib", "--target", "wasm32-unknown-unknown"],
    )
    clippy = ["cargo", "clippy", "--workspace", "--locked"]
    lint_checks = ["-D", "unknown_lints", "-D", "renamed_and_removed_lints"]
    for target in targets:
        subprocess.run(
            [*clippy, *target, "--", *lint_checks], cwd=ROOT, check=True
        )


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
