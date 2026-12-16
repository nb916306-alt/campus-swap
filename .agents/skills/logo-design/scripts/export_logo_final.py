#!/usr/bin/env python3
"""Export final CampusSwap logo vector variants and PNG deliverables — standard library only.

Tool used for PNGs: this script (a small SVG rasteriser built on Python's standard library).
It handles the flat paths/gradients used by the final CampusSwap logo (no external dependencies).
"""
from __future__ import annotations

import math
import re
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / "public" / "logo"
OUT.mkdir(parents=True, exist_ok=True)

CORAL = "#E85D3F"
CORAL_L = "#F07B5F"
VIOLET = "#4F46E5"
VIOLET_L = "#938FFF"
INK = "#171615"
LIGHTINK = "#F3F1ED"


def hex_rgb(c: str) -> tuple[int, int, int]:
    c = c.lstrip("#")
    return int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16)


def pt(cx: float, cy: float, r: float, a: float) -> tuple[float, float]:
    rad = math.radians(a)
    return cx + r * math.cos(rad), cy + r * math.sin(rad)


def band(cx: float, cy: float, ro: float, ri: float, a1: float, a2: float, sweep: int) -> str:
    """Open ring band between two angles; sweep picks the direction around the circle."""
    large = 1 if abs(a2 - a1) > 180 else 0
    po1, po2 = pt(cx, cy, ro, a1), pt(cx, cy, ro, a2)
    pi2, pi1 = pt(cx, cy, ri, a2), pt(cx, cy, ri, a1)
    return (
        f"M {po1[0]:.1f} {po1[1]:.1f} A {ro} {ro} 0 {large} {sweep} {po2[0]:.1f} {po2[1]:.1f} "
        f"L {pi2[0]:.1f} {pi2[1]:.1f} A {ri} {ri} 0 {large} {1 - sweep} {pi1[0]:.1f} {pi1[1]:.1f} Z"
    )


# FINAL D GEOMETRY — two arrows chasing around an open C. Arrow A forms the outer C and arrow
# B the inner counter-arrow. Arrowheads point into the right opening; both groups can animate.
ARROW_A_BAND = band(128, 128, 88, 64, 55, 305, 1)
ARROW_A_HEAD = "M 184 46 L 148 52 L 170 79 Z"
ARROW_B_BAND = band(128, 128, 50, 34, 305, 55, 1)
ARROW_B_HEAD = "M 181 206 L 143 202 L 165 174 Z"

G_SYMBOL_ID = "cs-swap-gradient"
G_ICON_ID = "cs-icon-gradient"


def gradient_defs() -> str:
    return (
        f'    <linearGradient id="{G_SYMBOL_ID}" gradientUnits="userSpaceOnUse" '
        f'x1="32" y1="32" x2="224" y2="224">\n'
        f'      <stop offset="0%" stop-color="{VIOLET}"/>\n'
        f'      <stop offset="100%" stop-color="{CORAL}"/>\n'
        f'    </linearGradient>\n'
    )


def symbol_groups(colour: str, group_ids: bool = True) -> str:
    """Two separate, named arrow groups for animation."""
    a = "" if not group_ids else ' id="arrow-a"'
    b = "" if not group_ids else ' id="arrow-b"'
    return (
        f'  <g{a} fill="{colour}">\n'
        f'    <path d="{ARROW_A_BAND}"/>\n'
        f'    <path d="{ARROW_A_HEAD}"/>\n'
        f'  </g>\n'
        f'  <g{b} fill="{colour}">\n'
        f'    <path d="{ARROW_B_BAND}"/>\n'
        f'    <path d="{ARROW_B_HEAD}"/>\n'
        f'  </g>\n'
    )


def svg_wrap(title: str, viewbox: str, width: int, height: int, body: str, defs: str = "") -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" '
        f'viewBox="{viewbox}" width="{width}" height="{height}" role="img" aria-labelledby="title">\n'
        f'  <title id="title">{title}</title>\n'
        f'{defs}{body}</svg>\n'
    )


# Build outlined wordmark from Roboto for Android/web consistency (no live text).
sys_path = Path("/data/user/0/ai.antigem/files/usr/tmp/fonttools")
try:
    import sys

    sys.path.insert(0, str(sys_path))
    from fontTools.ttLib import TTFont
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools.misc.transform import Transform

    _font = TTFont("/system/fonts/Roboto-Regular.ttf")
    _gs, _cmap = _font.getGlyphSet(), _font.getBestCmap()

    def text_paths(text: str, scale: float = 0.085, baseline: float = 166, x0: float = 0):
        x, out = x0, []
        for ch in text:
            name = _cmap[ord(ch)]
            pen = SVGPathPen(_gs)
            _gs[name].draw(TransformPen(pen, Transform(scale, 0, 0, -scale, x, baseline)))
            out.append(pen.getCommands())
            x += _gs[name].width * scale
        return "".join(out), x - x0

    def round_path(d: str) -> str:
        return re.sub(r"-?\d+\.\d+", lambda m: f"{float(m.group()):.1f}", d)

    CAMPUS_D, CAMPUS_W = text_paths("Campus")
    SWAP_D, _ = text_paths("Swap", x0=CAMPUS_W)  # ONE word: no gap
    CAMPUS_D, SWAP_D = round_path(CAMPUS_D), round_path(SWAP_D)
except Exception as exc:  # fallback: draw no wordmark rather than emitting live <text>
    raise RuntimeError(f"Font outlining failed: {exc}")


def write_final_vectors() -> None:
    # Main symbol: gradient, two animation-ready groups
    (OUT / "campusswap-symbol.svg").write_text(
        svg_wrap(
            "CampusSwap symbol — Swap C",
            "0 0 256 256",
            256,
            256,
            symbol_groups(f"url(#{G_SYMBOL_ID})"),
            "  <defs>\n" + gradient_defs() + "  </defs>\n",
        )
    )

    # Mono: truly black and truly white.
    for name, colour in [
        ("campusswap-mono-black.svg", "#000000"),
        ("campusswap-mono-white.svg", "#FFFFFF"),
    ]:
        (OUT / name).write_text(
            svg_wrap(
                "CampusSwap symbol — " + ("black" if "black" in name else "white"),
                "0 0 256 256",
                256,
                256,
                symbol_groups(colour),
            )
        )

    # Lockups: ONE word, outlined paths, theme-aware wordmark colors.
    for mode, symbol_colour, campus_colour in [
        ("light", f"url(#{G_SYMBOL_ID})", INK),
        ("dark", "#FFFFFF", LIGHTINK),
    ]:
        defs = "  <defs>\n" + gradient_defs() + "  </defs>\n" if mode == "light" else ""
        body = (
            f'  <g id="symbol" transform="translate(16,14) scale(0.84)">\n'
            + symbol_groups(symbol_colour, group_ids=False)
            + "  </g>\n"
            f'  <g id="wordmark" transform="translate(228,0)">\n'
            f'    <path fill="{campus_colour}" d="{CAMPUS_D}"/>\n'
            f'    <path fill="{CORAL}" d="{SWAP_D}"/>\n'
            f'  </g>\n'
        )
        (OUT / f"campusswap-horizontal-{mode}.svg").write_text(
            svg_wrap(
                f"CampusSwap horizontal lockup — {mode}",
                "0 0 1310 256",
                1310,
                256,
                body,
                defs,
            )
        )

    # App icon: coral→violet gradient rounded square, SOLID WHITE symbol, safe-zone centred.
    icon_defs = (
        "  <defs>\n"
        f'    <linearGradient id="{G_ICON_ID}" gradientUnits="userSpaceOnUse" '
        f'x1="0" y1="0" x2="1024" y2="1024">\n'
        f'      <stop offset="0%" stop-color="{VIOLET_L}"/>\n'
        f'      <stop offset="52%" stop-color="{CORAL}"/>\n'
        f'      <stop offset="100%" stop-color="{CORAL_L}"/>\n'
        f"    </linearGradient>\n"
        "  </defs>\n"
    )
    icon_body = (
        f'  <rect x="0" y="0" width="1024" height="1024" rx="228" fill="url(#{G_ICON_ID})"/>\n'
        '  <g transform="translate(160,160) scale(2.75)">\n'
        + symbol_groups("#FFFFFF", group_ids=False)
        + "  </g>\n"
    )
    (OUT / "campusswap-icon.svg").write_text(
        svg_wrap("CampusSwap app icon", "0 0 1024 1024", 1024, 1024, icon_body, icon_defs)
    )


# --- Minimal SVG rasteriser (standard library) -------------------------------------------------
# Supports line/arc path segments used above, linear gradients, transparency, and supersampling.


def parse_path(d: str) -> list[list[tuple[float, float]]]:
    tokens = re.findall(r"[MLAZ]|-?\d+(?:\.\d+)?", d)
    subpaths: list[list[tuple[float, float]]] = []
    cur: list[tuple[float, float]] = []
    i, cmd = 0, None
    while i < len(tokens):
        t = tokens[i]
        if t in ("M", "L", "A", "Z"):
            cmd, i = t, i + 1
            if cmd == "Z":
                if cur:
                    cur.append(cur[0])
                    subpaths.append(cur)
                    cur = []
                continue
        if cmd == "M":
            cur = [(float(tokens[i]), float(tokens[i + 1]))]
            i += 2
            cmd = "L"
        elif cmd == "L":
            cur.append((float(tokens[i]), float(tokens[i + 1])))
            i += 2
        elif cmd == "A":
            rx, ry = float(tokens[i]), float(tokens[i + 1])
            _rot, large, sweep = float(tokens[i + 2]), int(tokens[i + 3]), int(tokens[i + 4])
            ex, ey = float(tokens[i + 5]), float(tokens[i + 6])
            i += 7
            sx, sy = cur[-1]
            # Circles only (rx == ry).
            r = rx
            a1 = math.atan2(sy - 128, sx - 128)
            a2 = math.atan2(ey - 128, ex - 128)
            delta = a2 - a1
            if sweep == 0 and delta > 0:
                delta -= 2 * math.pi
            elif sweep == 1 and delta < 0:
                delta += 2 * math.pi
            if large:
                if abs(delta) < math.pi:
                    delta += 2 * math.pi if delta > 0 else -2 * math.pi
            else:
                if abs(delta) > math.pi:
                    delta -= 2 * math.pi if delta > 0 else -2 * math.pi
            steps = max(2, int(abs(delta) / math.pi * 48))
            for k in range(1, steps + 1):
                a = a1 + delta * k / steps
                cur.append((128 + r * math.cos(a), 128 + r * math.sin(a)))
    if cur:
        subpaths.append(cur)
    return subpaths


def scanline_spans(polys: list[list[tuple[float, float]]], y: float) -> list[tuple[float, float]]:
    """Return (x_start, x_end) spans covered by an even-odd set of polygons at scanline y."""
    xs: list[float] = []
    for poly in polys:
        j = len(poly) - 1
        for i in range(len(poly)):
            xi, yi = poly[i]
            xj, yj = poly[j]
            if (yi > y) != (yj > y):
                xs.append((xj - xi) * (y - yi) / (yj - yi) + xi)
            j = i
    xs.sort()
    return [(xs[i], xs[i + 1]) for i in range(0, len(xs) - 1, 2)]


def mix(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def parse_gradient(svg: str, gid: str) -> list[tuple[int, int, int]]:
    m = re.search(
        rf'<linearGradient id="{re.escape(gid)}"[^>]*>(.*?)</linearGradient>', svg, re.S
    )
    stops = []
    for off, colour in re.findall(r'<stop offset="([\d.]+)%" stop-color="(#[0-9A-Fa-f]{6})"', m.group(1)):
        stops.append((float(off) / 100, hex_rgb(colour)))
    return stops


def render_svg(svg: str, size: int, icon: bool = False) -> bytes:
    """Render to PNG bytes; for icons, render the 1024 canvas with rounded-square alpha."""
    ss = 2
    w = h = size * ss
    canvas = [[(0, 0, 0, 0) for _ in range(w)] for _ in range(h)]
    scale = w / (1024 if icon else 256)

    # Extract arrow paths from the final symbol template by reusing the generated SVG's d values.
    d_values = re.findall(r'<path d="([^"]+)"', svg)
    polys = [sp for d in d_values for sp in parse_path(d)]
    grad = parse_gradient(svg, G_ICON_ID if icon else G_SYMBOL_ID)
    solid = hex_rgb("#FFFFFF") if icon else None

    def fill_at(x: float, y: float):
        if solid:
            return solid
        t = (x + y) / (2 * 256)
        for (o1, c1), (o2, c2) in zip(grad, grad[1:]):
            if o1 <= t <= o2:
                f = (t - o1) / (o2 - o1) if o2 > o1 else 0
                return mix(c1, c2, f)
        return grad[-1][1]

    icon_rx = 228
    for py in range(h):
        uy = py / scale
        # Scanline coverage of the symbol/arrows (even-odd across all subpaths).
        vy = uy * (256 / 1024) if icon else uy
        spans = scanline_spans(polys, vy)
        spans_px = [(sx * scale / (256 / 1024 if icon else 1), ex * scale / (256 / 1024 if icon else 1)) for sx, ex in spans] if icon else [(sx * scale, ex * scale) for sx, ex in spans]
        for px in range(w):
            ux = px / scale
            if icon:
                cx = min(max(ux, icon_rx), 1024 - icon_rx)
                cy = min(max(uy, icon_rx), 1024 - icon_rx)
                if (ux - cx) ** 2 + (uy - cy) ** 2 > icon_rx**2 and not (
                    icon_rx <= ux <= 1024 - icon_rx or icon_rx <= uy <= 1024 - icon_rx
                ):
                    continue
                t = (ux + uy) / 2048
                if t < 0.52:
                    bg = mix(hex_rgb(VIOLET_L), hex_rgb(CORAL), t / 0.52)
                else:
                    bg = mix(hex_rgb(CORAL), hex_rgb(CORAL_L), (t - 0.52) / 0.48)
            else:
                bg = (0, 0, 0)
            inside = any(sx <= px < ex for sx, ex in spans_px)
            if inside:
                vx = ux * (256 / 1024) if icon else ux
                r, g, b = fill_at(vx, vy)
                canvas[py][px] = (r, g, b, 255)
            elif icon:
                canvas[py][px] = (*bg, 255)

    # Downsample the 2x supersampled buffer with a box filter.
    raw = bytearray()
    for py in range(size):
        raw.append(0)
        y0, y1 = py * ss, py * ss + ss
        for px in range(size):
            x0, x1 = px * ss, px * ss + ss
            totals = [0, 0, 0, 0]
            for yy in range(y0, y1):
                for xx in range(x0, x1):
                    r, g, b, a = canvas[yy][xx]
                    totals[0] += r * a
                    totals[1] += g * a
                    totals[2] += b * a
                    totals[3] += a
            if totals[3]:
                raw.extend((round(totals[0] / totals[3]), round(totals[1] / totals[3]), round(totals[2] / totals[3]), round(totals[3] / (ss * ss))))
            else:
                raw.extend((0, 0, 0, 0))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


def write_pngs() -> None:
    symbol = (OUT / "campusswap-symbol.svg").read_text()
    icon = (OUT / "campusswap-icon.svg").read_text()
    for name, source, size, is_icon in [
        ("favicon-32.png", symbol, 32, False),
        ("apple-touch-180.png", icon, 180, True),
        ("icon-192.png", icon, 192, True),
        ("icon-512.png", icon, 512, True),
        ("icon-512-maskable.png", icon, 512, True),
    ]:
        (OUT / name).write_bytes(render_svg(source, size, is_icon))


if __name__ == "__main__":
    write_final_vectors()
    write_pngs()
    print("wrote final logo vectors and PNGs to", OUT)
