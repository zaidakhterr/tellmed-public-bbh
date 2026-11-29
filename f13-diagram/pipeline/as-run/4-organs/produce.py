"""Production pass: one atlas figure drawn by F13 from a mesh reference, named from the reference.

python produce.py <data ref name> <figure id> --style line|flat [--words "..."] [--labels]
                  [--categories bone,cartilage] [--min-px N] [--no-request]

1. Builds the reference: the data SVG without the skin, only the chosen categories, restyled
   (line: white fill, dark stroke; flat: the data's fills), cropped to the structures' bounding box
   plus 3 % margin, long side 1600 px. Saves ref/atlas/<id>.png and the crop rectangle.
2. Sends it to F13 (f13-diagram/pipeline/f13-request.ts, slug a-<id>) unless the raw answer exists.
3. Fits the answer to the frame (uniform scale + offset, edge matching, tools/measure2.py).
4. Assigns each drawn shape to the reference structure it overlaps most; writes atlas/<id>.svg
   with one <g data-part data-node data-side data-fma data-name> per structure, a per-figure
   report atlas/<id>.json and overlays out/atlas-<id>-*.png.
"""
import sys, json, pathlib, re, subprocess
import numpy as np, cv2
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from render import *
from measure2 import drawing_only
from measure3 import idx_colour, decode

ATLAS = pathlib.Path(__import__("os").environ.get("ATLAS_OUT", str(ROOT / "figs")))
KEEP = None


def opt(a, k, d=None):
    return a[a.index(k) + 1] if k in a else d


def structure_groups(svg):
    return [(m.group(1), m.group(0)) for m in re.finditer(r'<g data-part="([^"]+)"[^>]*>.*?</g>', svg, flags=re.S)]


EXCLUDE = None


def build_reference(ref_name, fig, style, cats, min_px):
    side = json.loads(pathlib.Path(ref_name + ".json").read_text())
    svg = pathlib.Path(opt(sys.argv, "--gt")).read_text()
    meta = {s["id"]: s for s in side["structures"]}
    keep, dropped = [], []
    for pid, block in structure_groups(svg):
        if pid == "body":
            continue
        s = meta.get(pid)
        if s is None or (cats and s["category"] not in cats):
            continue
        if KEEP is not None and pid not in KEEP:
            continue
        if EXCLUDE and re.search(EXCLUDE, pid):
            dropped.append(pid)
            continue
        if s["pixels"] < min_px:
            dropped.append(pid)
            continue
        keep.append((pid, block))
    head = re.match(r"<svg[^>]*>", svg).group(0)

    def styled(blocks, mode):
        out = []
        for pid, b in blocks:
            if mode == "line":
                b = re.sub(r'fill="#[0-9a-fA-F]{6}"', 'fill="#ffffff"', b)
                b = re.sub(r'stroke="[^"]*"', 'stroke="#111111"', b)
                b = re.sub(r'stroke-width="[^"]*"', f'stroke-width="{sw}"', b)
            out.append(b)
        return head + "".join(out) + "</svg>"

    rect0 = side["frame"]["rect"]
    sw = round(rect0[3] / 300, 3)  # stroke about 5 px at 1600 px
    # bounding box of the kept structures, from a render at the data's own rectangle
    W0, H0 = side["width"], side["height"]
    tmp = str(ROOT / f"tmp/{fig}-bbox.png")
    chrome_png(page(set_box(styled(keep, "flat"), rect0, W0, H0), W0, H0), W0, H0, tmp)
    m = cv2.imread(tmp).min(axis=2) < 250
    ys, xs = np.where(m)
    u = rect0[2] / W0
    bx0, bx1 = rect0[0] + xs.min() * u, rect0[0] + (xs.max() + 1) * u
    by0, by1 = rect0[1] + ys.min() * u, rect0[1] + (ys.max() + 1) * u
    mg = 0.03 * max(bx1 - bx0, by1 - by0)
    rect = [round(bx0 - mg, 3), round(by0 - mg, 3), round(bx1 - bx0 + 2 * mg, 3), round(by1 - by0 + 2 * mg, 3)]
    L = 1600
    W, H = (round(L * rect[2] / rect[3]), L) if rect[3] >= rect[2] else (L, round(L * rect[3] / rect[2]))
    ref_svg = styled(keep, style)
    (ROOT / "ref/atlas").mkdir(parents=True, exist_ok=True)
    png = str(ROOT / f"ref/atlas/{fig}.png")
    chrome_png(page(set_box(ref_svg, rect, W, H), W, H), W, H, png)
    idx_svg = head + "".join(b for _, b in keep) + "</svg>"
    (ROOT / f"ref/atlas/{fig}.svg").write_text(idx_svg)
    return side, meta, keep, dropped, rect, png, (W, H)


def main():
    a = sys.argv[1:]
    ref_name, fig = a[0], a[1]
    style = opt(a, "--style", "line")
    cats = [c for c in opt(a, "--categories", "").split(",") if c]
    min_px = int(opt(a, "--min-px", "0"))
    global EXCLUDE, KEEP
    EXCLUDE = opt(a, "--exclude")
    if opt(a, "--keep"):
        KEEP = set(json.loads(pathlib.Path(opt(a, "--keep")).read_text()))
    side, meta, keep, dropped, rect, png, (W, H) = build_reference(ref_name, fig, style, cats, min_px)
    view = side["view"]
    words = opt(a, "--words") or f"{side['regionTitle'].lower()}, {view} view, as in this picture"
    slug = opt(a, "--answer") or f"b-{fig}"
    raw = ROOT / f"raw/{slug}.svg"
    if not raw.exists() and "--no-request" not in a:
        # The repo's one F13 step (f13-diagram/pipeline/f13-request.ts) replaces the as-run tools/f13.ts.
        repo = pathlib.Path(__file__).resolve().parents[4]
        cmd = ["node", f"--env-file-if-exists={repo / '.env'}", str(repo / "f13-diagram/pipeline/f13-request.ts"), str(ROOT), slug, words, "--ref", png]
        if "--labels" in a:
            cmd.append("--labels")
        r = subprocess.run(cmd, capture_output=True, text=True)
        print(r.stdout.strip()[:300], r.stderr.strip()[:400])
        if r.returncode == 3:
            print("AUTH FAILED: stop drawing"); sys.exit(3)
    if not raw.exists():
        print("no answer"); return
    import hashlib
    ref_hash = hashlib.sha256(pathlib.Path(png).read_bytes()).hexdigest()[:16]
    sent_log = ROOT / "ref/atlas/sent.json"
    (ROOT / "ref/atlas").mkdir(parents=True, exist_ok=True)
    sent = json.loads(sent_log.read_text()) if sent_log.exists() else {}
    if slug not in sent or "--no-request" not in a:
        sent[slug] = ref_hash
        sent_log.write_text(json.dumps(sent, indent=1))
    elif sent[slug] != ref_hash:
        print(f"REFUSED: the reference for {slug} changed since it was sent; re-request instead"); return
    # fit
    r2 = subprocess.run([sys.executable, str(ROOT / "tools/measure2.py"), str(raw), f"atlas-{fig}", "--sent", png,
                         "--box", ",".join(map(str, rect)), "--cmp", png, "--mode", "ink", "--height", str(rect[3])],
                        capture_output=True, text=True, check=True)
    m2 = json.loads(r2.stdout)
    t = tuple(m2["fit_uniform"]["t"])
    sx, sy, tx, ty = t
    Wc, Hc = m2["canvas"][2], m2["canvas"][3]
    # assignment rasters at the reference's resolution / 2
    Wa, Ha = W // 2, H // 2
    ref_idx_svg = (ROOT / f"ref/atlas/{fig}.svg").read_text()
    rnames = []
    groups_spec = [g.split("=", 1) for g in (opt(a, "--group-by") or "").split(";") if g]
    def group_of(pid):
        for gname, rx in groups_spec:
            if re.search(rx, pid):
                sd = "right" if pid.startswith("right-") else "left" if pid.startswith("left-") else ""
                return gname.replace("{side}", sd).strip("-")
        return pid
    for pid in list(meta):
        g = group_of(pid)
        if g != pid and g not in meta:
            meta[g] = {"id": g, "name": g.replace("-", " ").capitalize(), "fma": None,
                       "side": "right" if g.startswith("right-") else "left" if g.startswith("left-") else "mid", "category": "group"}
    def rrep(mm):
        g = group_of(mm.group(1))
        if g not in rnames:
            rnames.append(g)
        b = re.sub(r'fill="[^"]*"', f'fill="{idx_colour(rnames.index(g) + 1)}"', mm.group(0))
        b = re.sub(r'stroke="[^"]*"', 'stroke="none"', b)
        return b.replace("<path ", '<path shape-rendering="crispEdges" ')
    ref_idx_svg = re.sub(r'<g data-part="([^"]+)"[^>]*>.*?</g>', rrep, ref_idx_svg, flags=re.S)
    assert len(rnames) < 4000, "too many structures for 8-bit index"
    rp = str(ROOT / f"tmp/{fig}-refidx.png")
    chrome_png(page(set_box(ref_idx_svg, rect, Wa, Ha), Wa, Ha), Wa, Ha, rp)
    R = decode(rp)
    full = raw.read_text()
    draw = drawing_only(full)
    comps = re.findall(r'<g id="component-\d+"[^>]*>.*?</g></g>', draw, flags=re.S)
    # simplify before scoring, so what is scored is what ships (tolerance in frame units, converted to canvas units)
    from simplify import simplify_comp, segments
    TOL = float(opt(a, "--simplify", "0.1"))
    seg_raw = sum(segments(d) for c in comps for d in re.findall(r'\sd="([^"]+)"', c))
    comps = [simplify_comp(c, TOL / sx) for c in comps]
    seg_simple = sum(segments(d) for c in comps for d in re.findall(r'\sd="([^"]+)"', c))
    if len(comps) >= 4000:
        print("too many components", len(comps)); return
    cnames = [((re.search(r"<!--(.*?)-->", c) or [None, f"component-{i+1}"])[1]).strip() for i, c in enumerate(comps)]
    idx_draw = re.match(r"<svg[^>]*>", draw).group(0) + "<g>" + "".join(
        re.sub(r'fill="[^"]*"', f'fill="{idx_colour(i + 1)}"', c).replace("<path ", '<path stroke="none" shape-rendering="crispEdges" ')
        for i, c in enumerate(comps)) + "</g></svg>"
    inv = ((rect[0] - tx) / sx, (rect[1] - ty) / sy, rect[2] / sx, rect[3] / sy)
    ap = str(ROOT / f"tmp/{fig}-ansidx.png")
    chrome_png(page(set_box(idx_draw, inv, Wa, Ha), Wa, Ha), Wa, Ha, ap)
    A = decode(ap)
    nR, nA = len(rnames), len(comps)
    M = np.zeros((nA + 1, nR + 1), np.int64)  # overlap counts, row 0 / col 0 = none
    np.add.at(M, (A.ravel(), R.ravel()), 1)
    comp_px = M[1:].sum(1)
    struct_px = M[:, 1:].sum(0)
    assign = {}
    comp_rows = []
    for i in range(nA):
        n = comp_px[i]
        if n == 0:
            comp_rows.append({"component": i + 1, "f13": cnames[i], "px": 0, "status": "hidden"}); continue
        row = M[i + 1, 1:]
        j = int(np.argmax(row))
        share = row[j] / n
        bg = M[i + 1, 0] / n
        if bg >= 0.5:
            status, sid = "invented", None
        else:
            sid = rnames[j]
            status = "on" if share >= 0.5 else "straddles"
            assign.setdefault(sid, []).append(i + 1)
        comp_rows.append({"component": i + 1, "f13": cnames[i], "px": int(n), "status": status, "structure": sid,
                          "share": round(float(share), 3)})
    srows = []
    counts = {"exact": 0, "split": 0, "merged": 0, "weak": 0, "missing": 0}
    for j, sid in enumerate(rnames, 1):
        sm = R == j
        npx = int(sm.sum())
        cs = assign.get(sid, [])
        if cs:
            um = np.isin(A, cs)
            iou = float((um & sm).sum() / (um | sm).sum())
        else:
            iou = 0.0
        if cs and iou >= 0.5:
            status = "exact" if len(cs) == 1 else "split"
        elif cs:
            status = "weak"
        else:
            # painted mostly by a shape assigned elsewhere?
            col = M[1:, j]
            k = int(np.argmax(col)) if col.sum() else -1
            status = "merged" if k >= 0 and col[k] / max(1, npx) >= 0.5 else "missing"
        counts[status] += 1
        s = meta[sid]
        srows.append({"id": sid, "name": s["name"], "fma": s.get("fma"), "side": s.get("side"), "px": npx,
                      "components": cs, "iou": round(iou, 3), "status": status,
                      "f13_names": sorted({cnames[c - 1] for c in cs})})
    invented = sum(1 for c in comp_rows if c["status"] == "invented")
    tot = max(1, int((R > 0).sum()))
    for r in srows:
        r["share_of_figure"] = round(r["px"] / tot, 4)
    bad = [r for r in srows if r["status"] in ("merged", "weak", "missing")]
    slivers = [r["id"] for r in bad if r["share_of_figure"] < 0.005]
    others = [r["id"] for r in bad if r["share_of_figure"] >= 0.005]
    passed = counts["merged"] == 0 and counts["weak"] == 0 and counts["missing"] == 0
    # slivers: structures showing less than 0.5 % of all structure pixels in this view (rule fixed before use)
    total_px = int((R > 0).sum())
    failing = [j for j, sid in enumerate(rnames, 1) if True]
    slivers_failed = []
    other_failed = []
    # centroids in frame units of each structure's drawn shapes (for the sidedness check)
    def centroid(mask):
        ys, xs = np.where(mask)
        if len(xs) == 0:
            return None
        return [round(rect[0] + (xs.mean() + 0.5) * rect[2] / Wa, 2), round(rect[1] + (ys.mean() + 0.5) * rect[3] / Ha, 2)]
    for r in srows:
        r["drawn_centroid"] = centroid(np.isin(A, r["components"])) if r["components"] else None
        r["ref_centroid"] = centroid(R == rnames.index(r["id"]) + 1)
    # the atlas SVG: F13's shapes grouped per structure, in the order of their first shape
    ATLAS.mkdir(exist_ok=True)
    order = sorted(assign, key=lambda sid: min(assign[sid]))
    groups = []
    status_of = {r["id"]: r["status"] for r in srows}
    tag = lambda c: re.sub(r'^<g id="component-(\d+)"', lambda mm: f'<g id="{fig}-c{mm.group(1)}" data-f13-name="{cnames[int(mm.group(1)) - 1]}"', comps[c - 1])
    named = [sid for sid in order if status_of[sid] in ("exact", "split")]
    for sid in order:
        s = meta[sid]
        inner = "".join(tag(c) for c in assign[sid])
        if sid in named:
            groups.append(f'<g data-part="{sid}" data-node="{sid}" data-side="{s.get("side") or "mid"}" data-fma="{s.get("fma") or ""}" data-name="{s["name"]}">{inner}</g>')
        else:
            # a shape that does not match its structure well (weak): kept, but not named as that part
            groups.append(f'<g data-role="unmatched" data-status="{status_of[sid]}" data-nearest="{sid}">{inner}</g>')
    order = named
    inv_c = [c for c in comp_rows if c["status"] == "invented"]
    if inv_c:
        groups.append('<g data-role="unmatched" data-status="invented">' + "".join(comps[c["component"] - 1] for c in inv_c) + "</g>")
    title = f"{side['regionTitle']}, {view} view, {fig}"
    svg_out = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {Wc:g} {Hc:g}" width="{Wc:g}" height="{Hc:g}" '
               f'data-view="{view}" data-region="{side["region"]}" data-place-matrix="{sx:.6f} 0 0 {sy:.6f} {tx:.4f} {ty:.4f}">'
               f"<title>{title}</title><desc>Drawn by F13 Espresso from an orthographic render of BodyParts3D 4.0 meshes "
               f"(c) The Database Center for Life Science, CC BY 4.0. Parts named from the reference by overlap. "
               f"Placement on the TellMed frame: frameX = {sx:.6f} * x + {tx:.4f}, frameY = {sy:.6f} * y + {ty:.4f}.</desc>"
               + "".join(groups) + "</svg>")
    (ATLAS / f"{fig}.svg").write_text(svg_out)
    report = {"id": fig, "reference": ref_name, "region": side["region"], "view": view, "level": side["level"],
              "layer": side["layer"], "style": style, "words": words, "labels": "--labels" in a,
              "categories": cats, "dropped_small": dropped, "sent_rect": rect, "sent_px": [W, H],
              "canvas": [Wc, Hc], "place": {"matrix": [sx, 0, 0, sy, tx, ty], "rect": [tx, ty, Wc * sx, Hc * sy]},
              "zero_fit_scale_ratio": m2["fit_uniform"]["vs_zero_scale"],
              "edge_error": {"zero_fit": {k: m2["zero_fit"][k] for k in ("mean", "p95", "max")},
                             "fitted": {k: m2["fit_uniform"][k] for k in ("mean", "p95", "max")}},
              "structures": len(rnames), "components": nA, "simplify": {"tolerance_frame_units": TOL, "segments_raw": seg_raw, "segments": seg_simple}, "counts": counts, "invented": invented, "pass": passed,
              "failed_slivers": slivers, "failed_other": others, "pass_except_slivers": not others,
              "per_structure": srows, "per_component": comp_rows}
    (ATLAS / f"{fig}.json").write_text(json.dumps(report, indent=1))
    # overlay: the named figure on the frame, each structure in its own hue, reference edges in red
    Wd = 390
    Hd = round(Wd * rect[3] / rect[2])
    col = {}
    rng = np.random.default_rng(3)
    for sid in order:
        col[sid] = "#%02x%02x%02x" % tuple(int(v) for v in rng.integers(90, 230, 3))
    vis = re.sub(r'(<g data-part="([^"]+)"[^>]*>)(.*?)(?=<g data-part=|<g data-role=|</svg>)',
                 lambda mm: mm.group(1) + re.sub(r'fill="#[0-9a-fA-F]{6}"', f'fill="{col.get(mm.group(2), "#cccccc")}"', mm.group(3)),
                 svg_out, flags=re.S)
    tmp = str(ROOT / f"tmp/{fig}-vis.png")
    chrome_png(page(set_box(vis, inv, Wd, Hd), Wd, Hd), Wd, Hd, tmp)
    base = cv2.imread(tmp)
    Rd = cv2.resize(R.astype(np.uint8), (Wd, Hd), interpolation=cv2.INTER_NEAREST)
    edge = np.zeros_like(Rd, bool)
    edge[:-1] |= Rd[:-1] != Rd[1:]
    edge[:, :-1] |= Rd[:, :-1] != Rd[:, 1:]
    base[edge] = (0, 0, 220)
    cap = np.full((64, Wd, 3), 244, np.uint8)
    e = report["edge_error"]["fitted"]
    lines = [f"{fig}  ({'PASS' if passed else 'fail'})",
             f"{len(rnames)} structures: " + ", ".join(f"{k} {v}" for k, v in counts.items() if v) + f"; invented {invented}",
             f"edge error after fit: mean {e['mean']} u, p95 {e['p95']} u", "colour = drawn shape per named part; red = reference edges"]
    for i, ln in enumerate(lines):
        cv2.putText(cap, ln, (6, 14 + i * 15), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (30, 30, 30), 1, cv2.LINE_AA)
    cv2.imwrite(str(ROOT / f"out/atlas-{fig}.png"), np.vstack([cap, base]))
    import rescore  # the position bound is part of the pass rule: applied to every new figure before anything reads it
    rb = rescore.rescore(str(ATLAS / f"{fig}.json"))
    assert rb["rescored"], rb
    report = json.load(open(ATLAS / f"{fig}.json"))
    print(json.dumps({k: report[k] for k in ("id", "structures", "components", "counts", "invented", "pass", "pass_except_slivers", "failed_slivers", "edge_error")}))


if __name__ == "__main__":
    main()
