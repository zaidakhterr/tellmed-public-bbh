"""Render SVG/HTML to PNG with headless Chrome. Shared helpers for this probe."""
import os, re, subprocess, tempfile, pathlib

ROOT = pathlib.Path(__import__("os").environ["ATLAS_WORK"]) / "muscles"
V1 = pathlib.Path(os.environ.get("V1", ""))
FRAME = (-101.2, 0.0, 202.4, 481.2)
# reference canvas: frame padded to keep the frame's aspect ratio (0.4206)
REF_BOX = (-105.4, -10.0, 210.8, 501.2)
PX = 2.5  # px per frame unit in the reference


def chrome_png(html: str, w: int, h: int, out: str):
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, dir=str(ROOT / "tmp")) as f:
        f.write(html)
        p = f.name
    subprocess.run(
        ["google-chrome", "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-sandbox",
         "--force-device-scale-factor=1", f"--window-size={w},{h}", f"--screenshot={out}",
         "--default-background-color=ffffffff", "file://" + p],
        check=True, capture_output=True)
    os.unlink(p)


def page(inner: str, w: int, h: int, css: str = "") -> str:
    return (f"<!doctype html><html><head><meta charset=utf-8><style>html,body{{margin:0;padding:0;background:#fff;"
            f"width:{w}px;height:{h}px;overflow:hidden}} svg{{display:block}} {css}</style></head><body>{inner}</body></html>")


def set_box(svg: str, box, w, h) -> str:
    vb = " ".join(f"{v:g}" for v in box)
    svg = re.sub(r'viewBox="[^"]+"', f'viewBox="{vb}"', svg, count=1)
    svg = re.sub(r'(<svg[^>]*?)\swidth="[^"]+"', r"\1", svg, count=1)
    svg = re.sub(r'(<svg[^>]*?)\sheight="[^"]+"', r"\1", svg, count=1)
    return svg.replace("<svg ", f'<svg width="{w}" height="{h}" preserveAspectRatio="none" ', 1)


def viewbox(svg: str):
    return tuple(float(v) for v in re.search(r'viewBox="([^"]+)"', svg).group(1).replace(",", " ").split())


def body_path(svg: str) -> str:
    i = svg.find('data-part="body"')
    g = svg[i:svg.find("</g>", i)]
    return re.search(r'd="([^"]+)"', g).group(1)


def render_svg_native(svg: str, out: str, width: int, css: str = ""):
    """Render an SVG at its own viewBox, `width` px wide. Returns (vb, px_per_unit)."""
    vb = viewbox(svg)
    k = width / vb[2]
    h = round(vb[3] * k)
    chrome_png(page(set_box(svg, vb, width, h), width, h, css), width, h, out)
    return vb, k
