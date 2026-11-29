"""General registration measure for an F13 answer drawn from a reference image.

python measure2.py <answer.svg> <name> --sent <png sent> --box x,y,w,h --cmp <png to compare>
    [--mode sil|ink] [--open N] [--keep-all]

--sent: the reference PNG that was sent (gives the canvas aspect).
--box:  the frame-unit rectangle that PNG shows.
--cmp:  a PNG of the same size and box holding what the answer should match (for `sil`, the image
        whose filled outline is compared; for `ink`, the structures whose edges are compared).
Canvas rule (found in e1): F13 draws on a canvas 1024 high and 16*round(1024*aspect/16) wide in
its own units; labels only grow the viewBox. Zero-fit maps that canvas onto --box.
Writes out/<name>-zerofit.png and out/<name>-fit.png (390 px wide), appends measurements.jsonl.
"""
import sys, json, pathlib, re
import numpy as np, cv2
from scipy.optimize import minimize
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from render import *
from measure import silhouette, contour_pts, Field, nn_dist, apply

BODY_H = 481.2


def drawing_only(svg: str) -> str:
    """Keep F13's drawn components; drop label text, leader lines and dots."""
    comps = re.findall(r'<g id="component-\d+"[^>]*>.*?</g></g>', svg, flags=re.S)
    if not comps:
        return re.sub(r"<text[^>]*>.*?</text>", "", svg, flags=re.S)
    head = re.match(r"<svg[^>]*>", svg).group(0)
    return head + "<g>" + "\n".join(comps) + "</g></svg>"


def edge_pts(mask):
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    if not cs:
        return np.zeros((0, 2))
    return np.concatenate([c[:, 0, :] for c in cs]).astype(float) + 0.5


def ink_mask(png):
    img = cv2.imread(png)
    border = np.concatenate([img[0], img[-1], img[:, 0], img[:, -1]])
    bg = np.median(border, axis=0)
    return (np.abs(img.astype(int) - bg).max(axis=2) > 18).astype(np.uint8)


def sub(p, n=6000):
    if len(p) <= n:
        return p
    return p[np.linspace(0, len(p) - 1, n).astype(int)]


def stats(d, height):
    return {"mean": round(float(d.mean()), 2), "median": round(float(np.median(d)), 2),
            "p95": round(float(np.percentile(d, 95)), 2), "max": round(float(d.max()), 2),
            "mean_pct": round(float(d.mean()) / height * 100, 2),
            "p95_pct": round(float(np.percentile(d, 95)) / height * 100, 2)}


def main():
    a = sys.argv[1:]
    svg_path, name = a[0], a[1]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    sent, cmp = opt("--sent"), opt("--cmp")
    box = tuple(float(v) for v in opt("--box").split(","))
    mode = opt("--mode", "sil")
    open_px = int(opt("--open", "0"))
    scale_ref = float(opt("--height", str(BODY_H)))  # what "% of height" is relative to
    svg_full = pathlib.Path(svg_path).read_text()
    svg = svg_full if "--keep-all" in a else drawing_only(svg_full)
    sh, sw = cv2.imread(sent).shape[:2]
    Wc = 16 * round(1024 * sw / sh / 16) if sw <= sh else 1024
    Hc = 1024 if sw <= sh else 16 * round(1024 * sh / sw / 16)
    canvas = (0.0, 0.0, float(Wc), float(Hc))
    ch, cw = cv2.imread(cmp).shape[:2]
    pxu = cw / box[2]  # px per frame unit in the comparison image
    # render the answer on its canvas at the comparison image's pixel density
    s = ch / Hc
    rw, rh = round(Wc * s), round(Hc * s)
    # pad the canvas by 25% on each side so drawing outside the canvas is not lost
    pad = 0.25
    pc = (-Wc * pad, -Hc * pad, Wc * (1 + 2 * pad), Hc * (1 + 2 * pad))
    pw, ph = round(pc[2] * s), round(pc[3] * s)
    rp = str(ROOT / f"tmp/{name}-canvas.png")
    chrome_png(page(set_box(svg, pc, pw, ph), pw, ph), pw, ph, rp)
    if mode == "sil":
        m = silhouette(rp, open_px)
        ap = contour_pts(m)
        rm = silhouette(cmp, open_px)
        rpnt = contour_pts(rm)
    else:
        m = ink_mask(rp)
        if open_px:
            m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (open_px, open_px)))
        ap = edge_pts(m)
        rm = ink_mask(cmp)
        rpnt = edge_pts(rm)
    ans = np.c_[pc[0] + ap[:, 0] / s, pc[1] + ap[:, 1] / s]  # canvas units
    ref = np.c_[box[0] + rpnt[:, 0] / pxu, box[1] + rpnt[:, 1] / pxu]  # frame units
    ans_s, ref_s = sub(ans), sub(ref)
    zero = (box[2] / Wc, box[3] / Hc, box[0], box[1])

    def ev(t):
        p = apply(t, ans_s)
        d1, d2 = nn_dist(p, ref_s), nn_dist(ref_s, p)
        r = stats(np.r_[d1, d2], scale_ref)
        r["answer_to_ref"] = round(float(d1.mean()), 2)
        r["ref_to_answer"] = round(float(d2.mean()), 2)
        return r

    fb = (box[0] - box[2] * 0.3, box[1] - box[3] * 0.3, box[2] * 1.6, box[3] * 1.6)
    res_f = 4.0 * 210.8 / box[2]
    f_ref = Field(ref, fb, res_f)

    def cost(p, uniform):
        t = (p[0], p[0], p[1], p[2]) if uniform else tuple(p)
        q = apply(t, ans_s)
        d1 = np.minimum(f_ref(q), box[3] * 0.12)
        d2 = np.minimum(Field(q, fb, res_f / 2)(ref_s), box[3] * 0.12)
        return d1.mean() + d2.mean()

    out = {"name": name, "mode": mode, "canvas": canvas, "box": box, "zero_fit": {"t": [round(v, 4) for v in zero], **ev(zero)}}
    for uniform in (True, False):
        p0 = [np.sqrt(zero[0] * zero[1]), zero[2], zero[3]] if uniform else list(zero)
        best = None
        for dy in (0, box[3] * 0.02, -box[3] * 0.02):
            q = list(p0)
            q[-1] += dy
            r = minimize(cost, q, args=(uniform,), method="Nelder-Mead", options={"xatol": 1e-5, "fatol": 1e-5, "maxiter": 3000})
            if best is None or r.fun < best.fun:
                best = r
        p = best.x
        t = (p[0], p[0], p[1], p[2]) if uniform else tuple(p)
        key = "fit_uniform" if uniform else "fit_aniso"
        out[key] = {"t": [round(v, 4) for v in t], "vs_zero_scale": [round(t[0] / zero[0], 4), round(t[1] / zero[1], 4)], **ev(t)}
    # overlays: the answer drawing in the frame, reference structures as red edges on top
    for key, t in (("zerofit", zero), ("fit", tuple(out["fit_uniform"]["t"]))):
        W = 390
        H = round(W * box[3] / box[2])
        sx, sy, tx, ty = t
        inv = ((box[0] - tx) / sx, (box[1] - ty) / sy, box[2] / sx, box[3] / sy)
        tmp = str(ROOT / f"tmp/{name}-{key}-ans.png")
        chrome_png(page(set_box(svg, inv, W, H), W, H), W, H, tmp)
        base = cv2.imread(tmp).astype(float)
        base = 255 - (255 - base) * 0.6  # lighten the answer
        e = cv2.resize(rm if mode == "sil" else rm, (W, H), interpolation=cv2.INTER_AREA)
        e = cv2.Canny((e * 255).astype(np.uint8), 50, 150) > 0 if mode == "sil" else cv2.Canny((e * 255).astype(np.uint8), 50, 150) > 0
        e = cv2.dilate(e.astype(np.uint8), np.ones((2, 2), np.uint8)) > 0
        base[e] = (0, 0, 220)
        r = out["zero_fit" if key == "zerofit" else "fit_uniform"]
        cap = np.full((64, W, 3), 244, np.uint8)
        lines = [f"{name}", ("zero-fit: canvas rule, no fitting" if key == "zerofit" else "fitted: uniform scale + offset"),
                 f"mean {r['mean']} u  p95 {r['p95']} u ({r['p95_pct']}%)  max {r['max']} u", "red = reference"]
        for i, ln in enumerate(lines):
            cv2.putText(cap, ln, (6, 14 + i * 15), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (30, 30, 30), 1, cv2.LINE_AA)
        cv2.imwrite(str(ROOT / f"out/{name}-{key}.png"), np.vstack([cap, base.astype(np.uint8)]))
    print(json.dumps(out))
    with open(ROOT / "measurements.jsonl", "a") as f:
        f.write(json.dumps(out) + "\n")


if __name__ == "__main__":
    main()
