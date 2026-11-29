"""Meshes whose surfaces coincide (z-fighting in the id buffer): share of A's vertices within 0.5 mm of B's vertices."""
import json, os, sys, itertools
O = os.path.expandvars('$ATLAS_WORK/organs')
sys.path.insert(0, os.path.join(O, 'tools'))
import orender, render
import numpy as np
from scipy.spatial import cKDTree
layer = {'organ': 'organs', 'artery': 'vessels', 'vein': 'vessels'}
els = [e for e in render.ELEMENTS if e['cat'] in layer]
def contain(a, b):
    inter = 1; va = 1
    for k in range(3):
        lo, hi = max(a[k], b[k]), min(a[k + 3], b[k + 3])
        inter *= max(0, hi - lo); va *= max(1e-6, a[k + 3] - a[k])
    return inter / va
trees = {}
def tree(e):
    if e['fj'] not in trees:
        v, f = render.load_mesh(e); trees[e['fj']] = (cKDTree(v), v)
    return trees[e['fj']]
out = []
for a, b in itertools.combinations(els, 2):
    if layer[a['cat']] != layer[b['cat']] or a['fma'] == b['fma']: continue
    ca, cb = contain(a['bounds'], b['bounds']), contain(b['bounds'], a['bounds'])
    if max(ca, cb) < 0.5: continue
    ta, va = tree(a); tb, vb = tree(b)
    sa = float((tb.query(va, distance_upper_bound=0.5)[0] < 0.5).mean())
    sb = float((ta.query(vb, distance_upper_bound=0.5)[0] < 0.5).mean())
    if max(sa, sb) > 0.2:
        out.append(dict(a=a['name'], fa=a['fj'], b=b['name'], fb=b['fj'], a_in_b=round(sa, 2), b_in_a=round(sb, 2), na=len(va), nb=len(vb)))
for r in sorted(out, key=lambda r: -max(r['a_in_b'], r['b_in_a'])): print(json.dumps(r))
json.dump(out, open(os.path.join(O, 'tmp/coincide.json'), 'w'), indent=1)
