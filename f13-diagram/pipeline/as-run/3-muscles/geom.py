"""Geometry and scoring helpers for the muscles pass (parse F13 / reference paths, rasterise, score by the pass rule)."""
import re
import numpy as np, cv2
from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString
from shapely.ops import unary_union
from scipy.spatial import cKDTree

EDGE_P95, CENTROID, IOU = 3.0, 2.0, 0.5


def parse_rings(d, steps=8):
    toks = re.findall(r'[MLCZmlcz]|-?\d*\.?\d+(?:[eE]-?\d+)?', d)
    rings, cur, i, cmd, pos = [], [], 0, None, (0.0, 0.0)
    while i < len(toks):
        t = toks[i]
        if t in 'MLCZmlcz':
            cmd = t.upper(); i += 1
            if cmd == 'Z':
                if len(cur) >= 3: rings.append(cur)
                cur = []
            continue
        if cmd == 'M':
            if len(cur) >= 3: rings.append(cur)
            pos = (float(toks[i]), float(toks[i + 1])); cur = [pos]; i += 2; cmd = 'L'
        elif cmd == 'L':
            pos = (float(toks[i]), float(toks[i + 1])); cur.append(pos); i += 2
        elif cmd == 'C':
            p0 = np.array(pos); p1, p2, p3 = (np.array([float(toks[i + k]), float(toks[i + k + 1])]) for k in (0, 2, 4))
            for s in np.linspace(0, 1, steps + 1)[1:]:
                q = (1 - s) ** 3 * p0 + 3 * (1 - s) ** 2 * s * p1 + 3 * (1 - s) * s ** 2 * p2 + s ** 3 * p3
                cur.append((float(q[0]), float(q[1])))
            pos = (float(p3[0]), float(p3[1])); i += 6
        else:
            raise ValueError(f'path command {cmd}')
    if len(cur) >= 3: rings.append(cur)
    return rings


def nonzero_geom(rings):
    """F13 components (nonzero fill): a ring nested inside a larger one is a hole, others add."""
    polys = sorted((Polygon(r).buffer(0) for r in rings if len(r) >= 3), key=lambda p: -p.area)
    g = Polygon()
    for p in polys:
        if p.is_empty: continue
        g = g.difference(p) if g.contains(p.buffer(-1e-6)) and not p.equals(g) else g.union(p)
    return g


def evenodd_geom(rings):
    """Reference structures (fill-rule evenodd)."""
    g = Polygon()
    for r in rings:
        if len(r) < 3: continue
        p = Polygon(r).buffer(0)
        if not p.is_empty: g = g.symmetric_difference(p)
    return g


def to_frame(rings, m):
    sx, _, _, sy, tx, ty = m
    return [[(sx * x + tx, sy * y + ty) for x, y in r] for r in rings]


def polys(g):
    if g.is_empty: return []
    if isinstance(g, Polygon): return [g]
    return [p for p in getattr(g, 'geoms', []) if isinstance(p, Polygon)]


def raster(g, box, res):
    """Boolean mask of geometry g on the grid box=(x0, y0, x1, y1) at res px per frame unit."""
    W, H = max(1, int(np.ceil((box[2] - box[0]) * res))), max(1, int(np.ceil((box[3] - box[1]) * res)))
    img = np.zeros((H, W), np.uint8)
    for p in polys(g):
        ext = np.round((np.array(p.exterior.coords) - box[:2]) * res - 0.5).astype(np.int32)
        cv2.fillPoly(img, [ext], 1)
        for h in p.interiors:
            cv2.fillPoly(img, [np.round((np.array(h.coords) - box[:2]) * res - 0.5).astype(np.int32)], 0)
    return img.astype(bool)


def outline(mask):
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    if not cs: return np.zeros((0, 2))
    return np.concatenate([c[:, 0, :] for c in cs]).astype(float) + 0.5


def score(ref, drawn, res):
    """IoU, one-sided edge p95 (drawn outline to reference outline), symmetric p95 and centroid distance, frame units."""
    if drawn.is_empty or ref.is_empty:
        return dict(iou=0.0, edge_p95=None, edge_p95_symmetric=None, centroid_dist=None, bound=False, ok=False)
    b = np.array(ref.union(drawn).bounds); b[:2] -= 1; b[2:] += 1
    R, D = raster(ref, b, res), raster(drawn, b, res)
    inter, uni = (R & D).sum(), (R | D).sum()
    iou = float(inter / max(1, uni))
    pe, pd = outline(R) / res, outline(D) / res
    if len(pe) and len(pd):
        d_dr = cKDTree(pe).query(pd)[0]; d_rd = cKDTree(pd).query(pe)[0]
        e95, es = float(np.percentile(d_dr, 95)), float(np.percentile(np.r_[d_dr, d_rd], 95))
    else:
        e95 = es = 1e9
    ys, xs = np.nonzero(R); yd, xd = np.nonzero(D)
    cd = float(np.hypot(xs.mean() - xd.mean(), ys.mean() - yd.mean()) / res) if len(xd) and len(xs) else 1e9
    bound = e95 <= EDGE_P95 and cd <= CENTROID
    return dict(iou=round(iou, 3), edge_p95=round(e95, 2), edge_p95_symmetric=round(es, 2), centroid_dist=round(cd, 2), bound=bool(bound), ok=bool(iou >= IOU and bound))


def d_poly(g, m, tol=0.0, nd=2):
    """Path data of a geometry (frame units) in a file's canvas units (matrix m), simplified by tol frame units."""
    sx, _, _, sy, tx, ty = m
    if tol: g = g.simplify(tol, preserve_topology=True)
    out = []
    for p in polys(g):
        for ring in [p.exterior, *p.interiors]:
            c = [((x - tx) / sx, (y - ty) / sy) for x, y in list(ring.coords)[:-1]]
            if len(c) >= 3:
                out.append('M' + 'L'.join(f'{x:.{nd}f} {y:.{nd}f}' for x, y in c) + 'Z')
    return ''.join(out)


def d_rim(g, m, tol=0.0, nd=2):
    """The outer rims of a geometry as open strokes (one outline for a union)."""
    sx, _, _, sy, tx, ty = m
    if tol: g = g.simplify(tol, preserve_topology=True)
    out = []
    for p in polys(g):
        for ring in [p.exterior, *p.interiors]:
            c = [((x - tx) / sx, (y - ty) / sy) for x, y in list(ring.coords)]
            if len(c) >= 2:
                out.append('M' + 'L'.join(f'{x:.{nd}f} {y:.{nd}f}' for x, y in c))
    return ''.join(out)


def segments(svg_text):
    """Path segments as the viewer build counts them: path commands in every d attribute."""
    return sum(len(re.findall(r'[MLHVCSQTAZmlhvcsqtaz]', d)) or 1 for d in re.findall(r'\sd="([^"]*)"', svg_text))
