"""Extract MHR mesh, MDF2, texture (base + streaming), and motlist files for MHM's 3 monsters.

Configure external paths via CLI flags or environment variables:
  --re-asset-lib / MHR_RE_ASSET_LIB : path to re-asset-library checkout
  --mhr-dir      / MHR_GAME_DIR     : path to Monster Hunter Rise install directory
  --path-list    / MHR_PATH_LIST    : path to MHR_STM_Release.list
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys
import zlib

import zstandard as zstd

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT_ROOT = REPO_ROOT / "artifacts" / "mhr_extract"

TARGETS = ("em059", "ems019", "ems049")
EXTENSIONS = (
    ".mesh.2109148288",
    ".mdf2.23",
    ".tex.28",
    ".tex.28.stm",
    ".motlist.528",
    ".motfsm2.43",
    ".motbank.3",
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--re-asset-lib",
        default=os.environ.get("MHR_RE_ASSET_LIB"),
        help="Path to re-asset-library (or set MHR_RE_ASSET_LIB).",
    )
    parser.add_argument(
        "--mhr-dir",
        default=os.environ.get("MHR_GAME_DIR"),
        help="Path to Monster Hunter Rise directory containing PAK files (or set MHR_GAME_DIR).",
    )
    parser.add_argument(
        "--path-list",
        default=os.environ.get("MHR_PATH_LIST"),
        help="Path to MHR_STM_Release.list (or set MHR_PATH_LIST).",
    )
    parser.add_argument(
        "--out-dir",
        default=str(DEFAULT_OUT_ROOT),
        help="Output extraction directory (default: artifacts/mhr_extract).",
    )
    args = parser.parse_args()
    missing_opts = [
        flag
        for flag, val in (
            ("--re-asset-lib / MHR_RE_ASSET_LIB", args.re_asset_lib),
            ("--mhr-dir / MHR_GAME_DIR", args.mhr_dir),
            ("--path-list / MHR_PATH_LIST", args.path_list),
        )
        if not val
    ]
    if missing_opts:
        parser.error("Missing required path(s): " + ", ".join(missing_opts))
    return args


def collect_target_paths(list_path: Path) -> list[str]:
    paths: list[str] = []
    seen: set[str] = set()
    with list_path.open("r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            s = line.strip().replace("\\", "/")
            sl = s.lower()
            if not sl.endswith(EXTENSIONS):
                continue
            if any(f"/{t}/" in sl for t in TARGETS):
                if sl not in seen:
                    seen.add(sl)
                    paths.append(s)
    paths.sort()
    return paths


def read_entry_bytes(
    pak_stream,
    entry,
    decompressor_zstd: zstd.ZstdDecompressor,
    decrypt_resource,
    compression_types,
) -> bytes:
    pak_stream.seek(entry.offset)
    size = entry.compressedSize if entry.compressedSize != 0 else entry.decompressedSize
    data = pak_stream.read(size)
    if entry.encryptionType > 0:
        data = decrypt_resource(data)
    if entry.compressionType == compression_types.COMPRESSION_TYPE_DEFLATE:
        data = zlib.decompress(data, wbits=-zlib.MAX_WBITS)
    elif entry.compressionType == compression_types.COMPRESSION_TYPE_ZSTD:
        data = decompressor_zstd.decompress(data)
    return data


def main() -> None:
    args = parse_args()
    re_asset_lib = Path(args.re_asset_lib)
    if str(re_asset_lib) not in sys.path:
        sys.path.append(str(re_asset_lib))

    from modules.encryption.re_pak_encryption import decryptResource
    from modules.pak.file_re_pak import ReadPakTOC
    from modules.pak.re_pak_utils import CompressionTypes, concatInt, pathToPakHash

    mhr_dir = Path(args.mhr_dir)
    pak_files = [
        mhr_dir / "re_chunk_000.pak",
        mhr_dir / "re_chunk_000.pak.patch_001.pak",
    ]
    path_list = Path(args.path_list)
    out_root = Path(args.out_dir)

    out_root.mkdir(parents=True, exist_ok=True)
    target_paths = collect_target_paths(path_list)
    print(f"Found {len(target_paths)} target paths in {path_list.name}", flush=True)

    # Build combined lookup across PAKs in priority order (patch overrides base).
    pak_tables: list[tuple[Path, dict[int, object]]] = []
    for pak_path in pak_files:
        if not pak_path.is_file():
            raise FileNotFoundError(f"Missing PAK file: {pak_path}")
        print(f"Reading TOC: {pak_path.name} ...", flush=True)
        toc = ReadPakTOC(str(pak_path))
        table = {concatInt(e.hashNameLower, e.hashNameUpper): e for e in toc}
        print(f"  {len(table)} entries", flush=True)
        pak_tables.append((pak_path, table))

    # Map each target path to its winning (highest-priority) PAK entry
    by_pak: dict[Path, list[tuple[str, object]]] = {p: [] for p, _ in pak_tables}
    missing: list[str] = []
    for rel_path in target_paths:
        h = pathToPakHash(rel_path)
        winner = None
        for pak_path, table in pak_tables:
            if h in table:
                winner = (pak_path, table[h])
        if winner is None:
            missing.append(rel_path)
        else:
            by_pak[winner[0]].append((rel_path, winner[1]))

    decompressor_zstd = zstd.ZstdDecompressor()
    extracted: list[dict] = []

    for pak_path, items in by_pak.items():
        if not items:
            continue
        print(f"Extracting {len(items)} files from {pak_path.name} ...", flush=True)
        with pak_path.open("rb") as pak_stream:
            for rel_path, entry in items:
                data = read_entry_bytes(
                    pak_stream, entry, decompressor_zstd, decryptResource, CompressionTypes
                )
                out_path = out_root / Path(rel_path)
                out_path.parent.mkdir(parents=True, exist_ok=True)
                out_path.write_bytes(data)
                extracted.append(
                    {
                        "path": rel_path,
                        "pak": pak_path.name,
                        "bytes": len(data),
                        "decompressed_size": int(entry.decompressedSize),
                    }
                )
                print(f"  [{pak_path.name}] {rel_path} ({len(data):,} bytes)", flush=True)

    if missing:
        print(f"WARNING: {len(missing)} paths not found in PAKs:", flush=True)
        for m in missing:
            print(f"  MISSING: {m}", flush=True)

    summary = {
        "extracted_count": len(extracted),
        "missing_count": len(missing),
        "missing": missing,
        "files": extracted,
    }
    summary_path = out_root / "extract_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"Done. Extracted {len(extracted)} files -> {out_root}", flush=True)


if __name__ == "__main__":
    main()
