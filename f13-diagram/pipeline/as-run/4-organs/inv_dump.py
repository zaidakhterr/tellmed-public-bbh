"""Dump every BodyParts3D element with the frozen classifier's category: python -I inv_dump.py out.json"""
import json, os, sys
sys.path.insert(0, os.path.expandvars('$ATLAS_WORK/organs/snap/scripts'))
import bp3d
idx = bp3d.load_index()
par, nm = bp3d.load_tree('isa')
ppar, pnm = bp3d.load_tree('partof')
out = []
for r in idx:
    anc = [nm[a] for a in bp3d.ancestors(par, r['fma'])]
    panc = [pnm[a] for a in bp3d.ancestors(ppar, r['fma'])]
    b = r['bounds']
    out.append(dict(fj=r['fj'], fma=r['fma'], name=r['name'], cat=bp3d.category(r['name'], anc), isa=anc[:6], partof=panc[:8],
                    cx=round((b[0]+b[3])/2,1), cz=round((b[2]+b[5])/2,1), size=[round(b[3]-b[0]),round(b[4]-b[1]),round(b[5]-b[2])]))
json.dump(out, open(sys.argv[1], 'w'), indent=0)
import collections
print(collections.Counter(o['cat'] for o in out))
