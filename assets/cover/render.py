"""Renders the stamped book-cover artwork (splash layers and Android launcher icon).

Usage, from the repository root (needs Pillow, numpy and scipy):
    python assets/cover/render.py [preview-directory]

Motifs are masks; `stamp` turns each into a recess with bevelled walls, lit from
the top left, and fills it with gold foil or leaves it as blind-stamped leather.
"""
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import binary_dilation, binary_erosion, distance_transform_edt, gaussian_filter

ROOT = Path(__file__).resolve().parents[2]
TEXTURES = ROOT / "src/assets/textures"
COVER = ROOT / "src/assets/cover"
ANDROID = ROOT / "src-tauri/icons/android"
SS = 3  # supersampling of masks
EMBLEM_DP = 190  # keep in step with the emblem width in index.html
LIGHT = np.array([-0.5, -0.66, 0.56])
GOLD = np.array([[52, 28, 8], [128, 82, 26], [205, 154, 66], [247, 214, 132], [255, 246, 208]], float)
rng = np.random.default_rng(7)

HORN = "M 136 270 C 74 172 92 52 234 40 Q 256 40 250 60 C 200 96 182 150 220 220 Z"
HORN_OUTER = [(136, 270), (74, 172), (92, 52), (234, 40)]
HORN_INNER = [(220, 220), (182, 150), (200, 96), (250, 60)]
BALL = "M 196 446 Q 186 446 178 441 C 128 412 100 364 100 312 C 100 224 170 176 256 176 C 342 176 412 224 412 312 C 412 364 384 412 334 441 Q 326 446 316 446 Z"
EYE = "M 184 288 Q 212 283 240 294 C 243 334 231 352 213 352 C 194 352 181 332 184 288 Z"


def bezier(points, t):
    points = [np.array(p, float) for p in points]
    while len(points) > 1:
        points = [a + (b - a) * t for a, b in zip(points, points[1:])]
    return points[0]


def outline(path):
    tokens, points, i = re.findall(r"[A-Z]|-?[\d.]+", path), [], 0
    while i < len(tokens):
        size = {"M": 1, "Q": 2, "C": 3, "Z": 0}[tokens[i]]
        values = list(map(float, tokens[i + 1 : i + 1 + size * 2]))
        control = list(zip(values[::2], values[1::2]))
        if size == 1:
            points += control
        elif size:
            start = points[-1]
            points += [tuple(bezier([start, *control], t)) for t in np.linspace(0, 1, 40)[1:]]
        i += 1 + size * 2
    return points


class Canvas:
    """Mask drawing in user units; `place` maps units to output pixels."""

    def __init__(self, width, height, place=lambda x, y: (x, y)):
        self.size, self.place = (width, height), place

    def mask(self, draw):
        image = Image.new("L", (self.size[0] * SS, self.size[1] * SS))
        pen = ImageDraw.Draw(image)
        put = lambda pts: [tuple(v * SS for v in self.place(*p)) for p in pts]
        draw(pen, put)
        return np.asarray(image.resize(self.size, Image.LANCZOS), float) / 255


def noise(shape, sigma):
    field = gaussian_filter(rng.standard_normal(shape), sigma, mode="wrap")
    return field / field.std()


def layer(shape):
    return np.zeros((*shape, 4))


def over(base, colour, alpha):
    """Composites `colour` (RGB or RGB image) with coverage `alpha` onto `base`."""
    alpha = np.clip(alpha, 0, 1)[..., None]
    out = alpha + base[..., 3:] * (1 - alpha)
    rgb = np.asarray(colour, float) * alpha + base[..., :3] * base[..., 3:] * (1 - alpha)
    base[..., :3] = np.divide(rgb, out, out=np.zeros_like(rgb), where=out > 0)
    base[..., 3:] = out


def relief(mask, wall, depth):
    distance = np.clip(distance_transform_edt(mask > 0.5) / wall, 0, 1)
    height = -gaussian_filter(distance * distance * (3 - 2 * distance), 0.35 + wall * 0.12) * depth
    gy, gx = np.gradient(height)
    normal = np.stack([-gx, -gy, np.ones_like(gx)], -1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    return normal @ LIGHT - LIGHT[2]


def stamp(base, mask, wall, depth, gold=False, tint=0.3, wear=0.0, burnish=0.4):
    shape, shade = mask.shape, relief(mask, wall, depth)
    over(base, (12, 4, 2), gaussian_filter(mask, wall * 1.3) * burnish)
    # The far lip catches light just outside the recess.
    lip = np.clip(np.roll(gaussian_filter(mask, wall * 0.4), (max(1, round(wall * 0.45)),) * 2, (0, 1)) - mask, 0, 1)
    over(base, (255, 206, 160), lip * 0.24)
    cast = gaussian_filter(1 - mask, wall * 0.5)
    cast = np.roll(cast, (round(wall * 0.8),) * 2, (0, 1)) * mask
    if gold:
        value = 0.56 + 0.95 * shade + 0.06 * noise(shape, 26) + 0.035 * noise(shape, 0.8)
        value -= 0.32 * cast
        steps = np.linspace(0, 1, len(GOLD))
        foil = np.stack([np.interp(value, steps, GOLD[:, c]) for c in range(3)], -1)
        coverage = mask
        if wear:
            worn = noise(shape, 1.1) * 0.5 + noise(shape, 7) * 0.9
            coverage = mask * (1 - 0.75 * np.clip((worn - 2.05 + wear) * 1.6, 0, 1))
        over(base, (46, 18, 10), mask * 0.8)
        over(base, foil, coverage)
    else:
        over(base, (20, 7, 5), mask * tint)
        over(base, (0, 0, 0), cast * 0.55 + np.clip(-shade, 0, 1) * mask * 0.8)
        over(base, (255, 200, 160), np.clip(shade, 0, 1) * mask * 0.55)


def mirrored(points):
    return [(512 - x, y) for x, y in points]


def jimmy(base, canvas, unit, wear=0.0, bold=1.0, grooves=(0.24, 0.33, 0.42)):
    """`unit` is the size of one artwork unit (512 grid) in pixels."""
    both = lambda pen, put, pts: [pen.polygon(put(p), fill=255) for p in (pts, mirrored(pts))]
    ball = canvas.mask(lambda pen, put: pen.polygon(put(outline(BALL)), fill=255))
    solid = ball > 0.5

    def horns(pen, put):
        both(pen, put, outline(HORN))
        pen.polygon(put(outline(BALL)), fill=0)
        for t in grooves:  # engraved growth rings
            ring = [tuple(bezier(HORN_OUTER, t - 0.03)), tuple(bezier(HORN_INNER, t))]
            for pts in (ring, mirrored(ring)):
                pen.line(put(pts), fill=0, width=round(4 * bold * unit * SS))

    gap = max(1, round(5 * bold * unit))
    rim = max(1, round(11 * bold * unit))
    horn_mask = canvas.mask(horns) * ~binary_dilation(solid, iterations=gap)
    stamp(base, ball, 13 * unit, 15 * unit, tint=0.62, burnish=0.5)
    # A soft dome keeps the iron ball round instead of a flat hole.
    ys, xs = np.mgrid[: ball.shape[0], : ball.shape[1]]
    cx, cy = canvas.place(196, 246)
    dome = np.exp(-(((xs - cx) / (105 * unit)) ** 2 + ((ys - cy) / (62 * unit)) ** 2))
    over(base, (255, 188, 150), dome * ball * 0.2)
    ring = ball * ~binary_erosion(solid, iterations=rim)
    stamp(base, ring, max(1.2, 5 * unit), 5.5 * unit, gold=True, wear=wear, burnish=0.2)
    stamp(base, horn_mask, max(1.4, 9 * unit), 10 * unit, gold=True, wear=wear)
    eyes = canvas.mask(lambda pen, put: both(pen, put, outline(EYE)))
    over(base, (255, 150, 40), gaussian_filter(eyes, 13 * unit) * 0.5 * ball)
    stamp(base, eyes, max(1.2, 7 * unit), 7 * unit, gold=True, burnish=0.3)
    over(base, (255, 214, 110), eyes * 0.32)


def circle(pen, put, x, y, r, fill=255):
    (x0, y0), (x1, y1) = put([(x - r, y - r), (x + r, y + r)])
    pen.ellipse([x0, y0, x1, y1], fill=fill)


def diamond(pen, put, x, y, w, h):
    pen.polygon(put([(x - w, y), (x, y - h), (x + w, y), (x, y + h)]), fill=255)


def emblem(size=840):
    k = size / 560
    place = lambda x, y: ((x + 280) * k, (y + 280) * k)
    canvas, base = Canvas(size, size, place), layer((size, size))
    disc = canvas.mask(lambda pen, put: circle(pen, put, 0, 0, 222))
    stamp(base, disc, 12 * k, 11 * k, tint=0.3, burnish=0.5)

    def rings(pen, put):
        circle(pen, put, 0, 0, 262); circle(pen, put, 0, 0, 253, 0)
        circle(pen, put, 0, 0, 229); circle(pen, put, 0, 0, 223, 0)
        for i in range(48):
            a = i * np.pi / 24
            x, y = 241 * np.sin(a), 241 * np.cos(a)
            diamond(pen, put, x, y, 9, 9) if i % 12 == 0 else circle(pen, put, x, y, 4)

    stamp(base, canvas.mask(rings), 3.2 * k, 4 * k, gold=True, wear=0.75, burnish=0.3)
    s = 0.86
    inner = Canvas(size, size, lambda x, y: place((x - 256) * s, (y - 241) * s))
    jimmy(base, inner, s * k, wear=0.6)
    return base


def title(width=900, height=260):
    base, canvas = layer((height, width)), Canvas(width, height)
    font = ImageFont.truetype(str(ROOT / "src/assets/fonts/CrimsonPro-Variable.ttf"), 212 * SS)
    font.set_variation_by_axes([760])
    text = canvas.mask(lambda pen, put: pen.text((width * SS / 2, 180 * SS), "Gymoire", font=font, fill=255, anchor="ms"))
    stamp(base, text, 6, 8, gold=True, wear=0.45, burnish=0.55)
    return base


def ornament(width=720, height=72):
    base, canvas, y = layer((height, width)), Canvas(width, height), height / 2

    def rule(pen, put):
        for sign in (-1, 1):
            x = lambda v: width / 2 + sign * v
            pen.polygon(put([(x(46), y - 3), (x(300), y - 0.6), (x(300), y + 0.6), (x(46), y + 3)]), fill=255)
            diamond(pen, put, x(32), y, 7, 7)
        diamond(pen, put, width / 2, y, 15, 22)

    stamp(base, canvas.mask(rule), 3, 4, gold=True, wear=0.4)
    return base


def frame(size=900, corner=330):
    """Nine-slice border: ornaments stay in the corners, edges are plain lines."""
    base, canvas = layer((size, size)), Canvas(size, size)
    sides = [(lambda x, y, fx=fx, fy=fy: (size - x if fx else x, size - y if fy else y)) for fx in (0, 1) for fy in (0, 1)]

    def box(pen, put, inset, width, notch=0):
        half = size / 2
        for flip in sides:
            pts = [(half, inset), (inset + notch, inset)]
            if notch:
                pts += [(inset + notch * np.cos(a), inset + notch * np.sin(a)) for a in np.linspace(0, np.pi / 2, 40)]
            pts += [(inset, inset + notch), (inset, half)]
            pen.line(put([flip(*p) for p in pts]), fill=255, width=round(width * SS), joint="curve")

    def leaf(pen, put, flip, x, y, angle, length, width):
        t = np.linspace(0, 1, 30)
        spine = np.stack([t * length, np.sin(t * np.pi) * width], -1)
        pts = np.concatenate([spine, spine[::-1] * (1, -1)])
        c, s = np.cos(angle), np.sin(angle)
        pen.polygon(put([flip(x + px * c - py * s, y + px * s + py * c) for px, py in pts]), fill=255)

    def gold(pen, put):
        box(pen, put, 46, 8)
        box(pen, put, 74, 3.2, notch=128)
        for flip in sides:
            for angle, length in ((np.pi / 4, 92), (0.18, 74), (np.pi / 2 - 0.18, 74)):
                leaf(pen, put, flip, 84, 84, angle, length, 11)
            for x, y in ((166, 118), (118, 166)):
                circle(pen, put, *flip(x, y), 6)
            circle(pen, put, *flip(80, 80), 10)
            leaf(pen, put, flip, 214, 96, 0.0, 74, 7)
            leaf(pen, put, flip, 96, 214, np.pi / 2, 74, 7)

    stamp(base, canvas.mask(lambda pen, put: box(pen, put, 60, 20)), 6, 5, tint=0.28, burnish=0.3)
    mask = canvas.mask(gold)
    stamp(base, mask, 3.4, 4.4, gold=True, burnish=0.35)
    # Identical columns and rows between the corners stretch without streaks.
    mid = size // 2
    base[:, corner : size - corner] = base[:, mid : mid + 1]
    base[corner : size - corner, :] = base[mid : mid + 1, :]
    return base


def leather(width, height, box=None):
    image = Image.open(TEXTURES / "leather.webp").convert("RGB")
    if box:
        image = image.crop(box)
    scale = max(width / image.width, height / image.height)
    image = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
    left, top = (image.width - width) // 2, (image.height - height) // 2
    return np.asarray(image.crop((left, top, left + width, top + height)), float)


def to_image(base):
    return Image.fromarray(np.clip(np.dstack([base[..., :3], base[..., 3] * 255]), 0, 255).round().astype("uint8"), "RGBA")


def icon_layers(size=1296):
    """Foreground and background of the 108dp adaptive icon."""
    k = size / 108
    tone = leather(size, size, (150, 470, 610, 930)) / 255
    grey = tone.mean(-1, keepdims=True)
    tone = np.clip(grey + (tone - grey) * 1.25, 0, 1) ** 0.78 * (1.12, 0.92, 0.86)
    ys, xs = (np.mgrid[:size, :size] / k - 54) / 36
    tone *= (1.18 - 0.55 * np.clip(xs**2 + ys**2, 0, 1.4))[..., None]
    background = Image.fromarray((np.clip(tone, 0, 1) * 255).round().astype("uint8"))
    unit = 29.5 / 212 * k
    base = layer((size, size))
    canvas = Canvas(size, size, lambda x, y: (54 * k + (x - 256) * unit, 54 * k + (y - 243) * unit))
    jimmy(base, canvas, unit, bold=1.35, grooves=(0.36,))
    return to_image(base), background


def splash_icon(art, size=864):
    """System splash icon (288dp canvas): emblem at its cover position and size."""
    side = round(size * EMBLEM_DP / 288)
    icon = Image.new("RGBA", (size, size))
    icon.alpha_composite(art.resize((side, side), Image.LANCZOS), ((size - side) // 2,) * 2)
    return icon


def main():
    COVER.mkdir(parents=True, exist_ok=True)
    art = to_image(emblem())
    layers = {"emblem": art.resize((570, 570), Image.LANCZOS), "title": to_image(title()),
              "ornament": to_image(ornament()), "frame": to_image(frame())}
    for file, image in layers.items():
        image.save(COVER / f"{file}.webp", quality=88, method=6)
    foreground, background = icon_layers()
    legacy = background.convert("RGBA")
    legacy.alpha_composite(foreground)
    for density, scale in (("mdpi", 1), ("hdpi", 1.5), ("xhdpi", 2), ("xxhdpi", 3), ("xxxhdpi", 4)):
        folder = ANDROID / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        side = round(108 * scale)
        foreground.resize((side, side), Image.LANCZOS).save(folder / "jimmy_foreground.webp", quality=92, method=6)
        background.resize((side, side), Image.LANCZOS).save(folder / "jimmy_background.webp", quality=88, method=6)
        view = round(legacy.width / 6)
        for file, radius in (("ic_launcher", 0.22), ("ic_launcher_round", 0.5)):
            tile = legacy.crop((view, view, legacy.width - view, legacy.height - view))
            inset, shape = round(tile.width * 0.02), Image.new("L", tile.size)
            ImageDraw.Draw(shape).rounded_rectangle(
                [inset, inset, tile.width - inset, tile.height - inset], round(tile.width * radius), fill=255)
            tile.putalpha(shape)
            tile.resize((round(48 * scale),) * 2, Image.LANCZOS).save(folder / f"{file}.png", optimize=True)
    (ANDROID / "drawable-xxhdpi").mkdir(exist_ok=True)
    splash_icon(art).save(ANDROID / "drawable-xxhdpi/splash_emblem.webp", quality=90, method=6)
    if len(sys.argv) > 1:
        preview = Path(sys.argv[1])
        legacy.save(preview / "icon.png")


main()
