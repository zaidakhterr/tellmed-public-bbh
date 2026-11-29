"""Measure how well an SVG's body silhouette matches the frame outline.

python measure.py <answer.svg> <name> [--refbox x,y,w,h] [--keep-text]
  --refbox: the frame-unit box the reference image showed (default REF_BOX: whole body).
Prints JSON with zero-fit (stretch, contain) and fitted (uniform, anisotropic) errors,
writes out/<name>-overlay.png (390 px wide) and tmp/<name>-sil.png.
"""
import sys, json, pathlib, re
import numpy as np, cv2
from scipy.optimize import minimize
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from render import *

BODY_H = 481.2
SK = None


def ref_contour(open_px=0):
    """Frame outline points in frame units, from the very image sent as the reference,
    processed exactly like an answer (same px per unit, same dilation and opening)."""
    sil = silhouette(str(ROOT / "ref/outline-front.png"), open_px)
    c = contour_pts(sil)
    pts = np.c_[REF_BOX[0] + c[:, 0] / PX, REF_BOX[1] + c[:, 1] / PX]
    return pts, sil.astype(bool)


def silhouette(png_path, open_px=0):
    img = cv2.imread(png_path)
    h, w = img.shape[:2]
    border = np.concatenate([img[0], img[-1], img[:, 0], img[:, -1]])
    bg = np.median(border, axis=0)
    ink = (np.abs(img.astype(int) - bg).max(axis=2) > 18).astype(np.uint8)
    ink = cv2.dilate(ink, np.ones((3, 3), np.uint8))
    ff = ink.copy() * 255
    pad = np.zeros((h + 2, w + 2), np.uint8)
    cv2.floodFill(ff, pad, (0, 0), 128)
    sil = (ff != 128).astype(np.uint8)
    if open_px:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (open_px, open_px))
        sil = cv2.morphologyEx(sil, cv2.MORPH_OPEN, k)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(sil)
    if n > 1:
        big = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
        sil = (lab == big).astype(np.uint8)
    return sil


def contour_pts(sil):
    cs, _ = cv2.findContours(sil, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    return max(cs, key=cv2.contourArea)[:, 0, :].astype(float) + 0.5


class Field:
    """Distance (frame units) to the reference contour, sampled on a fine grid."""
    def __init__(self, pts, box, res=4.0):
        self.box, self.res = box, res
        W, H = int(box[2] * res) + 1, int(box[3] * res) + 1
        img = np.ones((H, W), np.uint8)
        q = np.round((pts - [box[0], box[1]]) * res).astype(int)
        q = q[(q[:, 0] >= 0) & (q[:, 0] < W) & (q[:, 1] >= 0) & (q[:, 1] < H)]
        img[q[:, 1], q[:, 0]] = 0
        self.dt = cv2.distanceTransform(img, cv2.DIST_L2, 5) / res
        self.far = 200.0

    def __call__(self, p):
        q = np.round((p - [self.box[0], self.box[1]]) * self.res).astype(int)
        H, W = self.dt.shape
        ok = (q[:, 0] >= 0) & (q[:, 0] < W) & (q[:, 1] >= 0) & (q[:, 1] < H)
        d = np.full(len(p), self.far)
        d[ok] = self.dt[q[ok, 1], q[ok, 0]]
        # outside the grid: true-ish distance by brute force on a subsample
        return d


def nn_dist(a, b):
    """For each point of a, distance to nearest point of b (brute force in chunks)."""
    out = np.empty(len(a))
    for i in range(0, len(a), 2000):
        d = np.sqrt(((a[i:i + 2000, None, :] - b[None, :, :]) ** 2).sum(-1))
        out[i:i + 2000] = d.min(1)
    return out


def stats(d):
    return {"mean": round(float(d.mean()), 2), "median": round(float(np.median(d)), 2),
            "p95": round(float(np.percentile(d, 95)), 2), "max": round(float(d.max()), 2),
            "p95_pct_height": round(float(np.percentile(d, 95)) / BODY_H * 100, 2),
            "mean_pct_height": round(float(d.mean()) / BODY_H * 100, 2)}


def apply(t, pts):
    sx, sy, tx, ty = t
    return np.c_[pts[:, 0] * sx + tx, pts[:, 1] * sy + ty]


def evaluate(t, ans, ref):
    a = apply(t, ans)
    d1, d2 = nn_dist(a, ref), nn_dist(ref, a)
    both = np.r_[d1, d2]
    s = stats(both)
    s["answer_to_ref"] = stats(d1)["mean"]
    s["ref_to_answer"] = stats(d2)["mean"]
    return s


def fit(ans, ref, init, uniform):
    fld_box = (REF_BOX[0] - 60, REF_BOX[1] - 60, REF_BOX[2] + 120, REF_BOX[3] + 120)
    f_ref = Field(ref, fld_box)

    def cost(p):
        t = (p[0], p[0], p[1], p[2]) if uniform else tuple(p)
        a = apply(t, ans)
        d1 = f_ref(a)
        # reverse direction: distance from ref points to answer contour, via a field of the answer
        d2 = Field(a, fld_box, res=2.0)(ref)
        return np.mean(np.minimum(d1, 60)) + np.mean(np.minimum(d2, 60))

    sx, sy, tx, ty = init
    p0 = [np.sqrt(sx * sy), tx, ty] if uniform else [sx, sy, tx, ty]
    best = None
    for jitter in ([0, 0], [0, 5], [0, -5]):
        q = list(p0)
        q[-1] += jitter[1]
        r = minimize(cost, q, method="Nelder-Mead", options={"xatol": 1e-4, "fatol": 1e-4, "maxiter": 4000})
        if best is None or r.fun < best.fun:
            best = r
    p = best.x
    return (p[0], p[0], p[1], p[2]) if uniform else tuple(p)


def bbox_init(ans, ref):
    a0, a1 = ans.min(0), ans.max(0)
    r0, r1 = ref.min(0), ref.max(0)
    s = (r1 - r0) / (a1 - a0)
    return (s[0], s[1], r0[0] - a0[0] * s[0], r0[1] - a0[1] * s[1])


def overlay(svg, t, out, ref_d, title, box=REF_BOX, extra_css=""):
    """Answer drawn into the frame by transform t, reference outline in red on top, 390 px wide."""
    sx, sy, tx, ty = t
    W = 390
    H = round(W * box[3] / box[2])
    inv = ((box[0] - tx) / sx, (box[1] - ty) / sy, box[2] / sx, box[3] / sy)
    a = set_box(svg, inv, W, H)
    red = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="{" ".join(f"{v:g}" for v in box)}" '
           f'preserveAspectRatio="none" style="position:absolute;left:0;top:0">'
           f'<path d="{ref_d}" fill="none" stroke="#e00000" stroke-width="{1.4 * box[2] / 210.8:.3f}" stroke-opacity="0.9"/></svg>')
    cap = f'<div style="font:12px/1.3 Helvetica,Arial,sans-serif;padding:6px 8px;background:#f4f4f4;color:#222;height:58px;overflow:hidden">{title}</div>'
    inner = (cap + f'<div style="position:relative;width:{W}px;height:{H}px;overflow:hidden">'
             f'<div style="opacity:0.85">{a}</div>{red}</div>')
    chrome_png(page(inner, W, H + 70, extra_css), W, H + 70, out)


def main():
    args = sys.argv[1:]
    svg_path, name = args[0], args[1]
    box = REF_BOX
    if "--refbox" in args:
        box = tuple(float(v) for v in args[args.index("--refbox") + 1].split(","))
    open_px = int(args[args.index("--open") + 1]) if "--open" in args else 0
    svg = pathlib.Path(svg_path).read_text()
    vb = viewbox(svg)
    sil_png = str(ROOT / f"tmp/{name}-render.png")
    css = "" if "--keep-text" in args else "text{display:none}"
    _, k = render_svg_native(svg, sil_png, 900, css)
    sil = silhouette(sil_png, open_px)
    ys = np.where(sil.any(1))[0]
    # re-render so the body is as many pixels tall as in the reference (2.5 px per frame unit)
    w2 = int(np.clip(900 * (BODY_H * PX) / (ys[-1] - ys[0] + 1), 300, 6000))
    _, k = render_svg_native(svg, sil_png, w2, css)
    sil = silhouette(sil_png, open_px)
    cv2.imwrite(str(ROOT / f"tmp/{name}-sil.png"), (1 - sil) * 255)
    c = contour_pts(sil)
    ans = np.c_[vb[0] + c[:, 0] / k, vb[1] + c[:, 1] / k]  # answer svg units
    ref, refm = ref_contour(open_px)
    res = {"name": name, "viewBox": vb, "answer_points": len(ans)}
    # zero-fit: the answer's viewBox mapped onto the reference image's box
    st = (box[2] / vb[2], box[3] / vb[3])
    stretch = (st[0], st[1], box[0] - vb[0] * st[0], box[1] - vb[1] * st[1])
    s = min(st)
    ox = box[0] + (box[2] - vb[2] * s) / 2 - vb[0] * s
    oy = box[1] + (box[3] - vb[3] * s) / 2 - vb[1] * s
    contain = (s, s, ox, oy)
    res["zero_fit_stretch"] = evaluate(stretch, ans, ref)
    res["zero_fit_contain"] = evaluate(contain, ans, ref)
    init = bbox_init(ans, ref)
    tu = fit(ans, ref, init, True)
    ta = fit(ans, ref, init, False)
    res["fit_uniform"] = {"t": [round(v, 4) for v in tu], **evaluate(tu, ans, ref)}
    res["fit_aniso"] = {"t": [round(v, 4) for v in ta], "aspect_change": round(ta[1] / ta[0], 4), **evaluate(ta, ans, ref)}
    # IoU of silhouettes after the uniform fit, on the reference raster
    H, W = refm.shape
    a = apply(tu, ans)
    poly = np.round(np.c_[(a[:, 0] - REF_BOX[0]) * PX, (a[:, 1] - REF_BOX[1]) * PX]).astype(np.int32)
    am = np.zeros((H, W), np.uint8)
    cv2.fillPoly(am, [poly], 1)
    res["iou_uniform"] = round(float((am.astype(bool) & refm).sum() / (am.astype(bool) | refm).sum()), 3)
    sk = (V1 / "svg/skeleton.svg").read_text() if V1.name else None
    ref_d = body_path(sk)
    fu = res["fit_uniform"]
    zs = res["zero_fit_contain"]
    overlay(svg, tu, str(ROOT / f"out/{name}-fit.png"), ref_d,
            f"<b>{name}</b> &mdash; fitted (uniform scale + offset). Red: frame outline.<br>"
            f"mean {fu['mean']} u, p95 {fu['p95']} u ({fu['p95_pct_height']}% of height), max {fu['max']} u, IoU {res['iou_uniform']}", extra_css=css)
    overlay(svg, contain, str(ROOT / f"out/{name}-zerofit.png"), ref_d,
            f"<b>{name}</b> &mdash; zero-fit: answer's viewBox placed on the reference image's box (contain). Red: frame outline.<br>"
            f"mean {zs['mean']} u, p95 {zs['p95']} u ({zs['p95_pct_height']}% of height), max {zs['max']} u", extra_css=css)
    print(json.dumps(res))
    with open(ROOT / "measurements.jsonl", "a") as f:
        f.write(json.dumps(res) + "\n")


if __name__ == "__main__":
    main()
