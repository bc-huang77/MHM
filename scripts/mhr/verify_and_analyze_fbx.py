"""Blender 4.0 verification & kinematic analysis for all exported MHR meshes and candidate motions."""
from __future__ import annotations

import json
import math
from pathlib import Path

import bpy
from mathutils import Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
EXTRACT_ROOT = REPO_ROOT / "artifacts" / "mhr_extract"
REPORT_PATH = EXTRACT_ROOT / "fbx_export_report.json"


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_fbx(path: Path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(
        filepath=str(path),
        automatic_bone_orientation=False,
        ignore_leaf_bones=False,
        use_anim=True,
    )
    added = [o for o in bpy.data.objects if o not in before]
    arm = next((o for o in added if o.type == "ARMATURE"), None)
    meshes = [o for o in added if o.type == "MESH"]
    return arm, meshes


def load_action(path: Path) -> bpy.types.Action | None:
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(
        filepath=str(path),
        automatic_bone_orientation=False,
        ignore_leaf_bones=False,
        use_anim=True,
    )
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    new_acts = [a for a in bpy.data.actions if a not in before_acts]
    act = new_acts[0] if new_acts else None
    for o in new_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    return act


def world_bone_pos(arm, bname: str) -> Vector | None:
    if not bname or bname not in arm.pose.bones:
        return None
    return arm.matrix_world @ arm.pose.bones[bname].head


def world_bone_yaw_deg(arm, bname: str) -> float:
    if not bname or bname not in arm.pose.bones:
        return 0.0
    m = arm.matrix_world @ arm.pose.bones[bname].matrix
    fwd = m.to_3x3() @ Vector((0.0, 1.0, 0.0))
    return math.degrees(math.atan2(fwd.y, fwd.x))


def analyze_monster(monster: str, entry: dict) -> dict:
    clear_scene()
    mesh_path = EXTRACT_ROOT / entry["mesh"]["file"]
    arm, meshes = import_fbx(mesh_path)
    if not arm or not meshes:
        raise RuntimeError(f"{monster}: missing armature or meshes in {mesh_path}")

    mesh_info = []
    total_verts = 0
    total_polys = 0
    all_mats = set()
    for m in meshes:
        me = m.data
        uvs = [uv.name for uv in me.uv_layers]
        mats = [s.material.name for s in m.material_slots if s.material]
        all_mats.update(mats)
        total_verts += len(me.vertices)
        total_polys += len(me.polygons)
        mesh_info.append(
            {
                "name": m.name,
                "verts": len(me.vertices),
                "polys": len(me.polygons),
                "uv_layers": uvs,
                "materials": mats,
            }
        )

    # Rest-pose bone list with world coordinates
    bpy.context.view_layer.update()
    bones = []
    for i, b in enumerate(arm.data.bones):
        wp = arm.matrix_world @ b.head_local
        bones.append(
            {
                "index": i,
                "name": b.name,
                "parent": b.parent.name if b.parent else None,
                "rest_xyz": [round(wp.x, 4), round(wp.y, 4), round(wp.z, 4)],
            }
        )

    # Identify key bones heuristically for trajectory profiling
    # In RE Engine Blender import: usually +Y or -Y is forward, +Z is up.
    bone_names = [b["name"] for b in bones]
    root_b = bone_names[0]
    # Find pelvis/hip (usually COG or Hip or Spine_00)
    pelvis_b = next((n for n in bone_names if any(k in n.lower() for k in ("cog", "hip", "pelvis", "root_00", "spine_00"))), bone_names[min(1, len(bone_names) - 1)])
    # Find highest/furthest forward & backward bones in rest pose for profiling
    # Sort bones by distance from pelvis along horizontal plane
    p0 = Vector(next(b["rest_xyz"] for b in bones if b["name"] == pelvis_b))
    horiz_y_max = max(bones, key=lambda b: b["rest_xyz"][1])["name"]
    horiz_y_min = min(bones, key=lambda b: b["rest_xyz"][1])["name"]
    z_max = max(bones, key=lambda b: b["rest_xyz"][2])["name"]

    # Analyze every exported candidate motion
    scene = bpy.context.scene
    arm.animation_data_create()
    motion_analyses = []
    for m_entry in entry["motions"]:
        fbx_p = EXTRACT_ROOT / m_entry["fbx"]
        act = load_action(fbx_p)
        if act is None:
            raise RuntimeError(f"{monster}/{m_entry['tag']}: no Blender Action loaded!")
        r0, r1 = float(act.frame_range[0]), float(act.frame_range[1])
        n_fcurves = len(act.fcurves)
        if r1 <= r0 or n_fcurves == 0:
            raise RuntimeError(f"{monster}/{m_entry['tag']}: empty action range ({r0}..{r1}), {n_fcurves} fcurves")

        arm.animation_data.action = act
        # Sample 11 evenly spaced checkpoints across [r0, r1]
        steps = 10
        samples = []
        yaws = []
        pelvis_pts = []
        min_zs = []
        for s_i in range(steps + 1):
            f = r0 + (r1 - r0) * (s_i / steps)
            scene.frame_set(int(math.floor(f)), subframe=f - math.floor(f))
            bpy.context.view_layer.update()
            pv = world_bone_pos(arm, pelvis_b) or Vector((0, 0, 0))
            yaw = world_bone_yaw_deg(arm, pelvis_b)
            # Compute head/tail/min bone Z
            all_b_z = [(arm.matrix_world @ pb.head).z for pb in arm.pose.bones]
            all_b_y = [(arm.matrix_world @ pb.head).y for pb in arm.pose.bones]
            pelvis_pts.append(pv)
            yaws.append(yaw)
            min_zs.append(min(all_b_z))
            samples.append(
                {
                    "f": round(f, 1),
                    "pelvis": [round(pv.x, 3), round(pv.y, 3), round(pv.z, 3)],
                    "yaw": round(yaw, 1),
                    "min_z": round(min(all_b_z), 3),
                    "max_z": round(max(all_b_z), 3),
                    "span_y": round(max(all_b_y) - min(all_b_y), 3),
                }
            )

        # Unwrap yaw delta
        yaw_deltas = []
        for a, b in zip(yaws, yaws[1:]):
            d = (b - a + 180.0) % 360.0 - 180.0
            yaw_deltas.append(d)
        total_yaw = sum(yaw_deltas)
        max_abs_yaw = max(abs(sum(yaw_deltas[: k + 1])) for k in range(len(yaw_deltas))) if yaw_deltas else 0.0

        d_pelvis = pelvis_pts[-1] - pelvis_pts[0]
        dz_peak = max(p.z for p in pelvis_pts) - pelvis_pts[0].z
        dz_dip = min(p.z for p in pelvis_pts) - pelvis_pts[0].z

        motion_analyses.append(
            {
                "tag": m_entry["tag"],
                "bank": m_entry["bank"],
                "motion_id": m_entry["motion_id"],
                "name": m_entry["name"],
                "states": m_entry["states"],
                "fbx": m_entry["fbx"],
                "frame_range": [round(r0, 2), round(r1, 2)],
                "fcurves": n_fcurves,
                "pelvis_delta_xyz": [round(d_pelvis.x, 3), round(d_pelvis.y, 3), round(d_pelvis.z, 3)],
                "pelvis_dz_peak": round(dz_peak, 3),
                "pelvis_dz_dip": round(dz_dip, 3),
                "total_yaw_deg": round(total_yaw, 1),
                "max_abs_yaw_deg": round(max_abs_yaw, 1),
                "samples": samples,
            }
        )

    return {
        "monster": monster,
        "mesh_fbx": entry["mesh"]["file"],
        "total_verts": total_verts,
        "total_polys": total_polys,
        "materials": sorted(all_mats),
        "meshes": mesh_info,
        "bone_count": len(bones),
        "probe_bones": {"root": root_b, "pelvis": pelvis_b, "y_max": horiz_y_max, "y_min": horiz_y_min, "z_max": z_max},
        "bones": bones,
        "motions": motion_analyses,
    }


def main() -> None:
    report = json.loads(REPORT_PATH.read_text(encoding="utf-8"))
    out = {}
    for monster in ("em059", "ems049", "ems019"):
        print(f"=== Blender Verifying {monster} ===", flush=True)
        res = analyze_monster(monster, report[monster])
        out[monster] = res
        print(
            f"  {monster}: {res['total_verts']} verts, {res['total_polys']} polys, "
            f"{res['bone_count']} bones, {len(res['materials'])} mats, "
            f"{len(res['motions'])} verified motions",
            flush=True,
        )
    out_path = EXTRACT_ROOT / "blender_analysis.json"
    out_path.write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {out_path}", flush=True)


if __name__ == "__main__":
    main()
