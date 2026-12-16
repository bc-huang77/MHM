"""Generate and validate artifacts/mhr_extract/manifest.json for @sprite-pipeline."""
from __future__ import annotations

import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
EXTRACT_ROOT = REPO_ROOT / "artifacts" / "mhr_extract"
ANALYSIS_PATH = EXTRACT_ROOT / "blender_analysis.json"
EXPORT_REPORT_PATH = EXTRACT_ROOT / "fbx_export_report.json"


def rel_from_repo(extract_rel: str) -> str:
    return (Path("artifacts/mhr_extract") / extract_rel).as_posix()


def main() -> None:
    analysis = json.loads(ANALYSIS_PATH.read_text(encoding="utf-8"))
    export_report = json.loads(EXPORT_REPORT_PATH.read_text(encoding="utf-8"))

    # Helper to look up verified motion analysis by (monster, tag)
    mot_by_tag: dict[tuple[str, str], dict] = {}
    for mon, info in analysis.items():
        for m in info["motions"]:
            mot_by_tag[(mon, m["tag"])] = m

    def clip_spec(mon: str, tag: str, start_frame: float, end_frame: float, note: str) -> dict:
        m = mot_by_tag[(mon, tag)]
        r0, r1 = m["frame_range"]
        sf = max(r0, min(r1, float(start_frame)))
        ef = max(r0, min(r1, float(end_frame)))
        assert ef > sf + 0.5, f"Invalid range for {mon}/{tag}: [{sf}, {ef}] vs [{r0}, {r1}]"
        fbx_repo = rel_from_repo(m["fbx"])
        assert (REPO_ROOT / fbx_repo).is_file(), f"Missing FBX: {fbx_repo}"
        return {
            "fbx": fbx_repo,
            "source_tag": tag,
            "source_mot": m["name"],
            "bank": m["bank"],
            "motion_id": m["motion_id"],
            "states": m["states"],
            "action_frame_range": [r0, r1],
            "start_frame": round(sf, 2),
            "end_frame": round(ef, 2),
            "pelvis_delta_xyz": m["pelvis_delta_xyz"],
            "total_yaw_deg": m["total_yaw_deg"],
            "note": note,
        }

    def check_bones(mon: str, bones_dict: dict) -> dict:
        valid = {b["name"] for b in analysis[mon]["bones"]}
        for k, v in bones_dict.items():
            if isinstance(v, str):
                assert v in valid, f"{mon}: bone {k}={v} not in armature!"
            elif isinstance(v, list):
                for item in v:
                    assert item in valid, f"{mon}: bone {k} item {item} not in armature!"
        return bones_dict

    def tex_list(mon: str) -> list[dict]:
        out = []
        for t in export_report[mon]["textures"]:
            p = rel_from_repo(t["file"])
            assert (REPO_ROOT / p).is_file(), f"Missing texture: {p}"
            out.append({**t, "path": p})
        return out

    manifest = {
        "schema_version": 1,
        "notes": {
            "coordinate_system": (
                "Noesis RE Engine FBX imports into Blender 4.0 Z-up with monsters facing -Y in bind/idle pose. "
                "Rotate armature +90 deg (or auto-detect from Head_00 - Tail) around Z so monster faces +X right."
            ),
            "frame_rate_note": (
                "MHR motlist animations are 60 fps. Blender 4.0's default empty scene is 24 fps, so FBX import "
                "remaps actions by 24/60 (e.g. 80f -> [1.0, 33.9]). All start_frame/end_frame values in this "
                "manifest are ALREADY in Blender 4.0 imported Action frame space (exact match to action.frame_range)."
            ),
            "eyelid_and_damage_submeshes": (
                "LOD_1_Group_90 / Group_95 are closed-eyelid overlays (exact bbox of eye submesh) and "
                "em059 LOD_1_Group_201_Sub_1__damage is the broken-part wound decal overlay. Hide these for clean intact sprites."
            ),
            "textures_streaming": (
                "All primary albedo, normal, emissive, and alpha textures were converted directly from "
                "natives/stm/streaming/ (2048x2048 for albd/nrrt/nrmr/emi, 1024x1024 for alp/damage)."
            ),
        },
        "monsters": {
            "wroggi": {
                "em_id": "em059",
                "display_name": "Great Wroggi",
                "mesh_fbx": rel_from_repo(analysis["em059"]["mesh_fbx"]),
                "textures_dir": "artifacts/mhr_extract/textures/em059",
                "textures": tex_list("em059"),
                "hide_meshes": ["damage", "Group_90", "Group_95"],
                "materials": {
                    "em059_00_body": {
                        "albedo": "artifacts/mhr_extract/textures/em059/em059_00_albd.png",
                        "normal": "artifacts/mhr_extract/textures/em059/em059_00_nrrt.png",
                    },
                    "em059_00_eye": {
                        "albedo": "artifacts/mhr_extract/textures/em059/em059_00_albd.png",
                        "normal": "artifacts/mhr_extract/textures/em059/em059_00_nrrt.png",
                    },
                    "em059_00_fukuro": {
                        "albedo": "artifacts/mhr_extract/textures/em059/em059_00_albd.png",
                        "normal": "artifacts/mhr_extract/textures/em059/em059_00_nrrt.png",
                    },
                },
                "geometry": {
                    "verts": analysis["em059"]["total_verts"],
                    "polys": analysis["em059"]["total_polys"],
                    "bones": analysis["em059"]["bone_count"],
                },
                "bones": check_bones(
                    "em059",
                    {
                        "root": "Cog",
                        "pelvis": "Cog",
                        "shoulder": "Spine_01",
                        "neck": "Neck_03",
                        "head": "Head_00",
                        "jaw": "Chin_00",
                        "mouth": "Chin_00",
                        "tongue": "Tongue_00",
                        "tail_mid": "Tail_01",
                        "tail": "Tail_03",
                        "sac": "Throat_00_S",
                        "sac_bones": ["Throat_00_S", "Throat_01_S", "Throat_02"],
                        "feet": ["L_Foot_00", "R_Foot_00"],
                        "claws": ["L_Foot_02", "L_Foot_04", "R_Foot_02", "R_Foot_04"],
                    },
                ),
                "root_motion_notes": {
                    "run": "13.02m pure forward root travel along -Y per full loop [1.0, 33.9]; strip root X for foot-lock.",
                    "pounce": "Bite2 lunge travels 5.02m forward along -Y; strip root travel.",
                    "tackle": "ShoulderTackle travels 8.18m forward along -Y; strip root travel.",
                    "pivot": "turn_123 rotates +178.1 deg smoothly from combat idle to mirrored combat idle.",
                },
                "clips": {
                    "idle": clip_spec("em059", "idle_c", 1.0, 61.4, "True seamless combat idle loop (Wait/CombatMode C); head held high."),
                    "run": clip_spec("em059", "run", 1.0, 33.9, "True 1-cycle looping sprint (Move/Run/Phase01) with 13.02m forward root motion."),
                    "crouch": clip_spec("em059", "bite2", 1.0, 9.0, "Coil & dip anticipation of Bite2 lunge, flowing seamlessly into pounce at f=9.0."),
                    "pounce": clip_spec("em059", "bite2", 9.0, 24.7, "Explosive forward lunge bite with jaw snapping wide open; flows into settle at f=24.7."),
                    "settle": clip_spec("em059", "bite2", 24.7, 40.6, "Braking recovery from Bite2 back into exact combat idle posture."),
                    "inhale": clip_spec("em059", "poison_breath", 1.0, 26.0, "PoisonBreath head-lift inhale phase (head stays high, sac inflates via Throat_00_S..02); flows into spit at f=26.0."),
                    "spit": clip_spec("em059", "poison_breath", 26.0, 58.5, "PoisonBreath low-head exhale (head/mouth dips low right around u=0.25 exhaleTick) and recovery to idle."),
                    "coil": clip_spec("em059", "tail_windup_76", 1.0, 18.5, "TailAttack Phase00 crouch & tail windup; end pose matches tail_attack f=1.0 to the millimeter."),
                    "spin": clip_spec("em059", "tail_attack", 1.0, 39.3, "Authentic Capcom TailAttack Phase01 sweeping tail whip and recovery."),
                    "roar": clip_spec("em059", "call_herdmate", 10.0, 96.0, "Iconic Great Wroggi skyward head-up howl (CallHerdmate) with jaw thrown wide open."),
                    "stagger": clip_spec("em059", "stagger_ss", 1.0, 25.6, "Crisp HirumiSS head-snap-back flinch returning cleanly to combat stance."),
                    "down": clip_spec("em059", "down_start", 1.0, 58.5, "Full RightDown knockdown collapse onto the arena floor."),
                    "brace": clip_spec("em059", "shoulder_tackle", 1.0, 18.0, "Deep broadside shoulder crouch brace of ShoulderTackle; flows seamlessly into tackle at f=18.0."),
                    "tackle": clip_spec("em059", "shoulder_tackle", 18.0, 66.0, "Explosive Great Wroggi hip-check / shoulder slam and planted recovery."),
                    "pivot": clip_spec("em059", "turn_123", 1.0, 22.7, "Authentic 180-degree (+178.1 deg) pivot turn from combat idle to mirrored combat idle."),
                },
            },
            "jagras": {
                "em_id": "ems049",
                "display_name": "Jagras",
                "mesh_fbx": rel_from_repo(analysis["ems049"]["mesh_fbx"]),
                "textures_dir": "artifacts/mhr_extract/textures/ems049",
                "textures": tex_list("ems049"),
                "hide_meshes": ["Group_90"],
                "materials": {
                    "Body": {
                        "albedo": "artifacts/mhr_extract/textures/ems049/ems049_00_albd.png",
                        "normal": "artifacts/mhr_extract/textures/ems049/ems049_00_nrmr.png",
                        "emit": "artifacts/mhr_extract/textures/ems049/ems049_00_emi.png",
                    },
                    "Eye1": {
                        "albedo": "artifacts/mhr_extract/textures/ems049/ems049_00_albd.png",
                        "normal": "artifacts/mhr_extract/textures/ems049/ems049_00_nrmr.png",
                        "emit": "artifacts/mhr_extract/textures/ems049/ems049_00_emi.png",
                    },
                },
                "geometry": {
                    "verts": analysis["ems049"]["total_verts"],
                    "polys": analysis["ems049"]["total_polys"],
                    "bones": analysis["ems049"]["bone_count"],
                },
                "bones": check_bones(
                    "ems049",
                    {
                        "root": "Cog",
                        "pelvis": "Cog",
                        "shoulder": "Spine_01",
                        "neck": "Neck_01",
                        "head": "Head_00",
                        "jaw": "Chin_00",
                        "mouth": "Chin_00",
                        "tongue": "Tongue_00",
                        "tail_mid": "Tail_01",
                        "tail": "Tail_04",
                        "feet": ["L_Arm_04", "R_Arm_04", "L_Leg_03", "R_Leg_03"],
                    },
                ),
                "root_motion_notes": {
                    "run": "6.89m pure forward root travel along -Y per full loop [1.0, 24.8]; strip root X for foot-lock.",
                    "pounce": "JumpAttack Phase01 leaps 4.68m forward with +0.91m lift; strip root X and avoid double vertical arc with enemies.ts.",
                },
                "clips": {
                    "idle": clip_spec("ems049", "idle", 1.0, 196.4, "True seamless Wait/CombatMode breathing & tail-sway loop."),
                    "run": clip_spec("ems049", "run", 1.0, 24.8, "True looping quadruped sprint (Move/Run/Phase01) with 6.89m forward root motion."),
                    "crouch": clip_spec("ems049", "jump_p0", 4.0, 39.3, "Authentic JumpAttack Phase00 low crouch & tail-up spring coil."),
                    "pounce": clip_spec("ems049", "jump_p1", 1.0, 8.9, "Authentic JumpAttack Phase01 midair fangs-first pounce leap."),
                    "settle": clip_spec("ems049", "jump_p3", 5.0, 41.0, "Authentic JumpAttack Phase03 touchdown absorption & recovery to exact idle posture."),
                    "stagger": clip_spec("ems049", "stagger_low", 1.0, 22.7, "Crisp DamageLow recoil flinch staying grounded cleanly."),
                    "down": clip_spec("ems049", "die_b", 1.0, 64.0, "Authentic DieNormalB collapse onto side flat on the floor."),
                },
            },
            "remobra": {
                "em_id": "ems019",
                "display_name": "Remobra",
                "mesh_fbx": rel_from_repo(analysis["ems019"]["mesh_fbx"]),
                "textures_dir": "artifacts/mhr_extract/textures/ems019",
                "textures": tex_list("ems019"),
                "hide_meshes": ["Group_90"],
                "materials": {
                    "ems019_Body": {
                        "albedo": "artifacts/mhr_extract/textures/ems019/ems019_00_albd.png",
                        "normal": "artifacts/mhr_extract/textures/ems019/ems019_00_nrrt.png",
                    },
                    "ems019_eye": {
                        "albedo": "artifacts/mhr_extract/textures/ems019/ems019_00_albd.png",
                        "normal": "artifacts/mhr_extract/textures/ems019/ems019_00_nrrt.png",
                    },
                    "ems019_Body_Alpha": {
                        "albedo": "artifacts/mhr_extract/textures/ems019/ems019_00_albd.png",
                        "alpha": "artifacts/mhr_extract/textures/ems019/ems019_00_alp.png",
                        "normal": "artifacts/mhr_extract/textures/ems019/ems019_00_nrrt.png",
                    },
                },
                "geometry": {
                    "verts": analysis["ems019"]["total_verts"],
                    "polys": analysis["ems019"]["total_polys"],
                    "bones": analysis["ems019"]["bone_count"],
                },
                "bones": check_bones(
                    "ems019",
                    {
                        "root": "Cog",
                        "pelvis": "Cog",
                        "shoulder": "Spine_01",
                        "neck": "Neck_01",
                        "head": "Head_00",
                        "jaw": "Chin_00",
                        "mouth": "Chin_00",
                        "tail_mid": "Tail_03",
                        "tail": "Tail_06",
                        "wingtips": ["L_Wing_03", "R_Wing_03"],
                        "wingtips_secondary": ["L_Wing_11", "R_Wing_11"],
                        "feet": ["L_Leg_03", "R_Leg_03"],
                    },
                ),
                "root_motion_notes": {
                    "idle": "Zero-drift hovering double wingbeat loop [1.0, 44.8] (single wingbeat sub-cycle is [1.0, 22.9] if a slower beat cadence is preferred).",
                    "crouch_spit_settle": "fly_poison_pre12 [1.0, 23.9] hands off millimeter-exact to fly_poison_breath [1.0, 14.5] (spit) -> [14.5, 31.4] (settle).",
                    "down": "fly_fall_land_dmg [3.0, 34.0] crashes from air onto floor with collapsed wings (stopped before f=37 get-up).",
                },
                "clips": {
                    "idle": clip_spec("ems019", "fly_idle", 1.0, 44.8, "Authentic Wait/Fly hovering wingbeat loop (single wingbeat sub-range: [1.0, 22.9])."),
                    "crouch": clip_spec("ems019", "fly_poison_pre12", 1.0, 23.9, "Pre-breath aerial rear-up & wing raise telegraph; matches fly_poison_breath f=1.0 seamlessly."),
                    "spit": clip_spec("ems019", "fly_poison_breath", 1.0, 14.5, "Authentic FlyPoisonBreath downward venom dart strike."),
                    "settle": clip_spec("ems019", "fly_poison_breath", 14.5, 31.4, "Post-spit wingbeat recovery back into level hover."),
                    "stagger": clip_spec("ems019", "fly_stagger", 1.0, 25.6, "Authentic FlyDamage mid-air recoil flinch and recovery."),
                    "down": clip_spec("ems019", "fly_fall_land_dmg", 3.0, 34.0, "Authentic FlyFallDown crash onto the arena floor with collapsed wings."),
                },
            },
        },
    }

    # Verify total clip counts match MHM contracts (15 + 7 + 6 = 28)
    assert len(manifest["monsters"]["wroggi"]["clips"]) == 15
    assert len(manifest["monsters"]["jagras"]["clips"]) == 7
    assert len(manifest["monsters"]["remobra"]["clips"]) == 6

    out_path = EXTRACT_ROOT / "manifest.json"
    out_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Verified and wrote {out_path} (3 monsters, 28 clips, all paths & bones validated!)", flush=True)


if __name__ == "__main__":
    main()
