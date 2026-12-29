"""Rebuild compact, non-sequence rendering data from local wwPDB mmCIFs.

Run with the directory containing the original .cif.gz files.
Optional maintainer dependencies: gemmi, numpy, scipy. The web build and
viewer use only the checked-in coordinates and never access the network.
"""
import base64
import hashlib
import json
from pathlib import Path
import struct
import sys

import gemmi
import numpy as np
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation

# PDB, sha256 of source archive, selected author chains, origin, display axes.
# All transforms preserve handedness. Distances below are in angstroms.
SOURCES = [
    ("8KG6", "ec36db367d89579cb9e5518c763528db186dfd2f9c0af6efbbda4bef67b8d560",
     "234567ABCDE", [291, 290, 322], [1, 0, 0], [0, 1, 0]),
    ("7VH6", "285e724dda1cb1a3ed12a9a9ac001d4a7be617a9bb3228873e0a6bc6777159c0",
     "ABCDEF", [136, 156, 156], [0, 1, 0], [1, 0, 0]),
    ("6J2C", "c29bd4721230ee01a3e4801c80768ff1de95f06e85ba83636ffa75862bdcea5c",
     "1234567bihgfeaABCDEFGcjdnmlkHIJKLMNOPQRSTUVWXYZ", [233, 221, 239], [0, 0, 1], [112, 24, 0]),
    ("9GO5", "14845801343195b99d7f5efb9d3fba40ea72b572913a06195c55a9112f82841e",
     'A', [119, 120, 116], [0, 0, 1], [9, -14, 0]),
    ("2F6H", "216f110d7f9f6e7abf02fd0d2913ce7c301923a7354e1e8842223a9efd6d33c6",
     'X', [28, 53, 61], [1, 0, 0], [0, 1, 0]),
    ("1N2D", "1b531880cfe96017eb8a60e2b84ee4751dd87eea019220e645ada3db0c5e6361",
     'ABC', [-8, 48, 31], [1, 0, 0], [4, -8, -34]),
    ("7PLV", "b1eba9f956973ce5d714f4d387236895f5ff9a660c25b43ecb71ad407f2aeed0",
     'AB', [168, 164, 170], [0, 1, 1], [39, -30, 28]),
    ("7TK6", "e3cabe7705425617ac5f5b05fa7dbda762df0c8273a593ff6e027ce5d7a2eed9",
     '0123456789ABCDEFGHIOTUVWXYZ', [171, 158, 244], [0, -1, 0], [0, 0, -1]),
    ("8YLR", "13514e01a51d0afdcaaec3a24317a2d3d0922d1b25c6b7d346c238a7a9746cce",
     None, [282, 287, 284], [22, 3, -30], [-59, -73, -41]),
    ("3B5N", "84756711ff77d43f4ec8b84831796ef9f403e84814febc04741183059f8d85eb",
     'ABCD', [12, -3, -5], [0, 0, 1], [0, 1, 0]),
]

# Alternate states, aligned on a conserved region before fitting each moving part.
ALTERNATES = {
    "7PM9": "cb8957d6feb27ad12979c5a9291fb0a047119878831f7dffe8d697222670e0d8",
    "8YLD": "66c7ae6bf0ae9c032b39f50623d7d405f61f9bbfc67ed0813d9f256fbb734cb2",
    "7TK2": "2ce494498b18cbae4475f1c1feb1f23bb457eb22e70b4c03a21cf11078141377",
}


def read(directory, pdb, sha):
    path = directory / (pdb + ".cif.gz")
    if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
        raise ValueError(f"{path} differs from the reviewed deposition")
    return gemmi.read_structure(str(path))[0]


def landmarks(model, transform, origin):
    for chain in model:
        for r in chain:
            if r.het_flag != "A":
                continue
            key = "CA" if "CA" in r else "C4'"
            if key not in r:
                continue
            point = transform @ (np.array(r[key][0].pos.tolist()) - origin)
            yield chain.name, r, point, key


def rigid_fit(a, b):
    """Return a proper rotation and translation from paired XYZ coordinates."""
    if len(a) < 10 or a.shape != b.shape:
        raise ValueError("Insufficient matched landmarks for a rigid fit")
    x, y = a.mean(0), b.mean(0)
    u, _, vt = np.linalg.svd((a - x).T @ (b - y))
    rot = vt.T @ u.T
    if np.linalg.det(rot) < 0:
        vt[-1] *= -1
        rot = vt.T @ u.T
    return rot, y - rot @ x


def fits(directory, pdb, model, transform, origin):
    if pdb == "7TK6":
        other, reference = "7TK2", "ABC"
        parts = {f"beta{c}": (c, 350, 500) for c in "DEF"}
        parts["shaft"] = ("GHI", 0, 500)
    elif pdb == "7PLV":
        other, reference = "7PM9", "C"
        parts = {"converter": ("A", 700, 800), "lightChain": ("B", 0, 200)}
    elif pdb == "8YLR":
        other, reference = "8YLD", "A"
        parts = {"small": ("2", 0, 1800), "pSite": ("t", 1, 76), "eSite": ("u", 1, 76)}
    else:
        return {}

    def coords(m, aliases):
        return {(aliases.get(c, c), r.seqid.num): p
                for c, r, p, _ in landmarks(m, transform, origin)}

    base = coords(model, {})
    target = coords(read(directory, other, ALTERNATES[other]),
                    {"s": "t", "t": "u"} if pdb == "8YLR" else {})

    def pairs(chains, lo, hi):
        keys = sorted(k for k in base.keys() & target.keys()
                      if k[0] in chains and lo <= k[1] <= hi)
        return np.array([base[k] for k in keys]), np.array([target[k] for k in keys])

    a, b = pairs(reference, 0, 4000)
    rotation, translation = rigid_fit(b, a)
    result = {}
    for name, selection in parts.items():
        a, b = pairs(*selection)
        dest = b @ rotation.T + translation
        rot, offset = rigid_fit(a, dest)
        rms = np.sqrt(np.mean(np.sum((a @ rot.T + offset - dest)**2, axis=1)))
        print(f"{pdb} -> {other} {name}, {len(a)} landmarks, RMS {rms:.2f} Å")
        result[name] = np.round(np.r_[Rotation.from_matrix(rot).as_quat(), offset], 7).tolist()
    return result


def extract(directory, source):
    pdb, sha, chains, origin, horizontal, vertical = source
    model = read(directory, pdb, sha)
    up = vertical / np.linalg.norm(vertical)
    right = horizontal - np.dot(horizontal, up) * up
    right /= np.linalg.norm(right)
    transform = np.array([right, up, np.cross(right, up)])
    residues, atoms = [], []
    for name, residue, point, key in landmarks(model, transform, origin):
        if pdb == "8YLR":
            # Reserve high bytes for two-character small-subunit chain IDs.
            if name in ("v", "x"):
                continue
            code = 128 + ord(name[1]) - 65 if name.startswith("S") and len(name) == 2 else ord(name)
        elif name in chains:
            code = ord(name)
        else:
            continue
        ca = np.array(residue[key][0].pos.tolist())
        side = []
        start = len(atoms)
        for a in residue:
            if a.element.name not in ("C", "N", "O", "S", "P"):
                continue
            delta = transform @ (np.array(a.pos.tolist()) - ca)
            atoms.append((point + delta, delta, "CNOSP".index(a.element.name)))
            if key == "CA" and a.name not in ("CA", "C", "N", "O"):
                side.append(delta)
            elif key != "CA" and "'" not in a.name and a.name not in ("P", "OP1", "OP2"):
                side.append(delta)
        offset = np.mean(side, axis=0) if side else np.zeros(3)
        residues.append((code, residue.seqid.num, point, offset, start, len(atoms)))
    coords = np.array([r[2] for r in residues])
    neighbors = cKDTree(coords).query_ball_point(coords, 11, return_length=True)
    xyz = np.array([a[0] for a in atoms])
    # Sparse exterior detail. This neighbour count is an artistic visibility
    # heuristic, not a calculation of solvent accessible surface area.
    crowding = cKDTree(xyz).query_ball_point(xyz, 6, return_length=True)
    packed = bytearray()
    total = 0
    for (code, number, ca, offset, first, end), count in zip(residues, neighbors, strict=True):
        selected = sorted((i for i in range(first, end) if crowding[i] < 49),
                          key=lambda i: crowding[i])[:5]
        total += len(selected)
        packed.extend(struct.pack("<BH3h3bBB", code, number, *np.rint(ca*10).astype(int),
                                  *np.rint(offset*10).astype(int), int(count), len(selected)))
        for i in selected:
            _, delta, element = atoms[i]
            packed.extend(struct.pack("<3bB", *np.rint(delta*10).astype(int), element))
    print(pdb, len(residues), "residues,", total, "exterior sites")
    return f"  '{pdb}': '{base64.b64encode(packed).decode()}',\n", fits(directory, pdb, model, transform, origin)


if __name__ == "__main__":
    out = Path(__file__).resolve().parents[1] / "web/src/cinema/structures.ts"
    rows, motion = zip(*(extract(Path(sys.argv[1]), src) for src in SOURCES), strict=True)
    transforms = json.dumps({name: values for m in motion for name, values in m.items()}, indent=2)
    out.write_text("// Generated by scripts/cinema-structures.py from wwPDB data (CC0).\n"
                   "// Source papers and selections in docs/molecular-cinema.md.\n"
                   "export const structures = {\n" + "".join(rows) + "} as const;\n"
                   "export const transforms = " + transforms + " as const;\n")
