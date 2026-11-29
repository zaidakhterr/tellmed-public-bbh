"""Refine pass (G): stitch the skeleton from base tiles, re-cut tiles and joint tiles into one drawing per view.

python -B stitch2.py front|back [--no-blend]

Ownership (one owner per point of every structure):
- re-cut tiles (plan2 'recut') replace the base tile(s) they name, as a group, when the group scores at least as well on
  the same structures (the manifest's checked rule first, then matched, then fewer failures);
- joint tiles (plan2 'joint') take their whole structures (patella, clavicle, scapula, hip bone, talus) from whichever
  tile owned them, and a band of y of each long bone they cut; they are adopted when they are checked, or when the
  structures they take were not all matched where they came from;
- the base tile keeps the rest (a long bone's remaining band).
Cut long bones: each piece is clipped geometrically to its band (fill polygon without stroke, plus the original outline
clipped to the band as an open stroke, so no line crosses the bone at the cut). Where two pieces meet, the cut is moved
inside the overlap (both drawings exist there) to the y where their cross-sections agree best; the remaining offset
is closed by warping the coarser piece over BLEND units towards the finer one (reported). Each cut bone is then
scored as one union against the whole-body reference (IoU >= 0.5, edge p95 <= 3, centroid <= 2); it counts as matched
only if that passes as well as every piece passing in its tile.
Writes f13/atlas2/skeleton-<view>-<unit>.svg, skeleton-<view>.svg/.json (with 'cuts' and 'seams'), like stitch.py.
"""
import json, os, re, sys, glob
import numpy as np, cv2
from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString, box as sbox, GeometryCollection
from shapely.ops import unary_union
from scipy.spatial import cKDTree
H = os.path.expandvars('$ATLAS_WORK')
B = f'{H}/build2'
A2 = f'{H}/f13/atlas2'
sys.path.insert(0, f'{B}/tools')
from stitch import restyle, STYLE, LIB, FRAME

OVERLAP = 5.0
BLEND = 8.0
EPS = 0.03  # fills overlap this much at a cut so no hairline shows
LONG = ('femur', 'tibia', 'fibula', 'humerus', 'radius', 'ulna')
# Bones the dataset splits into separate meshes (BodyParts3D part-of tree; the only bone with sub-part meshes is the
# sternum: manubrium, body of sternum, xiphoid process). The parent is drawn as the union of the same F13 shapes.
SUBPARTS = {'sternum': dict(name='Sternum', nameDe='Brustbein', fma='FMA7485', children=['manubrium', 'body-of-sternum', 'xiphoid-process'])}


# ---------- geometry ----------
def parse_rings(d, steps=10):
    toks = re.findall(r'[MLCZ]|-?\d*\.?\d+(?:[eE]-?\d+)?', d)
    rings, cur, i, cmd, pos = [], [], 0, None, (0.0, 0.0)
    while i < len(toks):
        t = toks[i]
        if t in 'MLCZ':
            cmd = t; i += 1
            if t == 'Z':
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


def fill_geom(rings):
    """Nonzero fill of F13 components: rings nested in a larger ring are holes, others are added."""
    polys = sorted((Polygon(r).buffer(0) for r in rings), key=lambda p: -p.area)
    g = Polygon()
    for p in polys:
        if p.is_empty: continue
        g = g.difference(p) if g.contains(p.buffer(-1e-6)) and not p.equals(g) else g.union(p)
    return g


def to_frame(rings, m):
    sx, _, _, sy, tx, ty = m
    return [[(sx * x + tx, sy * y + ty) for x, y in r] for r in rings]


def to_canvas(geom_coords, m):
    sx, _, _, sy, tx, ty = m
    return [((x - tx) / sx, (y - ty) / sy) for x, y in geom_coords]


def d_poly(g, m):
    out = []
    polys = [g] if isinstance(g, Polygon) else [p for p in getattr(g, 'geoms', []) if isinstance(p, Polygon)]
    for p in polys:
        for ring in [p.exterior, *p.interiors]:
            c = to_canvas(list(ring.coords)[:-1], m)
            if len(c) >= 3:
                out.append('M' + 'L'.join(f'{x:.2f} {y:.2f}' for x, y in c) + 'Z')
    return ''.join(out)


def d_lines(g, m):
    out = []
    lines = [g] if isinstance(g, LineString) else [l for l in getattr(g, 'geoms', []) if isinstance(l, LineString)]
    for l in lines:
        c = to_canvas(list(l.coords), m)
        if len(c) >= 2:
            out.append('M' + 'L'.join(f'{x:.2f} {y:.2f}' for x, y in c))
    return ''.join(out)


def cross(g, y, x0=-200, x1=200):
    """Main interval of a shape's horizontal cross-section at y (the widest), or None."""
    s = g.intersection(LineString([(x0, y), (x1, y)]))
    segs = [s] if isinstance(s, LineString) else [l for l in getattr(s, 'geoms', []) if isinstance(l, LineString)]
    segs = [l for l in segs if l.length > 0.05]
    if not segs: return None
    l = max(segs, key=lambda l: l.length)
    xs = [c[0] for c in l.coords]
    return min(xs), max(xs)


def warp(coords, c, side, dl, dr, ref_iv):
    """Shift x of points within BLEND of the cut on `side` (+1: y > c, -1: y < c), fading out, so the cross-section at
    the cut moves by dl (left edge) and dr (right edge)."""
    out = []
    xl, xr = ref_iv
    dense = []
    for (x0, y0), (x1, y1) in zip(coords, coords[1:] + coords[:1]):  # at most 0.2 units between points, so straight edges bend too
        n = max(1, int(np.ceil(np.hypot(x1 - x0, y1 - y0) / 0.2)))
        dense += [(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n) for k in range(n)]
    for x, y in dense:
        d = (y - c) * side
        if d < BLEND:  # full shift at and beyond the cut (that side is clipped away), easing out over BLEND
            t = 1 - max(0.0, d) / BLEND; t = t * t * (3 - 2 * t)
            u = 0 if xr == xl else min(1, max(0, (x - xl) / (xr - xl)))
            x = x + (dl + (dr - dl) * u) * t
        out.append((x, y))
    return out


# ---------- figures ----------
def checked_of(r):
    c = r['counts']; frac = (c['exact'] + c['split']) / max(1, r['structures'])
    return r['pass'] or (r['pass_except_slivers'] and frac >= 0.8)


def score(r, only=None):
    """(checked, matched, -failures, exact) over all of a figure's structures, or only those in `only`."""
    per = [s for s in r['per_structure'] if only is None or s['id'] in only]
    ok = [s for s in per if s['status'] in ('exact', 'split')]
    bad = [s for s in per if s['status'] not in ('exact', 'split')]
    if only is None:
        chk = checked_of(r)
    else:  # shares over the structures in question, not the whole figure (a subset makes a sliver bigger)
        tot = max(1, sum(s['px'] for s in per))
        big_bad = [s for s in bad if s['px'] / tot >= 0.005]
        chk = not bad or (not big_bad and len(ok) / max(1, len(per)) >= 0.8)
    return (chk, len(ok), -len(bad), sum(1 for s in ok if s['status'] == 'exact'))


def fig_report(fid):
    return json.load(open(f'{B}/tilefigs/{fid}.json'))


def best(fid):
    c = [f for f in (fid, fid + '-flat') if os.path.exists(f'{B}/tilefigs/{f}.json')]
    for f in c:
        assert 'bound_rule' in fig_report(f), f'{f}: not scored with the position bound'
    return max(c, key=lambda f: score(fig_report(f))) if c else None


def groups_of(fid):
    """structure id -> (status, inner xml) for named and unmatched groups of a tile figure."""
    svg = open(f'{B}/tilefigs/{fid}.svg').read()
    out = {}
    for m in re.finditer(r'<g (data-part="([^"]+)"|data-role="unmatched" data-status="([^"]+)"(?: data-nearest="([^"]+)")?)[^>]*>(.*?)(?=<g data-part=|<g data-role=|</svg>)', svg, re.S):
        part, status, nearest, inner = m.group(2), m.group(3), m.group(4), m.group(5)
        if status == 'invented':
            out.setdefault('__invented__', []).append(inner); continue
        out[part or nearest] = (bool(part), inner[:-4])
    return out


def main(view, blend=True):
    system, fill, stroke = STYLE['sk']
    base_plan = json.load(open(f'{B}/tiles/plan-{view}.json'))
    plan2 = json.load(open(f'{B}/tiles/plan2-{view}.json'))
    whole = json.load(open(f'{B}/tiles/whole-{view}-3-fine-bones.json'))
    denominator = {s['id']: s for s in whole['structures'] if s['category'] in ('bone', 'cartilage')}
    decisions = []
    # 1. base units, as stitch.py chose them (whole tile or its split sets)
    units = {}  # unit id -> dict(fig, owned set, cuts {sid: [lo, hi]}, kind)
    for tid in sorted(t for t in base_plan if '~' not in t):
        wf = best(f'sk-{tid}-{view}')
        sets = sorted(t for t in base_plan if t.startswith(tid + '~'))
        sf = [best(f'sk-{t.replace("~", "-")}-{view}') for t in sets]
        use_sets = False
        if sets and all(sf):
            ss = [score(fig_report(f)) for f in sf]
            comp = (all(x[0] for x in ss), sum(x[1] for x in ss), sum(x[2] for x in ss), sum(x[3] for x in ss))
            use_sets = wf is None or comp > score(fig_report(wf))
        if use_sets:
            for t, f in zip(sets, sf):
                units[t.replace('~', '-')] = dict(fig=f, owned=set(base_plan[t]['owned']), cuts={}, kind='base', base=tid)
        else:
            units[tid] = dict(fig=wf, owned=set(base_plan[tid]['owned']), cuts={}, kind='base', base=tid)
    owner = {}
    for u, d in units.items():
        for s in d['owned']: owner[s] = u
    # 2. re-cut tiles, each compared with the drawing it would replace on the same structures
    for tid, t in plan2.items():
        if t['kind'] != 'recut': continue
        f = best(f'sk2-{tid.replace("~", "-")}-{view}')
        structs = set(t['owned'])
        olds = [u for u, d in units.items() if d['base'] in t['replaces'] and d['owned'] & structs]
        if not f:
            decisions.append(dict(tiles=[tid], adopted=False, why='not drawn')); continue
        newc = score(fig_report(f))
        old = [score(fig_report(units[u]['fig']), structs) for u in olds if units[u]['fig']]
        oldc = (all(x[0] for x in old), sum(x[1] for x in old), sum(x[2] for x in old), sum(x[3] for x in old)) if old else (False, 0, 0, 0)
        ok = newc >= oldc
        decisions.append(dict(tiles=[tid], replaces=t['replaces'], adopted=ok, new=newc, old=oldc, figure=f))
        if not ok: continue
        for u in olds:
            units[u]['owned'] -= structs
        uid = tid.replace('~', '-')
        units[uid] = dict(fig=f, owned=structs, cuts={}, kind='recut', base=tid)
        for sid in structs: owner[sid] = uid
    # 3. joint tiles
    for tid, t in plan2.items():
        if t['kind'] != 'joint': continue
        f = best(f'sk2-{tid}-{view}')
        if not f:
            decisions.append(dict(tiles=[tid], adopted=False, why='not drawn')); continue
        r = fig_report(f)
        takes = set(t['owned']) | set(t['cuts'])
        old_ok = all(any(s['id'] == sid and s['status'] in ('exact', 'split') for s in fig_report(units[owner[sid]]['fig'])['per_structure']) for sid in takes if sid in owner and units[owner[sid]]['fig'])
        ok = checked_of(r) or not old_ok
        decisions.append(dict(tiles=[tid], adopted=ok, checked=checked_of(r), counts=r['counts'], previousAllMatched=old_ok))
        if not ok: continue
        for sid in t['owned']:
            if sid in owner: units[owner[sid]]['owned'].discard(sid)
            owner[sid] = tid
        units[tid] = dict(fig=f, owned=set(t['owned']), cuts={k: v for k, v in t['cuts'].items()}, kind='joint', base=tid)
    # long bones: the band pieces. pieces[sid] = [(lo, hi, unit)], joint bands as planned, the base owner keeps the rest
    pieces = {}
    for u, d in units.items():
        for sid, (lo, hi) in d['cuts'].items():
            pieces.setdefault(sid, []).append([lo, hi, u])
    for sid, ps in pieces.items():
        base_u = owner[sid]
        ps.sort(key=lambda p: (p[0] if p[0] is not None else -1e9))
        segs, y = [], None
        for lo, hi, u in ps:
            if lo is not None and (y is None or lo > y):
                segs.append([y, lo, base_u])
            segs.append([lo, hi, u])
            y = hi
        if y is not None:
            segs.append([y, None, base_u])
        pieces[sid] = segs
    # 4. geometry of every unit on the frame
    geo = {}  # (unit, sid) -> dict(fill=shapely, outline=MultiLineString, named, matrix)
    for u, d in units.items():
        if not d['fig']: continue
        r = fig_report(d['fig'])
        m = r['place']['matrix']
        gs = groups_of(d['fig'])
        for sid in d['owned'] | set(d['cuts']) | {s for s, ps in pieces.items() if any(p[2] == u for p in ps)}:
            if sid not in gs: continue
            named, inner = gs[sid]
            rings = []
            for pd in re.findall(r'\sd="([^"]+)"', inner):
                rings += parse_rings(pd)
            fr = to_frame(rings, m)
            comp_fill = unary_union([fill_geom(to_frame(parse_rings(pd), m)) for pd in re.findall(r'\sd="([^"]+)"', inner)])
            geo[(u, sid)] = dict(fill=comp_fill, rings=fr, named=named, inner=inner, matrix=m)
    # 5. seams: choose each cut inside the overlap, measure, blend
    seams, cutgeo = [], {}
    for sid, segs in pieces.items():
        for i in range(len(segs) - 1):
            a, b = segs[i], segs[i + 1]
            c0 = a[1]
            ga, gb = geo.get((a[2], sid)), geo.get((b[2], sid))
            if not ga or not gb: continue
            fine = a[2] if units[a[2]]['kind'] == 'joint' else b[2]
            coarse = b[2] if fine == a[2] else a[2]
            # the joint drawing reaches OVERLAP past its band edge: candidates where both exist, at least 0.8 units in
            lo_c, hi_c = (c0 - OVERLAP + 0.8, c0 + 3.0) if fine == b[2] else (c0 - 3.0, c0 + OVERLAP - 0.8)
            fy0, fy1 = geo[(fine, sid)]['fill'].bounds[1], geo[(fine, sid)]['fill'].bounds[3]
            cands = []
            for c in np.arange(lo_c, hi_c + 1e-9, 0.1):
                if not (fy0 + 0.8 <= c <= fy1 - 0.8): continue
                ia, ib = cross(ga['fill'], c), cross(gb['fill'], c)
                if ia and ib:
                    cands.append((max(abs(ia[0] - ib[0]), abs(ia[1] - ib[1])), c, ia, ib))
            ia0, ib0 = cross(ga['fill'], c0), cross(gb['fill'], c0)
            at_plan = max(abs(ia0[0] - ib0[0]), abs(ia0[1] - ib0[1])) if ia0 and ib0 else None
            if not cands:
                seams.append(dict(bone=sid, between=[a[2], b[2]], planned=c0, cut=c0, offsetAtPlan=at_plan, offset=at_plan, note='no overlap found'))
                continue
            off, c, iva, ivb = min(cands)
            a[1] = c; b[0] = c
            iv_f, iv_c = (iva, ivb) if fine == a[2] else (ivb, iva)
            seams.append(dict(bone=sid, between=[a[2], b[2]], fine=fine, coarse=coarse, planned=round(c0, 2), cut=round(float(c), 2),
                              offsetAtPlan=None if at_plan is None else round(at_plan, 3), offset=round(off, 3),
                              leftEdge=round(iv_c[0] - iv_f[0], 3), rightEdge=round(iv_c[1] - iv_f[1], 3),
                              widthFine=round(iv_f[1] - iv_f[0], 2)))
            if blend and off > 0.02:
                side = 1 if coarse == b[2] else -1  # the coarse piece lies on this side of the cut
                dl, dr = iv_f[0] - iv_c[0], iv_f[1] - iv_c[1]
                gc = geo[(coarse, sid)]
                gc['rings'] = [warp(r, c, side, dl, dr, iv_c) for r in gc['rings']]
                gc['fill'] = unary_union([fill_geom([w]) for w in gc['rings']]) if gc['rings'] else gc['fill']
                after = cross(gc['fill'], c + 0.05 * side)
                seams[-1]['blended'] = dict(dl=round(dl, 3), dr=round(dr, 3), over=BLEND,
                                            residual=None if not after else round(max(abs(after[0] - iv_f[0]), abs(after[1] - iv_f[1])), 3))
    # 7. cut bones as one union against the whole-body reference
    gt = open(f'{B}/tiles/whole-{view}-3-fine-bones.svg').read()
    K = 8.0
    Wr, Hr = round(FRAME[2] * K), round(FRAME[3] * K)
    def raster(geom_or_rings):
        img = np.zeros((Hr, Wr), np.uint8)
        polys = [geom_or_rings] if isinstance(geom_or_rings, Polygon) else [p for p in getattr(geom_or_rings, 'geoms', []) if isinstance(p, Polygon)]
        for p in polys:
            cv2.fillPoly(img, [np.round((np.array(p.exterior.coords) - [FRAME[0], FRAME[1]]) * K).astype(np.int32)], 1)
            for h in p.interiors:
                cv2.fillPoly(img, [np.round((np.array(h.coords) - [FRAME[0], FRAME[1]]) * K).astype(np.int32)], 0)
        return img.astype(bool)
    def outline_pts(mask):
        cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
        return np.concatenate([c[:, 0, :] for c in cs]).astype(float) / K if cs else np.zeros((0, 2))
    union_rows = {}
    for sid, segs in pieces.items():
        mm = re.search(rf'<g data-part="{re.escape(sid)}"[^>]*>(.*?)</g>', gt, re.S)
        ref = unary_union([Polygon(r).buffer(0) for pd in re.findall(r'\sd="([^"]+)"', mm.group(1)) for r in parse_rings(pd)])
        parts = []
        for lo, hi, u in segs:
            g = geo.get((u, sid))
            if g:
                parts.append(g['fill'].intersection(sbox(-1e4, lo if lo is not None else -1e4, 1e4, hi if hi is not None else 1e4)))
        un = unary_union(parts)
        R, D = raster(ref), raster(un)
        iou = float((R & D).sum() / max(1, (R | D).sum()))
        pe, pd_ = outline_pts(R), outline_pts(D)
        e95 = float(np.percentile(cKDTree(pe).query(pd_)[0], 95)) if len(pe) and len(pd_) else 99
        cd = float(np.hypot(*(np.array(un.centroid.coords[0]) - np.array(ref.centroid.coords[0])))) if not un.is_empty else 99
        piece_ok = all(any(x['id'] == sid and x['status'] in ('exact', 'split') for x in fig_report(units[u]['fig'])['per_structure']) for _, _, u in segs)
        ok = iou >= 0.5 and e95 <= 3 and cd <= 2 and piece_ok
        union_rows[sid] = dict(iou=round(iou, 3), edge_p95=round(e95, 2), centroid=round(cd, 2), piecesMatched=piece_ok, matched=ok,
                               pieces=[[None if lo is None else round(lo, 2), None if hi is None else round(hi, 2), u] for lo, hi, u in segs])
    # 6. write the files
    for old in glob.glob(f'{A2}/{system}-{view}-*.svg'):
        os.replace(old, f'{B}/tmp/old2-' + os.path.basename(old))
    body, rows, tiles, invented = [], [], [], 0
    subparts = {}
    band_of = {(u, sid): (lo, hi) for sid, segs in pieces.items() for lo, hi, u in segs}
    for u, d in sorted(units.items()):
        if not d['fig']:
            tiles.append(dict(tile=u, drawn=False, structures=len(d['owned']))); continue
        r = fig_report(d['fig']); m = r['place']['matrix']; sx, _, _, sy, tx, ty = m
        per = {s['id']: s for s in r['per_structure']}
        contributes = sorted((d['owned'] | {sid for (uu, sid) in band_of if uu == u}) & set(per) | (d['owned'] & set(denominator)))
        if not contributes:
            continue  # everything it drew is drawn by finer tiles now
        gs = groups_of(d['fig'])
        invented += len(gs.get('__invented__', []))
        out = []
        for sid in contributes:
            if sid not in gs:
                continue
            named, inner = gs[sid]
            s = per.get(sid)
            if sid in union_rows and not union_rows[sid]['matched']:
                named = False  # a cut bone whose joined shape fails the whole-body check is not named anywhere
            if (u, sid) in band_of:
                lo, hi = band_of[(u, sid)]
                g = geo[(u, sid)]
                y0 = (lo if lo is not None else -1e4); y1 = (hi if hi is not None else 1e4)
                clip_f = sbox(-1e4, y0 - (EPS if lo is not None else 0), 1e4, y1 + (EPS if hi is not None else 0))
                clip_o = sbox(-1e4, y0, 1e4, y1)
                fpiece = g['fill'].intersection(clip_f)
                opiece = MultiLineString([LineString(rr + [rr[0]]) for rr in g['rings'] if len(rr) >= 2]).intersection(clip_o)
                inner = (f'<g id="{d["fig"]}-{sid}-cut"><path fill="{fill}" stroke="none" fill-rule="evenodd" d="{d_poly(fpiece, m)}"/>'
                         f'<path fill="none" stroke="{stroke}" d="{d_lines(opiece, m)}"/></g>')
            else:
                inner = restyle(inner, fill, stroke)
            if named:
                out.append(f'<g data-part="{sid}" data-side="{sid.split("-")[0] if sid.split("-")[0] in ("left", "right") else "mid"}" data-fma="{s.get("fma") or ""}" data-name="{s["name"]}" data-status="{s["status"]}" data-iou="{s["iou"]}">{inner}</g>')
            else:
                out.append(f'<g data-role="unmatched" data-keep="" class="unchecked" data-status="{s["status"] if s else "unmatched"}" data-nearest="{sid}">{inner}</g>')
        for pid, sp in SUBPARTS.items():
            kids = [k for k in sp['children'] if k in gs and gs[k][0] and k in contributes]
            if len(kids) < 2: continue
            un = unary_union([fill_geom(to_frame(parse_rings(pd), m)) for k in kids for pd in re.findall(r'\sd="([^"]+)"', gs[k][1])])
            rim = MultiLineString([LineString(list(p.exterior.coords)) for p in ([un] if isinstance(un, Polygon) else un.geoms) if isinstance(p, Polygon)])
            out.insert(0, f'<g data-part="{pid}" data-side="mid" data-fma="{sp["fma"]}" data-name="{sp["name"]}" data-status="union" data-children="{" ".join(kids)}">'
                          f'<g id="{d["fig"]}-{pid}-union"><path fill="{fill}" stroke="none" fill-rule="evenodd" d="{d_poly(un, m)}"/>'
                          f'<path fill="none" stroke="{stroke}" d="{d_lines(rim, m)}"/></g></g>')
            subparts[pid] = dict(sp, children=kids, tile=u)
        Wc, Hc = r['canvas']
        open(f'{A2}/{system}-{view}-{u}.svg', 'w').write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {Wc:g} {Hc:g}" data-view="{view}" data-system="{system}" data-tile="{u}">'
            f'<title>{system.capitalize()}, {view} view, tile {u}</title><desc>Drawn by F13 Espresso from an orthographic render of BodyParts3D 4.0 meshes; '
            f'parts named from the reference by overlap. {LIB}. Placement on the frame: matrix({sx:.6f} 0 0 {sy:.6f} {tx:.4f} {ty:.4f}).</desc>' + ''.join(out) + '</svg>')
        body.append(f'<g data-tile="{u}" transform="matrix({sx:.6f} 0 0 {sy:.6f} {tx:.4f} {ty:.4f})">' + ''.join(out) + '</g>')
        # the tile's state over the structures it contributes (a long bone's band counts with its tile's result for it)
        sub = [per[sid] for sid in contributes if sid in per]
        ok = [s for s in sub if s['status'] in ('exact', 'split')]
        bad = [s for s in sub if s['status'] not in ('exact', 'split')]
        counts = {k: sum(1 for s in sub if s['status'] == k) for k in ('exact', 'split', 'merged', 'weak', 'missing', 'misplaced')}
        tot = max(1, sum(s['px'] for s in sub))
        big_bad = [s['id'] for s in bad if s['px'] / tot >= 0.005]  # share over what this tile contributes
        rect_px = r['sent_px']; rect = r['sent_rect']
        tiles.append(dict(tile=u, figure=d['fig'], kind=d['kind'], style=r['style'], drawn=True, structures=len(sub), counts=counts, pass_=not bad,
                          pass_except_slivers=not big_bad, edge=r['edge_error']['fitted'], rect=[tx, ty, r['canvas'][0] * sx, r['canvas'][1] * sy],
                          pxPerUnitSent=round(max(rect_px) / max(rect[2], rect[3]), 1), cuts={sid: band_of[(u, sid)] for (uu, sid) in band_of if uu == u},
                          contributes=contributes))
        for sid in contributes:
            if sid not in denominator: continue
            s = per.get(sid)
            rows.append(dict(id=sid, name=denominator[sid]['name'], fma=denominator[sid].get('fma'), side=denominator[sid].get('side'), tile=u,
                             status=s['status'] if s else 'missing', iou=s['iou'] if s else 0.0, share_of_tile=round(s['px'] / tot, 4) if s else None,
                             why=None if s else 'not visible in its tile', piece=(u, sid) in band_of))
    # the totals: one row per structure (a cut bone once, matched only if its union passes)
    per_s = {}
    for rw in rows:
        if rw['piece']:
            if rw['id'] in per_s: continue
            un = union_rows[rw['id']]
            rw = dict(rw, tile='+'.join(p[2] for p in un['pieces']), tiles=[p[2] for p in un['pieces']], status='exact' if un['matched'] else 'weak', union=un)
        per_s[rw['id']] = rw
    for sid in denominator:
        if sid not in per_s:
            per_s[sid] = dict(id=sid, status='missing', why='no owner tile')
    allrows = list(per_s.values())
    counts = {k: sum(1 for r in allrows if r['status'] == k) for k in ('exact', 'split', 'merged', 'weak', 'missing', 'misplaced')}
    slivers = [r['id'] for r in allrows if r['status'] not in ('exact', 'split') and (r.get('share_of_tile') or 0) < 0.005]
    other = [r['id'] for r in allrows if r['status'] not in ('exact', 'split') and r['id'] not in slivers]
    fig = f'{system}-{view}'
    open(f'{A2}/{fig}.svg', 'w').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(f"{v:g}" for v in FRAME)}" data-view="{view}" data-system="{system}">'
        f'<title>{system.capitalize()}, {view} view, stitched from {len(tiles)} F13 tiles</title>'
        f'<desc>Each tile drawn by F13 Espresso from an orthographic render of BodyParts3D 4.0 meshes on one pose; parts named from the reference by overlap; long bones joined at cuts inside tile overlaps. {LIB}.</desc>'
        + ''.join(body) + '</svg>')
    report = dict(id=fig, system=system, view=view, structures=len(denominator), tiles=tiles, counts=counts, invented_dropped=invented,
                  passed=not other and not slivers, pass_except_slivers=not other, failed_slivers=slivers, failed_other=other,
                  decisions=decisions, seams=seams, cutBones=union_rows, subparts=subparts, per_structure=sorted(allrows, key=lambda r: r['id']), renamed={})
    json.dump(report, open(f'{A2}/{fig}.json', 'w'), indent=1, default=float)
    print(json.dumps(dict(id=fig, counts=counts, matched=counts['exact'] + counts['split'], structures=len(denominator))))
    for dcs in decisions: print(' ', dcs)
    for s in seams: print('  seam', s)
    for k, v in union_rows.items(): print('  union', k, v)
    return report


if __name__ == '__main__':
    main(sys.argv[1], blend='--no-blend' not in sys.argv)
