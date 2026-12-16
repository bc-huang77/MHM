"""MHM B 冷光像素 sprite stylizer, ground/foot-lock verifier, and WebP/points packer.

Reads 2x-supersampled multi-pass .npz frames + meta.json written by scripts/mhr/render_beasts.py
into artifacts/mhr_extract/passes/<species>/ and produces:
  - public/assets/beasts/<species>.webp  (lossless VP8L, 220-color FASTOCTREE)
  - src/combat/<species>-points.ts       (exact MHM marker tuples)
  - artifacts/combat/<species>-review.png
  - artifacts/combat/<species>-run-footlock.png (for grounded species)
  - artifacts/combat/v1-scale-lineup.png (when --lineup is passed)

Usage:
  python scripts/mhr/stylize_sheet.py wroggi jagras remobra --lineup
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
PASSES_DIR = ROOT / "artifacts" / "mhr_extract" / "passes"
COMBAT_CACHE = ROOT / "artifacts" / "combat"
ASSETS_OUT = ROOT / "public" / "assets" / "beasts"
POINTS_OUT = ROOT / "src" / "combat"

# Default B 冷光像素 shading parameters (matching scripts/bestiary/mesh.mjs)
DEFAULT_STYLE: dict[str, Any] = {
    "albedo_gain": 1.12,
    "albedo_gamma": 0.94,
    "saturation": 1.15,
    "albedo_lift": 6.0,
    "far_darken": 0.35,
    "depth_fade_range": 29.0,
    "depth_edge_thresh": 10.0,
    "rim_strength": 1.0,
    "spec_strength": 1.0,
    "top_rim_strength": 1.0,
    "outline_rgb": [10, 14, 37],  # #0a0e25
    "palette_colors": 220,
    "normal_crease_thresh": 0.0,  # 0 disables; e.g. 0.55 adds subtle internal crease lines
    "normal_crease_mult": [0.68, 0.72, 0.80],
    "auto_snap_ground": True,
}


def adjust_albedo_srgb(rgb: np.ndarray, style: dict[str, Any]) -> np.ndarray:
    """Tune MHR photographic PBR albedo (0..255 sRGB) to pop in MHM B 冷光像素 palette."""
    x = np.clip(rgb.astype(np.float32) / 255.0, 0.0, 1.0)
    gamma = float(style.get("albedo_gamma", 1.0))
    if gamma != 1.0:
        x = np.power(np.maximum(x, 1e-6), gamma)
    gain = float(style.get("albedo_gain", 1.0))
    x = x * gain
    sat = float(style.get("saturation", 1.0))
    if sat != 1.0:
        luma = 0.2126 * x[..., 0:1] + 0.7152 * x[..., 1:2] + 0.0722 * x[..., 2:3]
        x = luma + (x - luma) * sat
    lift = float(style.get("albedo_lift", 0.0))
    return np.clip(x * 255.0 + lift, 0.0, 255.0)


def stylize_frame(
    diff_srgb: np.ndarray,
    norm_cam: np.ndarray,
    z_log: np.ndarray,
    alpha: np.ndarray,
    emit_srgb: np.ndarray | None,
    style: dict[str, Any],
) -> np.ndarray:
    """Apply MHM mesh.mjs B 冷光像素 shading, outlines & 2x2 hard-alpha downsample.

    Inputs have shape (2*H, 2*W, ...). Returns uint8 RGBA array of shape (H, W, 4).
    """
    h2, w2 = alpha.shape
    assert h2 % 2 == 0 and w2 % 2 == 0, f"Expected even 2x dims, got {(h2, w2)}"
    fg = alpha.astype(bool)

    rgb_in = adjust_albedo_srgb(diff_srgb, style)

    # Normalize normals and ensure double-sided faces orient toward viewer (+Z)
    n = norm_cam.astype(np.float32).copy()
    n_len = np.linalg.norm(n, axis=-1, keepdims=True)
    n = np.where(n_len > 1e-5, n / np.maximum(n_len, 1e-5), np.array([0.0, 0.0, 1.0], dtype=np.float32))
    flip = n[..., 2:3] < 0.0
    n = np.where(flip, -n, n)

    lx = n[..., 0]
    ly = n[..., 1]
    lz = n[..., 2]

    # Stepped cel lighting matching scripts/bestiary/mesh.mjs lines 128-146
    lit = 0.32 * lx + 0.82 * ly + 0.45 * lz
    rim = np.clip((-0.36 * lx + ly - 0.22 * lz - 0.54) * 2.36, 0.0, 1.0)
    spec = np.clip((0.20 * lx + 0.66 * ly + 0.72 * lz - 0.944) * 16.0, 0.0, 1.0)
    light = 0.57 + np.round(6.0 * np.maximum(-0.36, lit)) * 0.087

    far_darken = float(style.get("far_darken", 0.35))
    depth_fade_range = float(style.get("depth_fade_range", 29.0))
    depth_factor = 1.0 - far_darken * np.clip(-z_log / max(depth_fade_range, 1e-3), 0.0, 1.0)
    brightness = light * depth_factor

    rim_s = float(style.get("rim_strength", 1.0))
    spec_s = float(style.get("spec_strength", 1.0))
    cool_shadow = np.clip(1.0 - brightness, 0.0, 1.0) * 22.0

    r = rgb_in[..., 0] * brightness + rim * 51.0 * rim_s + spec * 34.0 * spec_s
    g = rgb_in[..., 1] * brightness + rim * 93.0 * rim_s + spec * 39.0 * spec_s
    b = rgb_in[..., 2] * brightness + rim * 106.0 * rim_s + spec * 38.0 * spec_s + cool_shadow

    if emit_srgb is not None:
        emit_f = emit_srgb.astype(np.float32)
        glow_mask = np.max(emit_f, axis=-1) > 16.0
        r = np.where(glow_mask, np.maximum(r, emit_f[..., 0]), r)
        g = np.where(glow_mask, np.maximum(g, emit_f[..., 1]), g)
        b = np.where(glow_mask, np.maximum(b, emit_f[..., 2]), b)

    pix = np.zeros((h2, w2, 3), dtype=np.float32)
    pix[..., 0] = np.where(fg, r, 0.0)
    pix[..., 1] = np.where(fg, g, 0.0)
    pix[..., 2] = np.where(fg, b, 0.0)

    # Depth buffer for silhouette & internal occlusion edges (mesh.mjs lines 157-178)
    zbuf = np.where(fg, z_log.astype(np.float32), -1e4)
    pad_z = np.pad(zbuf, ((1, 1), (1, 1)), mode="constant", constant_values=-1e4)
    top = pad_z[:-2, 1:-1]
    bot = pad_z[2:, 1:-1]
    left = pad_z[1:-1, :-2]
    right = pad_z[1:-1, 2:]
    front = np.maximum(np.maximum(top, bot), np.maximum(left, right))

    out_alpha = fg.copy()

    # 1px dark navy silhouette outline around foreground
    outline_mask = (~fg) & (front > -9000.0)
    outline_rgb = np.array(style.get("outline_rgb", [10, 14, 37]), dtype=np.float32)
    pix[outline_mask] = outline_rgb
    out_alpha[outline_mask] = True

    # Depth-discontinuity internal occlusion lines
    depth_thresh = float(style.get("depth_edge_thresh", 10.0))
    occ_mask = fg & ((front - zbuf) > depth_thresh) & (pix[..., 1] < 191.0)
    pix[..., 0] = np.where(occ_mask, pix[..., 0] * 0.46, pix[..., 0])
    pix[..., 1] = np.where(occ_mask, pix[..., 1] * 0.50, pix[..., 1])
    pix[..., 2] = np.where(occ_mask, pix[..., 2] * 0.64, pix[..., 2])

    # Optional subtle normal-crease internal accents
    crease_thresh = float(style.get("normal_crease_thresh", 0.0))
    if crease_thresh > 0.0:
        pad_n = np.pad(n, ((1, 1), (1, 1), (0, 0)), mode="edge")
        pad_fg = np.pad(fg, ((1, 1), (1, 1)), mode="constant", constant_values=False)
        dot_t = np.sum(n * pad_n[:-2, 1:-1], axis=-1)
        dot_l = np.sum(n * pad_n[1:-1, :-2], axis=-1)
        both_t = fg & pad_fg[:-2, 1:-1]
        both_l = fg & pad_fg[1:-1, :-2]
        crease = ((both_t & (dot_t < crease_thresh)) | (both_l & (dot_l < crease_thresh))) & (~occ_mask)
        cm = style.get("normal_crease_mult", [0.68, 0.72, 0.80])
        pix[..., 0] = np.where(crease, pix[..., 0] * cm[0], pix[..., 0])
        pix[..., 1] = np.where(crease, pix[..., 1] * cm[1], pix[..., 1])
        pix[..., 2] = np.where(crease, pix[..., 2] * cm[2], pix[..., 2])

    # Top silhouette cool rim edge (mesh.mjs lines 172-176)
    top_rim_s = float(style.get("top_rim_strength", 1.0))
    if top_rim_s > 0.0:
        top_rim_mask = fg & (top < -9000.0) & (pix[..., 1] < 136.0) & (pix[..., 0] < 151.0)
        pix[..., 0] = np.where(top_rim_mask, pix[..., 0] + 39.0 * top_rim_s, pix[..., 0])
        pix[..., 1] = np.where(top_rim_mask, pix[..., 1] + 87.0 * top_rim_s, pix[..., 1])
        pix[..., 2] = np.where(top_rim_mask, pix[..., 2] + 94.0 * top_rim_s, pix[..., 2])

    pix = np.clip(pix, 0.0, 255.0)

    # 2x2 hard-alpha downsample (mesh.mjs lines 180-191)
    h, w = h2 // 2, w2 // 2
    pix_blocks = pix.reshape(h, 2, w, 2, 3)
    a_blocks = out_alpha.reshape(h, 2, w, 2).astype(np.float32)
    counts = a_blocks.sum(axis=(1, 3))  # (h, w)
    keep = counts >= 2.0
    rgb_sum = (pix_blocks * a_blocks[..., None]).sum(axis=(1, 3))
    rgb_avg = np.where(keep[..., None], rgb_sum / np.maximum(counts[..., None], 1.0), 0.0)

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(np.rint(rgb_avg), 0, 255).astype(np.uint8)
    out[..., 3] = np.where(keep, 255, 0).astype(np.uint8)
    return out


def shift_frame_y(frame: np.ndarray, dy_px: int) -> np.ndarray:
    """Shift RGBA frame vertically by integer pixels (positive = down), zero-filling."""
    if dy_px == 0:
        return frame
    h, w, _ = frame.shape
    out = np.zeros_like(frame)
    if dy_px > 0:
        if dy_px < h:
            out[dy_px:, :] = frame[: h - dy_px, :]
    else:
        s = -dy_px
        if s < h:
            out[: h - s, :] = frame[s:, :]
    return out


def quantize_sheet(sheet_rgba: Image.Image, colors: int = 220) -> Image.Image:
    """Apply MHM's 220-color FASTOCTREE quantization while keeping exact hard alpha."""
    arr = np.array(sheet_rgba)
    hard_alpha = arr[..., 3] >= 128
    # Zero RGB on transparent pixels so quantization doesn't waste entries on fringe colors
    clean = arr.copy()
    clean[~hard_alpha] = 0
    clean[hard_alpha, 3] = 255
    img_clean = Image.fromarray(clean, "RGBA")
    graded = img_clean.quantize(
        colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE
    ).convert("RGBA")
    g_arr = np.array(graded)
    g_arr[~hard_alpha] = 0
    g_arr[hard_alpha, 3] = 255
    return Image.fromarray(g_arr, "RGBA")


def format_points_ts(species: str, markers: list[list[int]]) -> str:
    rows = "\n".join("  [" + ", ".join(str(int(v)) for v in row) + "]," for row in markers)
    return (
        "// Generated by scripts/mhr/stylize_sheet.py from MHR animations. "
        "Posed joint locations in game units, Y up.\n"
        f"export const {species}Points = [\n"
        f"{rows}\n"
        "] as const\n"
    )


def draw_review_sheet(
    species: str,
    graded: Image.Image,
    meta: dict[str, Any],
    markers: list[list[int]],
    out_path: Path,
) -> None:
    sheet = meta["sheet"]
    w, h = int(sheet["w"]), int(sheet["h"])
    ox, oy, ratio = float(sheet["x"]), float(sheet["y"]), float(sheet["ratio"])
    cols = int(sheet["columns"])
    clips: dict[str, int] = sheet["clips"]
    labels: list[str] = [f["label"] for f in meta["frames"]]

    review = Image.new("RGB", (w * 4, h * len(clips)), "#4d7889")
    d = ImageDraw.Draw(review)
    idx = 0
    for row, (clip, n) in enumerate(clips.items()):
        picks = [idx, idx + n // 3, idx + (n * 2) // 3, idx + n - 1]
        for j, f_idx in enumerate(picks):
            cx = (f_idx % cols) * w
            cy = (f_idx // cols) * h
            cell = graded.crop((cx, cy, cx + w, cy + h))
            x0, y0 = j * w, row * h
            floor_y = y0 + round(oy * ratio)
            origin_x = x0 + round(ox * ratio)
            # Draw grid lines
            d.line((x0, floor_y, x0 + w, floor_y), fill="#ffd26e", width=1)
            d.line((origin_x, y0, origin_x, y0 + h), fill="#335368", width=1)
            review.paste(cell, (x0, y0), cell)
            # Draw joint markers
            pts = markers[f_idx]
            def dot(lx: float, ly: float, color: str, r: int = 3) -> None:
                px = x0 + round((ox + lx) * ratio)
                py = y0 + round((oy - ly) * ratio)
                d.ellipse((px - r, py - r, px + r, py + r), fill=color, outline="#0a0e25")
            if len(pts) >= 6:
                dot(pts[0], pts[1], "#ffe64d", 3)  # head
                dot(pts[2], pts[3], "#ff4d5a", 3)  # mouth
                dot(pts[4], pts[5], "#4df3ff", 3)  # tail
            if len(pts) >= 12:
                dot(pts[6], pts[7], "#ff9a3c", 3)  # shoulder
                dot(pts[8], pts[9], "#80d8ff", 2)  # tail mid
                dot(pts[10], pts[11], "#6dff7a", 3)  # pelvis
            extra = ""
            if species == "wroggi" and len(pts) >= 13 and pts[12] > 0:
                extra = f" sac={pts[12]}"
            elif species == "remobra" and len(pts) >= 7:
                bot_y = y0 + round((oy + pts[6]) * ratio)
                d.line((x0 + 4, bot_y, x0 + w - 4, bot_y), fill="#ff7ae5", width=1)
                extra = f" bot={pts[6]}"
            d.text((x0 + 4, y0 + 3), labels[f_idx] + extra, fill="white")
            d.rectangle((x0, y0, x0 + w - 1, y0 + h - 1), outline="#294456")
        idx += n
    out_path.parent.mkdir(parents=True, exist_ok=True)
    review.save(out_path)


def draw_run_footlock_strip(
    species: str,
    graded: Image.Image,
    meta: dict[str, Any],
    out_path: Path,
) -> None:
    sheet = meta["sheet"]
    w, h = int(sheet["w"]), int(sheet["h"])
    ox, oy, ratio = float(sheet["x"]), float(sheet["y"]), float(sheet["ratio"])
    cols = int(sheet["columns"])
    run_frames = [i for i, f in enumerate(meta["frames"]) if f["clip"] == "run"]
    if not run_frames:
        return
    n = len(run_frames)
    strip_cols = min(6, n)
    strip_rows = math.ceil(n / strip_cols)
    img = Image.new("RGB", (w * strip_cols, h * strip_rows), "#2a4558")
    d = ImageDraw.Draw(img)
    stride = meta.get("run_analysis", {}).get("stride_px", 0)
    for k, f_idx in enumerate(run_frames):
        cx = (f_idx % cols) * w
        cy = (f_idx // cols) * h
        cell = graded.crop((cx, cy, cx + w, cy + h))
        x0 = (k % strip_cols) * w
        y0 = (k // strip_cols) * h
        floor_y = y0 + round(oy * ratio)
        d.line((x0, floor_y, x0 + w, floor_y), fill="#ffd26e", width=1)
        img.paste(cell, (x0, y0), cell)
        f_info = meta["frames"][f_idx]
        feet = f_info.get("feet", {})
        for fname, fpos in feet.items():
            px = x0 + round((ox + fpos["x"]) * ratio)
            py = y0 + round((oy - fpos["y"]) * ratio)
            planted = fpos.get("planted", False)
            col = "#5dff7a" if planted else "#ff6b6b"
            d.ellipse((px - 3, py - 3, px + 3, py + 3), fill=col, outline="#0a0e25")
        txt = f"run {k} (stride={stride:.1f}px)" if k == 0 else f"run {k}"
        d.text((x0 + 4, y0 + 3), txt, fill="white")
        d.rectangle((x0, y0, x0 + w - 1, y0 + h - 1), outline="#1a3040")
    img.save(out_path)


def draw_scale_lineup(out_path: Path) -> None:
    """Render Wroggi, Jagras, Remobra and 06A Hunter at TRUE runtime logical scale on a shared floor."""
    # Logical canvas 1280 x 440, floor at y = 390
    canvas = Image.new("RGBA", (1280, 440), (24, 44, 62, 255))
    d = ImageDraw.Draw(canvas)
    floor_y = 390
    d.line((0, floor_y, 1280, floor_y), fill=(255, 210, 110, 255), width=2)

    # Hunter from public/assets/hunter/strikes.webp (cell 0: 192x152, anchor 80,132, draw scale 1.375)
    hunter_path = ROOT / "public" / "assets" / "hunter" / "strikes.webp"
    if hunter_path.exists():
        h_sheet = Image.open(hunter_path).convert("RGBA")
        h_cell = h_sheet.crop((0, 0, 192, 152))
        hw, hh = round(192 * 1.375), round(152 * 1.375)
        h_scaled = h_cell.resize((hw, hh), Image.Resampling.NEAREST)
        hx = 540 - round(80 * 1.375)
        hy = floor_y - round(132 * 1.375)
        canvas.alpha_composite(h_scaled, (hx, hy))
        d.text((515, floor_y + 8), "06A Hunter", fill="white")

    # Place each beast using its meta.json sheet config
    placements = [
        ("wroggi", 270, floor_y),
        ("jagras", 760, floor_y),
        ("remobra", 1070, floor_y - 181),
    ]
    for sp, px, py in placements:
        meta_p = PASSES_DIR / sp / "meta.json"
        webp_p = ASSETS_OUT / f"{sp}.webp"
        if not (meta_p.exists() and webp_p.exists()):
            continue
        meta = json.loads(meta_p.read_text(encoding="utf-8"))
        s = meta["sheet"]
        w, h, ox, oy, ratio = int(s["w"]), int(s["h"]), float(s["x"]), float(s["y"]), float(s["ratio"])
        im = Image.open(webp_p).convert("RGBA")
        cell = im.crop((0, 0, w, h))
        dw, dh = round(w / ratio), round(h / ratio)
        scaled = cell.resize((dw, dh), Image.Resampling.NEAREST)
        canvas.alpha_composite(scaled, (round(px - ox), round(py - oy)))
        d.text((px - 40, floor_y + 8), f"{sp} (ratio={ratio})", fill="white")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)


def process_species(species: str, style_override: dict[str, Any] | None = None) -> dict[str, Any]:
    sp_dir = PASSES_DIR / species
    meta_path = sp_dir / "meta.json"
    if not meta_path.exists():
        raise FileNotFoundError(f"Missing {meta_path}. Run scripts/mhr/render_beasts.py first.")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))

    style = dict(DEFAULT_STYLE)
    style.update(meta.get("style", {}))
    if style_override:
        style.update(style_override)

    sheet = meta["sheet"]
    w, h = int(sheet["w"]), int(sheet["h"])
    ox, oy, ratio = float(sheet["x"]), float(sheet["y"]), float(sheet["ratio"])
    cols = int(sheet["columns"])
    frames_meta: list[dict[str, Any]] = meta["frames"]
    total = len(frames_meta)
    rows = math.ceil(total / cols)
    width = w * cols
    height = h * rows

    atlas_arr = np.zeros((height, width, 4), dtype=np.uint8)
    markers: list[list[int]] = []
    floor_py = round(oy * ratio)

    clip_warnings: list[str] = []
    ground_errors: list[tuple[str, int]] = []

    for idx, finfo in enumerate(frames_meta):
        npz_path = sp_dir / finfo["pass_file"]
        data = np.load(npz_path)
        diff_srgb = data["diff"]
        norm_cam = data["norm"]
        z_log = data["z_log"]
        alpha = data["alpha"]
        emit_srgb = data["emit"] if "emit" in data.files else None

        frame = stylize_frame(diff_srgb, norm_cam, z_log, alpha, emit_srgb, style)
        assert frame.shape == (h, w, 4), f"Frame {idx} shape {frame.shape} != {(h, w, 4)}"

        # Optional 1px post-outline ground snap on explicitly grounded frames
        # (2x outline can push bottom pixel 1px below floor_py; snapping keeps feet razor-flush!)
        ys, xs = np.where(frame[..., 3] > 0)
        dy_shift = 0
        if len(ys) > 0:
            bottom_px = int(ys.max())
            if style.get("auto_snap_ground", True) and finfo.get("grounded", False):
                # Snap lowest opaque pixel directly onto floor_py (max ±2px micro-correction)
                diff_y = floor_py - bottom_px
                if abs(diff_y) <= 3 and bottom_px + diff_y < h - 1 and int(ys.min()) + diff_y > 0:
                    frame = shift_frame_y(frame, diff_y)
                    dy_shift = diff_y
                    ys, xs = np.where(frame[..., 3] > 0)
                    bottom_px = int(ys.max())
                ground_errors.append((finfo["label"], bottom_px - floor_py))

            # Verify zero border clipping (same rule as scripts/bestiary/export.mjs line 37)
            if xs.min() == 0 or xs.max() == w - 1 or ys.min() == 0 or ys.max() == h - 1:
                clip_warnings.append(
                    f"{finfo['label']} touches cell border "
                    f"(x={xs.min()}..{xs.max()}/{w-1}, y={ys.min()}..{ys.max()}/{h-1})"
                )
        else:
            clip_warnings.append(f"{finfo['label']} is completely empty!")

        # Paste into atlas grid
        gx = (idx % cols) * w
        gy = (idx // cols) * h
        atlas_arr[gy : gy + h, gx : gx + w] = frame

        # Build marker tuple (adjust Y by -dy_shift / ratio if snapped)
        dy_log = -dy_shift / ratio
        pts = list(finfo["markers"])
        if dy_shift != 0:
            # Adjust Y coordinates of all (x, y) pairs in marker list
            pair_count = 6 if species == "wroggi" else 3
            for p_i in range(pair_count):
                pts[p_i * 2 + 1] = int(round(pts[p_i * 2 + 1] + dy_log))

        if species == "remobra":
            bottom_row = int(ys.max()) + 1 if len(ys) > 0 else round(oy * ratio)
            bottom_clearance = math.ceil(bottom_row / ratio - oy)
            if len(pts) == 6:
                pts.append(bottom_clearance)
            else:
                pts[6] = bottom_clearance

        markers.append([int(round(v)) for v in pts])

    # Quantize & save lossless VP8L WebP
    raw_img = Image.fromarray(atlas_arr, "RGBA")
    graded = quantize_sheet(raw_img, int(style.get("palette_colors", 220)))
    ASSETS_OUT.mkdir(parents=True, exist_ok=True)
    webp_path = ASSETS_OUT / f"{species}.webp"
    graded.save(webp_path, lossless=True, method=5)

    # Write TypeScript points table
    ts_path = POINTS_OUT / f"{species}-points.ts"
    ts_path.write_text(format_points_ts(species, markers), encoding="utf-8")

    # Write review contact sheets
    COMBAT_CACHE.mkdir(parents=True, exist_ok=True)
    review_path = COMBAT_CACHE / f"{species}-review.png"
    draw_review_sheet(species, graded, meta, markers, review_path)
    if species in ("jagras", "wroggi"):
        draw_run_footlock_strip(species, graded, meta, COMBAT_CACHE / f"{species}-run-footlock.png")

    max_gerr = max((abs(e) for _, e in ground_errors), default=0)
    summary = {
        "species": species,
        "frames": total,
        "sheet_size": [width, height],
        "webp": str(webp_path),
        "points_ts": str(ts_path),
        "review": str(review_path),
        "max_ground_err_px": max_gerr,
        "clip_warnings": clip_warnings,
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    if clip_warnings:
        print(f"WARNING [{species}]: {len(clip_warnings)} frames touched cell border!")
        for cw in clip_warnings[:10]:
            print("  -", cw)
    return summary


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("species", nargs="*", default=["jagras", "remobra", "wroggi"])
    parser.add_argument("--lineup", action="store_true", help="Also generate v1-scale-lineup.png")
    parser.add_argument("--style-json", type=Path, help="Optional JSON style override")
    args = parser.parse_args()

    override = json.loads(args.style_json.read_text(encoding="utf-8")) if args.style_json else None
    for sp in args.species:
        process_species(sp, override)
    if args.lineup:
        lineup_path = COMBAT_CACHE / "v1-scale-lineup.png"
        draw_scale_lineup(lineup_path)
        print("Saved scale lineup:", lineup_path)


if __name__ == "__main__":
    main()
