"""Find meshes that are the same geometry (vertex set hash) among the given FJ ids or name regex."""
import sys, os, re, json, hashlib, collections
sys.path.insert(0, os.path.expandvars('$ATLAS_WORK/organs/snap/scripts'))
import bp3d, numpy as np, trimesh
idx = {r['fj']: r for r in bp3d.load_index()}
rx = re.compile(sys.argv[1], re.I)
h = collections.defaultdict(list); info = {}
for fj, r in idx.items():
    if not rx.search(r['name']): continue
    m = trimesh.load(bp3d.obj_path(r), process=False, force='mesh')
    v = np.round(np.asarray(m.vertices), 1)
    key = hashlib.sha1(np.sort(v.view([('', v.dtype)] * 3), axis=0).tobytes()).hexdigest()[:12]
    h[key].append(fj); info[fj] = (r['name'], len(v), round(float(m.volume) / 1000, 1) if m.is_watertight else None, [round(x) for x in r['bounds']])
for k, fjs in h.items():
    if len(fjs) > 1: print('SAME', [(f, info[f][0]) for f in fjs])
for f, i in sorted(info.items(), key=lambda x: x[1][0]): print(f, i)
