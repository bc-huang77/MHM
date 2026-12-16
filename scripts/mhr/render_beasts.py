"""Blender 4.0 headless orthographic multi-pass renderer for MHR -> MHM B 冷光像素 sprites.

Reads artifacts/mhr_extract/manifest.json (and optional scripts/mhr/pipeline_config.json),
renders 2x-supersampled Cycles 1-sample point-filtered passes (DiffCol, Normal, Depth, Alpha, Emit)
into artifacts/mhr_extract/passes/<species>/frame_XXXX.npz + meta.json,
and computes exact grounded footing, run foot-lock strides, and 3D->2D bone projections.

Usage:
  blender --background --python scripts/mhr/render_beasts.py -- [options]
  Options:
    --species wroggi jagras remobra
    --clips idle run ...
    --inspect        Only analyze orientation, bounds, bones & run foot-lock (no rendering)
    --config PATH    Optional JSON tuning overrides
    --manifest PATH  Default: artifacts/mhr_extract/manifest.json
"""
from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MANIFEST = ROOT / "artifacts" / "mhr_extract" / "manifest.json"
DEFAULT_CONFIG = ROOT / "scripts" / "mhr" / "pipeline_config.json"
PASSES_DIR = ROOT / "artifacts" / "mhr_extract" / "passes"

# Exact MHM runtime sheet definitions from src/combat/atlas.ts
DEFAULT_SHEETS: dict[str, dict[str, Any]] = {
    "wroggi": {
        "w": 496,
        "h": 212,
        "x": 326,
        "y": 251,
        "ratio": 0.76,
        "columns": 8,
        "clips": {
            "idle": 12,
            "run": 12,
            "crouch": 6,
            "pounce": 7,
            "settle": 6,
            "inhale": 12,
            "spit": 12,
            "coil": 6,
            "spin": 14,
            "roar": 9,
            "stagger": 7,
            "down": 9,
            "brace": 6,
            "tackle": 10,
            "pivot": 8,
        },
    },
    "jagras": {
        "w": 300,
        "h": 142,
        "x": 154,
        "y": 126,
        "ratio": 1.0,
        "columns": 8,
        "clips": {
            "idle": 10,
            "run": 12,
            "crouch": 7,
            "pounce": 8,
            "settle": 6,
            "stagger": 6,
            "down": 8,
        },
    },
    "remobra": {
        "w": 308,
        "h": 348,
        "x": 188,
        "y": 177,
        "ratio": 1.0,
        "columns": 8,
        "clips": {
            "idle": 16,
            "crouch": 10,
            "spit": 7,
            "settle": 10,
            "stagger": 7,
            "down": 8,
        },
    },
}

SPECIES_TO_EM = {"wroggi": "em059", "jagras": "ems049", "remobra": "ems019"}
EM_TO_SPECIES = {v: k for k, v in SPECIES_TO_EM.items()}

GROUNDED_CLIPS = {
    "idle",
    "run",
    "crouch",
    "settle",
    "inhale",
    "spit",
    "coil",
    "spin",
    "roar",
    "stagger",
    "down",
    "brace",
    "pivot",
}
AIR_ARC_CLIPS = {"pounce", "tackle"}
LOOP_CLIPS = {"idle", "run"}


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--species", nargs="*", default=["jagras", "remobra", "wroggi"])
    p.add_argument("--clips", nargs="*", default=None)
    p.add_argument("--inspect", action="store_true")
    p.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    p.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    return p.parse_args(argv)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def linear_to_srgb_u8(lin: np.ndarray) -> np.ndarray:
    x = np.clip(lin, 0.0, 1.0)
    srgb = np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-7), 1.0 / 2.4) - 0.055)
    return np.clip(np.rint(srgb * 255.0), 0, 255).astype(np.uint8)


def import_fbx(fbx_path: Path) -> tuple[bpy.types.Object | None, list[bpy.types.Object]]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(
        filepath=str(fbx_path),
        automatic_bone_orientation=False,
        ignore_leaf_bones=False,
        use_anim=True,
    )
    added = [o for o in bpy.data.objects if o not in before]
    arm = next((o for o in added if o.type == "ARMATURE"), None)
    meshes = [o for o in added if o.type == "MESH"]
    return arm, meshes


def find_texture_files(tex_dir: Path | None) -> list[Path]:
    if not tex_dir or not tex_dir.exists():
        return []
    exts = {".png", ".tga", ".dds", ".webp", ".jpg", ".jpeg", ".bmp"}
    return sorted(p for p in tex_dir.rglob("*") if p.is_file() and p.suffix.lower() in exts)


def pick_best_texture(mat_name: str, all_textures: list[Path], kind: str) -> Path | None:
    """Match MHR material name to extracted albedo/normal/emissive/alpha texture."""
    if not all_textures:
        return None
    m_low = mat_name.lower()
    # Extract core stem tokens from material name (strip .001 etc.)
    base_mat = m_low.split(".")[0]
    tokens = [t for t in base_mat.replace("-", "_").split("_") if len(t) >= 2 and t not in ("mat", "mt", "mi", "00", "01")]

    kind_keys = {
        "albedo": ("albd", "alb", "bml", "basecolor", "albedo", "col", "dif"),
        "normal": ("nrmr", "nrm", "nrrt", "normal"),
        "emit": ("emi", "emissive"),
        "alpha": ("atos", "alpha", "opa", "msk"),
    }[kind]

    scored: list[tuple[int, Path]] = []
    for p in all_textures:
        stem = p.stem.lower()
        if not any(k in stem for k in kind_keys):
            continue
        score = 10
        if base_mat and base_mat in stem:
            score += 50
        for tok in tokens:
            if tok in stem:
                score += 8
        # Prefer PNG over TGA if duplicates exist
        if p.suffix.lower() == ".png":
            score += 2
        # Prefer high-res non-icon textures
        if "icon" in stem or "ui" in stem:
            score -= 100
        # Eye material matches eye texture strongly
        if "eye" in m_low and "eye" in stem:
            score += 40
        elif "eye" not in m_low and "eye" in stem:
            score -= 30
        if "wing" in m_low and "wing" in stem:
            score += 30
        if "body" in m_low and "body" in stem:
            score += 20
        scored.append((score, p))

    if not scored:
        return None
    scored.sort(key=lambda item: item[0], reverse=True)
    return scored[0][1] if scored[0][0] > 0 else None


def setup_materials(
    meshes: list[bpy.types.Object],
    tex_dir: Path | None,
    mat_overrides: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Configure Cycles Diffuse+Normal+Alpha+Emit shaders for crisp MHM DiffCol/Normal passes."""
    all_textures = find_texture_files(tex_dir)
    mat_overrides = mat_overrides or {}
    report: dict[str, Any] = {}
    loaded_images: dict[str, bpy.types.Image] = {}

    def load_img(path: Path, colorspace: str = "sRGB") -> bpy.types.Image:
        key = f"{path}|{colorspace}"
        if key not in loaded_images:
            im = bpy.data.images.load(str(path), check_existing=True)
            try:
                im.colorspace_settings.name = colorspace
            except Exception:
                pass
            loaded_images[key] = im
        return loaded_images[key]

    seen_mats: set[bpy.types.Material] = set()
    for obj in meshes:
        for slot in obj.material_slots:
            mat = slot.material
            if not mat or mat in seen_mats:
                continue
            seen_mats.add(mat)

            # Check if FBX already wired an existing image texture
            existing_albedo: Path | None = None
            if mat.use_nodes and mat.node_tree:
                for node in mat.node_tree.nodes:
                    if node.type == "TEX_IMAGE" and node.image and node.image.filepath:
                        cand = Path(bpy.path.abspath(node.image.filepath))
                        if cand.exists():
                            existing_albedo = cand
                            break

            ov = mat_overrides.get(mat.name, {})
            alb_path = (
                resolve_path(ov["albedo"])
                if "albedo" in ov
                else pick_best_texture(mat.name, all_textures, "albedo") or existing_albedo
            )
            nrm_path = (
                resolve_path(ov["normal"])
                if "normal" in ov
                else pick_best_texture(mat.name, all_textures, "normal")
            )
            emi_path = (
                resolve_path(ov["emit"])
                if "emit" in ov
                else pick_best_texture(mat.name, all_textures, "emit")
            )
            alp_path = resolve_path(ov.get("alpha"))
            use_alpha_cutout = bool(ov.get("alpha_cutout", alp_path is not None))
            use_normal_map = bool(ov.get("use_normal_map", False))
            is_eye = "eye" in mat.name.lower() or bool(ov.get("is_eye", False))

            mat.use_nodes = True
            nt = mat.node_tree
            nt.nodes.clear()

            out = nt.nodes.new("ShaderNodeOutputMaterial")
            diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
            nt.links.new(diff.outputs["BSDF"], out.inputs["Surface"])
            surface_node = diff

            if alb_path and alb_path.exists():
                tex = nt.nodes.new("ShaderNodeTexImage")
                tex.image = load_img(alb_path, "sRGB")
                nt.links.new(tex.outputs["Color"], diff.inputs["Color"])

                if use_alpha_cutout:
                    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
                    mix = nt.nodes.new("ShaderNodeMixShader")
                    gt = nt.nodes.new("ShaderNodeMath")
                    gt.operation = "GREATER_THAN"
                    gt.inputs[1].default_value = float(ov.get("alpha_thresh", 0.35))
                    if alp_path and alp_path.exists():
                        atex = nt.nodes.new("ShaderNodeTexImage")
                        atex.image = load_img(alp_path, "Non-Color")
                        nt.links.new(atex.outputs["Color"], gt.inputs[0])
                    else:
                        nt.links.new(tex.outputs["Alpha"], gt.inputs[0])
                    nt.links.new(gt.outputs["Value"], mix.inputs["Fac"])
                    nt.links.new(trans.outputs["BSDF"], mix.inputs[1])
                    nt.links.new(diff.outputs["BSDF"], mix.inputs[2])
                    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
                    surface_node = mix

                if emi_path and emi_path.exists():
                    etex = nt.nodes.new("ShaderNodeTexImage")
                    etex.image = load_img(emi_path, "sRGB")
                    emit = nt.nodes.new("ShaderNodeEmission")
                    emit.inputs["Strength"].default_value = float(ov.get("emit_strength", 1.0))
                    nt.links.new(etex.outputs["Color"], emit.inputs["Color"])
                    add_s = nt.nodes.new("ShaderNodeAddShader")
                    nt.links.new(surface_node.outputs[0], add_s.inputs[0])
                    nt.links.new(emit.outputs["Emission"], add_s.inputs[1])
                    nt.links.new(add_s.outputs["Shader"], out.inputs["Surface"])
                    surface_node = add_s
                elif is_eye and ov.get("eye_glow", True):
                    # Subtle emission on eyes so MHM's golden eyes read cleanly even in cel shadow
                    emit = nt.nodes.new("ShaderNodeEmission")
                    emit.inputs["Strength"].default_value = float(ov.get("eye_emit_strength", 0.65))
                    nt.links.new(tex.outputs["Color"], emit.inputs["Color"])
                    add_s = nt.nodes.new("ShaderNodeAddShader")
                    nt.links.new(surface_node.outputs[0], add_s.inputs[0])
                    nt.links.new(emit.outputs["Emission"], add_s.inputs[1])
                    nt.links.new(add_s.outputs["Shader"], out.inputs["Surface"])
                    surface_node = add_s
            else:
                diff.inputs["Color"].default_value = (0.55, 0.45, 0.35, 1.0)

            if use_normal_map and nrm_path and nrm_path.exists():
                ntex = nt.nodes.new("ShaderNodeTexImage")
                ntex.image = load_img(nrm_path, "Non-Color")
                nmap = nt.nodes.new("ShaderNodeNormalMap")
                nmap.inputs["Strength"].default_value = float(ov.get("normal_strength", 0.45))
                nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
                nt.links.new(nmap.outputs["Normal"], diff.inputs["Normal"])

            report[mat.name] = {
                "albedo": str(alb_path) if alb_path else None,
                "alpha": str(alp_path) if alp_path else None,
                "normal": str(nrm_path) if (use_normal_map and nrm_path) else None,
                "emit": str(emi_path) if emi_path else None,
                "alpha_cutout": use_alpha_cutout,
                "is_eye": is_eye,
            }
    return report


def setup_cycles_and_compositor(w2: int, h2: int, tmp_dir: Path) -> bpy.types.CompositorNodeOutputFile:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.cycles.diffuse_bounces = 0
    scene.cycles.glossy_bounces = 0
    scene.cycles.transmission_bounces = 0
    scene.cycles.volume_bounces = 0
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.filter_type = "BOX"
    scene.cycles.filter_width = 0.01  # Exact pixel-center point sampling -> crisp depth/normal!

    scene.render.resolution_x = w2
    scene.render.resolution_y = h2
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True

    vl = scene.view_layers[0]
    vl.use_pass_z = True
    vl.use_pass_normal = True
    vl.use_pass_diffuse_color = True
    vl.use_pass_emit = True

    scene.use_nodes = True
    tree = scene.node_tree
    tree.nodes.clear()
    rl = tree.nodes.new("CompositorNodeRLayers")

    fout = tree.nodes.new("CompositorNodeOutputFile")
    fout.base_path = str(tmp_dir)
    fout.format.file_format = "OPEN_EXR"
    fout.format.color_depth = "32"
    fout.format.color_mode = "RGBA"
    fout.format.exr_codec = "NONE"
    fout.file_slots.clear()
    for slot_name, sock_name in [
        ("diff", "DiffCol"),
        ("norm", "Normal"),
        ("depth", "Depth"),
        ("alpha", "Alpha"),
        ("emit", "Emit"),
    ]:
        fout.file_slots.new(slot_name)
        tree.links.new(rl.outputs[sock_name], fout.inputs[slot_name])
    return fout


def setup_camera(
    sheet: dict[str, Any],
    px_per_m: float,
    pitch_deg: float = 3.0,
    yaw_deg: float = 0.0,
    cam_dist: float = 30.0,
) -> tuple[bpy.types.Object, Matrix]:
    """Create orthographic camera where world (0,0,0) projects EXACTLY to logical (0,0) = (sheet.x, sheet.y)."""
    w, h = float(sheet["w"]), float(sheet["h"])
    ox, oy, ratio = float(sheet["x"]), float(sheet["y"]), float(sheet["ratio"])
    w_log = w / ratio
    h_log = h / ratio
    cx_log = w_log * 0.5 - ox
    cy_log = oy - h_log * 0.5

    cam_data = bpy.data.cameras.new("OrthoCam")
    cam_data.type = "ORTHO"
    cam_data.sensor_fit = "HORIZONTAL"
    cam_data.ortho_scale = w_log / px_per_m
    cam_data.clip_start = 0.05
    cam_data.clip_end = cam_dist * 4.0

    cam_obj = bpy.data.objects.new("OrthoCam", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj

    # Base side view: camera at -Y looking toward +Y -> Euler (90°, 0, 0)
    # Pitch down by pitch_deg -> X rotation = 90° - pitch_deg
    # Slight yaw by yaw_deg -> Z rotation = yaw_deg
    rot_eul = Euler((math.radians(90.0 - pitch_deg), 0.0, math.radians(yaw_deg)), "XYZ")
    rot_mat = rot_eul.to_matrix().to_4x4()
    offset_cam = Vector((cx_log / px_per_m, cy_log / px_per_m, cam_dist))
    cam_obj.location = rot_mat.to_3x3() @ offset_cam
    cam_obj.rotation_euler = rot_eul

    bpy.context.view_layer.update()
    return cam_obj, cam_obj.matrix_world.copy()


def project_world_to_logical(
    p_world: Vector,
    cam_mat_inv: Matrix,
    sheet: dict[str, Any],
    px_per_m: float,
    cam_dist: float,
) -> tuple[float, float, float]:
    """Project 3D Blender world point into MHM logical (x_log, y_log, z_log), Y up, origin at (sheet.x, sheet.y)."""
    w, h = float(sheet["w"]), float(sheet["h"])
    ox, oy, ratio = float(sheet["x"]), float(sheet["y"]), float(sheet["ratio"])
    cx_log = (w / ratio) * 0.5 - ox
    cy_log = oy - (h / ratio) * 0.5
    p_cam = cam_mat_inv @ p_world
    x_log = cx_log + p_cam.x * px_per_m
    y_log = cy_log + p_cam.y * px_per_m
    z_log = (cam_dist + p_cam.z) * px_per_m
    return (x_log, y_log, z_log)


def get_bone_world_pos(arm: bpy.types.Object, bone_name: str | None, use_tail: bool = False) -> Vector | None:
    if not bone_name or bone_name not in arm.pose.bones:
        return None
    pb = arm.pose.bones[bone_name]
    pt = pb.tail if use_tail else pb.head
    return arm.matrix_world @ pt


def eval_mesh_projected_y_min(
    meshes: list[bpy.types.Object],
    cam_mat_inv: Matrix,
    sheet: dict[str, Any],
    px_per_m: float,
) -> float:
    """Compute exact minimum camera-projected logical Y (y_log, Y up, 0 = floor) across all deformed mesh vertices."""
    deps = bpy.context.evaluated_depsgraph_get()
    h = float(sheet["h"])
    oy, ratio = float(sheet["y"]), float(sheet["ratio"])
    cy_log = oy - (h / ratio) * 0.5
    cam_inv_arr = np.array(cam_mat_inv, dtype=np.float64)
    min_y_cam = 1e9
    for obj in meshes:
        if obj.hide_render:
            continue
        ev = obj.evaluated_get(deps)
        me = ev.to_mesh()
        if len(me.vertices) == 0:
            ev.to_mesh_clear()
            continue
        co = np.empty(len(me.vertices) * 3, dtype=np.float64)
        me.vertices.foreach_get("co", co)
        pts = co.reshape(-1, 3)
        mat = np.array(ev.matrix_world, dtype=np.float64)
        world_pts = pts @ mat[:3, :3].T + mat[:3, 3]
        # Camera Y row = cam_inv_arr[1, :3] @ world + cam_inv_arr[1, 3]
        y_cam = world_pts @ cam_inv_arr[1, :3] + cam_inv_arr[1, 3]
        min_y_cam = min(min_y_cam, float(y_cam.min()))
        ev.to_mesh_clear()
    return cy_log + min_y_cam * px_per_m


def eval_mesh_bounds(meshes: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    """Compute world-space AABB (min_v, max_v) of all deformed mesh vertices."""
    deps = bpy.context.evaluated_depsgraph_get()
    mins = np.array([1e9, 1e9, 1e9], dtype=np.float64)
    maxs = np.array([-1e9, -1e9, -1e9], dtype=np.float64)
    for obj in meshes:
        if obj.hide_render:
            continue
        ev = obj.evaluated_get(deps)
        me = ev.to_mesh()
        if len(me.vertices) == 0:
            ev.to_mesh_clear()
            continue
        co = np.empty(len(me.vertices) * 3, dtype=np.float64)
        me.vertices.foreach_get("co", co)
        pts = co.reshape(-1, 3)
        # Apply object world matrix
        mat = np.array(ev.matrix_world, dtype=np.float64)
        world_pts = pts @ mat[:3, :3].T + mat[:3, 3]
        mins = np.minimum(mins, world_pts.min(axis=0))
        maxs = np.maximum(maxs, world_pts.max(axis=0))
        ev.to_mesh_clear()
    return Vector(mins.tolist()), Vector(maxs.tolist())


def read_exr_rgba(path: Path) -> np.ndarray:
    im = bpy.data.images.load(str(path), check_existing=False)
    w, h = im.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    im.pixels.foreach_get(buf)
    bpy.data.images.remove(im)
    # Blender images are bottom-to-top; flip vertically so row 0 is TOP of image!
    return buf.reshape(h, w, 4)[::-1, :, :].copy()


def load_action_from_fbx(fbx_path: Path, cache: dict[Path, bpy.types.Action | None]) -> bpy.types.Action | None:
    """Import motion FBX temporarily, steal its Action, and clean up imported objects."""
    if fbx_path in cache:
        return cache[fbx_path]
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(
        filepath=str(fbx_path),
        automatic_bone_orientation=False,
        ignore_leaf_bones=False,
        use_anim=True,
    )
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    new_acts = [a for a in bpy.data.actions if a not in before_acts]

    chosen: bpy.types.Action | None = None
    # Prefer action assigned to imported armature with largest frame range
    for o in new_objs:
        if o.type == "ARMATURE" and o.animation_data and o.animation_data.action:
            chosen = o.animation_data.action
            break
    if chosen is None and new_acts:
        chosen = max(new_acts, key=lambda a: (a.frame_range[1] - a.frame_range[0], len(a.fcurves)))
    if chosen is not None:
        chosen.use_fake_user = True

    for o in new_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    cache[fbx_path] = chosen
    return chosen


def auto_detect_yaw_to_face_right(arm: bpy.types.Object, head_bone: str | None, tail_bone: str | None) -> float:
    """Determine Z rotation (degrees) needed so monster faces +X."""
    p_head = get_bone_world_pos(arm, head_bone)
    p_tail = get_bone_world_pos(arm, tail_bone)
    if p_head is None or p_tail is None:
        return -90.0  # Standard RE Engine (+Z forward -> +X right in Blender after FBX import)
    v = p_head - p_tail
    ang = math.degrees(math.atan2(v.y, v.x))
    # Snap to nearest 90° if close, else exact
    snapped = round(-ang / 90.0) * 90.0
    return snapped if abs((-ang) - snapped) < 20.0 else -ang


def reset_pose(arm: bpy.types.Object) -> None:
    for pb in arm.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def apply_sac_inflation(
    arm: bpy.types.Object,
    sac_bones: list[str],
    pressure: float,
    scale_xyz: tuple[float, float, float] = (1.0, 1.38, 1.32),
) -> None:
    """Inflate Wroggi's elastic throat/poison sac cleanly while keeping skull & eyes unscaled."""
    if pressure <= 0.0 or not sac_bones:
        return
    for bname in sac_bones:
        if bname in arm.pose.bones:
            pb = arm.pose.bones[bname]
            sx = 1.0 + (scale_xyz[0] - 1.0) * pressure
            sy = 1.0 + (scale_xyz[1] - 1.0) * pressure
            sz = 1.0 + (scale_xyz[2] - 1.0) * pressure
            pb.scale = (pb.scale.x * sx, pb.scale.y * sy, pb.scale.z * sz)


def eval_retime(u: float, keys: list[list[float]] | None) -> float:
    """Evaluate non-linear 2D animation retiming curve [[u0, t0], [u1, t1], ...]."""
    if not keys or len(keys) < 2:
        return u
    if u <= keys[0][0]:
        return float(keys[0][1])
    if u >= keys[-1][0]:
        return float(keys[-1][1])
    for i in range(1, len(keys)):
        u0, t0 = float(keys[i - 1][0]), float(keys[i - 1][1])
        u1, t1 = float(keys[i][0]), float(keys[i][1])
        if u <= u1:
            span = max(1e-6, u1 - u0)
            frac = (u - u0) / span
            return t0 + (t1 - t0) * frac
    return u


def eval_squash_stretch(u: float, keys: list[list[float]] | None) -> tuple[float, float, float]:
    """Evaluate per-frame (sx, sy, shear_x) 2D exaggeration envelope from [[u, sx, sy, shx], ...]."""
    if not keys:
        return (1.0, 1.0, 0.0)
    if len(keys) == 1:
        k = keys[0]
        return (float(k[1]), float(k[2]), float(k[3]) if len(k) > 3 else 0.0)
    if u <= keys[0][0]:
        k = keys[0]
        return (float(k[1]), float(k[2]), float(k[3]) if len(k) > 3 else 0.0)
    if u >= keys[-1][0]:
        k = keys[-1]
        return (float(k[1]), float(k[2]), float(k[3]) if len(k) > 3 else 0.0)
    for i in range(1, len(keys)):
        k0, k1 = keys[i - 1], keys[i]
        u0, u1 = float(k0[0]), float(k1[0])
        if u <= u1:
            frac = (u - u0) / max(1e-6, u1 - u0)
            s = frac * frac * (3.0 - 2.0 * frac)
            sx = float(k0[1]) + (float(k1[1]) - float(k0[1])) * s
            sy = float(k0[2]) + (float(k1[2]) - float(k0[2])) * s
            sh0 = float(k0[3]) if len(k0) > 3 else 0.0
            sh1 = float(k1[3]) if len(k1) > 3 else 0.0
            return (sx, sy, sh0 + (sh1 - sh0) * s)
    return (1.0, 1.0, 0.0)


def compute_wroggi_pressure(clip: str, u: float) -> float:
    """Exact Wroggi poison sac pressure curve (0..1), hitting 1.0 right before exhaleTick (u=0.25 of spit)."""
    if clip == "inhale":
        # Smooth ramp 0 -> 0.96 across inhale
        if u <= 0.12:
            return 0.0
        t = min(1.0, max(0.0, (u - 0.12) / 0.88))
        return 0.96 * (t * t * (3.0 - 2.0 * t))
    if clip == "spit":
        # Peaks at 1.0 around u=0.08..0.25 (exhale), then deflates smoothly to 0 by u=1.0
        if u <= 0.08:
            return 0.96 + 0.04 * (u / 0.08)
        if u <= 0.25:
            return 1.0
        t = min(1.0, max(0.0, (u - 0.25) / 0.70))
        return max(0.0, (1.0 - t) ** 1.6)
    return 0.0


def normalize_manifest_species(manifest: dict[str, Any], species: str) -> dict[str, Any]:
    """Read species entry from manifest.json regardless of whether keyed by 'wroggi' or 'em059'."""
    em = SPECIES_TO_EM[species]
    container = manifest.get("monsters", manifest)
    if species in container:
        return container[species]
    if em in container:
        return container[em]
    raise KeyError(f"Species {species} ({em}) not found in manifest keys: {list(container.keys())}")


def resolve_path(p: str | None) -> Path | None:
    if not p:
        return None
    path = Path(p)
    return path if path.is_absolute() else (ROOT / path)


def analyze_run_footlock(
    ctrl: bpy.types.Object,
    arm: bpy.types.Object,
    meshes: list[bpy.types.Object],
    action: bpy.types.Action,
    start_f: float,
    end_f: float,
    n_frames: int,
    base_rot_z_deg: float,
    root_bone: str | None,
    foot_bones: list[str],
    px_per_m: float,
) -> dict[str, Any]:
    """Measure exact run root travel, foot stance phases, stride_px, and per-frame root X centering."""
    scene = bpy.context.scene
    arm.animation_data_create()
    arm.animation_data.action = action
    ctrl.location = (0.0, 0.0, 0.0)
    ctrl.rotation_euler = (0.0, 0.0, math.radians(base_rot_z_deg))

    raw_root_x: list[float] = []
    raw_feet: dict[str, list[tuple[float, float]]] = {fb: [] for fb in foot_bones}
    raw_min_z: list[float] = []

    sample_frames = [start_f + (end_f - start_f) * (i / n_frames) for i in range(n_frames)]
    # Also evaluate exact end_f to get full-cycle root delta
    eval_frames = sample_frames + [end_f]

    for idx, f in enumerate(eval_frames):
        scene.frame_set(int(math.floor(f)), subframe=f - math.floor(f))
        bpy.context.view_layer.update()
        rp = get_bone_world_pos(arm, root_bone)
        rx = rp.x if rp is not None else 0.0
        raw_root_x.append(rx)
        if idx < n_frames:
            mn, _ = eval_mesh_bounds(meshes)
            raw_min_z.append(mn.z)
            for fb in foot_bones:
                fp = get_bone_world_pos(arm, fb)
                raw_feet[fb].append((fp.x, fp.z) if fp is not None else (rx, mn.z))

    dx_root_cycle = raw_root_x[-1] - raw_root_x[0]
    has_root_motion = abs(dx_root_cycle) > 0.12

    # Compute centered local foot coordinates per frame
    x_shifts: list[float] = []
    if has_root_motion:
        for i in range(n_frames):
            u = i / n_frames
            # Strip uniform forward velocity so pelvis surge/bob remains natural
            x_shifts.append(-(raw_root_x[0] + u * dx_root_cycle))
    else:
        mean_rx = float(np.mean(raw_root_x[:n_frames]))
        x_shifts = [-mean_rx] * n_frames

    # Determine stance frames per foot (foot Z near its minimum height)
    stance_vels: list[float] = []
    plant_frames: dict[str, list[int]] = {}
    foot_local: dict[str, list[dict[str, Any]]] = {fb: [] for fb in foot_bones}

    for fb in foot_bones:
        zs = [p[1] for p in raw_feet[fb]]
        if not zs:
            continue
        z_min = min(zs)
        z_span = max(zs) - z_min
        stance_tol = max(0.06, z_span * 0.22)
        planted_flags = [(z - z_min) <= stance_tol for z in zs]

        # Record frame indices where foot first plants
        plants = []
        for i in range(n_frames):
            prev_p = planted_flags[(i - 1) % n_frames]
            if planted_flags[i] and not prev_p:
                plants.append(i)
        plant_frames[fb] = plants

        # Measure backward velocity during consecutive planted frames
        for i in range(n_frames):
            j = (i + 1) % n_frames
            if planted_flags[i] and planted_flags[j]:
                x_i = raw_feet[fb][i][0] + x_shifts[i]
                x_j = raw_feet[fb][j][0] + x_shifts[j]
                dx = x_i - x_j  # positive when foot moves backward (-X) in sprite space
                if dx > 0.005:
                    stance_vels.append(dx * n_frames)  # meters per full cycle

        for i in range(n_frames):
            foot_local[fb].append({
                "x_m": raw_feet[fb][i][0] + x_shifts[i],
                "z_m": raw_feet[fb][i][1] - raw_min_z[i],
                "planted": planted_flags[i],
            })

    if has_root_motion:
        stride_m = abs(dx_root_cycle)
    elif stance_vels:
        stride_m = float(np.median(stance_vels))
    else:
        stride_m = 1.5

    stride_px = stride_m * px_per_m

    # Measure mathematical foot slip across stance phases
    slips_px: list[float] = []
    for fb, entries in foot_local.items():
        # Group contiguous planted runs
        n = len(entries)
        for i in range(n):
            j = (i + 1) % n
            if entries[i]["planted"] and entries[j]["planted"]:
                # World foot X change over 1/n cycle: stride_px/n + (local_j - local_i)*px_per_m
                step_slip = (stride_m / n) + (entries[j]["x_m"] - entries[i]["x_m"])
                slips_px.append(abs(step_slip * px_per_m))

    # Determine stance floor Z (lowest mesh Z during planted frames)
    any_planted = [
        any(foot_local[fb][i]["planted"] for fb in foot_bones if foot_local[fb])
        for i in range(n_frames)
    ]
    stance_zs = [raw_min_z[i] for i in range(n_frames) if any_planted[i]]
    stance_floor_z = float(np.median(stance_zs)) if stance_zs else float(min(raw_min_z))

    return {
        "has_root_motion": has_root_motion,
        "dx_root_cycle_m": round(dx_root_cycle, 4),
        "stride_m": round(stride_m, 4),
        "stride_px": round(stride_px, 2),
        "max_step_slip_px": round(max(slips_px, default=0.0), 2),
        "mean_step_slip_px": round(float(np.mean(slips_px)) if slips_px else 0.0, 2),
        "plant_frames": plant_frames,
        "stance_floor_z": stance_floor_z,
        "x_shifts": x_shifts,
        "any_planted": any_planted,
        "foot_local": foot_local,
    }


def run_species(
    species: str,
    manifest: dict[str, Any],
    cfg: dict[str, Any],
    only_clips: list[str] | None,
    inspect_only: bool,
) -> dict[str, Any]:
    clear_scene()
    sp_manifest = normalize_manifest_species(manifest, species)
    sp_cfg = cfg.get(species, {})

    sheet = json.loads(json.dumps(DEFAULT_SHEETS[species]))
    if "sheet" in sp_cfg:
        sheet.update(sp_cfg["sheet"])

    mesh_fbx = resolve_path(sp_manifest.get("mesh_fbx") or sp_manifest.get("bind_fbx"))
    if not mesh_fbx or not mesh_fbx.exists():
        raise FileNotFoundError(f"[{species}] Missing mesh FBX: {mesh_fbx}")

    tex_dir = resolve_path(sp_manifest.get("textures_dir") or sp_manifest.get("texture_dir"))
    arm, meshes = import_fbx(mesh_fbx)
    if not arm or not meshes:
        raise RuntimeError(f"[{species}] Failed to load armature/meshes from {mesh_fbx}")

    # Wrap armature in a clean Z-up world controller so FBX's 90° X-rot & 0.01 scale stay intact!
    ctrl = bpy.data.objects.new("RootCtrl", None)
    bpy.context.scene.collection.objects.link(ctrl)
    arm.parent = ctrl

    # Hide eyelid / damage submeshes from manifest + config
    hide_patterns = list(sp_manifest.get("hide_meshes", [])) + list(sp_cfg.get("hide_meshes", []))
    for m in meshes:
        if any(pat.lower() in m.name.lower() for pat in hide_patterns):
            m.hide_render = True
            m.hide_viewport = True

    merged_mats: dict[str, Any] = {}
    for k, v in sp_manifest.get("materials", {}).items():
        merged_mats[k] = dict(v)
    for k, v in sp_cfg.get("materials", {}).items():
        merged_mats.setdefault(k, {}).update(v)
    mat_report = setup_materials(meshes, tex_dir, merged_mats)

    bones_map: dict[str, Any] = dict(sp_manifest.get("bones", {}))
    bones_map.update(sp_cfg.get("bones", {}))

    head_bone = bones_map.get("head")
    mouth_bone = bones_map.get("mouth") or bones_map.get("jaw") or head_bone
    tail_bone = bones_map.get("tail") or bones_map.get("tail_tip")
    shoulder_bone = bones_map.get("shoulder") or bones_map.get("chest")
    tail_mid_bone = bones_map.get("tail_mid") or tail_bone
    pelvis_bone = bones_map.get("pelvis") or bones_map.get("root") or bones_map.get("hip")
    root_bone = bones_map.get("root") or pelvis_bone
    sac_bones = bones_map.get("sac_bones") or ([bones_map["sac"]] if bones_map.get("sac") else [])
    foot_bones = bones_map.get("feet") or []
    if isinstance(foot_bones, dict):
        foot_bones = list(foot_bones.values())

    # Load idle clip first to calibrate orientation and scale
    clips_manifest: dict[str, Any] = sp_manifest.get("clips", {})
    action_cache: dict[Path, bpy.types.Action | None] = {}

    def get_clip_spec(clip_name: str) -> tuple[bpy.types.Action | None, float, float, dict[str, Any]]:
        c_ov = sp_cfg.get("clips", {}).get(clip_name, {})
        c_man = clips_manifest.get(clip_name, {})
        merged = {**c_man, **c_ov}
        fbx_p = resolve_path(merged.get("fbx") or merged.get("motion_fbx"))
        act = load_action_from_fbx(fbx_p, action_cache) if (fbx_p and fbx_p.exists()) else None
        if act is not None:
            r0, r1 = float(act.frame_range[0]), float(act.frame_range[1])
        else:
            r0, r1 = 0.0, 1.0
        sf = float(merged.get("start_frame", merged.get("start", r0)))
        ef = float(merged.get("end_frame", merged.get("end", r1)))
        if ef <= sf:
            ef = max(sf + 1.0, r1)
        return act, sf, ef, merged

    idle_act, idle_s, idle_e, _ = get_clip_spec("idle")
    arm.animation_data_create()
    if idle_act:
        arm.animation_data.action = idle_act
        bpy.context.scene.frame_set(int(math.floor(idle_s)))
    bpy.context.view_layer.update()

    # Orientation: face +X (via ctrl so arm keeps FBX X=90° & scale=0.01)
    if "rot_z_deg" in sp_cfg:
        base_rot_z_deg = float(sp_cfg["rot_z_deg"])
    else:
        base_rot_z_deg = auto_detect_yaw_to_face_right(arm, head_bone, tail_bone)
    ctrl.rotation_euler = (0.0, 0.0, math.radians(base_rot_z_deg))
    bpy.context.view_layer.update()

    # Measure idle bounds for automatic scale calibration
    idle_min, idle_max = eval_mesh_bounds(meshes)
    idle_height_m = max(0.1, idle_max.z - idle_min.z)
    idle_width_m = max(0.1, idle_max.x - idle_min.x)

    # Target logical idle heights matching MHM's existing combat proportions (next to 06A hunter)
    target_heights = {"jagras": 88.0, "remobra": 228.0, "wroggi": 176.0}
    if "px_per_m" in sp_cfg:
        px_per_m = float(sp_cfg["px_per_m"])
    else:
        px_per_m = target_heights[species] / idle_height_m

    # Anchor X offset in idle so pelvis/root sits near x_log = 0
    pelvis_idle = get_bone_world_pos(arm, pelvis_bone)
    idle_center_x = pelvis_idle.x if pelvis_idle is not None else 0.5 * (idle_min.x + idle_max.x)
    idle_center_z = pelvis_idle.z if pelvis_idle is not None else 0.5 * (idle_min.z + idle_max.z)
    extra_x_log = float(sp_cfg.get("offset_x_log", 0.0))
    extra_y_log = float(sp_cfg.get("offset_y_log", 0.0))

    pitch_deg = float(sp_cfg.get("pitch_deg", 3.0))
    yaw_deg = float(sp_cfg.get("yaw_deg", 0.0))
    cam_dist = float(sp_cfg.get("cam_dist", 30.0))

    cam_obj, cam_mat = setup_camera(sheet, px_per_m, pitch_deg=pitch_deg, yaw_deg=yaw_deg, cam_dist=cam_dist)
    cam_mat_inv = cam_mat.inverted()
    cam_rot_inv = cam_mat.to_3x3().transposed()  # World -> Camera space for normals

    # Run foot-lock analysis (for grounded monsters)
    run_analysis: dict[str, Any] = {}
    if species in ("jagras", "wroggi") and "run" in sheet["clips"]:
        run_act, run_s, run_e, _ = get_clip_spec("run")
        if run_act is not None:
            run_analysis = analyze_run_footlock(
                ctrl,
                arm,
                meshes,
                run_act,
                run_s,
                run_e,
                int(sheet["clips"]["run"]),
                base_rot_z_deg,
                root_bone,
                foot_bones,
                px_per_m,
            )

    inspect_summary = {
        "species": species,
        "mesh_fbx": str(mesh_fbx),
        "bone_count": len(arm.pose.bones),
        "bones_used": {
            "head": head_bone,
            "mouth": mouth_bone,
            "tail": tail_bone,
            "shoulder": shoulder_bone,
            "tail_mid": tail_mid_bone,
            "pelvis": pelvis_bone,
            "root": root_bone,
            "sac_bones": sac_bones,
            "feet": foot_bones,
        },
        "base_rot_z_deg": round(base_rot_z_deg, 2),
        "idle_bounds_m": {
            "w": round(idle_width_m, 3),
            "h": round(idle_height_m, 3),
            "min": [round(v, 3) for v in idle_min],
            "max": [round(v, 3) for v in idle_max],
        },
        "px_per_m": round(px_per_m, 3),
        "materials": mat_report,
        "run_analysis": {k: v for k, v in run_analysis.items() if k not in ("x_shifts", "foot_local", "any_planted")},
    }
    print(f"=== INSPECT [{species}] ===")
    print(json.dumps(inspect_summary, indent=2, ensure_ascii=False))

    if inspect_only:
        return inspect_summary

    # Prepare render output
    w2, h2 = int(sheet["w"]) * 2, int(sheet["h"]) * 2
    sp_out_dir = PASSES_DIR / species
    sp_out_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix=f"mhm_{species}_"))

    try:
        setup_cycles_and_compositor(w2, h2, tmp_dir)
        scene = bpy.context.scene

        frames_meta: list[dict[str, Any]] = []
        frame_global_idx = 0
        t_start = time.time()

        # Reference root Y for centering depth cleanly around Z=0
        ctrl.location = (0.0, 0.0, 0.0)
        ctrl.rotation_euler = (0.0, 0.0, math.radians(base_rot_z_deg))
        if idle_act:
            arm.animation_data.action = idle_act
            scene.frame_set(int(math.floor(idle_s)))
            bpy.context.view_layer.update()
        p_idle_ref = get_bone_world_pos(arm, pelvis_bone)
        ref_y_m = p_idle_ref.y if p_idle_ref is not None else 0.0

        for clip_name, n_frames in sheet["clips"].items():
            act, sf, ef, clip_cfg = get_clip_spec(clip_name)
            is_loop = clip_name in LOOP_CLIPS
            is_grounded_clip = (species != "remobra") and (clip_name in GROUNDED_CLIPS)
            is_air_arc = (species != "remobra") and (clip_name in AIR_ARC_CLIPS)
            extra_clip_yaw = float(clip_cfg.get("extra_yaw_deg", 0.0))
            yaw_ramp = clip_cfg.get("yaw_ramp_deg")  # optional [u0, u1, delta_deg]
            retime_keys = clip_cfg.get("retime_keys")  # optional [[u, t], ...]
            squash_keys = clip_cfg.get("squash_keys")  # optional [[u, sx, sy, shx], ...]
            smear_cfg = clip_cfg.get("smear")  # optional {frames: [...], dx_px: ..., tint: [...]}
            extra_clip_x = float(clip_cfg.get("offset_x_log", 0.0))
            extra_clip_y = float(clip_cfg.get("offset_y_log", 0.0))
            mirror_motion_yaw = bool(clip_cfg.get("reverse_frames", False))

            def clip_yaw_deg(u_val: float) -> float:
                y = base_rot_z_deg + extra_clip_yaw
                if yaw_ramp:
                    u0, u1, ddeg = float(yaw_ramp[0]), float(yaw_ramp[1]), float(yaw_ramp[2])
                    t = min(1.0, max(0.0, (u_val - u0) / max(1e-5, u1 - u0)))
                    t = t * t * (3.0 - 2.0 * t)
                    y += ddeg * t
                return y

            # Pre-sample clip root X/Z for smooth root stripping
            if act is not None:
                arm.animation_data.action = act
                # Mute scale FCurves on sac_bones so procedural poison sac inflation persists through render()!
                if species == "wroggi" and sac_bones and sp_cfg.get("inflate_sac", True):
                    for fc in act.fcurves:
                        if fc.data_path.endswith(".scale") and any(f'"{b}"' in fc.data_path for b in sac_bones):
                            fc.mute = True
            else:
                arm.animation_data.action = idle_act
                reset_pose(arm)

            ctrl.location = (0.0, 0.0, 0.0)
            ctrl.rotation_euler = (0.0, 0.0, math.radians(clip_yaw_deg(0.0)))

            sample_fs = []
            sample_ts = []
            for f_i in range(n_frames):
                u_raw = (f_i / n_frames) if is_loop else (f_i / max(1, n_frames - 1))
                t_warped = eval_retime(u_raw, retime_keys)
                if mirror_motion_yaw:
                    t_warped = 1.0 - t_warped
                sample_ts.append(t_warped)
                sample_fs.append(sf + (ef - sf) * t_warped)

            # Pre-pass: measure raw pelvis X/Y/Z and mesh min_z across the clip
            clip_pelvis: list[Vector] = []
            clip_min_z: list[float] = []
            for f_i, f_val in enumerate(sample_fs):
                t_w = sample_ts[f_i]
                ctrl.rotation_euler = (0.0, 0.0, math.radians(clip_yaw_deg(t_w)))
                scene.frame_set(int(math.floor(f_val)), subframe=f_val - math.floor(f_val))
                bpy.context.view_layer.update()
                pv = get_bone_world_pos(arm, pelvis_bone)
                mn, mx = eval_mesh_bounds(meshes)
                clip_pelvis.append(pv if pv is not None else Vector((0.5 * (mn.x + mx.x), 0.5 * (mn.y + mx.y), mn.z)))
                clip_min_z.append(mn.z)

            pelvis_x0 = clip_pelvis[0].x
            pelvis_x1 = clip_pelvis[-1].x
            pelvis_y0 = clip_pelvis[0].y
            pelvis_z_mean = float(np.mean([v.z for v in clip_pelvis]))
            air_base_z = min(clip_min_z[0], clip_min_z[-1])

            for f_i, f_val in enumerate(sample_fs):
                u = (f_i / n_frames) if is_loop else (f_i / max(1, n_frames - 1))
                t_w = sample_ts[f_i]
                label = f"{clip_name} {f_i}"
                pass_filename = f"frame_{frame_global_idx:04d}.npz"

                if only_clips and clip_name not in only_clips:
                    frame_global_idx += 1
                    continue

                # Reset any non-keyed procedural sac scale before evaluating next frame
                for bname in sac_bones:
                    if bname in arm.pose.bones:
                        arm.pose.bones[bname].scale = (1.0, 1.0, 1.0)

                ctrl.rotation_euler = (0.0, 0.0, math.radians(clip_yaw_deg(t_w)))
                scene.frame_set(int(math.floor(f_val)), subframe=f_val - math.floor(f_val))
                bpy.context.view_layer.update()

                # Apply procedural Wroggi poison sac inflation on inhale/spit if configured
                pressure = compute_wroggi_pressure(clip_name, u) if species == "wroggi" else 0.0
                if species == "wroggi" and pressure > 0.0 and sp_cfg.get("inflate_sac", True):
                    sac_scale = tuple(sp_cfg.get("sac_scale", [1.0, 1.38, 1.32]))
                    apply_sac_inflation(arm, sac_bones, pressure, sac_scale)
                    bpy.context.view_layer.update()

                # Compute world translation for rock-solid centering & grounding
                # 1) Horizontal X centering
                strip_mode = clip_cfg.get("root_x_mode", "auto")
                if clip_name == "run" and run_analysis and "x_shifts" in run_analysis:
                    tx = run_analysis["x_shifts"][f_i]
                elif strip_mode == "lock_pelvis" or is_air_arc:
                    # Strip forward translation completely during pounce/tackle (enemies.ts drives X!)
                    tx = -clip_pelvis[f_i].x
                elif strip_mode == "strip_linear":
                    tx = -(pelvis_x0 + u * (pelvis_x1 - pelvis_x0))
                else:
                    # Anchor clip around start pelvis X (keeps organic lean/recoil!)
                    # If root drifted > 0.4m across clip, strip linear drift to keep inside cell
                    if abs(pelvis_x1 - pelvis_x0) > 0.45 and clip_name not in ("pivot",):
                        tx = -(pelvis_x0 + u * (pelvis_x1 - pelvis_x0))
                    else:
                        tx = -pelvis_x0

                tx += (extra_x_log + extra_clip_x) / px_per_m

                # 2) Depth Y centering (keeps monster centerline at z_log ≈ 0)
                ty = -clip_pelvis[f_i].y if is_air_arc else -pelvis_y0

                # 3) Vertical Z grounding
                grounded_frame = False
                if species == "remobra":
                    # Flying monster: center thorax around Z = 0 (= sheet.y)
                    tz = -pelvis_z_mean + (extra_y_log + extra_clip_y) / px_per_m
                elif clip_name == "run" and run_analysis:
                    is_planted = run_analysis["any_planted"][f_i]
                    stance_z = run_analysis["stance_floor_z"]
                    if is_planted or clip_min_z[f_i] <= stance_z + 0.04:
                        tz = -clip_min_z[f_i]
                        grounded_frame = True
                    else:
                        # Authentic brief flight frame in gallop: keep small hop above floor
                        tz = -stance_z
                        if clip_min_z[f_i] + tz < 0.0:
                            tz = -clip_min_z[f_i]
                            grounded_frame = True
                elif is_air_arc:
                    # Takeoff/landing grounded, avoid double-lifting on top of enemies.ts vertical arc
                    raw_lift = max(0.0, clip_min_z[f_i] - air_base_z)
                    max_extra_lift_m = float(clip_cfg.get("max_lift_px", 10.0)) / px_per_m
                    kept_lift = min(raw_lift * 0.35, max_extra_lift_m)
                    tz = -clip_min_z[f_i] + kept_lift
                    grounded_frame = kept_lift < (1.5 / px_per_m)
                else:
                    # Grounded clip: pin lowest vertex EXACTLY to Z = 0.000!
                    tz = -clip_min_z[f_i]
                    grounded_frame = True

                ctrl.location = (tx, ty, tz)
                bpy.context.view_layer.update()

                # Exact camera-projected grounding on grounded frames (handles pitch_deg & sideways down poses!)
                if grounded_frame:
                    min_y_log = eval_mesh_projected_y_min(meshes, cam_mat_inv, sheet, px_per_m)
                    cos_pitch = max(0.5, math.cos(math.radians(pitch_deg)))
                    dz_corr = -(min_y_log / px_per_m) / cos_pitch
                    if abs(dz_corr) > 1e-4:
                        ctrl.location = (tx, ty, tz + dz_corr)
                        bpy.context.view_layer.update()

                # Project joint markers into exact MHM logical coords
                def proj_bone(bname: str | None, fallback: Vector | None = None, offset_log: tuple[float, float] = (0.0, 0.0)) -> list[int]:
                    pos = get_bone_world_pos(arm, bname)
                    if pos is None:
                        pos = fallback if fallback is not None else Vector((0.0, 0.0, 0.0))
                    lx, ly, _ = project_world_to_logical(pos, cam_mat_inv, sheet, px_per_m, cam_dist)
                    return [int(round(lx + offset_log[0])), int(round(ly + offset_log[1]))]

                head_off = tuple(sp_cfg.get("head_offset_log", [0.0, 0.0]))
                mouth_off = tuple(sp_cfg.get("mouth_offset_log", [0.0, 0.0]))
                tail_off = tuple(sp_cfg.get("tail_offset_log", [0.0, 0.0]))
                mouth_fwd_m = float(sp_cfg.get("mouth_forward_m", 0.0))

                p_head = proj_bone(head_bone, offset_log=head_off)
                # Compute 3D snout tip along head/neck forward axis if mouth_forward_m is set
                if mouth_fwd_m != 0.0:
                    pos_m = get_bone_world_pos(arm, mouth_bone) or get_bone_world_pos(arm, head_bone) or Vector((0, 0, 0))
                    pos_h = get_bone_world_pos(arm, head_bone) or pos_m
                    pos_n = get_bone_world_pos(arm, bones_map.get("neck")) or get_bone_world_pos(arm, shoulder_bone)
                    fwd = (pos_m - pos_h) if (pos_m - pos_h).length > 0.08 else ((pos_h - pos_n) if pos_n is not None else Vector((1, 0, 0)))
                    if fwd.length > 1e-4:
                        pos_m = pos_m + fwd.normalized() * mouth_fwd_m
                    mx_l, my_l, _ = project_world_to_logical(pos_m, cam_mat_inv, sheet, px_per_m, cam_dist)
                    p_mouth = [int(round(mx_l + mouth_off[0])), int(round(my_l + mouth_off[1]))]
                else:
                    p_mouth = proj_bone(mouth_bone, offset_log=mouth_off)
                p_tail = proj_bone(tail_bone, offset_log=tail_off)

                if species == "wroggi":
                    p_sh = proj_bone(shoulder_bone)
                    p_mid = proj_bone(tail_mid_bone)
                    p_pel = proj_bone(pelvis_bone)
                    frame_markers = p_head + p_mouth + p_tail + p_sh + p_mid + p_pel + [int(round(pressure * 100))]
                elif species == "remobra":
                    frame_markers = p_head + p_mouth + p_tail  # bottomClearance computed in stylize_sheet.py
                else:
                    frame_markers = p_head + p_mouth + p_tail

                # Record projected foot positions for foot-lock QA
                feet_proj: dict[str, Any] = {}
                for fb in foot_bones:
                    fp = get_bone_world_pos(arm, fb)
                    if fp is not None:
                        fx, fy, _ = project_world_to_logical(fp, cam_mat_inv, sheet, px_per_m, cam_dist)
                        planted_flag = False
                        if clip_name == "run" and run_analysis and fb in run_analysis["foot_local"]:
                            planted_flag = bool(run_analysis["foot_local"][fb][f_i]["planted"])
                        elif grounded_frame and fy <= 8.0:
                            planted_flag = True
                        feet_proj[fb] = {"x": round(fx, 1), "y": round(fy, 1), "planted": planted_flag}

                # Render passes via Cycles (always use frame 1 suffix by setting scene.frame_current? No, use current frame!)
                # Clean tmp_dir before render so filename matching is deterministic
                for old_f in tmp_dir.iterdir():
                    old_f.unlink()

                bpy.ops.render.render(write_still=False)

                def load_pass(prefix: str) -> np.ndarray:
                    matches = sorted(tmp_dir.glob(f"{prefix}*.exr"))
                    if not matches:
                        raise FileNotFoundError(f"Missing pass {prefix} in {tmp_dir}")
                    return read_exr_rgba(matches[0])

                diff_raw = load_pass("diff")
                norm_raw = load_pass("norm")
                depth_raw = load_pass("depth")
                alpha_raw = load_pass("alpha")
                emit_raw = load_pass("emit")

                alpha_mask = alpha_raw[..., 0] > 0.5
                diff_srgb = linear_to_srgb_u8(diff_raw[..., :3])
                emit_srgb = linear_to_srgb_u8(emit_raw[..., :3])

                # Transform world normals -> camera-space normals (+X right, +Y up, +Z toward camera)
                n_world = norm_raw[..., :3]
                rot_arr = np.array(cam_rot_inv, dtype=np.float32)
                n_cam = np.einsum("ij,hwj->hwi", rot_arr, n_world).astype(np.float16)

                # Depth -> MHM logical Z (+ toward camera, - away from camera)
                depth_m = depth_raw[..., 0]
                z_log = np.where(alpha_mask & (depth_m < 1e6), (cam_dist - depth_m) * px_per_m, -1e4).astype(np.float32)

                np.savez_compressed(
                    sp_out_dir / pass_filename,
                    diff=diff_srgb,
                    norm=n_cam,
                    z_log=z_log,
                    alpha=alpha_mask.astype(np.uint8),
                    emit=emit_srgb,
                )

                sx, sy, shx = eval_squash_stretch(u, squash_keys)
                frame_smear = None
                if smear_cfg and f_i in smear_cfg.get("frames", []):
                    frame_smear = {
                        "dx_px": float(smear_cfg.get("dx_px", -10.0)),
                        "band_y_log": smear_cfg.get("band_y_log", [15.0, 115.0]),
                        "tint": smear_cfg.get("tint", [255, 190, 96]),
                    }

                frames_meta.append({
                    "index": frame_global_idx,
                    "clip": clip_name,
                    "clip_frame": f_i,
                    "label": label,
                    "pass_file": pass_filename,
                    "grounded": grounded_frame,
                    "markers": frame_markers,
                    "feet": feet_proj,
                    "squash": [round(sx, 4), round(sy, 4), round(shx, 4)],
                    "smear": frame_smear,
                })
                frame_global_idx += 1

        elapsed = time.time() - t_start
        meta_out = {
            "species": species,
            "sheet": sheet,
            "px_per_m": px_per_m,
            "base_rot_z_deg": base_rot_z_deg,
            "pitch_deg": pitch_deg,
            "yaw_deg": yaw_deg,
            "style": sp_cfg.get("style", {}),
            "run_analysis": {k: v for k, v in run_analysis.items() if k not in ("x_shifts", "foot_local", "any_planted")},
            "frames": frames_meta,
        }
        (sp_out_dir / "meta.json").write_text(json.dumps(meta_out, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"[{species}] Rendered {len(frames_meta)} frames in {elapsed:.1f}s -> {sp_out_dir}")
        return inspect_summary
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def main() -> None:
    args = parse_args()
    if not args.manifest.exists():
        raise FileNotFoundError(f"Manifest not found: {args.manifest}")
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    cfg = json.loads(args.config.read_text(encoding="utf-8")) if args.config.exists() else {}
    for sp in args.species:
        run_species(sp, manifest, cfg, args.clips, args.inspect)


if __name__ == "__main__":
    main()
