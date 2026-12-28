"""
Generate 60 FPS native-SMIL animated Starry Cosmos SVG chat wallpapers and
reading-column eye-care SVGs for Hajimi Starry Theme v3.1 (leaves home-*.webp untouched).
Uses native SVG <animateTransform> and <animate> so animations run smoothly at
60 FPS inside Chromium <img src="data:image/svg+xml,..."> regardless of CSS
transform or Windows ClientAreaAnimation settings.
"""
from __future__ import annotations
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import prepare_assets as pa
from PIL import Image

PLUGIN_ASSETS = os.path.join(os.path.expanduser("~"), ".gemini", "config", "plugins", "hajimi-starry-theme", "assets")


def star4(cx: float, cy: float, r: float) -> str:
    """Return crisp 4-point pixel star path centered at (cx, cy)."""
    w = max(1.2, r * 0.34)
    return (
        f"M{cx - w:.1f} {cy - r:.1f}h{w * 2:.1f}v{r - w:.1f}h{r - w:.1f}"
        f"v{w * 2:.1f}h-{r - w:.1f}v{r - w:.1f}h-{w * 2:.1f}v-{r - w:.1f}"
        f"h-{r - w:.1f}v-{w * 2:.1f}h{r - w:.1f}z"
    )


def build_chat_svg(
    *,
    bg: str,
    dot_color: str,
    dot_opacity: float,
    dot_step: int,
    nebula1: str,
    nebula2: str,
    nebula3: str,
    neb_op1: float,
    neb_op2: float,
    neb_op3: float,
    veil_op: float,
    const_color: str,
    const_op: float,
    shooters: list[tuple],
    risers: list[tuple],
    twinklers: list[tuple],
    eyecare: bool = False,
) -> str:
    comet_defs = []
    comet_nodes = []
    for i, (sx, sy, length, color, dur, begin, peak_op, dx, dy) in enumerate(shooters):
        gid = f"cm{i}"
        comet_defs.append(
            f'    <linearGradient id="{gid}" x1="0%" y1="0%" x2="100%" y2="0%">'
            f'<stop offset="0%" stop-color="{color}" stop-opacity="0"/>'
            f'<stop offset="66%" stop-color="{color}" stop-opacity="0.72"/>'
            f'<stop offset="100%" stop-color="#FFFFFF" stop-opacity="1"/>'
            f"</linearGradient>"
        )
        comet_nodes.append(
            f'    <g opacity="0">'
            f'<rect x="{sx - length}" y="{sy - 1.6}" width="{length}" height="3.2" rx="1.6" fill="url(#{gid})" transform="rotate(26 {sx} {sy})"/>'
            f'<circle cx="{sx}" cy="{sy}" r="3.4" fill="{color}" fill-opacity="0.95"/>'
            f'<circle cx="{sx}" cy="{sy}" r="1.5" fill="#FFFFFF"/>'
            f'<animateTransform attributeName="transform" type="translate" '
            f'values="0 0; {dx} {dy}; {dx + 24} {dy + 12}; {dx + 24} {dy + 12}" '
            f'keyTimes="0; 0.36; 0.44; 1" dur="{dur}s" begin="{begin}s" repeatCount="indefinite"/>'
            f'<animate attributeName="opacity" '
            f'values="0; {peak_op:.2f}; {peak_op * 0.85:.2f}; 0; 0" '
            f'keyTimes="0; 0.06; 0.32; 0.44; 1" dur="{dur}s" begin="{begin}s" repeatCount="indefinite"/>'
            f"</g>"
        )

    riser_nodes = []
    for i, (cx, cy, r, color, dur, begin, peak_op, rise_px) in enumerate(risers):
        riser_nodes.append(
            f'    <g opacity="0">'
            f'<path d="{star4(cx, cy, r)}" fill="{color}"/>'
            f'<animateTransform attributeName="transform" type="translate" '
            f'values="0 0; 0 -{rise_px}" dur="{dur}s" begin="{begin}s" repeatCount="indefinite"/>'
            f'<animate attributeName="opacity" '
            f'values="0; {peak_op:.2f}; {peak_op * 0.9:.2f}; 0" '
            f'keyTimes="0; 0.18; 0.78; 1" dur="{dur}s" begin="{begin}s" repeatCount="indefinite"/>'
            f"</g>"
        )

    tw_nodes = []
    tw_dur_a = 4.6 if eyecare else 3.0
    tw_dur_b = 5.6 if eyecare else 3.8
    for i, (cx, cy, r, color, peak_op) in enumerate(twinklers):
        d = tw_dur_a if i % 2 == 0 else tw_dur_b
        b = (i * 0.55) % d
        vals = f"{peak_op * 0.22:.2f}; {peak_op:.2f}; {peak_op * 0.22:.2f}"
        tw_nodes.append(
            f'    <path d="{star4(cx, cy, r)}" fill="{color}" opacity="{peak_op:.2f}">'
            f'<animate attributeName="opacity" values="{vals}" dur="{d:.1f}s" begin="{b:.2f}s" repeatCount="indefinite"/>'
            f"</path>"
        )

    neb_d1 = 14 if eyecare else 10
    neb_d2 = 16 if eyecare else 12
    neb_d3 = 18 if eyecare else 14

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" width="1440" height="900" preserveAspectRatio="xMidYMid slice">
  <defs>
    <pattern id="hjDots" width="{dot_step}" height="{dot_step}" patternUnits="userSpaceOnUse">
      <circle cx="{dot_step / 2:.1f}" cy="{dot_step / 2:.1f}" r="1.2" fill="{dot_color}" fill-opacity="{dot_opacity:.3f}"/>
    </pattern>
    <radialGradient id="nb1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="{nebula1}" stop-opacity="{neb_op1:.3f}"/>
      <stop offset="100%" stop-color="{bg}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="nb2" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="{nebula2}" stop-opacity="{neb_op2:.3f}"/>
      <stop offset="100%" stop-color="{bg}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="nb3" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="{nebula3}" stop-opacity="{neb_op3:.3f}"/>
      <stop offset="100%" stop-color="{bg}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="readVeil" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="{bg}" stop-opacity="0"/>
      <stop offset="20%" stop-color="{bg}" stop-opacity="{veil_op * 0.42:.2f}"/>
      <stop offset="30%" stop-color="{bg}" stop-opacity="{veil_op:.2f}"/>
      <stop offset="70%" stop-color="{bg}" stop-opacity="{veil_op:.2f}"/>
      <stop offset="80%" stop-color="{bg}" stop-opacity="{veil_op * 0.42:.2f}"/>
      <stop offset="100%" stop-color="{bg}" stop-opacity="0"/>
    </linearGradient>
{chr(10).join(comet_defs)}
  </defs>

  <rect width="1440" height="900" fill="{bg}"/>

  <!-- Breathing cosmic aurora nebulae (native SMIL) -->
  <ellipse cx="270" cy="185" rx="350" ry="265" fill="url(#nb1)">
    <animateTransform attributeName="transform" type="translate" values="0 0; 65 42; 0 0" dur="{neb_d1}s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0.55; 1; 0.55" dur="{neb_d1}s" repeatCount="indefinite"/>
  </ellipse>
  <ellipse cx="1165" cy="720" rx="380" ry="290" fill="url(#nb2)">
    <animateTransform attributeName="transform" type="translate" values="0 0; -68 -46; 0 0" dur="{neb_d2}s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0.5; 1; 0.5" dur="{neb_d2}s" repeatCount="indefinite"/>
  </ellipse>
  <ellipse cx="720" cy="90" rx="430" ry="195" fill="url(#nb3)">
    <animateTransform attributeName="transform" type="translate" values="-40 0; 40 24; -40 0" dur="{neb_d3}s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0.48; 0.96; 0.48" dur="{neb_d3}s" repeatCount="indefinite"/>
  </ellipse>

  <!-- Ultra-soft sparse polka dots -->
  <rect width="1440" height="900" fill="url(#hjDots)"/>

  <!-- Pulsing constellations inside 1000x800-safe framing zone -->
  <g opacity="{const_op:.2f}">
    <animate attributeName="opacity" values="{const_op * 0.35:.2f}; {const_op:.2f}; {const_op * 0.35:.2f}" dur="5.2s" repeatCount="indefinite"/>
    <g stroke="{const_color}" stroke-width="1.2" stroke-linecap="round" fill="none">
      <polyline points="178,128 232,96 282,146 228,200 178,128"/>
      <line x1="282" y1="146" x2="328" y2="118"/>
      <polyline points="1116,718 1178,682 1236,734 1198,798 1140,774"/>
    </g>
    <g fill="{const_color}">
      <circle cx="178" cy="128" r="2.2"/><circle cx="232" cy="96" r="2.6"/><circle cx="282" cy="146" r="2"/><circle cx="228" cy="200" r="2"/><circle cx="328" cy="118" r="1.8"/>
      <circle cx="1116" cy="718" r="2"/><circle cx="1178" cy="682" r="2.6"/><circle cx="1236" cy="734" r="2.2"/><circle cx="1198" cy="798" r="2"/><circle cx="1140" cy="774" r="1.8"/>
    </g>
  </g>

  <!-- Twinkling pixel micro-stars -->
  <g>
{chr(10).join(tw_nodes)}
  </g>

  <!-- Rising floating 4-point pixel stars -->
  <g>
{chr(10).join(riser_nodes)}
  </g>

  <!-- Frequent diagonal pixel shooting stars -->
  <g>
{chr(10).join(comet_nodes)}
  </g>

  <!-- Soft central reading-zone veil so prose & code remain effortless to read -->
  <rect width="1440" height="900" fill="url(#readVeil)"/>
</svg>
"""


def build_eyecare_col_svg(bg: str, rail1: str, rail2: str, veil_alpha: float) -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000" preserveAspectRatio="none">
  <defs>
    <linearGradient id="ecVeil" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="{rail1}" stop-opacity="0.16"/>
      <stop offset="0.6%" stop-color="{rail2}" stop-opacity="0.09"/>
      <stop offset="2%" stop-color="{bg}" stop-opacity="0.40"/>
      <stop offset="6%" stop-color="{bg}" stop-opacity="{veil_alpha:.2f}"/>
      <stop offset="94%" stop-color="{bg}" stop-opacity="{veil_alpha:.2f}"/>
      <stop offset="98%" stop-color="{bg}" stop-opacity="0.40"/>
      <stop offset="99.4%" stop-color="{rail2}" stop-opacity="0.09"/>
      <stop offset="100%" stop-color="{rail1}" stop-opacity="0.16"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="1000" fill="url(#ecVeil)"/>
</svg>
"""


def build_col_pet_svgs() -> None:
    """Create col-light.svg & col-dark.svg using native SMIL so Hajimi waves smoothly everywhere."""
    import io, base64
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    idle = Image.open(os.path.join(repo_root, "assets", "idle_sheet.png")).convert("RGBA")
    frames = pa.slice_frames_aligned(idle, out_size=144)
    b64_frames = []
    for fr in frames:
        q = fr.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        buf = io.BytesIO()
        q.save(buf, format="PNG", optimize=True)
        b64_frames.append(base64.b64encode(buf.getvalue()).decode("ascii"))

    key_vals = [
        "1;0;0;0;1",
        "0;1;0;0;0",
        "0;0;1;0;0",
        "0;0;0;1;0",
    ]
    for name, is_dark in [("col-light.svg", False), ("col-dark.svg", True)]:
        rail_outer = "#A78BFA"
        rail_mid = "#FF4DA6"
        rail_right = "#67E8F9" if is_dark else "#FF4DA6"
        bg_clear = "#121120" if is_dark else "#F9F0FF"
        halo_color = "#A78BFA" if is_dark else "#FFFFFF"
        halo_opacity = "0.18" if is_dark else "0.34"
        star1 = "#FFC845"
        star2 = "#67E8F9" if is_dark else "#FF4DA6"
        shadow_op = "0.28" if is_dark else "0.14"

        imgs = []
        for i, b in enumerate(b64_frames):
            init_op = "1" if i == 0 else "0"
            imgs.append(
                f'      <image x="6" y="718" width="68" height="68" opacity="{init_op}" '
                f'href="data:image/png;base64,{b}" style="image-rendering:pixelated">'
                f'<animate attributeName="opacity" calcMode="discrete" values="{key_vals[i]}" '
                f'keyTimes="0;0.25;0.5;0.75;1" dur="0.96s" repeatCount="indefinite"/>'
                f"</image>"
            )

        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 900" width="800" height="900" preserveAspectRatio="xMinYMax meet">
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
  </defs>
  <rect width="800" height="900" fill="url(#hjColRail)"/>
  <g opacity="0.90">
    <ellipse cx="40" cy="754" rx="38" ry="34" fill="url(#hjHalo)"/>
    <ellipse cx="40" cy="786" rx="18" ry="3.5" fill="#2D1B54" fill-opacity="{shadow_op}"/>
    <g>
      <animateTransform attributeName="transform" type="translate" values="0 0; 0 -2.5; 0 0" dur="1.92s" repeatCount="indefinite"/>
{chr(10).join(imgs)}
    </g>
    <path d="M9 722h2v4h4v2h-4v4h-2v-4h-4v-2h4z" fill="{star1}">
      <animate attributeName="opacity" values="0.3; 1; 0.3" dur="2.1s" repeatCount="indefinite"/>
    </path>
    <path d="M71 731h1.5v3h3v1.5h-3v3h-1.5v-3h-3v-1.5h3z" fill="{star2}">
      <animate attributeName="opacity" values="1; 0.3; 1" dur="2.5s" repeatCount="indefinite"/>
    </path>
  </g>
</svg>
"""
        write_svg(name, svg)


def write_svg(name: str, content: str) -> None:
    p = os.path.join(PLUGIN_ASSETS, name)
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        f.write(content)
    print(f"Saved {name} ({os.path.getsize(p):,} B)")


def main() -> None:
    write_svg(
        "chat-dark.svg",
        build_chat_svg(
            bg="#121120",
            dot_color="#A78BFA",
            dot_opacity=0.055,
            dot_step=28,
            nebula1="#A78BFA",
            nebula2="#FF4DA6",
            nebula3="#67E8F9",
            neb_op1=0.28,
            neb_op2=0.24,
            neb_op3=0.20,
            veil_op=0.46,
            const_color="#C4B5FD",
            const_op=0.38,
            shooters=[
                (190, 56, 128, "#FFC845", 4.4, 0.0, 0.95, 360, 176),
                (520, 32, 118, "#67E8F9", 5.2, 1.2, 0.92, 340, 166),
                (960, 62, 122, "#FF4DA6", 5.8, 2.4, 0.90, 350, 171),
                (210, 320, 110, "#C4B5FD", 6.4, 0.7, 0.88, 320, 156),
                (1020, 420, 116, "#FFC845", 7.0, 3.2, 0.90, 310, 151),
                (180, 610, 108, "#67E8F9", 7.6, 4.4, 0.86, 320, 156),
            ],
            risers=[
                (186, 760, 8.2, "#FFC845", 6.2, 0.0, 0.88, 280),
                (252, 830, 6.8, "#67E8F9", 7.4, 1.4, 0.82, 310),
                (318, 690, 5.8, "#FF4DA6", 8.0, 2.8, 0.76, 260),
                (218, 490, 6.4, "#C4B5FD", 8.6, 0.6, 0.78, 270),
                (288, 380, 5.2, "#FFC845", 7.0, 3.8, 0.76, 230),
                (152, 620, 6.8, "#A78BFA", 9.6, 2.1, 0.74, 280),
                (342, 840, 5.5, "#67E8F9", 9.2, 4.5, 0.72, 260),
                (1124, 820, 7.8, "#67E8F9", 6.4, 0.4, 0.86, 290),
                (1196, 740, 6.8, "#FFC845", 7.6, 1.9, 0.82, 270),
                (1258, 640, 6.0, "#FF4DA6", 7.2, 3.2, 0.78, 250),
                (1148, 460, 6.2, "#C4B5FD", 8.8, 1.1, 0.76, 260),
                (1228, 370, 5.4, "#67E8F9", 8.2, 4.1, 0.74, 230),
                (1284, 830, 7.0, "#A78BFA", 9.8, 2.6, 0.76, 300),
                (1088, 790, 5.2, "#FFC845", 9.0, 4.9, 0.72, 240),
            ],
            twinklers=[
                (198, 252, 5.4, "#FFC845", 0.78),
                (302, 326, 4.4, "#67E8F9", 0.72),
                (172, 588, 4.8, "#C4B5FD", 0.72),
                (278, 774, 5.6, "#FF4DA6", 0.74),
                (1134, 254, 5.0, "#C4B5FD", 0.74),
                (1248, 318, 5.6, "#FFC845", 0.78),
                (1152, 566, 4.4, "#67E8F9", 0.72),
                (1262, 764, 5.0, "#FF4DA6", 0.74),
            ],
            eyecare=False,
        ),
    )

    write_svg(
        "chat-light.svg",
        build_chat_svg(
            bg="#F9F0FF",
            dot_color="#A78BFA",
            dot_opacity=0.10,
            dot_step=28,
            nebula1="#C4B5FD",
            nebula2="#F9A8D4",
            nebula3="#67E8F9",
            neb_op1=0.28,
            neb_op2=0.22,
            neb_op3=0.20,
            veil_op=0.44,
            const_color="#8B5CF6",
            const_op=0.36,
            shooters=[
                (190, 62, 120, "#FF4DA6", 4.8, 0.2, 0.80, 350, 171),
                (530, 38, 114, "#7C3AED", 5.6, 1.5, 0.76, 335, 164),
                (960, 68, 116, "#06B6D4", 6.2, 2.8, 0.76, 345, 168),
                (210, 330, 104, "#F59E0B", 6.8, 0.9, 0.72, 315, 154),
                (1020, 430, 110, "#FF4DA6", 7.4, 3.6, 0.74, 305, 149),
                (180, 620, 102, "#7C3AED", 8.0, 4.9, 0.70, 310, 151),
            ],
            risers=[
                (186, 760, 7.8, "#FF4DA6", 6.6, 0.0, 0.76, 275),
                (252, 830, 6.4, "#7C3AED", 7.8, 1.5, 0.70, 295),
                (318, 690, 5.4, "#F59E0B", 8.4, 3.0, 0.68, 250),
                (218, 490, 6.0, "#06B6D4", 9.0, 0.7, 0.70, 265),
                (288, 380, 5.0, "#FF4DA6", 7.4, 4.0, 0.68, 225),
                (152, 620, 6.2, "#7C3AED", 10.0, 2.3, 0.66, 270),
                (342, 840, 5.2, "#06B6D4", 9.4, 4.8, 0.64, 250),
                (1124, 820, 7.4, "#06B6D4", 6.8, 0.5, 0.76, 285),
                (1196, 740, 6.4, "#FF4DA6", 8.0, 2.0, 0.72, 260),
                (1258, 640, 5.6, "#F59E0B", 7.6, 3.5, 0.68, 245),
                (1148, 460, 6.0, "#7C3AED", 9.2, 1.2, 0.68, 250),
                (1228, 370, 5.2, "#06B6D4", 8.6, 4.4, 0.66, 225),
                (1284, 830, 6.6, "#FF4DA6", 10.2, 2.8, 0.68, 290),
                (1088, 790, 5.0, "#F59E0B", 9.4, 5.2, 0.64, 230),
            ],
            twinklers=[
                (198, 252, 5.2, "#FF4DA6", 0.68),
                (302, 326, 4.2, "#06B6D4", 0.62),
                (172, 588, 4.6, "#7C3AED", 0.62),
                (278, 774, 5.2, "#F59E0B", 0.66),
                (1134, 254, 4.8, "#7C3AED", 0.64),
                (1248, 318, 5.2, "#FF4DA6", 0.68),
                (1152, 566, 4.2, "#06B6D4", 0.62),
                (1262, 764, 4.8, "#F59E0B", 0.64),
            ],
            eyecare=False,
        ),
    )

    write_svg(
        "chat-eyecare-dark.svg",
        build_chat_svg(
            bg="#11101C",
            dot_color="#A78BFA",
            dot_opacity=0.035,
            dot_step=32,
            nebula1="#A78BFA",
            nebula2="#F48FB1",
            nebula3="#81D4FA",
            neb_op1=0.20,
            neb_op2=0.17,
            neb_op3=0.16,
            veil_op=0.60,
            const_color="#B197FC",
            const_op=0.24,
            shooters=[
                (190, 68, 98, "#FDE08D", 5.8, 0.2, 0.68, 275, 134),
                (990, 76, 94, "#93E5F8", 6.8, 2.0, 0.64, 270, 132),
                (195, 430, 88, "#C4B5FD", 7.8, 3.6, 0.58, 255, 125),
                (1030, 520, 92, "#F48FB1", 8.8, 5.2, 0.58, 255, 125),
            ],
            risers=[
                (186, 770, 6.4, "#FDE08D", 8.2, 0.2, 0.62, 250),
                (244, 650, 5.4, "#93E5F8", 9.6, 2.2, 0.58, 250),
                (292, 460, 4.8, "#C4B5FD", 9.2, 4.2, 0.52, 220),
                (158, 520, 5.2, "#F48FB1", 10.8, 1.3, 0.54, 235),
                (1148, 810, 6.2, "#93E5F8", 8.6, 0.9, 0.62, 255),
                (1218, 620, 5.4, "#FDE08D", 10.4, 3.0, 0.58, 240),
                (1272, 430, 4.8, "#F48FB1", 9.6, 5.1, 0.52, 215),
                (1118, 700, 5.2, "#B197FC", 11.4, 3.8, 0.54, 245),
            ],
            twinklers=[
                (192, 256, 4.4, "#FDE08D", 0.56),
                (288, 336, 3.8, "#93E5F8", 0.52),
                (168, 608, 4.0, "#C4B5FD", 0.50),
                (1146, 260, 4.0, "#C4B5FD", 0.54),
                (1254, 326, 4.4, "#FDE08D", 0.56),
                (1216, 750, 4.0, "#F48FB1", 0.52),
            ],
            eyecare=True,
        ),
    )

    write_svg(
        "chat-eyecare-light.svg",
        build_chat_svg(
            bg="#F6F2FA",
            dot_color="#A78BFA",
            dot_opacity=0.06,
            dot_step=32,
            nebula1="#C4B5FD",
            nebula2="#F9A8D4",
            nebula3="#67E8F9",
            neb_op1=0.20,
            neb_op2=0.16,
            neb_op3=0.15,
            veil_op=0.58,
            const_color="#7348D6",
            const_op=0.26,
            shooters=[
                (190, 72, 92, "#B8256A", 6.2, 0.4, 0.58, 270, 132),
                (995, 82, 88, "#7348D6", 7.2, 2.2, 0.54, 260, 127),
                (195, 440, 84, "#0F766E", 8.2, 4.0, 0.50, 245, 120),
                (1030, 530, 86, "#B8256A", 9.2, 5.6, 0.50, 245, 120),
            ],
            risers=[
                (186, 770, 6.0, "#B8256A", 8.6, 0.4, 0.56, 240),
                (244, 650, 5.2, "#7348D6", 10.0, 2.5, 0.52, 240),
                (292, 460, 4.6, "#0F766E", 9.6, 4.6, 0.48, 210),
                (158, 520, 5.0, "#7348D6", 11.2, 1.5, 0.50, 230),
                (1148, 810, 5.8, "#0F766E", 9.0, 1.1, 0.56, 245),
                (1218, 620, 5.2, "#B8256A", 10.8, 3.3, 0.52, 235),
                (1272, 430, 4.6, "#7348D6", 10.0, 5.4, 0.48, 210),
                (1118, 700, 5.0, "#B8256A", 12.0, 4.1, 0.50, 240),
            ],
            twinklers=[
                (192, 256, 4.2, "#B8256A", 0.50),
                (288, 336, 3.6, "#0F766E", 0.46),
                (168, 608, 3.8, "#7348D6", 0.46),
                (1146, 260, 3.8, "#7348D6", 0.48),
                (1254, 326, 4.2, "#B8256A", 0.50),
                (1216, 750, 3.8, "#0F766E", 0.46),
            ],
            eyecare=True,
        ),
    )

    write_svg("col-eyecare-dark.svg", build_eyecare_col_svg("#11101C", "#B197FC", "#93E5F8", 0.72))
    write_svg("col-eyecare-light.svg", build_eyecare_col_svg("#F6F2FA", "#7348D6", "#F472B6", 0.72))
    build_col_pet_svgs()


if __name__ == "__main__":
    main()
