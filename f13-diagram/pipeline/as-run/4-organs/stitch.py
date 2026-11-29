"""Stitch one layer and view: per structure, the best drawing among a tile's alternatives (line, flat, split sets);
union parents (liver, heart, aorta ...) and vessels drawn in several tiles scored as one shape against the reference.

python -I -B stitch.py <layer> <view>
Reads refs/plan-<layer>-<view>.json, figs/<layer>-<view>-<tile>*.json/.svg, the tiles' ground-truth SVGs.
Writes atlas/<figure>.svg (one per drawing used), atlas/<layer>-<view>.json (the report, read by manifest.py).
"""
import glob, json, os, re, sys, csv, collections
import numpy as np
from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString
from shapely.ops import unary_union
from scipy.spatial import cKDTree
O = os.path.expandvars('$ATLAS_WORK/organs')
sys.path.insert(0, os.path.join(O, 'tools'))
from lod import lod_of, UNIONS, union_of, GROUPS, colours, DE

EDGE_P95, CENTROID, IOU = 3.0, 2.0, 0.5
CLOSE = 0.5  # frame units, morphological closing of a union (drawn and reference alike)
layer, view = sys.argv[1], sys.argv[2]
plan = json.load(open(f'{O}/refs/plan-{layer}-{view}.json'))
tiles = [t for t in plan if '~' not in t]
FIGS = f'{O}/figs'
A = f'{O}/atlas'
os.makedirs(A, exist_ok=True)
LIB = 'BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International'


def parse_rings(d):
    out = []
    for ring in re.findall(r'M([^MZ]+)Z', d):
        pts = [tuple(map(float, p.split())) for p in ring.split('L')]
        if len(pts) >= 3:
            out.append(pts)
    return out


def fill_geom(rings):
    g = Polygon()
    for r in rings:
        p = Polygon(r).buffer(0)
        if p.is_empty:
            continue
        g = g.difference(p) if g.contains(p.buffer(-1e-6)) and not p.equals(g) else g.union(p)
    return g


def to_frame(rings, m):
    sx, _, _, sy, tx, ty = m
    return [[(sx * x + tx, sy * y + ty) for x, y in r] for r in rings]


def outline_pts(geom, step=0.1):
    pts = []
    polys = [geom] if isinstance(geom, Polygon) else list(getattr(geom, 'geoms', []))
    for p in polys:
        for ring in [p.exterior] + list(p.interiors):
            n = max(8, int(ring.length / step))
            pts += [ring.interpolate(i / n, normalized=True).coords[0] for i in range(n)]
    return np.array(pts) if pts else np.zeros((0, 2))


def score(drawn, ref):
    if drawn.is_empty or ref.is_empty:
        return dict(iou=0.0, edge_p95=None, centroid=None, matched=False)
    iou = drawn.intersection(ref).area / max(1e-9, drawn.union(ref).area)
    pd, pr = outline_pts(drawn), outline_pts(ref)
    e95 = float(np.percentile(cKDTree(pr).query(pd)[0], 95))
    cd = float(np.hypot(drawn.centroid.x - ref.centroid.x, drawn.centroid.y - ref.centroid.y))
    return dict(iou=round(iou, 3), edge_p95=round(e95, 2), centroid=round(cd, 2), matched=bool(iou >= IOU and e95 <= EDGE_P95 and cd <= CENTROID))


def gt_polys(tile):
    """The tile reference's structures as polygons in frame units (the renderer's own contours, under 1 px)."""
    svg = open(f'{O}/refs/{layer}/tile-{tile}-{view}-{layer}.svg').read()
    out = {}
    for m in re.finditer(r'<g data-part="([^"]+)"[^>]*><path d="([^"]+)"', svg):
        if m.group(1) == 'body':
            continue
        out[m.group(1)] = fill_geom(parse_rings(m.group(2)))
    return out


def groups_in(svg):
    """Named and unmatched groups of a figure SVG: id -> inner xml, plus unmatched by nearest id."""
    named, unmatched = {}, collections.defaultdict(list)
    for m in re.finditer(r'<g data-part="([^"]+)"[^>]*>(.*?)</g></g></g>(?=<g data-|</svg>)', svg, flags=re.S):
        named[m.group(1)] = m.group(2) + '</g></g>'
    for m in re.finditer(r'<g data-role="unmatched" data-status="([^"]*)" data-nearest="([^"]+)">(.*?)</g></g></g>(?=<g data-|</svg>)', svg, flags=re.S):
        unmatched[m.group(2)].append((m.group(1), m.group(3) + '</g></g>'))
    return named, unmatched


def restyle(inner, fill, stroke):
    inner = re.sub(r'<!--.*?-->', '', inner)
    inner = re.sub(r'(<path[^>]*?)\sfill="[^"]*"', r'\1', inner)
    inner = re.sub(r'(<path[^>]*?)\sstroke="[^"]*"', r'\1', inner)
    inner = re.sub(r'<g fill="[^"]*" stroke="[^"]*">', '<g>', inner)
    return inner.replace('<path ', f'<path fill="{fill}" stroke="{stroke}" stroke-width="1" ')


def comp_geom(inner, m):
    return fill_geom(to_frame([r for d in re.findall(r'\sd="([^"]+)"', inner) for r in parse_rings(d)], m))


report = dict(layer=layer, view=view, rule=f'IoU >= {IOU}, outline p95 <= {EDGE_P95} frame units (drawn to reference), centroid <= {CENTROID}',
              tiles={}, structures={}, unions={}, files={})
chosen_shapes = collections.defaultdict(list)   # structure id -> [(file id, inner, matrix)]
ref_geom = collections.defaultdict(list)          # structure id -> [reference polygons per tile]
meta = {}
files_out = {}
for t in tiles:
    alts = []
    for jp in sorted(glob.glob(f'{FIGS}/{layer}-{view}-{t}.json') + glob.glob(f'{FIGS}/{layer}-{view}-{t}-*.json')):
        if jp.endswith('.prebound.json'):
            continue
        rep = json.load(open(jp))
        base_id = rep['id'][len(f'{layer}-{view}-'):]
        if not re.fullmatch(re.escape(t) + r'(-flat)?|' + re.escape(t) + r'-[sfgh]\d+(-flat)?(-\w+)?', base_id):
            continue
        alts.append(rep)
    if not alts:
        continue
    base = next((r for r in alts if r['id'] == f'{layer}-{view}-{t}'), None) or next(r for r in alts if r['id'] == f'{layer}-{view}-{t}-flat')
    owned = [r['id'] for r in base['per_structure']]
    share = {r['id']: r['share_of_figure'] for r in base['per_structure']}
    tside = {x['id']: x for x in json.load(open(f'{O}/refs/{layer}/tile-{t}-{view}-{layer}.json'))['structures']}
    (tx0, ty0, _, _), (tux, tuy) = json.load(open(f'{O}/refs/{layer}/tile-{t}-{view}-{layer}.json'))['frame']['rect'], json.load(open(f'{O}/refs/{layer}/tile-{t}-{view}-{layer}.json'))['frame']['unitsPerPixel']
    for r in base['per_structure']:
        x = tside.get(r['id'], {})
        bb = x.get('bbox')
        c = [tx0 + (bb[0] + bb[2]) / 2 * tux, ty0 + (bb[1] + bb[3]) / 2 * tuy] if bb else None
        prev = meta.get(r['id'])
        meta[r['id']] = dict(name=r['name'], fma=r['fma'], side=r['side'], category=x.get('category'), organGroup=x.get('organGroup'),
                             centre=prev['centre'] if prev and prev.get('centre') else c, renamedFrom=x.get('renamedFrom'))
    gts = gt_polys(t)
    for sid in owned:
        if sid in gts:
            ref_geom[sid].append(gts[sid])
    rows = []
    for sid in owned:
        cands = []
        for rep in alts:
            for r in rep['per_structure']:
                if r['id'] == sid and r['status'] in ('exact', 'split'):
                    cands.append((r['iou'], rep['id'] == base['id'], rep, r))
        best = max(cands, key=lambda c: (c[0], c[1])) if cands else None
        b0 = next(r for r in base['per_structure'] if r['id'] == sid)
        if best:
            rows.append(dict(id=sid, status=best[3]['status'], iou=best[3]['iou'], edge_p95=best[3].get('edge_p95'),
                             centroid=best[3].get('centroid_dist'), file=best[2]['id'], share=share[sid]))
        else:
            # failing everywhere: the base drawing's verdict; its shapes for it stay as unnamed dashed geometry
            bestf = max([(r['iou'], rep['id'] == base['id'], rep, r) for rep in alts for r in rep['per_structure'] if r['id'] == sid], key=lambda c: (c[0], c[1]))
            rows.append(dict(id=sid, status=b0['status'], bestStatus=bestf[3]['status'], iou=bestf[3]['iou'], file=None, share=share[sid]))
    matched = [r for r in rows if r['file']]
    bad = [r for r in rows if not r['file']]
    others = [r for r in bad if r['share'] >= 0.005]
    if not bad:
        state = 'passed'
    elif not others and len(matched) >= 0.8 * len(rows):
        state = 'passed except slivers'
    else:
        state = 'unchecked'
    used = sorted({r['file'] for r in matched} | {base['id']})
    report['tiles'][t] = dict(state=state, checked=state != 'unchecked', structures=len(rows), matched=len(matched),
                              pxPerUnitSent=round(base['sent_px'][0] / base['sent_rect'][2], 1), files=used,
                              alternatives=[r['id'] for r in alts], failing=[dict(id=r['id'], status=r['status'], share=r['share']) for r in bad],
                              rows=rows)
    # write the files of this tile
    for fid in used:
        rep = next(r for r in alts if r['id'] == fid)
        svg = open(f'{FIGS}/{fid}.svg').read()
        named, unmatched = groups_in(svg)
        m = rep['place']['matrix']
        out, parts = [], []
        for r in rows:
            sid = r['id']
            fill, stroke = colours(layer, sid, meta[sid])
            if r['file'] == fid:
                inner = named[sid]
                chosen_shapes[sid].append((fid, inner, m))
                out.append(f'<g data-part="{sid}" data-side="{meta[sid]["side"] or "mid"}" data-fma="{meta[sid]["fma"] or ""}" data-name="{meta[sid]["name"]}" '
                           f'data-status="{r["status"]}" data-iou="{r["iou"]}">{restyle(inner, fill, stroke)}</g>')
                parts.append(sid)
            elif not r['file'] and fid == base['id']:
                for st, inner in unmatched.get(sid, []):
                    out.append(f'<g data-role="unmatched" data-keep="" class="unchecked" data-status="{st}" data-nearest="{sid}">{restyle(inner, fill, stroke)}</g>')
        Wc, Hc = rep['canvas']
        files_out[fid] = dict(tile=t, matrix=m, parts=parts, style=rep['style'], canvas=[Wc, Hc],
                              segments=sum(len(re.findall(r'[LC]', d)) for d in re.findall(r'\sd="([^"]+)"', ''.join(out))))
        open(f'{A}/{fid}.svg', 'w').write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {Wc:g} {Hc:g}" data-view="{view}" data-system="{layer}" data-tile="{t}">'
            f'<title>{layer.capitalize()}, {view} view, tile {t}</title><desc>Drawn by F13 Espresso from an orthographic render of BodyParts3D 4.0 meshes; '
            f'parts named from the reference by overlap. {LIB}. Placement on the frame: matrix({m[0]:.6f} 0 0 {m[3]:.6f} {m[4]:.4f} {m[5]:.4f}).</desc>'
            + ''.join(out) + '</svg>')

# multi-tile structures (vessels cut by windows) and union parents: scored once against the reference
for sid, pieces in chosen_shapes.items():
    nfiles = len({p[0] for p in pieces})
    ntiles = len(ref_geom[sid])
    if ntiles >= 2:
        drawn = unary_union([comp_geom(inner, m) for _, inner, m in pieces])
        ref = unary_union(ref_geom[sid])
        report['structures'][sid] = dict(pieces=ntiles, piecesDrawn=nfiles, **score(drawn, ref))
for uid, spec in UNIONS.items():
    kids = [k for k in chosen_shapes if union_of(k, meta.get(k, {})) == uid]
    allkids = [k for k in ref_geom if union_of(k, meta.get(k, {})) == uid]
    if len(allkids) < (1 if layer == 'organs-deep' else 2):
        continue
    drawn = unary_union([comp_geom(inner, m) for k in kids for _, inner, m in chosen_shapes[k]]) if kids else Polygon()
    # F13 leaves hairline gaps between neighbouring parts: the whole organ is their union closed by CLOSE units
    drawn = drawn.buffer(CLOSE, join_style=2).buffer(-CLOSE, join_style=2) if kids else drawn
    ref = unary_union([g for k in allkids for g in ref_geom[k]]).buffer(CLOSE, join_style=2).buffer(-CLOSE, join_style=2)
    sc = score(drawn, ref)
    report['unions'][uid] = dict(children=sorted(kids), childrenVisible=sorted(allkids), **sc)
    if kids:
        geom = drawn
        polys = [geom] if isinstance(geom, Polygon) else [g for g in geom.geoms if isinstance(g, Polygon)]
        report['unions'][uid]['_d'] = ''.join('M' + 'L'.join(f'{x:.2f} {y:.2f}' for x, y in list(p.exterior.coords)[:-1]) + 'Z' +
                                             ''.join('M' + 'L'.join(f'{x:.2f} {y:.2f}' for x, y in list(h.coords)[:-1]) + 'Z' for h in p.interiors)
                                             for p in polys)
        report['unions'][uid]['_rim'] = ''.join('M' + 'L'.join(f'{x:.2f} {y:.2f}' for x, y in list(p.exterior.coords)) for p in polys)
# a vessel cut by windows that fails as one shape is unnamed in every file (dashed), and counts as failing in its tiles
failed_multi = {k for k, v in report['structures'].items() if not v['matched']}
for fid, f in files_out.items():
    bad = [sid for sid in f['parts'] if sid in failed_multi]
    if not bad:
        continue
    svg = open(f'{A}/{fid}.svg').read()
    for sid in bad:
        svg, n = re.subn(rf'<g data-part="{re.escape(sid)}" [^>]*>', f'<g data-role="unmatched" data-keep="" class="unchecked" data-status="union-failed" data-nearest="{sid}">', svg)
        assert n == 1, (fid, sid, n)
    open(f'{A}/{fid}.svg', 'w').write(svg)
    f['parts'] = [sid for sid in f['parts'] if sid not in failed_multi]
for t, x in report['tiles'].items():
    for row in x['rows']:
        if row['file'] and row['id'] in failed_multi:
            row['pieceStatus'] = row['status']; row['status'] = 'union-failed'; row['file'] = None
    rows = x['rows']
    matched = [r for r in rows if r['file']]
    bad = [r for r in rows if not r['file']]
    others = [r for r in bad if r['share'] >= 0.005]
    x['state'] = 'passed' if not bad else 'passed except slivers' if (not others and len(matched) >= 0.8 * len(rows)) else 'unchecked'
    x['checked'] = x['state'] != 'unchecked'
    x['matched'] = len(matched)
    x['failing'] = [dict(id=r['id'], status=r['status'], share=r['share']) for r in bad]
# the union files, in frame units: unions that pass, and unions that fail (shown dashed, so the coarse zoom still has the organ)
for suffix, want in (('unions', True), ('unions-unchecked', False)):
    uout = []
    for uid, u in report['unions'].items():
        if '_d' not in u or u['matched'] != want:
            continue
        fill, stroke = colours(layer, uid, {})
        spec = UNIONS[uid]
        cls = '' if want else ' class="unchecked"'
        uout.append(f'<g data-part="{uid}" data-side="{spec.get("side", "mid")}" data-fma="{spec["fma"]}" data-name="{spec["en"]}" data-status="union"{cls} '
                    f'data-children="{" ".join(u["children"])}"><g id="{layer}-{view}-{uid}-union"><path fill="{fill}" stroke="none" fill-rule="evenodd" d="{u["_d"]}"/>'
                    f'<path fill="none" stroke="{stroke}" stroke-width="1" d="{u["_rim"]}"/></g></g>')
    fid = f'{layer}-{view}-{suffix}'
    xy = np.array([tuple(map(float, q.split())) for x in uout for q in re.findall(r'(-?\d+\.\d+ -?\d+\.\d+)', x)]) if uout else None
    if uout:
        bx0, by0 = xy.min(0) - 1; bx1, by1 = xy.max(0) + 1
        vbox = f'{bx0:.2f} {by0:.2f} {bx1 - bx0:.2f} {by1 - by0:.2f}'
    if not uout:
        if os.path.exists(f'{A}/{fid}.svg'):
            os.replace(f'{A}/{fid}.svg', f'{O}/tmp/stale-{fid}.svg')
        continue
    open(f'{A}/{fid}.svg', 'w').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vbox}" data-view="{view}" data-system="{layer}" data-tile="unions">'
        f'<title>{layer.capitalize()}, {view} view: whole organs as the union of their drawn parts</title><desc>Union of the F13 shapes of each part, '
        f'closed by {CLOSE} frame units, in frame units. {LIB}.</desc>' + ''.join(uout) + '</svg>')
    files_out[fid] = dict(tile='unions', matrix=[1, 0, 0, 1, 0, 0], parts=[u for u, v in report['unions'].items() if v['children'] and v['matched'] == want],
                          style='union', canvas=[round(bx1 - bx0, 2), round(by1 - by0, 2)], segments=sum(len(re.findall(r'L', x)) for x in uout))
for u in report['unions'].values():
    u.pop('_d', None); u.pop('_rim', None)
report['files'] = files_out
report['meta'] = meta
json.dump(report, open(f'{A}/{layer}-{view}.json', 'w'), indent=1)
# summary
vis = len(meta)
drawn_ids = {sid for sid in chosen_shapes if report['structures'].get(sid, {}).get('matched', True)}
print(f'{layer} {view}: structures visible {vis}, drawn and matched {len(drawn_ids)}')
for t, r in report['tiles'].items():
    print(f'  {t}: {r["state"]} {r["matched"]}/{r["structures"]} files {r["files"]} failing {[f["id"] + ":" + f["status"] + ":" + str(f["share"]) for f in r["failing"] if f["share"] >= 0.002]}')
for uid, u in report['unions'].items():
    print('  union', uid, {k: v for k, v in u.items() if k not in ('children', 'childrenVisible')}, f'{len(u["children"])}/{len(u["childrenVisible"])} children')
multi = {k: v for k, v in report['structures'].items()}
if multi:
    print('  multi-tile structures:', len(multi), 'matched as one shape:', sum(1 for v in multi.values() if v['matched']))
