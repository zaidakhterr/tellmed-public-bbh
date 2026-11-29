"""Final vessel pieces (after choosing among drawings) by width in frame units and in sent pixels of the base drawing."""
import json, re, os
from shapely.geometry import Polygon
from shapely.ops import unary_union
O = os.path.expandvars('$ATLAS_WORK/organs')
r = json.load(open(f'{O}/atlas/vessels-front.json'))
def polys(d):
    out = []
    for ring in re.findall(r'M([^MZ]+)Z', d):
        pts = [tuple(map(float, p.split())) for p in ring.split('L')]
        if len(pts) >= 3: out.append(Polygon(pts).buffer(0))
    return unary_union(out)
rows = []
for t, x in r['tiles'].items():
    gt = open(f'{O}/refs/vessels/tile-{t}-front-vessels.svg').read()
    g = {m.group(1): polys(m.group(2)) for m in re.finditer(r'<g data-part="([^"]+)"[^>]*><path d="([^"]+)"', gt)}
    for row in x['rows']:
        p = g.get(row['id'])
        if p is None or p.is_empty: continue
        w = 2 * p.area / max(p.length, 1e-9)
        rows.append((t, row['id'], w, w * x['pxPerUnitSent'], bool(row['file'])))
print('| Width (frame units) | Width in the sent image (px) | Pieces | Matched |')
print('| --- | --- | ---: | ---: |')
for lo, hi in ((0, 0.3), (0.3, 0.6), (0.6, 1.0), (1.0, 2.0), (2.0, 99)):
    sel = [q for q in rows if lo <= q[2] < hi]
    if not sel: continue
    m = sum(q[4] for q in sel)
    px = sorted(q[3] for q in sel)
    print(f'| {lo}–{hi if hi < 99 else "+"} | {px[0]:.0f}–{px[-1]:.0f} (median {px[len(px)//2]:.0f}) | {len(sel)} | {m} ({100*m/len(sel):.0f} %) |')
json.dump(rows, open(f'{O}/tmp/vwidth2.json', 'w'))
