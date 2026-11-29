"""Review the muscle pairs whose named shapes (from different drawings) overlap by more than half of the smaller one.

python3 -I -B overlaps.py -> merge/overlaps.json + merge/shots/overlap-<n>.png

For each pair: the shipped shapes A and B (read back from the shipped SVGs), their whole-body references RA and RB
(the tile reference SVGs the muscles pass scored against; references never overlap: one structure per pixel).
Measures how much of A lies on B's reference and the reverse, so the intruder is the shape that covers the other's
reference. The picture: references as outlines (A blue, B orange), shipped shapes filled translucent.
"""
import json, os, re, sys
import numpy as np, cv2
from shapely.ops import unary_union
from shapely.geometry import Polygon
H = os.path.expandvars('$ATLAS_WORK')
M = f'{H}/muscles'
sys.path.insert(0, f'{M}/tools')
import geom  # noqa: E402

OUT = f'{H}/merge'


def ref_groups(svg_path):
    svg = open(svg_path).read()
    out = {}
    for m in re.finditer(r'<g data-part="([^"]+)"[^>]*>(.*?)</g>', svg, re.S):
        if m.group(1) == 'body':
            continue
        rings = [r for d in re.findall(r'\sd="([^"]+)"', m.group(2)) for r in geom.parse_rings(d)]
        out[m.group(1)] = geom.evenodd_geom(rings)
    return out


def refs_for(view):
    plan = json.load(open(f'{M}/tiles/plan-{view}.json'))
    refs = {}
    for tid, t in plan.items():
        gp = f'{M}/tiles/mt-{tid}-{view}-3-fine-muscles.svg'
        if not os.path.exists(gp):
            continue
        g = ref_groups(gp)
        for sid in t['owned']:
            if sid in g:
                refs[sid] = g[sid]
    return refs


def shipped(file_id, part, frag):
    fig = next(f for f in frag['figures'] if f['file'] == f'{file_id}.svg')
    m = fig['matrix']
    svg = open(f'{M}/atlas/{file_id}.svg').read()
    mm = re.search(r'(<g data-part="' + re.escape(part) + r'"[^>]*>)(.*?)(?=<g data-part=|<g data-role=|</svg>)', svg, re.S)
    if not mm:
        return None
    if 'data-status="union"' in mm.group(1):
        d = re.search(r'fill-rule="evenodd" d="([^"]*)"', mm.group(2)).group(1)
        return geom.evenodd_geom(geom.to_frame(geom.parse_rings(d), m))
    parts = [geom.nonzero_geom(geom.to_frame(geom.parse_rings(' '.join(re.findall(r'\sd="([^"]+)"', comp))), m))
             for comp in re.findall(r'<g id="[^"]+-c\d+"[^>]*>(.*?)</g>', mm.group(2), re.S)]
    return unary_union(parts) if parts else Polygon()


def draw(img, g, box, s, colour, fill):
    for p in geom.polys(g):
        for ring in [p.exterior, *p.interiors]:
            pts = ((np.array(ring.coords) - box[:2]) * s).astype(np.int32)
            if fill:
                ov = img.copy()
                cv2.fillPoly(ov, [pts], colour)
                cv2.addWeighted(ov, 0.35, img, 0.65, 0, img)
            else:
                cv2.polylines(img, [pts], True, colour, 2, cv2.LINE_AA)


def main():
    frag = json.load(open(f'{M}/atlas/manifest.fragment.json'))
    rows = []
    n = 0
    for view in ('front', 'back'):
        a = json.load(open(f'{M}/atlas/assembly-muscles-{view}.json'))
        per = {p['id']: p for p in a['per_structure']}
        refs = refs_for(view)
        for o in sorted(a['overlaps'], key=lambda o: -o['share']):
            if o['share'] <= 0.5:
                continue
            n += 1
            A, B = shipped(per[o['a']]['file'], o['a'], frag), shipped(per[o['b']]['file'], o['b'], frag)
            RA, RB = refs.get(o['a']), refs.get(o['b'])
            inter = A.intersection(B)
            row = dict(n=n, view=view, a=o['a'], b=o['b'], share=o['share'], fileA=per[o['a']]['file'], fileB=per[o['b']]['file'],
                       areaA=round(A.area, 2), areaB=round(B.area, 2), refAreaA=round(RA.area, 2), refAreaB=round(RB.area, 2),
                       overlap=round(inter.area, 2),
                       overlapOnRefA=round(inter.intersection(RA).area / max(inter.area, 1e-9), 3),
                       overlapOnRefB=round(inter.intersection(RB).area / max(inter.area, 1e-9), 3),
                       aOnRefB=round(A.intersection(RB).area / A.area, 3), bOnRefA=round(B.intersection(RA).area / B.area, 3),
                       scoreA=per[o['a']]['shipped'], scoreB=per[o['b']]['shipped'])
            rows.append(row)
            u = unary_union([A, B, RA, RB])
            x0, y0, x1, y1 = u.bounds
            box = np.array([x0 - 2, y0 - 2])
            s = 520 / max(x1 - x0 + 4, y1 - y0 + 4)
            img = np.full((int((y1 - y0 + 4) * s) + 1, int((x1 - x0 + 4) * s) + 1, 3), 255, np.uint8)
            draw(img, A, box, s, (200, 90, 20), True)   # BGR: blue-ish
            draw(img, B, box, s, (20, 120, 230), True)  # orange
            draw(img, RA, box, s, (200, 90, 20), False)
            draw(img, RB, box, s, (20, 120, 230), False)
            pad = np.full((60, img.shape[1], 3), 255, np.uint8)
            cv2.putText(pad, f"{n} {view}: A {o['a'][:38]}", (6, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (200, 90, 20), 1, cv2.LINE_AA)
            cv2.putText(pad, f"B {o['b'][:44]}", (6, 44), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (20, 120, 230), 1, cv2.LINE_AA)
            cv2.imwrite(f'{OUT}/shots/overlap-{n:02d}.png', np.vstack([pad, img]))
    json.dump(rows, open(f'{OUT}/overlaps.json', 'w'), indent=1)
    for r in rows:
        print(r['n'], r['view'], r['a'], '|', r['b'], 'share', r['share'], 'A on refB', r['aOnRefB'], 'B on refA', r['bOnRefA'],
              'overlap on refA/refB', r['overlapOnRefA'], r['overlapOnRefB'], 'iou', r['scoreA']['iou'], r['scoreB']['iou'])


if __name__ == '__main__':
    main()
