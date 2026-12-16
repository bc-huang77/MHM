"""Parse all MHR .motlist.528, .motbank.3, and .motfsm2.43 files into motion_catalog.json.

Pass the RSZ type dump path via --rsz-types or the MHR_RSZ_TYPES environment variable.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import struct

REPO_ROOT = Path(__file__).resolve().parents[2]
EXTRACT_ROOT = REPO_ROOT / "artifacts" / "mhr_extract"
MONSTERS = ("em059", "ems049", "ems019")

MOT_MAGIC = 544501613  # b'mot '


def read_utf16z(buf: bytes, offset: int) -> str:
    if offset <= 0 or offset >= len(buf):
        return ""
    end = offset
    while end + 1 < len(buf):
        if buf[end] == 0 and buf[end + 1] == 0:
            break
        end += 2
    return buf[offset:end].decode("utf-16-le", errors="replace")


def parse_motbank(path: Path) -> dict[str, int]:
    """Return map of motlist filename (lowercase, e.g. em059_00_00.motlist) -> bank_id."""
    data = path.read_bytes()
    motlists_off = struct.unpack_from("<q", data, 16)[0]
    count = struct.unpack_from("<i", data, 40)[0]
    out: dict[str, int] = {}
    pos = motlists_off
    for _ in range(count):
        off, bank_id, _bank_type, _mask = struct.unpack_from("<qiIq", data, pos)
        pos += 24
        rel = read_utf16z(data, off).replace("\\", "/")
        fname = rel.rsplit("/", 1)[-1].lower()
        out[fname] = int(bank_id)
    return out


def parse_motfsm2_states(path: Path, rsz_types: dict) -> dict[tuple[int, int], list[str]]:
    """Decode BHVT + RSZ actions block in .motfsm2.43 -> {(bank_id, motion_id): [state_paths]}."""
    data = path.read_bytes()
    tree = data[data.index(b"BHVT") :]
    hdr = struct.unpack_from("<II18Q", tree, 0)
    node_off, action_off, selector_off, string_off = hdr[2], hdr[3], hdr[4], hdr[14]

    nchars = struct.unpack_from("<I", tree, string_off)[0]
    pool = tree[string_off + 4 : string_off + 4 + 2 * nchars].decode("utf-16-le")

    def name_at(off: int) -> str:
        if off >= len(pool):
            return ""
        z = pool.find("\0", off)
        return pool[off:z] if z != -1 else pool[off:]

    node_count = struct.unpack_from("<I", tree, node_off)[0]
    at = node_off + 4
    nodes: list[dict] = []
    for _ in range(node_count):
        nid, ex_id, name_off, parent, parent_ex = struct.unpack_from("<5I", tree, at)
        at += 20
        c = struct.unpack_from("<I", tree, at)[0]
        at += 4 + 12 * c
        at += 4  # selector_id
        sc = struct.unpack_from("<i", tree, at)[0]
        at += 4 + 4 * sc + 4
        ac = struct.unpack_from("<I", tree, at)[0]
        at += 4
        actions = list(struct.unpack_from(f"<{ac}I", tree, at))
        at += 4 * ac
        actions_ex = list(struct.unpack_from(f"<{ac}I", tree, at))
        at += 4 * ac
        _prio, attr = struct.unpack_from("<iI", tree, at)
        at += 8
        if attr & 32:
            at += 8
            tc = struct.unpack_from("<I", tree, at)[0]
            at += 4 + 4 * tc + 2
            trc = struct.unpack_from("<I", tree, at)[0]
            at += 4
            for _ in range(trc):
                ec = struct.unpack_from("<I", tree, at)[0]
                at += 4 + 4 * ec
            at += trc * 20
            if not (attr & 4):
                stc = struct.unpack_from("<I", tree, at)[0]
                at += 4
                for _ in range(stc):
                    ec = struct.unpack_from("<I", tree, at)[0]
                    at += 4 + 4 * ec
                at += stc * 12
            atc = struct.unpack_from("<I", tree, at)[0]
            at += 4
            at += atc * (20 if not (attr & 4) else 8)
        at += 4  # reference_tree_path_offset
        nodes.append(
            {
                "id": nid,
                "ex_id": ex_id,
                "name": name_at(name_off),
                "parent": parent,
                "parent_ex": parent_ex,
                "actions": list(zip(actions, actions_ex)),
            }
        )

    c1 = struct.unpack_from("<I", tree, at)[0]
    action_ex_ids = list(struct.unpack_from(f"<{c1}I", tree, at + 4))

    # Parse RSZ actions block
    rsz = tree[action_off:selector_off]
    _magic, _ver, obj_cnt, inst_cnt, _ud_cnt, _res, inst_off, data_off, _ud_off = (
        struct.unpack_from("<6I3Q", rsz, 0)
    )
    obj_table = list(struct.unpack_from(f"<{obj_cnt}I", rsz, 48))
    inst_infos = []
    for i in range(inst_cnt):
        tid, _crc = struct.unpack_from("<II", rsz, inst_off + i * 8)
        info = rsz_types.get(f"{tid:x}") or rsz_types.get(f"{tid:08x}") or {"name": f"0x{tid:08x}", "fields": []}
        inst_infos.append(info)

    def align_to(p: int, a: int) -> int:
        return (p + a - 1) & ~(a - 1) if a > 1 else p

    pos = data_off
    inst_vals: list[tuple[str, dict] | None] = [None] * inst_cnt
    for idx in range(1, inst_cnt):
        info = inst_infos[idx]
        vals: dict = {}
        for f in info.get("fields", []):
            fname, ftype, fsize, falign, is_arr = f["name"], f["type"], f["size"], f["align"], f["array"]
            if is_arr:
                pos = align_to(pos, 4)
                cnt = struct.unpack_from("<I", rsz, pos)[0]
                pos += 4
                arr = []
                for _ in range(cnt):
                    if ftype in ("String", "Resource"):
                        pos = align_to(pos, 4)
                        slen = struct.unpack_from("<I", rsz, pos)[0]
                        pos += 4
                        arr.append(rsz[pos : pos + slen * 2].decode("utf-16-le", errors="replace").rstrip("\0"))
                        pos += slen * 2
                    elif ftype in ("Object", "UserData", "U32", "S32"):
                        pos = align_to(pos, falign)
                        arr.append(struct.unpack_from("<i" if ftype == "S32" else "<I", rsz, pos)[0])
                        pos += fsize
                    else:
                        pos = align_to(pos, falign)
                        arr.append(rsz[pos : pos + fsize])
                        pos += fsize
                vals[fname] = arr
            else:
                if ftype in ("String", "Resource"):
                    pos = align_to(pos, 4)
                    slen = struct.unpack_from("<I", rsz, pos)[0]
                    pos += 4
                    vals[fname] = rsz[pos : pos + slen * 2].decode("utf-16-le", errors="replace").rstrip("\0")
                    pos += slen * 2
                elif ftype == "Bool":
                    vals[fname] = bool(rsz[pos])
                    pos += 1
                elif ftype in ("U32", "Object", "UserData"):
                    pos = align_to(pos, falign)
                    vals[fname] = struct.unpack_from("<I", rsz, pos)[0]
                    pos += 4
                elif ftype == "S32":
                    pos = align_to(pos, falign)
                    vals[fname] = struct.unpack_from("<i", rsz, pos)[0]
                    pos += 4
                elif ftype == "F32":
                    pos = align_to(pos, falign)
                    vals[fname] = struct.unpack_from("<f", rsz, pos)[0]
                    pos += 4
                elif ftype == "U16":
                    pos = align_to(pos, falign)
                    vals[fname] = struct.unpack_from("<H", rsz, pos)[0]
                    pos += 2
                elif ftype == "S16":
                    pos = align_to(pos, falign)
                    vals[fname] = struct.unpack_from("<h", rsz, pos)[0]
                    pos += 2
                elif ftype == "U8":
                    vals[fname] = rsz[pos]
                    pos += 1
                elif ftype == "S8":
                    vals[fname] = struct.unpack_from("<b", rsz, pos)[0]
                    pos += 1
                elif ftype == "U64":
                    pos = align_to(pos, falign)
                    vals[fname] = struct.unpack_from("<Q", rsz, pos)[0]
                    pos += 8
                elif ftype == "S64":
                    pos = align_to(pos, falign)
                    vals[fname] = struct.unpack_from("<q", rsz, pos)[0]
                    pos += 8
                else:
                    pos = align_to(pos, falign)
                    vals[fname] = rsz[pos : pos + fsize]
                    pos += fsize
        inst_vals[idx] = (info["name"], vals)

    # Index action objects by (v1_ID, ex_id)
    action_by_key: dict[tuple[int, int], int] = {}
    for obj_i, inst_idx in enumerate(obj_table):
        if inst_idx <= 0 or inst_idx >= inst_cnt:
            continue
        tname, vals = inst_vals[inst_idx]
        aid = vals.get("v1_ID")
        ex_id = action_ex_ids[obj_i] if obj_i < len(action_ex_ids) else 0
        if aid is not None:
            action_by_key[(aid, ex_id)] = inst_idx

    def collect_mots(inst_idx: int, prefix: str = "", depth: int = 0) -> list[tuple[int, int, str]]:
        if inst_idx <= 0 or inst_idx >= inst_cnt or depth > 6:
            return []
        tname, vals = inst_vals[inst_idx]
        res: list[tuple[int, int, str]] = []
        if tname == "snow.enemy.MotID":
            b, m = int(vals.get("_BankID", 0)), int(vals.get("_MotionID", 0))
            if (b != 0 or m != 0) and m != 0xFFFFFFFF and b != 0xFFFFFFFF:
                res.append((b, m, prefix))
            return res
        if "v3_BankID" in vals and "v4_MotionID" in vals:
            b, m = int(vals["v3_BankID"]), int(vals["v4_MotionID"])
            if m != 0 and m != 0xFFFFFFFF and b != 0xFFFFFFFF:
                res.append((b, m, prefix))
        info = inst_infos[inst_idx]
        for f in info.get("fields", []):
            if f["type"] == "Object" and not f["array"]:
                child = vals.get(f["name"], 0)
                if child:
                    sub = f["name"].lstrip("_")
                    next_pre = f"{prefix}.{sub}" if prefix else sub
                    res.extend(collect_mots(child, next_pre, depth + 1))
        return res

    by_key = {(n["id"], n["ex_id"]): n for n in nodes}
    by_id_fallback = {n["id"]: n for n in nodes}

    def node_path(n: dict) -> str:
        parts: list[str] = []
        cur = n
        for _ in range(30):
            parts.append(cur["name"] or f"#{cur['id']}")
            pkey = (cur["parent"], cur["parent_ex"])
            nxt = by_key.get(pkey) or by_id_fallback.get(cur["parent"])
            if nxt is None or nxt is cur:
                break
            cur = nxt
        return "/".join(reversed(parts))

    mapping: dict[tuple[int, int], list[str]] = {}
    for n in nodes:
        if not n["actions"]:
            continue
        pstr = node_path(n)
        for aid, aex in n["actions"]:
            inst_idx = action_by_key.get((aid, aex))
            if inst_idx is None:
                continue
            for b, m, tag in collect_mots(inst_idx):
                label = f"{pstr} [{tag}]" if tag and tag not in ("MotInfo.Id",) else pstr
                lst = mapping.setdefault((b, m), [])
                if label not in lst:
                    lst.append(label)
    return mapping


def parse_motlist(path: Path, bank_id: int | None, state_map: dict[tuple[int, int], list[str]]) -> dict:
    data = path.read_bytes()
    if len(data) < 64:
        return {"file": path.relative_to(EXTRACT_ROOT).as_posix(), "bank_id": bank_id, "name": "", "version": 0, "count": 0, "motions": []}

    version = struct.unpack_from("<i", data, 0)[0]
    pointers_offset, motion_ids_offset, name_offset = struct.unpack_from("<QQQ", data, 16)
    num_offsets = struct.unpack_from("<I", data, 48)[0]
    list_name = read_utf16z(data, name_offset)

    seen_ptrs: set[int] = set()
    motions: list[dict] = []

    for i in range(num_offsets):
        id_off = motion_ids_offset + i * 72 + 8
        motion_id = struct.unpack_from("<H", data, id_off)[0] if id_off + 2 <= len(data) else i

        ptr_off = pointers_offset + i * 8
        if ptr_off + 8 > len(data):
            continue
        mot_addr = struct.unpack_from("<Q", data, ptr_off)[0]
        if not mot_addr or mot_addr in seen_ptrs or mot_addr + 128 > len(data):
            continue
        magic = struct.unpack_from("<I", data, mot_addr + 4)[0]
        if magic != MOT_MAGIC:
            continue
        seen_ptrs.add(mot_addr)

        mot_buf = data[mot_addr:]
        mot_version = struct.unpack_from("<I", mot_buf, 0)[0]
        pos = 12 + 4 + 24 + (48 if mot_version >= 456 else 40)
        mot_name_offs = struct.unpack_from("<Q", mot_buf, pos)[0]
        pos += 8
        mot_name = read_utf16z(mot_buf, mot_name_offs)

        frame_count, blending, _ukn0, _ukn1 = struct.unpack_from("<ffff", mot_buf, pos)
        pos += 16
        bone_count, bone_clip_count = struct.unpack_from("<hh", mot_buf, pos)
        # In MHR mot v495, frame_rate is at mot_buf+120 (pos+8), 60 fps
        frame_rate = struct.unpack_from("<H", mot_buf, pos + 8)[0]
        if frame_rate == 0:
            frame_rate = 60

        states = state_map.get((bank_id, int(motion_id)), []) if bank_id is not None else []
        motions.append(
            {
                "index": i,
                "bank_id": bank_id,
                "motion_id": int(motion_id),
                "name": mot_name,
                "noesis_name": f"{mot_name} ({int(frame_count)} frames) ID: {motion_id}",
                "frames": round(float(frame_count), 3),
                "frames_int": int(frame_count),
                "fps": int(frame_rate),
                "duration_sec": round(float(frame_count) / frame_rate, 3) if frame_rate > 0 else 0.0,
                "bone_count": int(bone_count),
                "bone_clip_count": int(bone_clip_count),
                "states": states,
                "motlist": path.relative_to(EXTRACT_ROOT).as_posix(),
            }
        )

    return {
        "file": path.relative_to(EXTRACT_ROOT).as_posix(),
        "bank_id": bank_id,
        "name": list_name,
        "version": int(version),
        "count": len(motions),
        "motions": motions,
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--rsz-types",
        default=os.environ.get("MHR_RSZ_TYPES"),
        help="Path to rszmhrise.json type dump (or set MHR_RSZ_TYPES).",
    )
    args = parser.parse_args()
    if not args.rsz_types:
        parser.error("Missing required path: --rsz-types / MHR_RSZ_TYPES")
    return args


def main() -> None:
    args = parse_args()
    rsz_types = json.loads(Path(args.rsz_types).read_text(encoding="utf-8"))
    catalog: dict[str, dict] = {}
    for monster in MONSTERS:
        mot_dir = EXTRACT_ROOT / "natives" / "stm" / "enemy" / monster / "00" / "mot"
        bank_path = mot_dir / f"{monster}_00_bank.motbank.3"
        fsm_path = EXTRACT_ROOT / "natives" / "stm" / "enemy" / monster / "common" / "motion_fsm" / f"{monster}.motfsm2.43"

        bank_map = parse_motbank(bank_path) if bank_path.is_file() else {}
        state_map = parse_motfsm2_states(fsm_path, rsz_types) if fsm_path.is_file() else {}

        motlists = sorted(mot_dir.glob("*.motlist.528"))
        entries = []
        for p in motlists:
            stem_key = p.name.rsplit(".", 1)[0].lower()  # strip .528
            bid = bank_map.get(stem_key)
            entries.append(parse_motlist(p, bid, state_map))

        all_motions = [m for e in entries for m in e["motions"]]
        mapped = sum(1 for m in all_motions if m["states"])
        catalog[monster] = {
            "motlist_count": len(entries),
            "total_motions": len(all_motions),
            "mapped_motions": mapped,
            "motlists": entries,
        }
        print(f"=== {monster}: {len(all_motions)} motions ({mapped} mapped to FSM states) ===", flush=True)

    out_path = EXTRACT_ROOT / "motion_catalog.json"
    out_path.write_text(json.dumps(catalog, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {out_path}", flush=True)


if __name__ == "__main__":
    main()
