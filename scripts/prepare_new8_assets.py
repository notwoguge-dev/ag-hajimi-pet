"""
Clean and normalize the 8 new 2x2 Hajimi sprite sheets (4 native transparent PNGs
+ 4 black-background JPGs with enclosed-hole removal and colored glow preservation).
"""
from __future__ import annotations
import os
from collections import deque
from PIL import Image, ImageDraw

WORK_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(WORK_DIR, "assets", "raw")
OUT_DIR = os.path.join(WORK_DIR, "assets")
OUT_512_DIR = os.path.join(WORK_DIR, "assets", "sprites_512")

os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(OUT_512_DIR, exist_ok=True)


def remove_black_bg_preserve_glow(img_rgb: Image.Image) -> tuple[Image.Image, dict]:
    """Remove solid outer black bg, enclosed pure-black holes, neutral dark matte,
    and smoothly feather colored dark glow halos (e.g., golden lightbulb / cyan aura)."""
    rgba = img_rgb.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_dark(r, g, b):
        return r < 42 and g < 42 and b < 42

    visited = bytearray(w * h)
    q = deque()

    # 1. Edge BFS flood-fill for outer black background
    for x in range(w):
        for y in (0, h - 1):
            if is_dark(*px[x, y][:3]):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if is_dark(*px[x, y][:3]):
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

    # 2. Enclosed pure-black holes inside sticker outlines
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

    # 3. Two-pass edge anti-alias matte cleanup + colored glow feathering
    matte_cleaned = 0
    glow_feathered = 0
    for _ in range(2):
        updates = []
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a == 0:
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
                    # Preserve colored glow hue (e.g., golden bulb halo / cyan aura)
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
        "holes_removed": holes_removed,
        "hole_pixels": hole_pixels,
        "matte_cleaned": matte_cleaned,
        "glow_feathered": glow_feathered,
    }


def make_checkerboard(w: int, h: int, cell: int = 16) -> Image.Image:
    img = Image.new("RGBA", (w, h))
    d = ImageDraw.Draw(img)
    c1 = (88, 78, 114, 255)
    c2 = (126, 116, 152, 255)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            d.rectangle([x, y, x + cell - 1, y + cell - 1], fill=c1 if ((x // cell) + (y // cell)) % 2 == 0 else c2)
    return img


def main() -> None:
    specs = [
        ("thinking", "thinking_raw.jpg", True),
        ("tool", "tool_raw.jpg", True),
        ("approval", "approval_raw.jpg", True),
        ("done", "done_raw.png", False),
        ("petting", "petting_raw.png", False),
        ("eating", "eating_raw.png", False),
        ("slacking", "slacking_raw.jpg", True),
        ("sleepy", "sleepy_raw.png", False),
    ]

    qa_thumbs = []
    for name, raw_file, clean_black in specs:
        src_path = os.path.join(RAW_DIR, raw_file)
        im = Image.open(src_path)
        if clean_black:
            cleaned, stats = remove_black_bg_preserve_glow(im)
            print(f"[{name:8s}] black-bg cleaned: {stats}")
        else:
            cleaned = im.convert("RGBA")
            print(f"[{name:8s}] kept native alpha PNG ({cleaned.size[0]}x{cleaned.size[1]})")

        s1024 = cleaned.resize((1024, 1024), Image.Resampling.LANCZOS)
        p1024 = os.path.join(OUT_DIR, f"{name}_sheet.png")
        s1024.save(p1024, "PNG", optimize=True)

        s512 = cleaned.resize((512, 512), Image.Resampling.LANCZOS)
        p512 = os.path.join(OUT_512_DIR, f"{name}_sheet.png")
        s512.save(p512, "PNG", optimize=True)
        print(f"  -> {name}_sheet.png 1024={os.path.getsize(p1024):,}B | 512={os.path.getsize(p512):,}B")
        qa_thumbs.append((name, s512))

    # Build 2x4 checkerboard contact sheet (1536x768)
    cell = 384
    qa = make_checkerboard(cell * 4, cell * 2, 16)
    d = ImageDraw.Draw(qa)
    for idx, (name, thumb) in enumerate(qa_thumbs):
        col = idx % 4
        row = idx // 4
        ox, oy = col * cell, row * cell
        t = thumb.resize((cell, cell), Image.Resampling.LANCZOS)
        qa.alpha_composite(t, (ox, oy))
        d.rectangle([ox + 6, oy + 6, ox + 112, oy + 28], fill=(22, 14, 44, 215))
        d.text((ox + 12, oy + 11), name.upper(), fill=(255, 255, 255, 255))
    qa_path = os.path.join(OUT_DIR, "qa_new8_sprites.png")
    qa.save(qa_path, "PNG")
    print(f"Saved QA contact sheet: {qa_path} ({os.path.getsize(qa_path):,} B)")


if __name__ == "__main__":
    main()
