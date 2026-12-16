"""Blender 4.0 + MHM B 冷光像素 sprite & joint-point pipeline for MHR Toadversary (EM131 / NPC311).

Two-phase self-contained script (matching scripts/mhr/render_beasts.py + scripts/mhr/stylize_sheet.py):
  1. Render phase (run inside Blender 4.0):
       blender --background --python scripts/mhr/render_toadversary.py -- [--source-dir PATH] [--passes-dir PATH]
     Imports SK_Toadversary.fbx, binds MHR albedo/alpha TGA textures with alpha_mode='NONE',
     clips subterranean piston geometry cleanly at the turntable floor plane, renders 2x-supersampled
     Cycles 1-sample point-filtered passes (DiffCol, Normal, Depth, Alpha, Emit) for all 70 frames
     across 8 clips, and records exact 3D->2D projected head/mouth/torso points.

  2. Stylize phase (run with Python + Pillow + NumPy):
       python scripts/mhr/render_toadversary.py [--passes-dir PATH] [--contact-sheet PATH]
     Reuses scripts/mhr/stylize_sheet.py helpers to apply B 冷光像素 stepped cel lighting,
     cool-cyan top rim light, dark navy outline, 2x2 hard-alpha downsample, and 220-color
     FASTOCTREE quantization, then writes:
       - public/assets/beasts/toadversary.webp
       - src/combat/toadversary-points.ts
       - Optional contact sheet PNG when --contact-sheet PATH is specified.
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

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SOURCE_DIR = Path(
    os.environ.get("MHR_TOADVERSARY_FBX_DIR", str(ROOT / "artifacts" / "mhr_extract" / "fbx" / "toadversary"))
)
DEFAULT_PASSES_DIR = ROOT / "artifacts" / "mhr_extract" / "passes" / "toadversary"
ASSETS_OUT = ROOT / "public" / "assets" / "beasts" / "toadversary.webp"
POINTS_OUT = ROOT / "src" / "combat" / "toadversary-points.ts"

# Exact MHM sheet contract (70 frames across 8 clips, facing RIGHT in source sheet)
TOADVERSARY_SHEET: dict[str, Any] = {
    "w": 320,
    "h": 224,
    "x": 152,
    "y": 250,
    "ratio": 0.8,
    "columns": 8,
    "clips": {
        "idle": 10,
        "bowIdle": 8,
        "stompWind": 8,
        "stompStrike": 10,
        "spoutWind": 8,
        "spoutShot": 10,
        "stagger": 8,
        "refresh": 8,
    },
}

# World framing & camera tuning
PX_PER_M = 28.0
ROT_Z_DEG = 90.0  # Raw SK_Toadversary faces -Y; +90° Z makes it face +X (right)
PITCH_DEG = 3.0
YAW_DEG = 5.0
CAM_DIST = 30.0
TURNTABLE_FLOOR_Z = -0.558  # Exact bottom rim of Table turntable; subterranean shaft lies below

# B 冷光像素 shading tuning (consistent with wroggi / jagras in pipeline_config.json)
TOADVERSARY_STYLE: dict[str, Any] = {
    "albedo_gain": 1.24,
    "albedo_gamma": 0.90,
    "saturation": 1.20,
    "albedo_lift": 7.0,
    "far_darken": 0.34,
    "depth_fade_range": 34.0,
    "depth_edge_thresh": 9.0,
    "rim_strength": 1.0,
    "spec_strength": 1.0,
    "top_rim_strength": 1.0,
    "outline_rgb": [10, 14, 37],
    "palette_colors": 220,
    "normal_crease_thresh": 0.0,
    "auto_snap_ground": True,
}

# Authentic MHR Toadversary animation selection & 2D exaggeration curves
CLIP_SPECS: dict[str, dict[str, Any]] = {
    "idle": {
        "fbx": "AS_Toadversary_Idle.fbx",
        "start_frame": 1.0,
        "end_frame": 126.0,
        "loop": True,
        "grounded": True,
    },
    "bowIdle": {
        "fbx": "AS_Toadversary_IdleBowHead.fbx",
        "start_frame": 1.0,
        "end_frame": 126.0,
        "loop": True,
        "grounded": True,
    },
    "stompWind": {
        "fbx": "AS_Toadversary_Bank00_ID004.fbx",
        "start_frame": 1.0,
        "end_frame": 61.0,
        "loop": False,
        "grounded": True,
        "retime_keys": [[0.0, 0.0], [0.30, 0.35], [0.72, 0.86], [1.0, 1.0]],
        "squash_keys": [
            [0.0, 1.00, 1.00, 0.00],
            [0.25, 1.04, 0.96, -0.01],
            [0.68, 0.96, 1.05, -0.02],
            [1.0, 0.94, 1.07, -0.02],
        ],
    },
    "stompStrike": {
        "fbx": "AS_Toadversary_Bank00_ID004.fbx",
        "start_frame": 61.0,
        "end_frame": 135.0,
        "loop": False,
        "grounded": True,
        "retime_keys": [[0.0, 0.0], [0.16, 0.08], [0.30, 0.24], [0.58, 0.50], [1.0, 1.0]],
        "squash_keys": [
            [0.0, 0.95, 1.06, 0.01],
            [0.22, 1.09, 0.90, 0.03],
            [0.45, 1.06, 0.93, 0.01],
            [0.78, 0.99, 1.01, 0.00],
            [1.0, 1.00, 1.00, 0.00],
        ],
    },
    "spoutWind": {
        "fbx": "AS_Toadversary_BeforeSpout_Phase01.fbx",
        "start_frame": 1.0,
        "end_frame": 15.0,
        "loop": False,
        "grounded": True,
        "retime_keys": [[0.0, 0.0], [0.45, 0.52], [0.82, 0.92], [1.0, 1.0]],
        "squash_keys": [
            [0.0, 1.00, 1.00, 0.00],
            [0.65, 1.03, 0.97, 0.02],
            [1.0, 1.05, 0.95, 0.03],
        ],
    },
    "spoutShot": {
        "fbx": "AS_Toadversary_SpoutShot.fbx",
        "start_frame": 1.0,
        "end_frame": 25.5,
        "loop": False,
        "grounded": True,
        "retime_keys": [[0.0, 0.0], [0.20, 0.03], [0.33, 0.13], [0.55, 0.36], [1.0, 1.0]],
        "squash_keys": [
            [0.0, 1.05, 0.95, 0.03],
            [0.22, 1.07, 0.93, 0.04],
            [0.35, 0.93, 1.06, -0.04],
            [0.60, 1.04, 0.96, 0.01],
            [1.0, 1.00, 1.00, 0.00],
        ],
    },
    "stagger": {
        "fbx": "AS_Toadversary_Faint.fbx",
        "start_frame": 1.0,
        "end_frame": 45.0,
        "loop": False,
        "grounded": True,
        "retime_keys": [[0.0, 0.0], [0.28, 0.25], [0.68, 0.78], [1.0, 1.0]],
        "squash_keys": [
            [0.0, 0.93, 1.07, -0.04],
            [0.35, 1.04, 0.96, 0.02],
            [1.0, 1.00, 1.00, 0.00],
        ],
    },
    "refresh": {
        "fbx": "AS_Toadversary_Refresh.fbx",
        "start_frame": 55.0,
        "end_frame": 130.0,
        "loop": False,
        "grounded": True,
        "retime_keys": [[0.0, 0.0], [0.40, 0.46], [0.78, 0.86], [1.0, 1.0]],
        "squash_keys": [
            [0.0, 1.00, 1.00, 0.00],
            [0.45, 0.96, 1.04, -0.02],
            [0.80, 1.02, 0.98, 0.00],
            [1.0, 1.00, 1.00, 0.00],
        ],
    },
}


def eval_retime(u: float, keys: list[list[float]] | None) -> float:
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
            frac = (u - u0) / max(1e-6, u1 - u0)
            return t0 + (t1 - t0) * frac
    return u


def eval_squash_stretch(u: float, keys: list[list[float]] | None) -> tuple[float, float, float]:
    if not keys:
        return (1.0, 1.0, 0.0)
    if len(keys) == 1 or u <= keys[0][0]:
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


def linear_to_srgb_u8(lin: np.ndarray) -> np.ndarray:
    x = np.clip(lin, 0.0, 1.0)
    srgb = np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-7), 1.0 / 2.4) - 0.055)
    return np.clip(np.rint(srgb * 255.0), 0, 255).astype(np.uint8)


# =============================================================================
# Phase 1: Blender 4.0 Multi-Pass Renderer
# =============================================================================
def run_blender_render(source_dir: Path, passes_dir: Path) -> None:
    import bpy
    from mathutils import Euler, Matrix, Vector

    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)

    sk_path = source_dir / "SK_Toadversary.fbx"
    if not sk_path.exists():
        raise FileNotFoundError(f"Missing {sk_path}")

    def import_fbx(path: Path) -> tuple[bpy.types.Object | None, list[bpy.types.Object]]:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.fbx(
            filepath=str(path),
            automatic_bone_orientation=False,
            ignore_leaf_bones=False,
            use_anim=True,
        )
        added = [o for o in bpy.data.objects if o not in before]
        arm_o = next((o for o in added if o.type == "ARMATURE"), None)
        mesh_os = [o for o in added if o.type == "MESH"]
        return arm_o, mesh_os

    arm, meshes = import_fbx(sk_path)
    if arm is None:
        raise RuntimeError(f"No armature found in {sk_path}")

    # Bind authentic MHR TGA textures with alpha_mode='NONE' (RE Engine packs metalness into ALBD alpha!)
    # and clip any subterranean drive-piston geometry cleanly at world Z < -0.005.
    loaded_images: dict[tuple[str, str], bpy.types.Image] = {}

    def load_img(path: Path, colorspace: str = "sRGB") -> bpy.types.Image:
        key = (str(path), colorspace)
        if key not in loaded_images:
            im = bpy.data.images.load(str(path), check_existing=True)
            im.colorspace_settings.name = colorspace
            im.alpha_mode = "NONE"
            loaded_images[key] = im
        return loaded_images[key]

    tex_map = {
        "npc311_body_000": ("npc311_00_body_ALBD.tga", None),
        "npc311_body_001": ("npc311_01_body_ALBD.tga", None),
        "npc311_body_002": ("npc311_02_body_ALBD.tga", "npc311_02_body_ALP.tga"),
    }

    seen_mats: set[bpy.types.Material] = set()
    mat_report: dict[str, Any] = {}
    for obj in meshes:
        for slot in obj.material_slots:
            mat = slot.material
            if not mat or mat in seen_mats:
                continue
            seen_mats.add(mat)
            base_key = mat.name.split(".")[0].lower()
            alb_name, alp_name = tex_map.get(base_key, (None, None))
            alb_path = (source_dir / alb_name) if alb_name else None
            alp_path = (source_dir / alp_name) if alp_name else None

            mat.use_nodes = True
            nt = mat.node_tree
            nt.nodes.clear()
            out = nt.nodes.new("ShaderNodeOutputMaterial")
            diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
            trans = nt.nodes.new("ShaderNodeBsdfTransparent")

            if alb_path and alb_path.exists():
                tex = nt.nodes.new("ShaderNodeTexImage")
                tex.image = load_img(alb_path, "sRGB")
                nt.links.new(tex.outputs["Color"], diff.inputs["Color"])
            else:
                diff.inputs["Color"].default_value = (0.45, 0.55, 0.35, 1.0)

            # Floor-plane clip: keep only geometry at or above world Z = -0.005 (turntable bottom)
            geom = nt.nodes.new("ShaderNodeNewGeometry")
            sep = nt.nodes.new("ShaderNodeSeparateXYZ")
            nt.links.new(geom.outputs["Position"], sep.inputs["Vector"])
            gt_floor = nt.nodes.new("ShaderNodeMath")
            gt_floor.operation = "GREATER_THAN"
            gt_floor.inputs[1].default_value = -0.005
            nt.links.new(sep.outputs["Z"], gt_floor.inputs[0])

            vis_mask = gt_floor.outputs["Value"]
            if alp_path and alp_path.exists():
                atex = nt.nodes.new("ShaderNodeTexImage")
                atex.image = load_img(alp_path, "Non-Color")
                gt_alp = nt.nodes.new("ShaderNodeMath")
                gt_alp.operation = "GREATER_THAN"
                gt_alp.inputs[1].default_value = 0.35
                nt.links.new(atex.outputs["Color"], gt_alp.inputs[0])
                mul = nt.nodes.new("ShaderNodeMath")
                mul.operation = "MULTIPLY"
                nt.links.new(vis_mask, mul.inputs[0])
                nt.links.new(gt_alp.outputs["Value"], mul.inputs[1])
                vis_mask = mul.outputs["Value"]

            mix = nt.nodes.new("ShaderNodeMixShader")
            nt.links.new(vis_mask, mix.inputs["Fac"])
            nt.links.new(trans.outputs["BSDF"], mix.inputs[1])
            nt.links.new(diff.outputs["BSDF"], mix.inputs[2])
            nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])

            mat_report[mat.name] = {
                "albedo": str(alb_path) if alb_path else None,
                "alpha": str(alp_path) if alp_path else None,
            }

    # Parent armature to root control empty: face +X and place turntable bottom at world Z = 0
    ctrl = bpy.data.objects.new("ToadversaryCtrl", None)
    bpy.context.scene.collection.objects.link(ctrl)
    arm.parent = ctrl
    ctrl.rotation_euler = (0.0, 0.0, math.radians(ROT_Z_DEG))
    ctrl.location = (0.0, 0.0, -TURNTABLE_FLOOR_Z)

    # Orthographic camera aligned exactly to TOADVERSARY_SHEET logical origin (x, y)
    w, h = int(TOADVERSARY_SHEET["w"]), int(TOADVERSARY_SHEET["h"])
    ox, oy, ratio = float(TOADVERSARY_SHEET["x"]), float(TOADVERSARY_SHEET["y"]), float(TOADVERSARY_SHEET["ratio"])
    w_log = w / ratio
    h_log = h / ratio
    cx_log = w_log * 0.5 - ox
    cy_log = oy - h_log * 0.5

    cam_data = bpy.data.cameras.new("OrthoCam")
    cam_data.type = "ORTHO"
    cam_data.sensor_fit = "HORIZONTAL"
    cam_data.ortho_scale = w_log / PX_PER_M
    cam_data.clip_start = 0.05
    cam_data.clip_end = CAM_DIST * 4.0

    cam_obj = bpy.data.objects.new("OrthoCam", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj

    rot_eul = Euler((math.radians(90.0 - PITCH_DEG), 0.0, math.radians(YAW_DEG)), "XYZ")
    rot_mat = rot_eul.to_matrix().to_4x4()
    offset_cam = Vector((cx_log / PX_PER_M, cy_log / PX_PER_M, CAM_DIST))
    cam_obj.location = rot_mat.to_3x3() @ offset_cam
    cam_obj.rotation_euler = rot_eul
    bpy.context.view_layer.update()

    cam_mat = cam_obj.matrix_world.copy()
    cam_mat_inv = cam_mat.inverted()
    cam_rot_inv_np = np.array(cam_mat_inv.to_3x3(), dtype=np.float32)

    def project_world_to_logical(p_world: Vector) -> tuple[float, float]:
        p_cam = cam_mat_inv @ p_world
        return (cx_log + p_cam.x * PX_PER_M, cy_log + p_cam.y * PX_PER_M)

    # Setup 2x-supersampled Cycles 1-sample point-filtered multi-pass compositor
    w2, h2 = w * 2, h * 2
    passes_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix="mhm_toadversary_"))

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
    scene.cycles.filter_width = 0.01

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

    def read_exr_rgba(path: Path) -> np.ndarray:
        im = bpy.data.images.load(str(path), check_existing=False)
        iw, ih = im.size
        buf = np.empty(iw * ih * 4, dtype=np.float32)
        im.pixels.foreach_get(buf)
        bpy.data.images.remove(im)
        return buf.reshape(ih, iw, 4)[::-1, :, :].copy()

    action_cache: dict[str, bpy.types.Action] = {}

    def load_action(fbx_name: str) -> bpy.types.Action:
        if fbx_name in action_cache:
            return action_cache[fbx_name]
        fbx_path = source_dir / fbx_name
        if not fbx_path.exists():
            raise FileNotFoundError(f"Missing animation FBX: {fbx_path}")
        before_o = set(bpy.data.objects)
        before_a = set(bpy.data.actions)
        bpy.ops.import_scene.fbx(
            filepath=str(fbx_path),
            automatic_bone_orientation=False,
            ignore_leaf_bones=False,
            use_anim=True,
        )
        new_o = [o for o in bpy.data.objects if o not in before_o]
        new_a = [a for a in bpy.data.actions if a not in before_a]
        act = next(
            (o.animation_data.action for o in new_o if o.type == "ARMATURE" and o.animation_data and o.animation_data.action),
            None,
        )
        if act is None and new_a:
            act = max(new_a, key=lambda a: (a.frame_range[1] - a.frame_range[0], len(a.fcurves)))
        for o in new_o:
            bpy.data.objects.remove(o, do_unlink=True)
        if act is None:
            raise RuntimeError(f"No action found in {fbx_path}")
        act.use_fake_user = True
        action_cache[fbx_name] = act
        return act

    def compute_markers() -> list[int]:
        p_head = arm.matrix_world @ arm.pose.bones["Head"].head
        p_up = arm.matrix_world @ arm.pose.bones["Up_chin"].head
        p_cannon = arm.matrix_world @ arm.pose.bones["Cannon"].head
        p_body = arm.matrix_world @ arm.pose.bones["Body_rotationZ"].head
        p_breast = arm.matrix_world @ arm.pose.bones["Breast"].head

        fwd = p_up - p_head
        if fwd.length < 1e-4:
            fwd = Vector((1.0, 0.0, 0.0))
        else:
            fwd.normalize()

        # Head weakspot center: centered on kappa skull/beak mass
        head_pt = p_head + fwd * 1.35
        # Mouth projectile muzzle: tip of cannon barrel / open beak
        mouth_pt = p_cannon + fwd * 1.55
        # Torso belly center: broad wooden barrel body
        torso_pt = p_body * 0.36 + p_breast * 0.64 + Vector((0.35, 0.0, 0.0))

        hx, hy = project_world_to_logical(head_pt)
        mx, my = project_world_to_logical(mouth_pt)
        tx, ty = project_world_to_logical(torso_pt)
        return [int(round(v)) for v in (hx, hy, mx, my, tx, ty)]

    arm.animation_data_create()
    frames_meta: list[dict[str, Any]] = []
    frame_idx = 0
    total_frames = sum(TOADVERSARY_SHEET["clips"].values())

    try:
        for clip_name, n_frames in TOADVERSARY_SHEET["clips"].items():
            spec = CLIP_SPECS[clip_name]
            act = load_action(spec["fbx"])
            arm.animation_data.action = act
            start_f = float(spec["start_frame"])
            end_f = float(spec["end_frame"])
            is_loop = bool(spec.get("loop", False))
            retime_keys = spec.get("retime_keys")
            squash_keys = spec.get("squash_keys")

            for cf in range(n_frames):
                u = (cf / n_frames) if is_loop else (cf / max(1, n_frames - 1))
                u_anim = eval_retime(u, retime_keys)
                src_f = start_f + (end_f - start_f) * u_anim
                f_int = int(math.floor(src_f))
                f_sub = src_f - f_int
                scene.frame_set(f_int, subframe=f_sub)
                bpy.context.view_layer.update()

                # Render multi-pass EXRs for this frame
                for slot in fout.file_slots:
                    slot.path = f"{slot.path.split('_')[0]}_f{frame_idx:04d}_"
                scene.render.filepath = str(tmp_dir / "dummy.png")
                bpy.ops.render.render(write_still=False)

                suffix = f"f{frame_idx:04d}_{f_int:04d}.exr"
                diff_exr = read_exr_rgba(tmp_dir / f"diff_{suffix}")
                norm_exr = read_exr_rgba(tmp_dir / f"norm_{suffix}")
                depth_exr = read_exr_rgba(tmp_dir / f"depth_{suffix}")
                alpha_exr = read_exr_rgba(tmp_dir / f"alpha_{suffix}")
                emit_exr = read_exr_rgba(tmp_dir / f"emit_{suffix}")

                # Clean up per-frame EXRs immediately to save disk space
                for prefix in ("diff", "norm", "depth", "alpha", "emit"):
                    p = tmp_dir / f"{prefix}_{suffix}"
                    if p.exists():
                        p.unlink()

                alpha_u8 = (alpha_exr[..., 0] > 0.5).astype(np.uint8)
                diff_srgb = linear_to_srgb_u8(diff_exr[..., :3])
                emit_srgb = linear_to_srgb_u8(emit_exr[..., :3])

                # World-space normal -> camera-space normal (X right, Y up, Z toward camera)
                n_world = norm_exr[..., :3]
                n_cam = np.einsum("ij,...j->...i", cam_rot_inv_np, n_world).astype(np.float16)

                # Depth -> logical Z (0 at world origin, positive toward camera, negative away)
                d_raw = depth_exr[..., 0]
                z_log = np.where(alpha_u8 > 0, (CAM_DIST - d_raw) * PX_PER_M, -1e4).astype(np.float32)

                pass_file = f"frame_{frame_idx:04d}.npz"
                np.savez_compressed(
                    passes_dir / pass_file,
                    diff=diff_srgb,
                    norm=n_cam,
                    z_log=z_log,
                    alpha=alpha_u8,
                    emit=emit_srgb,
                )

                markers = compute_markers()
                sx, sy, shx = eval_squash_stretch(u, squash_keys)
                frames_meta.append({
                    "index": frame_idx,
                    "clip": clip_name,
                    "clip_frame": cf,
                    "label": f"{clip_name} {cf}",
                    "src_fbx": spec["fbx"],
                    "src_frame": round(src_f, 3),
                    "pass_file": pass_file,
                    "grounded": bool(spec.get("grounded", True)),
                    "markers": markers,
                    "squash": [round(sx, 4), round(sy, 4), round(shx, 4)],
                })
                frame_idx += 1
                if frame_idx % 10 == 0 or frame_idx == total_frames:
                    print(f"[render_toadversary] {frame_idx}/{total_frames} frames ({time.time() - t0:.1f}s)")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    meta = {
        "species": "toadversary",
        "sheet": TOADVERSARY_SHEET,
        "style": TOADVERSARY_STYLE,
        "px_per_m": PX_PER_M,
        "rot_z_deg": ROT_Z_DEG,
        "pitch_deg": PITCH_DEG,
        "yaw_deg": YAW_DEG,
        "turntable_floor_z": TURNTABLE_FLOOR_Z,
        "materials": mat_report,
        "frames": frames_meta,
    }
    (passes_dir / "meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[render_toadversary] Saved {total_frames} passes + meta.json to {passes_dir}")


# =============================================================================
# Phase 2: MHM B 冷光像素 Stylizer, Atlas Packer & TS Emitter
# =============================================================================
def format_toadversary_points_ts(sheet: dict[str, Any], markers: list[list[int]]) -> str:
    """Emit Prettier-formatted strict TypeScript module exporting toadversarySheet & toadversaryPoints."""
    clips = sheet["clips"]
    clip_lines = "\n".join(f"    {k}: {int(v)}," for k, v in clips.items())
    row_lines = "\n".join("  [" + ", ".join(str(int(v)) for v in row) + "]," for row in markers)
    return (
        "// Generated by scripts/mhr/render_toadversary.py from MHR Toadversary (EM131) animations.\n"
        "// Posed joint locations [headX, headY, mouthX, mouthY, torsoX, torsoY] in logical units, Y up.\n"
        "export const toadversarySheet = {\n"
        f"  w: {int(sheet['w'])},\n"
        f"  h: {int(sheet['h'])},\n"
        f"  x: {int(sheet['x'])},\n"
        f"  y: {int(sheet['y'])},\n"
        f"  ratio: {sheet['ratio']},\n"
        f"  columns: {int(sheet['columns'])},\n"
        "  clips: {\n"
        f"{clip_lines}\n"
        "  },\n"
        "} as const\n"
        "\n"
        "export const toadversaryPoints: readonly (readonly [\n"
        "  headX: number,\n"
        "  headY: number,\n"
        "  mouthX: number,\n"
        "  mouthY: number,\n"
        "  torsoX: number,\n"
        "  torsoY: number,\n"
        "])[] = [\n"
        f"{row_lines}\n"
        "] as const\n"
    )


def draw_contact_sheet(
    graded: Any,
    meta: dict[str, Any],
    markers: list[list[int]],
    out_path: Path,
) -> None:
    """Render an 8-row visual inspection contact sheet + true-scale Hunter comparison strip."""
    from PIL import Image, ImageDraw

    sheet = meta["sheet"]
    w, h = int(sheet["w"]), int(sheet["h"])
    ox, oy, ratio = float(sheet["x"]), float(sheet["y"]), float(sheet["ratio"])
    cols = int(sheet["columns"])
    clips: dict[str, int] = sheet["clips"]

    # Show 5 evenly-spaced keyframes per clip row (8 rows) + 1 bottom scale-lineup row
    picks_per_row = 5
    header_h = 22
    row_h = h + header_h
    lineup_h = 260
    canvas_w = w * picks_per_row
    canvas_h = row_h * len(clips) + lineup_h

    canvas = Image.new("RGB", (canvas_w, canvas_h), "#2b495c")
    d = ImageDraw.Draw(canvas)

    idx = 0
    for r, (clip_name, n) in enumerate(clips.items()):
        y_hdr = r * row_h
        d.rectangle((0, y_hdr, canvas_w, y_hdr + header_h), fill="#132332")
        d.text(
            (8, y_hdr + 4),
            f"{clip_name} ({n} frames, idx {idx}..{idx + n - 1})  |  Yellow=Head  Red=Mouth  Cyan=Torso  Gold=Floor",
            fill="#ffe699",
        )
        y0 = y_hdr + header_h
        picks = [idx + round(k * (n - 1) / (picks_per_row - 1)) for k in range(picks_per_row)]
        for c_i, f_idx in enumerate(picks):
            x0 = c_i * w
            cx = (f_idx % cols) * w
            cy = (f_idx // cols) * h
            cell = graded.crop((cx, cy, cx + w, cy + h))
            floor_y = y0 + round(oy * ratio)
            origin_x = x0 + round(ox * ratio)

            d.line((x0, floor_y, x0 + w, floor_y), fill="#ffd26e", width=1)
            d.line((origin_x, y0, origin_x, y0 + h), fill="#3d647b", width=1)
            canvas.paste(cell, (x0, y0), cell)

            pts = markers[f_idx]

            def dot(lx: float, ly: float, color: str, rad: int = 3) -> None:
                px = x0 + round((ox + lx) * ratio)
                py = y0 + round((oy - ly) * ratio)
                d.ellipse((px - rad, py - rad, px + rad, py + rad), fill=color, outline="#0a0e25")

            dot(pts[0], pts[1], "#ffe64d", 4)  # head
            dot(pts[2], pts[3], "#ff4d5a", 4)  # mouth
            dot(pts[4], pts[5], "#4df3ff", 4)  # torso

            finfo = meta["frames"][f_idx]
            d.text((x0 + 5, y0 + 4), f"{finfo['label']} (#{f_idx})", fill="white")
            d.rectangle((x0, y0, x0 + w - 1, y0 + h - 1), outline="#1d3546")
        idx += n

    # Bottom true-logical-scale lineup: 06A Hunter vs Toadversary Idle vs BowIdle vs Stomp Peak
    ly0 = row_h * len(clips)
    d.rectangle((0, ly0, canvas_w, ly0 + header_h), fill="#132332")
    d.text(
        (8, ly0 + 4),
        "TRUE LOGICAL SCALE LINEUP (1:1 game pixels) -- 06A Hunter vs Toadversary (Idle / Bow / Stomp Peak / Spout Blast)",
        fill="#89fff0",
    )
    floor_ly = ly0 + lineup_h - 32
    d.line((0, floor_ly, canvas_w, floor_ly), fill="#ffd26e", width=2)

    hunter_path = ROOT / "public" / "assets" / "hunter" / "strikes.webp"
    if hunter_path.exists():
        h_sheet = Image.open(hunter_path).convert("RGBA")
        h_cell = h_sheet.crop((0, 0, 192, 152))
        hw, hh = round(192 * 1.375), round(152 * 1.375)
        h_scaled = h_cell.resize((hw, hh), Image.Resampling.NEAREST)
        canvas.paste(h_scaled, (140 - round(80 * 1.375), floor_ly - round(132 * 1.375)), h_scaled)
        d.text((100, floor_ly + 8), "06A Hunter", fill="white")

    dw, dh = round(w / ratio), round(h / ratio)
    sample_poses = [
        ("Idle (0)", 0, 410),
        ("BowIdle (10)", 10, 740),
        ("StompPeak (25)", 25, 1080),
        ("SpoutBlast (47)", 47, 1390),
    ]
    for title, f_idx, px in sample_poses:
        cx = (f_idx % cols) * w
        cy = (f_idx // cols) * h
        cell = graded.crop((cx, cy, cx + w, cy + h)).resize((dw, dh), Image.Resampling.NEAREST)
        canvas.paste(cell, (round(px - ox), round(floor_ly - oy)), cell)
        d.text((px - 50, floor_ly + 8), title, fill="white")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)
    print(f"[render_toadversary] Saved contact sheet: {out_path}")


def run_stylize(passes_dir: Path, contact_sheet_path: Path | None) -> None:
    from PIL import Image

    # Reuse core B 冷光像素 shading & quantization helpers from scripts/mhr/stylize_sheet.py
    script_dir = str(Path(__file__).resolve().parent)
    if script_dir not in sys.path:
        sys.path.insert(0, script_dir)
    from stylize_sheet import DEFAULT_STYLE, quantize_sheet, shift_frame_y, stylize_frame, warp_passes_2x

    meta_path = passes_dir / "meta.json"
    if not meta_path.exists():
        raise FileNotFoundError(f"Missing {meta_path}. Run render phase in Blender first.")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))

    style = dict(DEFAULT_STYLE)
    style.update(meta.get("style", {}))

    sheet = meta["sheet"]
    w, h = int(sheet["w"]), int(sheet["h"])
    ox, oy, ratio = float(sheet["x"]), float(sheet["y"]), float(sheet["ratio"])
    cols = int(sheet["columns"])
    frames_meta: list[dict[str, Any]] = meta["frames"]
    total = len(frames_meta)
    rows = math.ceil(total / cols)
    atlas_w, atlas_h = w * cols, h * rows

    atlas_arr = np.zeros((atlas_h, atlas_w, 4), dtype=np.uint8)
    markers: list[list[int]] = []
    floor_py = round(oy * ratio)

    clip_warnings: list[str] = []
    ground_errors: list[tuple[str, int]] = []
    idle_height_px = 0

    for idx, finfo in enumerate(frames_meta):
        data = np.load(passes_dir / finfo["pass_file"])
        diff_srgb = data["diff"]
        norm_cam = data["norm"]
        z_log = data["z_log"]
        alpha = data["alpha"]
        emit_srgb = data["emit"] if "emit" in data.files else None

        sq = finfo.get("squash", [1.0, 1.0, 0.0])
        sx, sy, shx = float(sq[0]), float(sq[1]), float(sq[2])
        ox2, oy2 = ox * ratio * 2.0, oy * ratio * 2.0
        diff_srgb, norm_cam, z_log, alpha, emit_srgb = warp_passes_2x(
            diff_srgb, norm_cam, z_log, alpha, emit_srgb, ox2, oy2, sx, sy, shx
        )

        frame = stylize_frame(diff_srgb, norm_cam, z_log, alpha, emit_srgb, style)
        assert frame.shape == (h, w, 4), f"Frame {idx} shape {frame.shape} != {(h, w, 4)}"

        ys, xs = np.where(frame[..., 3] > 0)
        dy_shift = 0
        if len(ys) > 0:
            bottom_px = int(ys.max())
            if style.get("auto_snap_ground", True) and finfo.get("grounded", False):
                diff_y = floor_py - bottom_px
                if abs(diff_y) <= 8 and bottom_px + diff_y < h - 1 and int(ys.min()) + diff_y > 0:
                    frame = shift_frame_y(frame, diff_y)
                    dy_shift = diff_y
                    ys, xs = np.where(frame[..., 3] > 0)
                    bottom_px = int(ys.max())
                ground_errors.append((finfo["label"], bottom_px - floor_py))

            if idx == 0:
                idle_height_px = round((int(ys.max()) - int(ys.min()) + 1) / ratio)

            if xs.min() == 0 or xs.max() == w - 1 or ys.min() == 0 or ys.max() == h - 1:
                clip_warnings.append(
                    f"{finfo['label']} touches border "
                    f"(x={xs.min()}..{xs.max()}/{w - 1}, y={ys.min()}..{ys.max()}/{h - 1})"
                )
        else:
            clip_warnings.append(f"{finfo['label']} is empty!")

        gx = (idx % cols) * w
        gy = (idx // cols) * h
        atlas_arr[gy : gy + h, gx : gx + w] = frame

        # Apply exact squash/stretch/shear & ground snap offset to marker points
        dy_log = -dy_shift / ratio
        pts = list(finfo["markers"])
        for p_i in range(3):
            lx_old = float(pts[p_i * 2])
            ly_old = float(pts[p_i * 2 + 1])
            pts[p_i * 2] = int(round(lx_old * sx + ly_old * shx))
            pts[p_i * 2 + 1] = int(round(ly_old * sy + dy_log))
        markers.append(pts)

    raw_img = Image.fromarray(atlas_arr, "RGBA")
    graded = quantize_sheet(raw_img, int(style.get("palette_colors", 220)))
    ASSETS_OUT.parent.mkdir(parents=True, exist_ok=True)
    graded.save(ASSETS_OUT, lossless=True, method=5)

    POINTS_OUT.parent.mkdir(parents=True, exist_ok=True)
    with POINTS_OUT.open("w", encoding="utf-8", newline="\n") as fh:
        fh.write(format_toadversary_points_ts(sheet, markers))

    if contact_sheet_path:
        draw_contact_sheet(graded, meta, markers, contact_sheet_path)

    max_gerr = max((abs(e) for _, e in ground_errors), default=0)
    summary = {
        "species": "toadversary",
        "frames": total,
        "atlas_px": [atlas_w, atlas_h],
        "cell_px": [w, h],
        "logical_cell": [round(w / ratio, 1), round(h / ratio, 1)],
        "idle_height_logical_px": idle_height_px,
        "webp": str(ASSETS_OUT),
        "webp_bytes": ASSETS_OUT.stat().st_size,
        "points_ts": str(POINTS_OUT),
        "max_ground_err_px": max_gerr,
        "clip_warnings": clip_warnings,
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    if clip_warnings:
        print(f"WARNING: {len(clip_warnings)} frames touched cell border!")
        for cw in clip_warnings[:15]:
            print("  -", cw)


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser()
    p.add_argument("--mode", choices=["auto", "render", "stylize"], default="auto")
    p.add_argument("--source-dir", type=Path, default=DEFAULT_SOURCE_DIR)
    p.add_argument("--passes-dir", type=Path, default=DEFAULT_PASSES_DIR)
    p.add_argument("--contact-sheet", type=Path, default=None)
    return p.parse_args(argv)


def main() -> None:
    args = parse_args()
    mode = args.mode
    if mode == "auto":
        try:
            import bpy  # noqa: F401

            mode = "render"
        except ImportError:
            mode = "stylize"

    if mode == "render":
        run_blender_render(args.source_dir, args.passes_dir)
    else:
        run_stylize(args.passes_dir, args.contact_sheet)


if __name__ == "__main__":
    main()
