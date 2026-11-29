"""Step 4: seams between tiles, before (f13/atlas2-prev, the build pass) and after (f13/atlas2).

1. Long bones cut across tiles (after only; before, no bone crossed a tile border): the stitcher's own numbers
   (skeleton-<view>.json 'seams'): at the chosen cut, the horizontal offset of the two drawings' left and right edges,
   in frame units, before blending; after blending it is 0 at the cut by construction (re-measured here).
2. Tile borders that run between bones (a joint drawn by two tiles; the spine's levels): for each pair of touching
   bones owned by different tiles, the relative misregistration of the two drawings = |(drawn - reference centroid)
   of bone A - (drawn - reference centroid) of bone B|, from each tile's own score. A pair drawn in one tile counts
   with its tile's own relative error (the same measure, within one fit).
"""
import json, os, re, sys
import numpy as np
H = os.path.expandvars('$ATLAS_WORK'); B = f'{H}/build2'
sys.path.insert(0, f'{B}/tools')
from stitch2 import parse_rings, fill_geom, to_frame, cross
from shapely.ops import unary_union

PAIRS = [('femur', 'tibia', 'knee'), ('femur', 'patella', 'knee'), ('femur', 'hip-bone', 'hip'), ('humerus', 'scapula', 'shoulder'),
         ('humerus', 'ulna', 'elbow'), ('humerus', 'radius', 'elbow'), ('tibia', 'talus', 'ankle'), ('fibula', 'talus', 'ankle')]
SPINE = ['atlas', 'axis'] + [f'{n}-cervical-vertebra' for n in ('third', 'fourth', 'fifth', 'sixth', 'seventh')] + \
        [f'{n}-thoracic-vertebra' for n in ('first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth')] + \
        [f'{n}-lumbar-vertebra' for n in ('first', 'second', 'third', 'fourth', 'fifth')] + ['sacrum']


def per_tile(atlas, view):
    st = json.load(open(f'{atlas}/skeleton-{view}.json'))
    where = {}
    for t in st['tiles']:
        if not t.get('drawn'): continue
        r = json.load(open(f'{B}/tilefigs/{t["figure"]}.json'))
        per = {s['id']: s for s in r['per_structure']}
        for sid in t.get('contributes') or [s['id'] for s in st['per_structure'] if s.get('tile') == t['tile']]:
            s = per.get(sid)
            if s and s['status'] in ('exact', 'split') and s.get('drawn_centroid') and s.get('ref_centroid'):
                where.setdefault(sid, []).append((t['tile'], np.array(s['drawn_centroid']) - np.array(s['ref_centroid'])))
    return st, where


def pair_rows(atlas, view):
    st, where = per_tile(atlas, view)
    rows = []
    def add(a, b, joint):
        if a not in where or b not in where: return
        # a cut bone has several pieces: use the piece in the tile nearest the joint (the tile shared with b, else any)
        ta = {t for t, _ in where[a]}; tb = {t for t, _ in where[b]}
        shared = ta & tb
        da = next(d for t, d in where[a] if (t in shared if shared else True))
        db = next(d for t, d in where[b] if (t in shared if shared else True))
        rows.append(dict(view=view, joint=joint, a=a, b=b, tiles=sorted(shared) or [next(iter(ta)), next(iter(tb))], sameTile=bool(shared),
                         offset=round(float(np.hypot(*(da - db))), 3)))
    for s in ('right', 'left'):
        for a, b, j in PAIRS:
            add(f'{s}-{a}', f'{s}-{b}', f'{s} {j}')
    for a, b in zip(SPINE, SPINE[1:]):
        add(a, b, 'spine')
    return rows


def main():
    out = {}
    for label, atlas in (('before', f'{H}/f13/atlas2-prev'), ('after', f'{H}/f13/atlas2')):
        rows = pair_rows(atlas, 'front') + pair_rows(atlas, 'back')
        cross_tile = [r for r in rows if not r['sameTile']]
        out[label] = dict(rows=rows, crossTile=dict(n=len(cross_tile), median=round(float(np.median([r['offset'] for r in cross_tile])), 3) if cross_tile else None,
                                                     worst=max(cross_tile, key=lambda r: r['offset']) if cross_tile else None),
                          all=dict(n=len(rows), median=round(float(np.median([r['offset'] for r in rows])), 3), worst=max(rows, key=lambda r: r['offset'])))
    cuts = []
    for view in ('front', 'back'):
        st = json.load(open(f'{H}/f13/atlas2/skeleton-{view}.json'))
        for s in st.get('seams', []):
            cuts.append(dict(view=view, **s))
    # after blending: re-measure the two drawings' edges at the cut from the files as written
    for c in cuts:
        st = json.load(open(f'{H}/f13/atlas2/skeleton-{c["view"]}.json'))
        geoms = []
        for u in c['between']:
            svg = open(f'{H}/f13/atlas2/skeleton-{c["view"]}-{u}.svg').read()
            t = next(t for t in st['tiles'] if t['tile'] == u)
            sx, sy, tx, ty = t['rect'][0], t['rect'][1], None, None
            m = re.search(r'matrix\(([^)]+)\)', svg).group(1).split()
            mat = [float(v) for v in m]
            g = re.search(rf'<g data-part="{re.escape(c["bone"])}"[^>]*>(.*?)</g></g>', svg, re.S) or re.search(rf'data-nearest="{re.escape(c["bone"])}"[^>]*>(.*?)</g></g>', svg, re.S)
            fills = re.findall(r'stroke="none" fill-rule="evenodd" d="([^"]+)"', g.group(1))
            geoms.append(unary_union([fill_geom(to_frame(parse_rings(d), mat)) for d in fills]))
        ia, ib = cross(geoms[0], c['cut'] - 0.05), cross(geoms[1], c['cut'] + 0.05)
        if c['between'][0] != c.get('coarse') and c['between'][0] != c.get('fine'):
            pass
        c['offsetAfterBlend'] = round(max(abs(ia[0] - ib[0]), abs(ia[1] - ib[1])), 3) if ia and ib else None
    offs = [c['offset'] for c in cuts if c.get('offset') is not None]
    out['cuts'] = dict(rows=cuts, n=len(cuts), median=round(float(np.median(offs)), 3) if offs else None, worst=max(cuts, key=lambda c: c.get('offset') or 0) if cuts else None,
                       medianAtPlannedCut=round(float(np.median([c['offsetAtPlan'] for c in cuts if c.get('offsetAtPlan') is not None])), 3) if cuts else None,
                       worstAfterBlend=max((c['offsetAfterBlend'] or 0) for c in cuts) if cuts else None)
    json.dump(out, open(f'{B}/seams.json', 'w'), indent=1)
    for k in ('before', 'after'):
        print(k, 'cross-tile pairs', out[k]['crossTile'], '| all pairs median', out[k]['all']['median'])
    print('cuts', {k: v for k, v in out['cuts'].items() if k != 'rows'})


if __name__ == '__main__':
    main()
