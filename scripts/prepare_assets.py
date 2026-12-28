"""
Prepare cleaned transparent 2x2 sprite sheets, plugin logo, animated pixel WebP
Home wallpapers, SVG Chat/ChatColumn wallpapers, and visual QA contact sheets.
"""
from __future__ import annotations
import os
import io
import base64
import math
import random
from collections import deque
from PIL import Image, ImageDraw, ImageFilter

WORK_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(WORK_DIR, "assets", "raw")
OUT_DIR = os.path.join(WORK_DIR, "assets")
OUT_512_DIR = os.path.join(WORK_DIR, "assets", "sprites_512")
PLUGIN_ASSETS = os.path.join(os.path.expanduser("~"), ".gemini", "config", "plugins", "hajimi-starry-theme", "assets")

os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(OUT_512_DIR, exist_ok=True)
os.makedirs(PLUGIN_ASSETS, exist_ok=True)


def remove_black_bg_and_holes(img_rgb: Image.Image) -> tuple[Image.Image, dict]:
    """Remove solid outer black background + enclosed pure-black holes + edge matte."""
    rgba = img_rgb.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_dark(r, g, b):
        return r < 45 and g < 45 and b < 45

    visited = bytearray(w * h)
    q = deque()

    # 1. Edge BFS flood-fill for outer black background
    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_dark(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _ = px[x, y]
            if is_dark(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))

    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        if x > 0 and not visited[y * w + x - 1] and is_dark(*px[x - 1, y][:3]):
            visited[y * w + x - 1] = 1
            q.append((x - 1, y))
        if x < w - 1 and not visited[y * w + x + 1] and is_dark(*px[x + 1, y][:3]):
            visited[y * w + x + 1] = 1
            q.append((x + 1, y))
        if y > 0 and not visited[(y - 1) * w + x] and is_dark(*px[x, y - 1][:3]):
            visited[(y - 1) * w + x] = 1
            q.append((x, y - 1))
        if y < h - 1 and not visited[(y + 1) * w + x] and is_dark(*px[x, y + 1][:3]):
            visited[(y + 1) * w + x] = 1
            q.append((x, y + 1))

    outer_removed = sum(visited)

    # 2. Remove enclosed pure-black background holes inside white sticker outlines
    seen = bytearray(w * h)
    holes_removed = 0
    hole_pixels = 0
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if visited[idx] or seen[idx]:
                continue
            r, g, b, a = px[x, y]
            if a == 0 or not is_dark(r, g, b):
                continue
            cq = deque([(x, y)])
            seen[idx] = 1
            pts = []
            has_pure_black = False
            while cq:
                cx, cy = cq.popleft()
                pts.append((cx, cy))
                cr, cg, cb, _ = px[cx, cy]
                if cr < 18 and cg < 18 and cb < 18:
                    has_pure_black = True
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        nidx = ny * w + nx
                        if not visited[nidx] and not seen[nidx]:
                            nr, ng, nb, na = px[nx, ny]
                            if na > 0 and is_dark(nr, ng, nb):
                                seen[nidx] = 1
                                cq.append((nx, ny))
            if has_pure_black:
                holes_removed += 1
                hole_pixels += len(pts)
                for cx, cy in pts:
                    px[cx, cy] = (0, 0, 0, 0)

    # 3. Two-pass anti-alias matte cleanup along outer border of white sticker edges
    matte_cleaned = 0
    for _ in range(2):
        # Collect boundary pixels first so each pass is symmetric
        updates = []
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                mx = max(r, g, b)
                mn = min(r, g, b)
                if (mx - mn) >= 28 or mx >= 235:
                    continue
                # Check 8-adjacency to alpha == 0
                adj_trans = False
                for dy in (-1, 0, 1):
                    ny = y + dy
                    if ny < 0 or ny >= h:
                        continue
                    for dx in (-1, 0, 1):
                        if dx == 0 and dy == 0:
                            continue
                        nx = x + dx
                        if 0 <= nx < w and px[nx, ny][3] == 0:
                            adj_trans = True
                            break
                    if adj_trans:
                        break
                if adj_trans:
                    avg = (r + g + b) / 3.0
                    if avg < 70:
                        updates.append((x, y, (0, 0, 0, 0)))
                    else:
                        new_a = min(255, int(avg / 235.0 * 255))
                        updates.append((x, y, (255, 255, 255, new_a)))
        for x, y, val in updates:
            px[x, y] = val
        matte_cleaned += len(updates)

    stats = {
        "outer_removed": outer_removed,
        "holes_removed": holes_removed,
        "hole_pixels": hole_pixels,
        "matte_cleaned": matte_cleaned,
    }
    return rgba, stats


def slice_frames_aligned(sheet: Image.Image, out_size: int = 116) -> list[Image.Image]:
    """Slice a 2x2 sheet into 4 bottom-center-aligned frames of out_size x out_size."""
    w, h = sheet.size
    hw, hh = w // 2, h // 2
    coords = [(0, 0), (hw, 0), (0, hh), (hw, hh)]
    raw_cells = []
    for sx, sy in coords:
        cell = sheet.crop((sx, sy, sx + hw, sy + hh))
        bbox = cell.getbbox()
        if bbox:
            raw_cells.append((cell.crop(bbox), bbox[2] - bbox[0], bbox[3] - bbox[1]))
        else:
            raw_cells.append((cell, hw, hh))

    max_w = max(c[1] for c in raw_cells)
    max_h = max(c[2] for c in raw_cells)
    pad = max(2, round(out_size * 0.05))
    scale = min((out_size - pad * 2) / max_w, (out_size - pad * 2) / max_h)

    aligned = []
    for cropped, cw, ch in raw_cells:
        dw = max(1, round(cw * scale))
        dh = max(1, round(ch * scale))
        resized = cropped.resize((dw, dh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))
        dx = (out_size - dw) // 2
        dy = out_size - pad - dh
        canvas.alpha_composite(resized, (dx, dy))
        aligned.append(canvas)
    return aligned


def make_logo(idle_sheet: Image.Image) -> None:
    """Save 256x256 square transparent logo with ~10% empty margin."""
    w, h = idle_sheet.size
    cell = idle_sheet.crop((0, 0, w // 2, h // 2))
    bbox = cell.getbbox()
    if bbox:
        cell = cell.crop(bbox)
    cw, ch = cell.size
    target = 256
    inner = int(target * 0.80)  # ~10% margin on each side
    scale = min(inner / cw, inner / ch)
    dw = max(1, round(cw * scale))
    dh = max(1, round(ch * scale))
    resized = cell.resize((dw, dh), Image.Resampling.LANCZOS)
    logo = Image.new("RGBA", (target, target), (0, 0, 0, 0))
    logo.alpha_composite(resized, ((target - dw) // 2, (target - dh) // 2))
    logo_path = os.path.join(PLUGIN_ASSETS, "logo.png")
    logo.save(logo_path, "PNG", optimize=True)
    print(f"Saved logo.png ({os.path.getsize(logo_path):,} bytes)")


def draw_pixel_star(draw: ImageDraw.ImageDraw, cx: int, cy: int, size: int, color: tuple, core_color: tuple = None):
    """Draw a crisp 4-point pixel star."""
    if size <= 1:
        draw.point((cx, cy), fill=color)
        return
    draw.rectangle([cx - size, cy, cx + size, cy], fill=color)
    draw.rectangle([cx, cy - size, cx, cy + size], fill=color)
    if size >= 3:
        draw.rectangle([cx - 1, cy - 1, cx + 1, cy + 1], fill=color)
    if core_color:
        draw.point((cx, cy), fill=core_color)


def draw_pixel_cloud(draw: ImageDraw.ImageDraw, x: int, y: int, scale: int, color: tuple):
    """Draw a soft chunky pixel cloud."""
    blocks = [
        (1, 1, 7, 2),
        (2, 0, 5, 1),
        (0, 2, 9, 1),
    ]
    for bx, by, bw, bh in blocks:
        draw.rectangle(
            [x + bx * scale, y + by * scale, x + (bx + bw) * scale - 1, y + (by + bh) * scale - 1],
            fill=color,
        )


def lerp_color(c1, c2, t):
    return tuple(round(c1[i] + (c2[i] - c1[i]) * t) for i in range(len(c1)))


def make_home_wallpapers(idle_frames: list[Image.Image]) -> tuple[Image.Image, Image.Image]:
    """Generate 640x360 animated 4-frame pixel WebP wallpapers for Light and Dark Home."""
    W, H = 640, 360
    rng = random.Random(20261220)

    # Pre-generate deterministic star positions (keep center box behind mascot cleaner)
    stars = []
    for _ in range(42):
        sx = rng.randint(14, W - 14)
        sy = rng.randint(12, int(H * 0.72))
        if (W // 2 - 78) < sx < (W // 2 + 78) and 28 < sy < 175:
            continue
        stars.append((sx, sy, rng.randint(0, 3), rng.randint(1, 4)))

    light_palette_stars = [(255, 77, 166, 220), (255, 200, 69, 230), (103, 232, 249, 225), (167, 139, 250, 220)]
    dark_palette_stars = [(255, 200, 69, 240), (103, 232, 249, 235), (246, 241, 255, 230), (255, 77, 166, 215)]

    # Base vertical gradient backgrounds
    def make_base_bg(top_c, mid_c, bot_c, dot_rgba):
        base = Image.new("RGBA", (W, H), top_c)
        d = ImageDraw.Draw(base)
        for y in range(H):
            t = y / (H - 1)
            if t < 0.48:
                c = lerp_color(top_c, mid_c, t / 0.48)
            else:
                c = lerp_color(mid_c, bot_c, (t - 0.48) / 0.52)
            d.line([(0, y), (W, y)], fill=c)
        # Pixel polka dots (spaced 18px like CSS)
        dot_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        dd = ImageDraw.Draw(dot_layer)
        for y in range(9, H, 18):
            offset = 9 if (y // 18) % 2 else 0
            for x in range(offset, W, 18):
                dd.rectangle([x, y, x + 1, y + 1], fill=dot_rgba)
        base.alpha_composite(dot_layer)
        return base

    light_base = make_base_bg(
        (233, 213, 255, 255),  # #E9D5FF
        (244, 229, 255, 255),  # #F4E5FF
        (249, 240, 255, 255),  # #F9F0FF
        (167, 139, 250, 72),
    )
    # Soft clouds in upper corners for light mode
    cloud_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(cloud_layer)
    draw_pixel_cloud(cd, 36, 48, 8, (255, 255, 255, 195))
    draw_pixel_cloud(cd, 520, 62, 7, (255, 255, 255, 180))
    draw_pixel_cloud(cd, 128, 122, 5, (255, 245, 255, 155))
    draw_pixel_cloud(cd, 456, 132, 5, (255, 245, 255, 155))
    # Soft blurred halo behind mascot (upper-center y≈12%..45%)
    halo_l = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo_l)
    cx, cy = W // 2, 106
    hd.ellipse([cx - 86, cy - 78, cx + 86, cy + 78], fill=(255, 255, 255, 110))
    halo_l = halo_l.filter(ImageFilter.GaussianBlur(radius=28))
    light_base.alpha_composite(cloud_layer)
    light_base.alpha_composite(halo_l)

    dark_base = make_base_bg(
        (13, 9, 32, 255),      # #0D0920
        (23, 18, 54, 255),     # #171236
        (21, 18, 43, 255),     # #15122B
        (167, 139, 250, 42),
    )
    # Smooth blurred nebula clouds + lavender/cyan aura behind mascot
    nebula = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    nd = ImageDraw.Draw(nebula)
    for ox, oy, rx, ry, col in [
        (110, 92, 140, 56, (167, 139, 250, 68)),
        (526, 98, 150, 60, (255, 77, 166, 56)),
        (320, 108, 108, 76, (167, 139, 250, 74)),
        (320, 108, 68, 52, (103, 232, 249, 48)),
    ]:
        nd.ellipse([ox - rx, oy - ry, ox + rx, oy + ry], fill=col)
    nebula = nebula.filter(ImageFilter.GaussianBlur(radius=34))
    dark_base.alpha_composite(nebula)

    # True transparent-cutout crescent moon top-left with subtle soft glow
    moon_glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    mgd = ImageDraw.Draw(moon_glow)
    mx, my, mr = 78, 60, 22
    mgd.ellipse([mx - mr - 8, my - mr - 8, mx + mr + 8, my + mr + 8], fill=(255, 200, 69, 95))
    moon_glow = moon_glow.filter(ImageFilter.GaussianBlur(radius=14))
    dark_base.alpha_composite(moon_glow)

    moon_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    md = ImageDraw.Draw(moon_layer)
    md.ellipse([mx - mr, my - mr, mx + mr, my + mr], fill=(255, 200, 69, 245))
    # Punch transparent cutout using mask
    cut_mask = Image.new("L", (W, H), 255)
    cmd = ImageDraw.Draw(cut_mask)
    cmd.ellipse([mx - mr + 9, my - mr - 5, mx + mr + 9, my + mr - 5], fill=0)
    r_ch, g_ch, b_ch, a_ch = moon_layer.split()
    from PIL import ImageChops
    moon_layer = Image.merge("RGBA", (r_ch, g_ch, b_ch, ImageChops.multiply(a_ch, cut_mask)))
    dark_base.alpha_composite(moon_layer)

    # Subtle bottom-horizon sparkle line
    light_frames_out = []
    dark_frames_out = []
    float_offsets = [0, -2, -1, 1]

    for fi in range(4):
        fl = light_base.copy()
        fd = dark_base.copy()
        ov_l = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ov_d = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        dl = ImageDraw.Draw(ov_l)
        dd = ImageDraw.Draw(ov_d)

        for sx, sy, phase, max_sz in stars:
            step = (fi + phase) % 4
            sz = [1, max_sz, max(2, max_sz - 1), 1][step]
            if step == 3:
                sz = 1
            col_l = light_palette_stars[(phase + fi) % len(light_palette_stars)]
            col_d = dark_palette_stars[(phase + fi) % len(dark_palette_stars)]
            draw_pixel_star(dl, sx, sy, sz, col_l, (255, 255, 255, 240))
            draw_pixel_star(dd, sx, sy, sz, col_d, (255, 255, 255, 255))

        # Subtle floating accent stars around Hajimi
        accent_offsets = [(-78, 64, 4), (78, 72, 3), (-68, 134, 2), (72, 138, 3)]
        for idx, (dx, ay, base_sz) in enumerate(accent_offsets):
            pulse = base_sz if (fi + idx) % 2 == 0 else max(1, base_sz - 2)
            col_l = light_palette_stars[idx % len(light_palette_stars)]
            col_d = dark_palette_stars[idx % len(dark_palette_stars)]
            draw_pixel_star(dl, W // 2 + dx, ay + float_offsets[fi], pulse, col_l, (255, 255, 255, 245))
            draw_pixel_star(dd, W // 2 + dx, ay + float_offsets[fi], pulse, col_d, (255, 255, 255, 255))

        fl.alpha_composite(ov_l)
        fd.alpha_composite(ov_d)

        # Place animated 4-frame Hajimi sprite in upper-center (y≈12%..45% => 43..162 px)
        sprite = idle_frames[fi]
        sw, sh = sprite.size
        pos_x = (W - sw) // 2
        pos_y = 44 + float_offsets[fi]
        fl.alpha_composite(sprite, (pos_x, pos_y))
        fd.alpha_composite(sprite, (pos_x, pos_y))

        light_frames_out.append(fl.convert("RGB"))
        dark_frames_out.append(fd.convert("RGB"))

    light_path = os.path.join(PLUGIN_ASSETS, "home-light.webp")
    dark_path = os.path.join(PLUGIN_ASSETS, "home-dark.webp")

    light_frames_out[0].save(
        light_path,
        format="WEBP",
        save_all=True,
        append_images=light_frames_out[1:],
        duration=240,
        loop=0,
        quality=86,
        method=6,
    )
    dark_frames_out[0].save(
        dark_path,
        format="WEBP",
        save_all=True,
        append_images=dark_frames_out[1:],
        duration=240,
        loop=0,
        quality=86,
        method=6,
    )
    print(f"Saved home-light.webp ({os.path.getsize(light_path):,} bytes)")
    print(f"Saved home-dark.webp  ({os.path.getsize(dark_path):,} bytes)")
    return light_frames_out[0], dark_frames_out[0]


def make_svg_wallpapers() -> None:
    """Create crisp SVG polka-dot + twinkling pixel star chat wallpapers and edge-rail chatColumn SVGs."""
    chat_light = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" width="1440" height="900" preserveAspectRatio="xMidYMid slice">
  <defs>
    <pattern id="hjDotsL" width="18" height="18" patternUnits="userSpaceOnUse">
      <circle cx="9" cy="9" r="1.5" fill="#A78BFA" fill-opacity="0.22"/>
    </pattern>
    <radialGradient id="hjGlowL1" cx="8%" cy="10%" r="42%">
      <stop offset="0%" stop-color="#FF4DA6" stop-opacity="0.09"/>
      <stop offset="100%" stop-color="#F9F0FF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="hjGlowL2" cx="92%" cy="88%" r="44%">
      <stop offset="0%" stop-color="#67E8F9" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#F9F0FF" stop-opacity="0"/>
    </radialGradient>
    <style>
      @keyframes twinkleA { 0%,100% { opacity: 0.22; } 50% { opacity: 0.85; } }
      @keyframes twinkleB { 0%,100% { opacity: 0.72; } 50% { opacity: 0.18; } }
      .sa { animation: twinkleA 4.2s ease-in-out infinite; }
      .sb { animation: twinkleB 5.1s ease-in-out infinite; }
      @media (prefers-reduced-motion: reduce) { .sa, .sb { animation: none; } }
    </style>
  </defs>
  <rect width="1440" height="900" fill="#F9F0FF"/>
  <rect width="1440" height="900" fill="url(#hjGlowL1)"/>
  <rect width="1440" height="900" fill="url(#hjGlowL2)"/>
  <rect width="1440" height="900" fill="url(#hjDotsL)"/>
  <g fill-rule="evenodd">
    <path class="sa" d="M88 94h4v8h8v4h-8v8h-4v-8h-8v-4h8z" fill="#FF4DA6" fill-opacity="0.55"/>
    <path class="sb" d="M196 226h3v6h6v3h-6v6h-3v-6h-6v-3h6z" fill="#A78BFA" fill-opacity="0.6"/>
    <path class="sa" d="M132 518h4v7h7v4h-7v7h-4v-7h-7v-4h7z" fill="#FFC845" fill-opacity="0.65"/>
    <path class="sb" d="M74 748h3v6h6v3h-6v6h-3v-6h-6v-3h6z" fill="#67E8F9" fill-opacity="0.65"/>
    <path class="sb" d="M1324 128h4v8h8v4h-8v8h-4v-8h-8v-4h8z" fill="#A78BFA" fill-opacity="0.55"/>
    <path class="sa" d="M1260 364h3v6h6v3h-6v6h-3v-6h-6v-3h6z" fill="#FF4DA6" fill-opacity="0.48"/>
    <path class="sb" d="M1348 612h4v7h7v4h-7v7h-4v-7h-7v-4h7z" fill="#67E8F9" fill-opacity="0.62"/>
    <path class="sa" d="M1226 782h3v6h6v3h-6v6h-3v-6h-6v-3h6z" fill="#FFC845" fill-opacity="0.65"/>
  </g>
</svg>
"""

    chat_dark = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" width="1440" height="900" preserveAspectRatio="xMidYMid slice">
  <defs>
    <pattern id="hjDotsD" width="18" height="18" patternUnits="userSpaceOnUse">
      <circle cx="9" cy="9" r="1.4" fill="#A78BFA" fill-opacity="0.16"/>
    </pattern>
    <radialGradient id="hjGlowD1" cx="10%" cy="12%" r="45%">
      <stop offset="0%" stop-color="#FF4DA6" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#15122B" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="hjGlowD2" cx="90%" cy="86%" r="48%">
      <stop offset="0%" stop-color="#67E8F9" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#15122B" stop-opacity="0"/>
    </radialGradient>
    <style>
      @keyframes twinkleA { 0%,100% { opacity: 0.25; } 50% { opacity: 0.95; } }
      @keyframes twinkleB { 0%,100% { opacity: 0.85; } 50% { opacity: 0.20; } }
      .sa { animation: twinkleA 4.0s ease-in-out infinite; }
      .sb { animation: twinkleB 5.2s ease-in-out infinite; }
      @media (prefers-reduced-motion: reduce) { .sa, .sb { animation: none; } }
    </style>
  </defs>
  <rect width="1440" height="900" fill="#15122B"/>
  <rect width="1440" height="900" fill="url(#hjGlowD1)"/>
  <rect width="1440" height="900" fill="url(#hjGlowD2)"/>
  <rect width="1440" height="900" fill="url(#hjDotsD)"/>
  <g fill-rule="evenodd">
    <path class="sa" d="M88 94h4v8h8v4h-8v8h-4v-8h-8v-4h8z" fill="#FFC845" fill-opacity="0.72"/>
    <path class="sb" d="M196 226h3v6h6v3h-6v6h-3v-6h-6v-3h6z" fill="#67E8F9" fill-opacity="0.65"/>
    <path class="sa" d="M132 518h4v7h7v4h-7v7h-4v-7h-7v-4h7z" fill="#FF4DA6" fill-opacity="0.6"/>
    <path class="sb" d="M74 748h3v6h6v3h-6v6h-3v-6h-6v-3h6z" fill="#F6F1FF" fill-opacity="0.6"/>
    <path class="sb" d="M1324 128h4v8h8v4h-8v8h-4v-8h-8v-4h8z" fill="#67E8F9" fill-opacity="0.7"/>
    <path class="sa" d="M1260 364h3v6h6v3h-6v6h-3v-6h-6v-3h6z" fill="#FFC845" fill-opacity="0.65"/>
    <path class="sb" d="M1348 612h4v7h7v4h-7v7h-4v-7h-7v-4h7z" fill="#A78BFA" fill-opacity="0.72"/>
    <path class="sa" d="M1226 782h3v6h6v3h-6v6h-3v-6h-6v-3h6z" fill="#FF4DA6" fill-opacity="0.62"/>
  </g>
</svg>
"""

    col_light = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000" preserveAspectRatio="none">
  <defs>
    <linearGradient id="colRailL" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#A78BFA" stop-opacity="0.22"/>
      <stop offset="0.8%" stop-color="#FF4DA6" stop-opacity="0.14"/>
      <stop offset="1.6%" stop-color="#F9F0FF" stop-opacity="0"/>
      <stop offset="98.4%" stop-color="#F9F0FF" stop-opacity="0"/>
      <stop offset="99.2%" stop-color="#FF4DA6" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#A78BFA" stop-opacity="0.22"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="1000" fill="url(#colRailL)"/>
</svg>
"""

    col_dark = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000" preserveAspectRatio="none">
  <defs>
    <linearGradient id="colRailD" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#A78BFA" stop-opacity="0.28"/>
      <stop offset="0.8%" stop-color="#FF4DA6" stop-opacity="0.18"/>
      <stop offset="1.6%" stop-color="#15122B" stop-opacity="0"/>
      <stop offset="98.4%" stop-color="#15122B" stop-opacity="0"/>
      <stop offset="99.2%" stop-color="#67E8F9" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#A78BFA" stop-opacity="0.28"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="1000" fill="url(#colRailD)"/>
</svg>
"""

    for name, content in [
        ("chat-light.svg", chat_light),
        ("chat-dark.svg", chat_dark),
        ("col-light.svg", col_light),
        ("col-dark.svg", col_dark),
    ]:
        p = os.path.join(PLUGIN_ASSETS, name)
        with open(p, "w", encoding="utf-8", newline="\n") as f:
            f.write(content)
        print(f"Saved {name} ({os.path.getsize(p):,} bytes)")


def make_chat_column_pet_svgs(idle_sheet: Image.Image) -> None:
    """Create chatColumn SVGs with 4-frame animated pixel Hajimi perched bottom-left above the composer."""
    frames = slice_frames_aligned(idle_sheet, out_size=144)
    b64_frames = []
    for fr in frames:
        q = fr.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        buf = io.BytesIO()
        q.save(buf, format="PNG", optimize=True)
        b64_frames.append(base64.b64encode(buf.getvalue()).decode("ascii"))

    def build_svg(is_dark: bool) -> str:
        rail_outer = "#A78BFA"
        rail_mid = "#FF4DA6"
        rail_right = "#67E8F9" if is_dark else "#FF4DA6"
        bg_clear = "#121120" if is_dark else "#F9F0FF"
        halo_color = "#A78BFA" if is_dark else "#FFFFFF"
        halo_opacity = "0.16" if is_dark else "0.34"
        star1 = "#FFC845"
        star2 = "#67E8F9" if is_dark else "#FF4DA6"
        shadow_op = "0.28" if is_dark else "0.14"
        imgs = "\n".join(
            f'    <image class="hj-f hj-f{i}" x="6" y="718" width="68" height="68" '
            f'href="data:image/png;base64,{b}" style="image-rendering:pixelated"/>'
            for i, b in enumerate(b64_frames)
        )
        return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 900" width="800" height="900" preserveAspectRatio="xMinYMax meet">
  <defs>
    <linearGradient id="hjColRail" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="{rail_outer}" stop-opacity="0.22"/>
      <stop offset="1%" stop-color="{rail_mid}" stop-opacity="0.14"/>
      <stop offset="2%" stop-color="{bg_clear}" stop-opacity="0"/>
      <stop offset="98%" stop-color="{bg_clear}" stop-opacity="0"/>
      <stop offset="99%" stop-color="{rail_right}" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="{rail_outer}" stop-opacity="0.22"/>
    </linearGradient>
    <radialGradient id="hjHalo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="{halo_color}" stop-opacity="{halo_opacity}"/>
      <stop offset="100%" stop-color="{halo_color}" stop-opacity="0"/>
    </radialGradient>
    <style>
      @keyframes hjF0 {{ 0%,24.99% {{ opacity: 1; }} 25%,100% {{ opacity: 0; }} }}
      @keyframes hjF1 {{ 0%,24.99% {{ opacity: 0; }} 25%,49.99% {{ opacity: 1; }} 50%,100% {{ opacity: 0; }} }}
      @keyframes hjF2 {{ 0%,49.99% {{ opacity: 0; }} 50%,74.99% {{ opacity: 1; }} 75%,100% {{ opacity: 0; }} }}
      @keyframes hjF3 {{ 0%,74.99% {{ opacity: 0; }} 75%,100% {{ opacity: 1; }} }}
      @keyframes hjBob {{ 0%,100% {{ transform: translateY(0px); }} 50% {{ transform: translateY(-2px); }} }}
      @keyframes hjTwinkle {{ 0%,100% {{ opacity: 0.3; }} 50% {{ opacity: 0.9; }} }}
      .hj-f {{ opacity: 0; }}
      .hj-f0 {{ opacity: 1; animation: hjF0 960ms steps(1, end) infinite; }}
      .hj-f1 {{ animation: hjF1 960ms steps(1, end) infinite; }}
      .hj-f2 {{ animation: hjF2 960ms steps(1, end) infinite; }}
      .hj-f3 {{ animation: hjF3 960ms steps(1, end) infinite; }}
      .hj-bob {{ animation: hjBob 1.92s ease-in-out infinite; }}
      .hj-star {{ animation: hjTwinkle 2.4s ease-in-out infinite; }}
    </style>
  </defs>
  <rect width="800" height="900" fill="url(#hjColRail)"/>
  <g class="hj-perch" opacity="0.88">
    <ellipse cx="40" cy="754" rx="38" ry="34" fill="url(#hjHalo)"/>
    <ellipse cx="40" cy="786" rx="18" ry="3.5" fill="#2D1B54" fill-opacity="{shadow_op}"/>
    <g class="hj-bob">
{imgs}
    </g>
    <path class="hj-star" d="M9 722h2v4h4v2h-4v4h-2v-4h-4v-2h4z" fill="{star1}"/>
    <path class="hj-star" d="M71 731h1.5v3h3v1.5h-3v3h-1.5v-3h-3v-1.5h3z" fill="{star2}"/>
  </g>
</svg>
"""

    for name, dark in [("col-light.svg", False), ("col-dark.svg", True)]:
        p = os.path.join(PLUGIN_ASSETS, name)
        with open(p, "w", encoding="utf-8", newline="\n") as f:
            f.write(build_svg(dark))
        print(f"Saved {name} ({os.path.getsize(p):,} bytes)")


def make_checkerboard(w: int, h: int, cell: int = 16) -> Image.Image:
    """Create a mid-purple/gray checkerboard to inspect transparency edges clearly."""
    img = Image.new("RGBA", (w, h))
    d = ImageDraw.Draw(img)
    c1 = (92, 82, 118, 255)
    c2 = (128, 118, 152, 255)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            c = c1 if ((x // cell) + (y // cell)) % 2 == 0 else c2
            d.rectangle([x, y, x + cell - 1, y + cell - 1], fill=c)
    return img


def main():
    specs = [
        ("idle", "idle_raw.png", False),
        ("typing", "typing_raw.jpg", True),
        ("overload", "overload_raw.jpg", True),
        ("token_out", "token_out_raw.png", False),
    ]

    cleaned_sheets = {}
    total_512_bytes = 0

    for name, raw_file, clean_black in specs:
        src_path = os.path.join(RAW_DIR, raw_file)
        im = Image.open(src_path)
        if clean_black:
            cleaned, stats = remove_black_bg_and_holes(im)
            print(f"[{name}] cleaned black bg: {stats}")
        else:
            cleaned = im.convert("RGBA")
            print(f"[{name}] kept native alpha PNG ({cleaned.size[0]}x{cleaned.size[1]})")

        sheet_1024 = cleaned.resize((1024, 1024), Image.Resampling.LANCZOS)
        p1024 = os.path.join(OUT_DIR, f"{name}_sheet.png")
        sheet_1024.save(p1024, "PNG", optimize=True)

        sheet_512 = cleaned.resize((512, 512), Image.Resampling.LANCZOS)
        p512 = os.path.join(OUT_512_DIR, f"{name}_sheet.png")
        sheet_512.save(p512, "PNG", optimize=True)
        sz512 = os.path.getsize(p512)
        total_512_bytes += sz512
        print(f"  -> {name}_sheet.png 1024={os.path.getsize(p1024):,}B | 512={sz512:,}B")
        cleaned_sheets[name] = sheet_1024

    print(f"Total 512x512 sprites size: {total_512_bytes:,} bytes (est Base64: {round(total_512_bytes * 4 / 3):,} bytes)")

    make_logo(cleaned_sheets["idle"])

    idle_frames = slice_frames_aligned(cleaned_sheets["idle"], out_size=118)
    home_l0, home_d0 = make_home_wallpapers(idle_frames)
    make_svg_wallpapers()
    make_chat_column_pet_svgs(cleaned_sheets["idle"])

    # Visual QA 1: 4 cleaned 2x2 sheets tiled on checkerboard
    qa_w, qa_h = 1024, 1024
    qa_sprites = make_checkerboard(qa_w, qa_h, 16)
    draw_qa = ImageDraw.Draw(qa_sprites)
    positions = [("idle", 0, 0), ("typing", 512, 0), ("overload", 0, 512), ("token_out", 512, 512)]
    for name, ox, oy in positions:
        thumb = cleaned_sheets[name].resize((512, 512), Image.Resampling.LANCZOS)
        qa_sprites.alpha_composite(thumb, (ox, oy))
        draw_qa.rectangle([ox + 6, oy + 6, ox + 110, oy + 28], fill=(24, 16, 48, 210))
        draw_qa.text((ox + 12, oy + 11), name.upper(), fill=(255, 255, 255, 255))
    qa_sp_path = os.path.join(OUT_DIR, "qa_sprites_check.png")
    qa_sprites.save(qa_sp_path, "PNG")
    print(f"Saved QA sheet: {qa_sp_path}")

    # Visual QA 2: Frame 0 of home-light.webp and home-dark.webp stacked vertically
    qa_home = Image.new("RGB", (640, 720))
    qa_home.paste(home_l0, (0, 0))
    qa_home.paste(home_d0, (0, 360))
    qa_hp_path = os.path.join(OUT_DIR, "qa_home_check.png")
    qa_home.save(qa_hp_path, "PNG")
    print(f"Saved QA home check: {qa_hp_path}")


if __name__ == "__main__":
    main()
