# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely==2.2.0", "cairosvg==2.9.1", "pillow==13.0.0"]
# ///
"""Generate every FolioNote icon file from one drawing.

The mark is a single paper strip that loops into the kana "no". Run
`uv run design/brand/generate-icons.py` after changing it. Shadows and glass
are left to the system: they exist only as settings in icon.json.
"""

import io
import json
import re
import shutil
from pathlib import Path

import cairosvg
from PIL import Image
from shapely import affinity
from shapely.geometry import LineString

ROOT = Path(__file__).resolve().parents[2]
NATIVE = ROOT / "apps/native/assets"
WEB = ROOT / "apps/web/public"
EXTENSION = ROOT / "apps/extension/icons"
WORDMARK = Path(__file__).with_name("wordmark.svg")

SIZE = 1024
STROKE = 140
# Light and dark colours: the front loop, then the strip behind it.
LIGHT = {"loop": "#B5532F", "strip": "#D98A62"}
DARK = {"loop": "#F1A37E", "strip": "#C8643E"}
# Clear and tinted appearances use brightness as opacity.
MONO = {"loop": "#FFFFFF", "strip": "#999999"}
PAPER = ("#FFFDF9", "#F3E7D8")
NIGHT = ("#2B2823", "#161412")


def bezier(p0, p1, p2, p3, steps=60):
    points = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        points.append(
            tuple(
                u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d
                for a, b, c, d in zip(p0, p1, p2, p3)
            )
        )
    return points


def draw_mark():
    strip = bezier((560, 330), (556, 470), (462, 690), (338, 696))
    loop = (
        bezier((338, 696), (170, 696), (176, 440), (322, 330))
        + bezier((322, 330), (494, 196), (808, 268), (808, 508))
        + bezier((808, 508), (808, 664), (710, 744), (596, 766))
    )
    return {
        name: LineString(line).buffer(STROKE / 2, quad_segs=32)
        for name, line in (("loop", loop), ("strip", strip))
    }


MARK = draw_mark()


def scaled(factor):
    return {
        name: affinity.scale(shape, factor, factor, origin=(SIZE / 2, SIZE / 2))
        for name, shape in MARK.items()
    }


def path_data(shape):
    commands = []
    for ring in (shape.exterior, *shape.interiors):
        points = list(ring.simplify(0.12).coords)[:-1]
        commands.append("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in points) + "Z")
    return "".join(commands)


def paths(mark, colors, strip_opacity=1):
    return (
        f'<path fill="{colors["strip"]}" fill-opacity="{strip_opacity}" d="{path_data(mark["strip"])}"/>'
        f'<path fill="{colors["loop"]}" d="{path_data(mark["loop"])}"/>'
    )


def svg(body, view_box=f"0 0 {SIZE} {SIZE}"):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view_box}">{body}</svg>'


def tile(factor=1.0, radius=0, background=PAPER, colors=LIGHT):
    return svg(
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="{background[0]}"/>'
        f'<stop offset="1" stop-color="{background[1]}"/></linearGradient></defs>'
        f'<rect width="{SIZE}" height="{SIZE}" rx="{radius}" fill="url(#g)"/>'
        + paths(scaled(factor), colors)
    )


def render(source, width, height=None, opaque=False):
    height = height or width
    png = cairosvg.svg2png(
        source.encode(), output_width=width * 4, output_height=height * 4
    )
    image = Image.open(io.BytesIO(png)).convert("RGBA")
    image = image.resize((width, height), Image.LANCZOS)
    return image.convert("RGB") if opaque else image


def srgb(color):
    channels = (int(color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    return "srgb:" + ",".join(f"{c:.5f}" for c in (*channels, 1))


def gradient(stops):
    return {
        "linear-gradient": [srgb(stop) for stop in stops],
        "orientation": {"start": {"x": 0.5, "y": 0}, "stop": {"x": 0.5, "y": 1}},
    }


def write_icon_composer(target):
    shutil.rmtree(target, ignore_errors=True)
    (target / "Assets").mkdir(parents=True)
    groups = []
    for name in ("loop", "strip"):
        body = f'<path fill="{LIGHT[name]}" d="{path_data(MARK[name])}"/>'
        layer_svg = svg(body).replace("<svg ", f'<svg width="{SIZE}" height="{SIZE}" ')
        (target / "Assets" / f"{name}.svg").write_text(layer_svg + "\n")
        layer = {
            "name": name,
            "image-name": f"{name}.svg",
            "glass": True,
            "fill-specializations": [
                {"value": {"solid": srgb(LIGHT[name])}},
                {"appearance": "dark", "value": {"solid": srgb(DARK[name])}},
                {"appearance": "tinted", "value": {"solid": srgb(MONO[name])}},
            ],
        }
        groups.append(
            {
                "layers": [layer],
                "shadow": {"kind": "neutral", "opacity": 0.4},
                "specular": True,
                "translucency": {"enabled": False, "value": 0.5},
            }
        )
    icon = {
        "fill-specializations": [
            {"value": gradient(PAPER)},
            {"appearance": "dark", "value": gradient(NIGHT)},
        ],
        "groups": groups,
        "supported-platforms": {"squares": "shared"},
    }
    (target / "icon.json").write_text(json.dumps(icon, indent=2) + "\n")


def write_native():
    images = NATIVE / "images"
    write_icon_composer(NATIVE / "FolioNote.icon")
    render(tile(), 1024, opaque=True).save(images / "icon.png", optimize=True)
    # Android masks to a circle as small as 66/108 of the canvas.
    safe = scaled(0.8)
    for name, body in (
        ("android-icon-foreground", paths(safe, LIGHT)),
        ("android-icon-monochrome", paths(safe, dict.fromkeys(LIGHT, "#FFFFFF"), 0.55)),
        ("splash-icon", paths(safe, LIGHT)),
        ("splash-icon-dark", paths(safe, DARK)),
    ):
        render(svg(body), 1024).save(images / f"{name}.png", optimize=True)
    render(svg(paths(MARK, LIGHT), MARK_BOX), 512).save(images / "brand-mark.png", optimize=True)
    render(tile(1.1, 230), 48).save(images / "favicon.png", optimize=True)


def write_web():
    brand = WEB / "brand"
    (brand / "folionote-mark.svg").write_text(svg(paths(MARK, LIGHT), MARK_BOX) + "\n")
    rounded = tile(radius=230)
    render(rounded, 512).save(brand / "folionote-app-icon.png", optimize=True)
    for size in (192, 512):
        render(rounded, size).save(brand / f"folionote-icon-{size}.png", optimize=True)
    render(tile(0.9), 512, opaque=True).save(brand / "folionote-icon-maskable-512.png", optimize=True)
    # iOS rounds the corners itself, so this one stays square.
    render(tile(), 180, opaque=True).save(WEB / "apple-touch-icon.png", optimize=True)
    small = tile(1.2, 230)
    for size in (16, 32):
        render(small, size).save(WEB / f"favicon-{size}x{size}.png", optimize=True)
    frames = [render(small, size) for size in (48, 32, 16)]
    frames[0].save(WEB / "favicon.ico", sizes=[f.size for f in frames], append_images=frames[1:])
    write_og_image()


def write_extension():
    EXTENSION.mkdir(exist_ok=True)
    for size in (16, 32, 48, 128):
        # Toolbars show the small ones, where the mark needs more of the tile.
        factor = 1.2 if size < 48 else 1
        render(tile(factor, 230), size).save(EXTENSION / f"icon-{size}.png", optimize=True)


def write_og_image():
    width, height = 1200, 630
    source = WORDMARK.read_text()
    x, y, w, h = map(float, re.search(r'viewBox="([^"]+)"', source).group(1).split())
    letters = re.search(r"<svg[^>]*>(.*)</svg>", source, re.S).group(1)
    mark, gap = 250, 44
    text = 500 / w
    left = (width - mark - gap - 500) / 2
    bx, by, bw, _ = map(float, MARK_BOX.split())
    body = (
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="{PAPER[0]}"/>'
        f'<stop offset="1" stop-color="{PAPER[1]}"/></linearGradient></defs>'
        f'<rect width="{width}" height="{height}" fill="url(#g)"/>'
        f'<g transform="translate({left} {(height - mark) / 2}) scale({mark / bw}) translate({-bx} {-by})">'
        f"{paths(MARK, LIGHT)}</g>"
        f'<g transform="translate({left + mark + gap} {(height - h * text) / 2}) scale({text}) translate({-x} {-y})">'
        f"{letters}</g>"
    )
    render(svg(body, f"0 0 {width} {height}"), width, height, opaque=True).save(
        WEB / "og-image.png", optimize=True
    )


def mark_box():
    x0, y0, x1, y1 = MARK["loop"].union(MARK["strip"]).bounds
    side = max(x1 - x0, y1 - y0)
    return f"{(x0 + x1 - side) / 2:.1f} {(y0 + y1 - side) / 2:.1f} {side:.1f} {side:.1f}"


MARK_BOX = mark_box()

if __name__ == "__main__":
    write_native()
    write_web()
    write_extension()
