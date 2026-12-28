"""
Prepare 2x2 sprite sheet assets for any desktop pet form (e.g., codex).

Usage:
    python prepare_form_assets.py --form codex [--bg auto|black|white|none] [--input <dir>]

Auto-discovers raw sprite files in assets/forms/<form>/raw/ (or --input) matching
the canonical slot names with optional _raw/_sheet suffix and .png/.jpg/.jpeg/.webp.
Outputs:
  - 1024x1024 PNGs -> assets/forms/<form>/sprites_1024/<file>
  - 512x512 PNGs   -> assets/forms/<form>/sprites_512/<file>
  - QA contact sheet -> assets/forms/<form>/qa_sprites.png
"""
from __future__ import annotations

import argparse
import json
import os
import re
from collections import deque
from PIL import Image, ImageDraw

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FORMS_DIR = os.path.join(ROOT_DIR, "assets", "forms")

DEFAULT_FILES = {
    "idle": "idle_sheet.png",
    "typing": "typing_sheet.png",
    "overload": "overload_sheet.png",
    "tokenOut": "token_out_sheet.png",
    "thinking": "thinking_sheet.png",
    "tool": "tool_sheet.png",
    "approval": "approval_sheet.png",
    "done": "done_sheet.png",
    "petting": "petting_sheet.png",
    "eating": "eating_sheet.png",
    "fileEating": "file_eating_sheet.png",
    "slacking": "slacking_sheet.png",
    "sleepy": "sleepy_sheet.png",
    "transform": "transform_sheet.png",
}

SLOT_ALIASES = {
    "idle": "idle",
    "typing": "typing",
    "overload": "overload",
    "tokenout": "tokenOut",
    "token_out": "tokenOut",
    "thinking": "thinking",
    "tool": "tool",
    "approval": "approval",
    "done": "done",
    "petting": "petting",
    "eating": "eating",
    "fileeating": "fileEating",
    "file_eating": "fileEating",
    "slacking": "slacking",
    "sleepy": "sleepy",
    "transform": "transform",
    "morph": "transform",
    "dressup": "transform",
    "dress_up": "transform",
    "change": "transform",
    "swap": "transform",
    "huanzhuang": "transform",
    "换装": "transform",
}

ALLOWED_EXTS = (".png", ".jpg", ".jpeg", ".webp")


def remove_black_bg_preserve_glow(img_rgb: Image.Image) -> tuple[Image.Image, dict]:
    """Remove solid outer black bg, smoothly un-premultiply radial outer glows
    (e.g., starburst rays / holographic cyan & gold halos), remove enclosed
    pure-black holes, and clean neutral dark edge mattes."""
    rgba = img_rgb.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_pure_dark(r, g, b):
        return max(r, g, b) < 34

    def is_outer_glow(r, g, b):
        mx = max(r, g, b)
        mn = min(r, g, b)
        # Never enter solid white sticker outlines
        if r > 195 and g > 195 and b > 195:
            return False
        # Soft outer glow / dark ray region fading into black
        return mx < 125 and mn < 105

    def is_dark(r, g, b):
        return r < 42 and g < 42 and b < 42

    visited = bytearray(w * h)
    q = deque()

    # 1a. Outer pure-dark BFS from all 4 edges
    for x in range(w):
        for y in (0, h - 1):
            if is_pure_dark(*px[x, y][:3]):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if is_pure_dark(*px[x, y][:3]):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))

    border_seeds = deque()
    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if not visited[nidx]:
                    nr, ng, nb = px[nx, ny][:3]
                    if is_pure_dark(nr, ng, nb):
                        visited[nidx] = 1
                        q.append((nx, ny))
                    elif is_outer_glow(nr, ng, nb):
                        border_seeds.append((nx, ny))

    outer_removed = sum(visited)

    # 1b. Soft outer-glow BFS seeded from boundary of cleared pixels
    glow_visited = bytearray(w * h)
    gq = deque()
    for sx, sy in border_seeds:
        sidx = sy * w + sx
        if not visited[sidx] and not glow_visited[sidx]:
            glow_visited[sidx] = 1
            gq.append((sx, sy))

    outer_glow_feathered = 0
    while gq:
        x, y = gq.popleft()
        r, g, b, a = px[x, y]
        if a == 0:
            continue
        mx = max(r, g, b)
        if mx <= 22:
            px[x, y] = (0, 0, 0, 0)
            visited[y * w + x] = 1
            outer_removed += 1
        else:
            alpha = min(255, int(((mx - 20) / 140.0) * 255))
            scale = 255.0 / max(1, mx)
            nr = min(255, int(r * scale))
            ng = min(255, int(g * scale))
            nb = min(255, int(b * scale))
            px[x, y] = (nr, ng, nb, alpha)
            outer_glow_feathered += 1
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if not visited[nidx] and not glow_visited[nidx]:
                    if is_outer_glow(*px[nx, ny][:3]):
                        glow_visited[nidx] = 1
                        gq.append((nx, ny))

    # 2. Enclosed pure-black holes inside hair/arms/tail loops
    seen = bytearray(w * h)
    holes_removed = 0
    hole_pixels = 0
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if visited[idx] or glow_visited[idx] or seen[idx]:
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
                        if not visited[nidx] and not glow_visited[nidx] and not seen[nidx]:
                            nr, ng, nb, na = px[nx, ny]
                            if na > 0 and is_dark(nr, ng, nb):
                                seen[nidx] = 1
                                cq.append((nx, ny))
            if has_pure_black:
                holes_removed += 1
                hole_pixels += len(pts)
                for cx, cy in pts:
                    px[cx, cy] = (0, 0, 0, 0)
                    visited[cy * w + cx] = 1

    # 3. Two-pass edge anti-alias matte cleanup on white sticker outer edges
    matte_cleaned = 0
    glow_feathered = 0
    for _ in range(2):
        updates = []
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a == 0 or glow_visited[y * w + x]:
                    continue
                mx = max(r, g, b)
                mn = min(r, g, b)
                is_neutral_edge = (mx - mn) < 28 and mx < 235
                is_dark_glow = (mx - mn) >= 28 and mx < 95
                if not is_neutral_edge and not is_dark_glow:
                    continue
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
                if not adj_trans:
                    continue
                if is_neutral_edge:
                    avg = (r + g + b) / 3.0
                    if avg < 70:
                        updates.append((x, y, (0, 0, 0, 0)))
                    else:
                        new_a = min(255, int(avg / 235.0 * 255))
                        updates.append((x, y, (255, 255, 255, new_a)))
                    matte_cleaned += 1
                else:
                    scale = 255.0 / max(1, mx)
                    nr = min(255, int(r * scale))
                    ng = min(255, int(g * scale))
                    nb = min(255, int(b * scale))
                    new_a = min(255, int(mx / 95.0 * 255))
                    updates.append((x, y, (nr, ng, nb, new_a)))
                    glow_feathered += 1
        for x, y, val in updates:
            px[x, y] = val

    return rgba, {
        "outer_removed": outer_removed,
        "outer_glow_feathered": outer_glow_feathered,
        "holes_removed": holes_removed,
        "hole_pixels": hole_pixels,
        "matte_cleaned": matte_cleaned,
        "glow_feathered": glow_feathered,
    }


def remove_white_bg_edge_bfs(img_rgb: Image.Image) -> tuple[Image.Image, dict]:
    """Remove solid outer white background via edge BFS flood fill."""
    rgba = img_rgb.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_white(r, g, b):
        return r > 232 and g > 232 and b > 232 and (max(r, g, b) - min(r, g, b)) < 28

    visited = bytearray(w * h)
    q = deque()

    for x in range(w):
        for y in (0, h - 1):
            if is_white(*px[x, y][:3]):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if is_white(*px[x, y][:3]):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))

    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        if x > 0 and not visited[y * w + x - 1] and is_white(*px[x - 1, y][:3]):
            visited[y * w + x - 1] = 1
            q.append((x - 1, y))
        if x < w - 1 and not visited[y * w + x + 1] and is_white(*px[x + 1, y][:3]):
            visited[y * w + x + 1] = 1
            q.append((x + 1, y))
        if y > 0 and not visited[(y - 1) * w + x] and is_white(*px[x, y - 1][:3]):
            visited[(y - 1) * w + x] = 1
            q.append((x, y - 1))
        if y < h - 1 and not visited[(y + 1) * w + x] and is_white(*px[x, y + 1][:3]):
            visited[(y + 1) * w + x] = 1
            q.append((x, y + 1))

    return rgba, {"outer_removed": sum(visited)}


def detect_bg_mode(im: Image.Image) -> str:
    rgba = im.convert("RGBA")
    w, h = rgba.size
    corners = [
        rgba.getpixel((0, 0)),
        rgba.getpixel((w - 1, 0)),
        rgba.getpixel((0, h - 1)),
        rgba.getpixel((w - 1, h - 1)),
    ]
    if all(c[3] < 24 for c in corners):
        return "none"
    if all(c[0] < 45 and c[1] < 45 and c[2] < 45 for c in corners):
        return "black"
    if all(c[0] > 232 and c[1] > 232 and c[2] > 232 and (max(c[:3]) - min(c[:3])) < 28 for c in corners):
        return "white"
    return "none"


def make_checkerboard(w: int, h: int, cell: int = 16) -> Image.Image:
    img = Image.new("RGBA", (w, h))
    d = ImageDraw.Draw(img)
    c1 = (54, 72, 82, 255)
    c2 = (82, 108, 120, 255)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            d.rectangle(
                [x, y, x + cell - 1, y + cell - 1],
                fill=c1 if ((x // cell) + (y // cell)) % 2 == 0 else c2,
            )
    return img


def match_slot_name(filename: str) -> str | None:
    stem, ext = os.path.splitext(filename)
    if ext.lower() not in ALLOWED_EXTS:
        return None
    norm = stem.lower()
    norm = re.sub(r"(_raw|_sheet|-raw|-sheet)$", "", norm)
    if norm in SLOT_ALIASES:
        return SLOT_ALIASES[norm]
    compact = norm.replace("_", "").replace("-", "")
    for alias, slot in SLOT_ALIASES.items():
        if compact == alias.replace("_", ""):
            return slot
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare 2x2 sprite sheets for a desktop pet form.")
    parser.add_argument("--form", required=True, help="Form ID under assets/forms/<form> (e.g. codex)")
    parser.add_argument("--bg", choices=["auto", "black", "white", "none"], default="auto", help="Background removal mode")
    parser.add_argument("--input", dest="input_dir", default=None, help="Optional raw input directory")
    parser.add_argument("--slot", dest="only_slot", default=None, help="Optional single slot filter (e.g. transform)")
    args = parser.parse_args()

    form_id = args.form.strip().lower()
    if not re.fullmatch(r"[a-z0-9_-]+", form_id):
        raise SystemExit(f"Invalid form id: {form_id}")

    if form_id == "antigravity":
        form_dir = os.path.join(ROOT_DIR, "assets")
        input_dir = args.input_dir or os.path.join(form_dir, "raw")
        out_512 = os.path.join(form_dir, "sprites_512")
        out_1024 = form_dir
        qa_filename = "qa_antigravity_extra.png"
    else:
        form_dir = os.path.join(FORMS_DIR, form_id)
        input_dir = args.input_dir or os.path.join(form_dir, "raw")
        out_512 = os.path.join(form_dir, "sprites_512")
        out_1024 = os.path.join(form_dir, "sprites_1024")
        qa_filename = "qa_sprites.png"
    os.makedirs(out_512, exist_ok=True)
    os.makedirs(out_1024, exist_ok=True)

    only_slot = None
    if args.only_slot:
        only_slot = SLOT_ALIASES.get(args.only_slot.strip().lower().replace("-", "_"), args.only_slot.strip())
        if only_slot not in DEFAULT_FILES:
            raise SystemExit(f"Unknown slot: {args.only_slot}")

    file_map = dict(DEFAULT_FILES)
    manifest_path = os.path.join(form_dir, "form.json")
    if os.path.isfile(manifest_path):
        with open(manifest_path, "r", encoding="utf-8-sig") as f:
            meta = json.load(f)
            if isinstance(meta.get("files"), dict):
                file_map.update(meta["files"])

    if not os.path.isdir(input_dir):
        print(f"Input directory does not exist: {input_dir}")
        return

    found: dict[str, str] = {}
    for name in sorted(os.listdir(input_dir)):
        full = os.path.join(input_dir, name)
        if not os.path.isfile(full):
            continue
        slot = match_slot_name(name)
        if slot and (only_slot is None or slot == only_slot):
            found[slot] = full

    if not found:
        print(f"No matching sprite files found in: {input_dir}")
        print(f"Expected names (optional _raw/_sheet suffix, {ALLOWED_EXTS}): {list(file_map.keys())}")
        return

    qa_thumbs = []
    for slot in [k for k in DEFAULT_FILES.keys() if k in found]:
        src_path = found[slot]
        im = Image.open(src_path)
        mode = detect_bg_mode(im) if args.bg == "auto" else args.bg
        if mode == "black":
            cleaned, stats = remove_black_bg_preserve_glow(im)
            print(f"[{slot:8s}] black-bg cleaned ({os.path.basename(src_path)}): {stats}")
        elif mode == "white":
            cleaned, stats = remove_white_bg_edge_bfs(im)
            print(f"[{slot:8s}] white-bg cleaned ({os.path.basename(src_path)}): {stats}")
        else:
            cleaned = im.convert("RGBA")
            print(f"[{slot:8s}] kept native alpha ({os.path.basename(src_path)}, {cleaned.size[0]}x{cleaned.size[1]})")

        out_name = file_map.get(slot, f"{slot}_sheet.png")
        s1024 = cleaned.resize((1024, 1024), Image.Resampling.LANCZOS)
        p1024 = os.path.join(out_1024, out_name)
        s1024.save(p1024, "PNG", optimize=True)

        s512 = cleaned.resize((512, 512), Image.Resampling.LANCZOS)
        p512 = os.path.join(out_512, out_name)
        s512.save(p512, "PNG", optimize=True)
        print(f"  -> {out_name} 1024={os.path.getsize(p1024):,}B | 512={os.path.getsize(p512):,}B")
        qa_thumbs.append((slot, s512))

    # Build QA contact sheet (up to 4 columns)
    cols = min(4, max(1, len(qa_thumbs)))
    rows = (len(qa_thumbs) + cols - 1) // cols
    cell = 384
    qa = make_checkerboard(cell * cols, cell * rows, 16)
    d = ImageDraw.Draw(qa)
    for idx, (slot, thumb) in enumerate(qa_thumbs):
        col = idx % cols
        row = idx // cols
        ox, oy = col * cell, row * cell
        t = thumb.resize((cell, cell), Image.Resampling.LANCZOS)
        qa.alpha_composite(t, (ox, oy))
        d.rectangle([ox + 6, oy + 6, ox + 124, oy + 28], fill=(10, 28, 36, 220))
        d.text((ox + 12, oy + 11), slot.upper(), fill=(255, 255, 255, 255))
    qa_path = os.path.join(form_dir, qa_filename)
    qa.save(qa_path, "PNG")
    print(f"Saved QA contact sheet: {qa_path} ({os.path.getsize(qa_path):,} B)")


if __name__ == "__main__":
    main()
