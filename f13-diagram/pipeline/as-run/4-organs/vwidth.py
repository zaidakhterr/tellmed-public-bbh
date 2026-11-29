"""Matched vs vessel width in sent pixels for vessel figures: python -I vwidth.py fig [fig ...]"""
import json, re, sys, os
from shapely.geometry import Polygon
from shapely.ops import unary_union
O = os.path.expandvars('$ATLAS_WORK/organs')
def polys(d):
    out = []
    for ring in re.findall(r'M([^MZ]+)Z', d):
        pts = [tuple(map(float, p.split())) for p in re.split(r'L', ring)]
        if len(pts) >= 3:
            out.append(Polygon(pts).buffer(0))
    return unary_union(out)
rows = []
for fig in sys.argv[1:]:
    rep = json.load(open(f'{O}/figs/{fig}.json'))
    gt = open(rep['reference'] + '.svg').read()
    g = {m.group(1): polys(m.group(2)) for m in re.finditer(r'<g data-part="([^"]+)"[^>]*><path d="([^"]+)"', gt)}
    ppu = rep['sent_px'][0] / rep['sent_rect'][2]
    win = rep['sent_rect']
    for s in rep['per_structure']:
        p = g.get(s['id'])
        if p is None or p.is_empty: continue
        w = 2 * p.area / max(p.length, 1e-6)
        rows.append((fig, s['id'], round(w * ppu, 1), s['status'], s['iou']))
bins = [(0, 10), (10, 20), (20, 30), (30, 50), (50, 1e9)]
print('width in sent px | structures | matched (exact/split)')
for lo, hi in bins:
    sel = [r for r in rows if lo <= r[2] < hi]
    m = sum(1 for r in sel if r[3] in ('exact', 'split'))
    print(f'{lo}-{hi if hi < 1e9 else "+"}: {len(sel)} | {m} ({100 * m / max(1, len(sel)):.0f} %)')
json.dump(rows, open(f'{O}/tmp/vwidth.json', 'w'))
