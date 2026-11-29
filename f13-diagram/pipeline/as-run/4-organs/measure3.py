"""Per-structure check of an F13 answer drawn from a mesh reference (data/out/refs).

python measure3.py <answer.svg> <name> --sent <png sent> --data <data svg with data-part groups>
    --rect x,y,w,h [--no-body]

Renders every answer component and every reference structure in a unique flat colour, maps the
answer by the canvas rule (zero-fit) and by the uniform fit from measure2 (edge matching), and
reports, per reference structure, the answer component that overlaps it most and their IoU, and per
answer component its name (F13's comment) and the structure it lies on.
"""
import sys, json, pathlib, re, subprocess
import numpy as np, cv2
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from render import *
from measure2 import drawing_only


def idx_colour(i):
    """Unique flat colour for index i (1..4095): red = low byte, green fixed, blue 0x80 + high byte."""
    return f"#{i % 256:02x}32{0x80 + i // 256:02x}"


def decode(png):
    img = cv2.imread(png)  # BGR
    b, g, r = img[..., 0].astype(int), img[..., 1].astype(int), img[..., 2].astype(int)
    ok = (g == 0x32) & (b >= 0x80) & (b < 0x90)
    out = np.where(ok, r + 256 * (b - 0x80), 0)
    return out


def recolour_answer(svg):
    names = []
    def rep(m):
        i = len(names) + 1
        block = m.group(0)
        nm = re.search(r"<!--(.*?)-->", block)
        names.append(nm.group(1).strip() if nm else f"component-{i}")
        block = re.sub(r'fill="[^"]*"', f'fill="{idx_colour(i)}"', block)
        block = block.replace("<path ", '<path stroke="none" shape-rendering="crispEdges" ')
        return block
    out = re.sub(r'<g id="component-\d+"[^>]*>.*?</g></g>', rep, svg, flags=re.S)
    return out, names


def recolour_data(svg, with_body=True):
    names = []
    def rep(m):
        part = m.group(1)
        if part == "body" and not with_body:
            return ""
        i = len(names) + 1
        names.append(part)
        block = re.sub(r'fill="[^"]*"', f'fill="{idx_colour(i)}"', m.group(0))
        block = re.sub(r'stroke="[^"]*"', 'stroke="none"', block)
        return block.replace("<path ", '<path shape-rendering="crispEdges" ')
    out = re.sub(r'<g data-part="([^"]+)"[^>]*>.*?</g>', rep, svg, flags=re.S)
    return out, names


def main():
    a = sys.argv[1:]
    ans_path, name = a[0], a[1]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    sent = opt("--sent")
    data_svg = pathlib.Path(opt("--data")).read_text()
    rect = tuple(float(v) for v in opt("--rect").split(","))
    H0, W0 = cv2.imread(sent).shape[:2]
    W, H = 432, round(432 * rect[3] / rect[2])  # analysis raster
    Wc = 16 * round(1024 * W0 / H0 / 16) if W0 <= H0 else 1024
    Hc = 1024 if W0 <= H0 else 16 * round(1024 * H0 / W0 / 16)
    zero = (rect[2] / Wc, rect[3] / Hc, rect[0], rect[1])
    # the uniform fit from measure2 (edges of the answer against edges of the sent image)
    r2 = subprocess.run([sys.executable, str(ROOT / "tools/measure2.py"), ans_path, name, "--sent", sent,
                         "--box", ",".join(map(str, rect)), "--cmp", sent, "--mode", "ink",
                         "--height", str(rect[3])], capture_output=True, text=True, check=True)
    m2 = json.loads(r2.stdout)
    fitu = tuple(m2["fit_uniform"]["t"])
    ans_svg, anames = recolour_answer(drawing_only(pathlib.Path(ans_path).read_text()))
    ref_svg, rnames = recolour_data(data_svg, with_body="--no-body" not in a)
    rp = str(ROOT / f"tmp/{name}-refidx.png")
    chrome_png(page(set_box(ref_svg, rect, W, H), W, H), W, H, rp)
    R = decode(rp)
    out = {"name": name, "rect": rect, "canvas": [Wc, Hc], "edge_zero_fit": {k: m2["zero_fit"][k] for k in ("mean", "p95", "max", "p95_pct")},
           "edge_fit_uniform": {k: m2["fit_uniform"][k] for k in ("t", "mean", "p95", "max", "p95_pct")}, "answer_components": anames}
    for key, t in (("zero", zero), ("fit", fitu)):
        sx, sy, tx, ty = t
        inv = ((rect[0] - tx) / sx, (rect[1] - ty) / sy, rect[2] / sx, rect[3] / sy)
        ap = str(ROOT / f"tmp/{name}-ansidx-{key}.png")
        chrome_png(page(set_box(ans_svg, inv, W, H), W, H), W, H, ap)
        A = decode(ap)
        per_ref = []
        for j, rn in enumerate(rnames, 1):
            rm = R == j
            if rm.sum() == 0:
                continue
            best = (0.0, None)
            for i, an in enumerate(anames, 1):
                am = A == i
                inter = (am & rm).sum()
                if inter == 0:
                    continue
                iou = inter / (am | rm).sum()
                if iou > best[0]:
                    best = (iou, an)
            # also: union of all answer components whose majority lies on this structure
            per_ref.append({"structure": rn, "px": int(rm.sum()), "best_component": best[1], "iou": round(float(best[0]), 3)})
        per_ans = []
        for i, an in enumerate(anames, 1):
            am = A == i
            n = int(am.sum())
            if n == 0:
                per_ans.append({"component": an, "px": 0})
                continue
            lab, cnt = np.unique(R[am], return_counts=True)
            k = np.argmax(cnt)
            on = rnames[lab[k] - 1] if lab[k] > 0 else "(outside)"
            per_ans.append({"component": an, "px": n, "lies_on": on, "share": round(float(cnt[k] / n), 3)})
        # union IoU of all drawn structures vs all reference structures except the body
        body_j = rnames.index("body") + 1 if "body" in rnames else -1
        refall = (R > 0) & (R != body_j)
        ansall = A > 0
        out[key] = {"per_structure": per_ref, "per_component": per_ans,
                    "iou_all_drawn": round(float((refall & ansall).sum() / max(1, (refall | ansall).sum())), 3)}
        # overlay: answer (light) with reference structure boundaries in red
        Wd = 390
        Hd = round(Wd * rect[3] / rect[2])
        tmp = str(ROOT / f"tmp/{name}-{key}-ansvis.png")
        chrome_png(page(set_box(drawing_only(pathlib.Path(ans_path).read_text()), inv, Wd, Hd), Wd, Hd), Wd, Hd, tmp)
        base = cv2.imread(tmp).astype(float)
        base = 255 - (255 - base) * 0.65
        Rd = cv2.resize(R.astype(np.uint8), (Wd, Hd), interpolation=cv2.INTER_NEAREST)
        edge = np.zeros_like(Rd, bool)
        edge[:-1] |= Rd[:-1] != Rd[1:]
        edge[:, :-1] |= Rd[:, :-1] != Rd[:, 1:]
        edge = cv2.dilate(edge.astype(np.uint8), np.ones((2, 2), np.uint8)) > 0
        base[edge] = (0, 0, 220)
        cap = np.full((64, Wd, 3), 244, np.uint8)
        e = m2["zero_fit" if key == "zero" else "fit_uniform"]
        lines = [name[:60], ("zero-fit: canvas rule" if key == "zero" else "fitted: uniform scale + offset") + f", IoU drawn {out[key]['iou_all_drawn']}",
                 f"edges mean {e['mean']} u  p95 {e['p95']} u ({e['p95_pct']}% of crop height)", "red = reference structure edges"]
        for i, ln in enumerate(lines):
            cv2.putText(cap, ln, (6, 14 + i * 15), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (30, 30, 30), 1, cv2.LINE_AA)
        cv2.imwrite(str(ROOT / f"out/{name}-{key}-structures.png"), np.vstack([cap, base.astype(np.uint8)]))
    print(json.dumps(out))
    with open(ROOT / "measurements.jsonl", "a") as f:
        f.write(json.dumps(out) + "\n")


if __name__ == "__main__":
    main()
