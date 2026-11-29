"""Pairs of meshes in one layer that may occupy the same space: part-of ancestor/descendant both meshed, or 3D boxes nearly equal."""
import csv, json, os, sys, collections, itertools
O = os.path.expandvars('$ATLAS_WORK/organs')
sys.path.insert(0, os.path.join(O, 'tools'))
import orender, render
DL = os.path.expandvars('$ATLAS_WORK/data/dl/bp3d')
par = collections.defaultdict(set)
for row in csv.reader(open(f'{DL}/partof_inclusion_relation_list.txt'), delimiter='\t'):
    if row[0] != 'parent id': par[row[2]].add(row[0])
def anc(c):
    out, st = set(), [c]
    while st:
        for p in par.get(st.pop(), ()):
            if p not in out: out.add(p); st.append(p)
    return out
layer = {'organ': 'organs', 'artery': 'vessels', 'vein': 'vessels'}
els = [e for e in render.ELEMENTS if e['cat'] in layer]
def biou(a, b):
    inter = 1; va = vb = 1
    for k in range(3):
        lo, hi = max(a[k], b[k]), min(a[k + 3], b[k + 3])
        inter *= max(0, hi - lo); va *= a[k + 3] - a[k]; vb *= b[k + 3] - b[k]
    return inter / (va + vb - inter + 1e-9)
fmas = collections.defaultdict(list)
for e in els: fmas[e['fma']].append(e)
rows = []
for e in els:
    for a in anc(e['fma']):
        if a in fmas and layer[fmas[a][0]['cat']] == layer[e['cat']]:
            rows.append(('ancestor', fmas[a][0]['name'], [x['fj'] for x in fmas[a]], e['name'], e['fj']))
for a, b in itertools.combinations(els, 2):
    if layer[a['cat']] == layer[b['cat']] and a['fma'] != b['fma'] and biou(a['bounds'], b['bounds']) > 0.8:
        rows.append(('samebox', a['name'], a['fj'], b['name'], b['fj'], round(biou(a['bounds'], b['bounds']), 2)))
for r in sorted(set(map(lambda r: json.dumps(r), rows))): print(r)
