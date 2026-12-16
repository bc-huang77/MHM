"""Export MHR bind meshes, high-res streaming textures, and candidate motions via Noesis.

Pass the Noesis executable path via --noesis or the MHR_NOESIS_EXE environment variable.
"""
from __future__ import annotations

import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import sys

from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
EXTRACT_ROOT = REPO_ROOT / "artifacts" / "mhr_extract"
FBX_MAGIC = b"Kaydara FBX Binary  \x00\x1a\x00"

# Main textures to convert per monster (prefers streaming/ high-res automatically).
MONSTER_TEXTURES: dict[str, list[str]] = {
    "em059": [
        "enemy/em059/00/mod/em059_00_albd.tex.28",
        "enemy/em059/00/mod/em059_00_nrrt.tex.28",
        "enemy/em059/00/mod/em059_00_fx.tex.28",
        "enemy/em059/00/mod/em059_00_rcm.tex.28",
        "enemy/em059/00/mod/em059_00_damage_albd.tex.28",
        "enemy/em059/00/mod/em059_00_damage_alp.tex.28",
        "enemy/em059/00/mod/em059_00_damage_nrrt.tex.28",
    ],
    "ems049": [
        "enemy/ems049/00/mod/ems049_00_albd.tex.28.stm",
        "enemy/ems049/00/mod/ems049_00_nrmr.tex.28.stm",
        "enemy/ems049/00/mod/ems049_00_emi.tex.28.stm",
    ],
    "ems019": [
        "enemy/ems019/00/mod/ems019_00_albd.tex.28",
        "enemy/ems019/00/mod/ems019_00_alp.tex.28",
        "enemy/ems019/00/mod/ems019_00_nrrt.tex.28",
        "enemy/ems019/00/mod/ems019_00_fx.tex.28",
    ],
}

# Candidate motions to export (tag, motlist_bank_suffix, motion_id).
# Includes primary picks + key alternates for Blender verification & frame-range selection.
CANDIDATE_MOTIONS: dict[str, list[tuple[str, str, int]]] = {
    "em059": [
        # Idle & Run
        ("idle_c", "00", 3),            # em054_00_00003_Loop (146f, Wait/CombatMode C)
        ("idle_a", "00", 1),            # em054_00_00001_Loop (270f, Wait/CombatMode A)
        ("run", "00", 71),              # em054_00_00071_Loop (80f, Move/Run/Phase01)
        # Pivot / 180 turn candidates
        ("turn_122", "00", 122),        # 33f
        ("turn_123", "00", 123),        # 53f
        ("turn_126", "00", 126),        # 53f
        # Pounce / Bite / Jump
        ("bite1", "02", 13),            # 65f, Attack/Bite1/Phase01
        ("bite2", "02", 27),            # 96f, Attack/Bite2/Phase01
        ("turning_bite", "02", 41),     # 125f, Attack/TurningBite/Phase01
        ("jump_attack_94", "02", 94),   # 107f
        ("jump_attack_97", "02", 97),   # 165f
        ("jump_start", "04", 69),       # 34f, BlockMoveJump/Phase00
        ("jump_land", "04", 72),        # 126f, BlockMoveJump/Phase02
        # Poison breath (inhale -> spit)
        ("poison_breath", "09", 13),        # 139f, Attack/PoisonBreath/Phase01
        ("poison_breath_near", "09", 69),   # 99f, Attack/PoisonBreathNear/Phase01
        ("poison_windup_02", "09", 2),      # 63f, PoisonBreath/Phase00
        ("backstep_poison", "09", 45),      # 118f, ShortBackStepAndPoisonBreath
        # Tail whip (coil -> spin)
        ("tail_attack", "02", 88),          # 93f, Attack/TailAttack/Phase01
        ("tail_windup_76", "02", 76),       # 43f
        ("tail_windup_78", "02", 78),       # 56f
        # Shoulder tackle / hip-check (brace -> tackle)
        ("shoulder_tackle", "02", 69),      # 169f, Attack/ShoulderTackle/Phase01
        ("tackle_windup_58", "02", 58),     # 56f
        # Roar / Threat
        ("short_threat", "04", 15),         # 160f, Normal/ShortThreat/Phase00
        ("call_herdmate", "04", 56),        # 244f, Normal/CallHerdmate/Phase00
        # Stagger & Down
        ("stagger_low", "03", 1),           # 119f, DamageLow/Phase00 [Front]
        ("stagger_ss", "05", 14),           # 60f, HirumiSS/Phase00
        ("down_start", "03", 15),           # 139f, RightDown/Phase00
        ("down_loop", "03", 16),            # 107f, RightDown/Phase01
        ("die_down", "03", 18),             # 195f, DieDownL/Phase00
    ],
    "ems049": [
        # Idle & Run
        ("idle", "00", 1),                  # 470f, Wait/CombatMode
        ("run", "00", 34),                  # 58f, Move/Run/Phase01
        ("fast_walk", "00", 18),            # 40f, Move/FastWalk/Phase01
        # Pounce / Bite / JumpAttack
        ("jump_p0", "02", 9),               # 93f, Attack/JumpAttack/Phase00
        ("jump_p1", "02", 10),              # 20f, Attack/JumpAttack/Phase01
        ("jump_p2", "02", 11),              # 18f, Attack/JumpAttack/Phase02
        ("jump_p3", "02", 12),              # 97f, Attack/JumpAttack/Phase03
        ("bite_l", "02", 1),                # 157f, Attack/BiteAttack/Phase00
        ("bite_low_l", "02", 3),            # 149f, Attack/BiteAttackLow/Phase00
        # Stagger & Down
        ("stagger_low", "03", 1),           # 53f, DamageLow/Phase00
        ("stagger_high", "03", 2),          # 88f, DamageHigh/Phase00 [Front]
        ("down_crash", "03", 12),           # 70f, DamageJumpUp/Phase03
        ("down_loop", "03", 13),            # 231f, Down/Phase01
        ("die_b", "03", 32),                # 168f, DieNormalB/Phase00
    ],
    "ems019": [
        # Idle (hover loop)
        ("fly_idle", "01", 1),              # 106f, Wait/Fly & FlyWait/Phase00
        # Spit (crouch -> spit -> settle)
        ("fly_poison_breath", "10", 18),    # 74f, Attack/FlyPoisonBreath/Phase01
        ("fly_poison_pre12", "10", 12),     # 56f, pre-breath candidate
        ("fly_poison_pre14", "10", 14),     # 56f, pre-breath candidate
        ("fly_backstep", "10", 1),          # 129f, FlyBackStep/Phase00
        # Stagger & Down
        ("fly_stagger", "03", 13),          # 60f, Damage/FlyDamage/Phase00
        ("fly_fall_start", "03", 14),       # 27f, FlyFallDownDie/Phase00
        ("fly_fall_loop", "03", 15),        # 44f, FlyFallDownDie fall loop
        ("fly_fall_land_die", "03", 16),    # 18f, FlyFallDownDie/着地
        ("fly_fall_land_dmg", "03", 17),    # 98f, FlyFallDown/着地
        ("ground_die", "03", 12),           # 121f, GroundDie/Phase00
    ],
}


def run_noesis(command: list[str], env: dict[str, str], timeout: int = 40) -> None:
    startup = subprocess.STARTUPINFO()
    startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow = subprocess.SW_HIDE
    run = subprocess.run(
        "chcp 936>nul & " + subprocess.list2cmdline(command),
        shell=True,
        cwd=NOESIS.parent,
        env=env,
        startupinfo=startup,
        creationflags=subprocess.CREATE_NEW_CONSOLE,
        timeout=timeout,
    )
    if run.returncode != 0:
        raise RuntimeError(f"Noesis failed (rc={run.returncode}): {command}")


def export_textures(monster: str, noesis: Path) -> list[dict]:
    out_dir = EXTRACT_ROOT / "textures" / monster
    out_dir.mkdir(parents=True, exist_ok=True)
    results = []
    for rel in MONSTER_TEXTURES[monster]:
        strm_path = EXTRACT_ROOT / "natives" / "stm" / "streaming" / Path(rel)
        base_path = EXTRACT_ROOT / "natives" / "stm" / Path(rel)
        src = strm_path if strm_path.is_file() else base_path
        is_streaming = src == strm_path
        if not src.is_file():
            raise FileNotFoundError(f"Missing texture source: {rel}")

        stem = src.name.split(".")[0].lower()
        target = out_dir / f"{stem}.png"
        log = out_dir / f"{stem}.log"

        if not target.is_file():
            env = os.environ.copy()
            env.pop("MHR_TOAD_BATCH", None)
            env.pop("MHR_TOAD_MOTLIST", None)
            cmd = [str(noesis), "?cmode", str(src), str(target), "-logfile", str(log)]
            run_noesis(cmd, env, timeout=30)

        if not target.is_file():
            raise RuntimeError(f"Texture conversion produced no file: {target} (see {log})")
        with Image.open(target) as im:
            w, h = im.size
            mode = im.mode
        info = {
            "name": stem,
            "file": target.relative_to(EXTRACT_ROOT).as_posix(),
            "source": src.relative_to(EXTRACT_ROOT).as_posix(),
            "streaming": is_streaming,
            "width": w,
            "height": h,
            "mode": mode,
            "bytes": target.stat().st_size,
        }
        results.append(info)
        print(f"  [tex] {monster}/{stem}.png: {w}x{h} {mode} ({'streaming' if is_streaming else 'base'})", flush=True)
    return results


def export_bind_mesh(monster: str, noesis: Path) -> dict:
    mesh_src = EXTRACT_ROOT / "natives" / "stm" / "enemy" / monster / "00" / "mod" / f"{monster}_00.mesh.2109148288"
    out_dir = EXTRACT_ROOT / "fbx" / monster
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / f"{monster}_00_mesh.fbx"
    log = out_dir / f"{monster}_00_mesh.log"

    if not target.is_file():
        env = os.environ.copy()
        env["MHR_TOAD_BATCH"] = "mesh"
        env.pop("MHR_TOAD_MOTLIST", None)
        cmd = [str(noesis), "?cmode", str(mesh_src), str(target), "-logfile", str(log), "-notex"]
        run_noesis(cmd, env, timeout=45)

    data = target.read_bytes()
    if not data.startswith(FBX_MAGIC) or len(data) < 4096:
        raise RuntimeError(f"Invalid bind mesh FBX: {target}")
    print(f"  [mesh] {monster}_00_mesh.fbx: {len(data):,} bytes", flush=True)
    return {
        "file": target.relative_to(EXTRACT_ROOT).as_posix(),
        "bytes": len(data),
        "sha256": sha256(data).hexdigest(),
    }


def export_motions(monster: str, catalog: dict, noesis: Path) -> list[dict]:
    mesh_src = EXTRACT_ROOT / "natives" / "stm" / "enemy" / monster / "00" / "mod" / f"{monster}_00.mesh.2109148288"
    out_dir = EXTRACT_ROOT / "fbx" / monster
    out_dir.mkdir(parents=True, exist_ok=True)

    # Index catalog motions by (bank_suffix, motion_id)
    cat_lookup: dict[tuple[str, int], dict] = {}
    for ml in catalog[monster]["motlists"]:
        fname = Path(ml["file"]).name  # e.g. em059_00_09.motlist.528
        m_suf = re.search(r"_00_(\w+)\.motlist", fname)
        if not m_suf:
            continue
        suf = m_suf.group(1)
        for m in ml["motions"]:
            cat_lookup[(suf, m["motion_id"])] = m

    exported = []
    for tag, bank_suf, mot_id in CANDIDATE_MOTIONS[monster]:
        meta = cat_lookup.get((bank_suf, mot_id))
        if meta is None:
            raise KeyError(f"Motion not found in catalog: {monster} bank={bank_suf} id={mot_id}")
        motlist_src = EXTRACT_ROOT / meta["motlist"]
        target = out_dir / f"{tag}_b{bank_suf}_id{mot_id:03d}.fbx"
        log = out_dir / f"{tag}_b{bank_suf}_id{mot_id:03d}.log"
        expected = meta["noesis_name"]

        need_export = True
        if target.is_file() and log.is_file():
            rec = log.read_text(encoding="utf-8", errors="replace")
            if expected in rec and "Creating animation curves." in rec:
                need_export = False

        if need_export:
            env = os.environ.copy()
            env["MHR_TOAD_BATCH"] = str(mot_id)
            env["MHR_TOAD_MOTLIST"] = str(motlist_src)
            cmd = [
                str(noesis),
                "?cmode",
                str(mesh_src),
                str(target),
                "-logfile",
                str(log),
                "-fbxframerate",
                str(meta["fps"]),
                "-notex",
            ]
            run_noesis(cmd, env, timeout=40)

        record = log.read_text(encoding="utf-8", errors="replace")
        matched = re.search(r"Toadversary motion: " + re.escape(expected) + r"; (\d+) mapped bone curves", record)
        contents = target.read_bytes()
        if not matched or not contents.startswith(FBX_MAGIC) or len(contents) < 1024 or "Creating animation curves." not in record:
            raise RuntimeError(f"Failed to verify exported motion {monster}/{tag} ({expected}); see {log}")
        mapped = int(matched.group(1))
        exported.append(
            {
                "tag": tag,
                "bank": bank_suf,
                "motion_id": mot_id,
                "name": meta["name"],
                "frames": meta["frames_int"],
                "fps": meta["fps"],
                "states": meta["states"],
                "mapped_bones": mapped,
                "fbx": target.relative_to(EXTRACT_ROOT).as_posix(),
                "bytes": len(contents),
            }
        )
        print(f"  [mot] {monster}/{tag} (b{bank_suf} id={mot_id}, {meta['frames_int']}f): {mapped} bones, {len(contents):,}B", flush=True)
    return exported


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--noesis",
        default=os.environ.get("MHR_NOESIS_EXE"),
        help="Path to Noesis.exe (or set MHR_NOESIS_EXE).",
    )
    args = parser.parse_args()
    if not args.noesis:
        parser.error("Missing required path: --noesis / MHR_NOESIS_EXE")
    return args


def main() -> None:
    args = parse_args()
    noesis = Path(args.noesis)
    catalog = json.loads((EXTRACT_ROOT / "motion_catalog.json").read_text(encoding="utf-8"))
    report: dict[str, dict] = {}
    for monster in ("em059", "ems049", "ems019"):
        print(f"=== Exporting {monster} ===", flush=True)
        texs = export_textures(monster, noesis)
        mesh = export_bind_mesh(monster, noesis)
        mots = export_motions(monster, catalog, noesis)
        report[monster] = {"mesh": mesh, "textures": texs, "motions": mots}

    out = EXTRACT_ROOT / "fbx_export_report.json"
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"All exports verified -> {out}", flush=True)


if __name__ == "__main__":
    main()
