"""Inventory of BodyParts3D 4.0 for organs, vessels and nerves, after this agent's table (orender.py): counts of meshes and
FMA concepts, visible in the whole-body renders, by group and region. python -I -B inventory.py -> inventory.json"""
import collections, json, os, re, sys
O = os.path.expandvars('$ATLAS_WORK/organs')
sys.path.insert(0, os.path.join(O, 'tools'))
import orender, render
from jobs import frame_scale, ZTOP
S = frame_scale()
els = render.ELEMENTS
vis = {}
for lay, view in (('organs', 'front'), ('organs', 'back'), ('organs-deep', 'front'), ('vessels', 'front'), ('vessels', 'back')):
    p = f'{O}/refs/{lay}/whole-{view}-{lay}.json'
    if os.path.exists(p):
        vis[f'{lay}-{view}'] = {s['fma'] for s in json.load(open(p))['structures']}
inv = dict(organs={}, vessels={}, nerves={}, dropped=orender.DROP, renamed={k: v for k, v in orender.RENAME.items()}, halved=list(orender.WIDE_RIGHT_EYE))
g = collections.defaultdict(list)
for e in els:
    if e['cat'] == 'organ':
        g[e['organ']].append(e)
for gid, en, de, rx in orender.ORGANS:
    es = g.get(gid, [])
    con = {e['fma']: e['name'] for e in es}
    inv['organs'][gid] = dict(name=en, meshes=len(es), concepts=len(con), names=sorted(set(con.values())),
                              visibleFront=sum(1 for f in con if f in vis.get('organs-front', ())), visibleBack=sum(1 for f in con if f in vis.get('organs-back', ())),
                              visibleDeepFront=sum(1 for f in con if f in vis.get('organs-deep-front', ())))
def region(e):
    b = e['bounds']; x = S * (b[0] + b[3]) / 2; y = S * (ZTOP - (b[2] + b[5]) / 2)
    if y < 62: return 'head'
    if abs(x) > 40 and y < 290: return 'arm and hand'
    if y < 86: return 'neck'
    if y < 130: return 'thorax'
    if y < 192: return 'abdomen'
    if y < 249: return 'pelvis'
    return 'leg and foot'
for cat in ('artery', 'vein'):
    es = [e for e in els if e['cat'] == cat]
    by = collections.defaultdict(list)
    for e in es: by[region(e)].append(e)
    inv['vessels'][cat] = dict(meshes=len(es), concepts=len({e['fma'] for e in es}),
                               visibleFront=len({e['fma'] for e in es if e['fma'] in vis.get('vessels-front', ())}),
                               byRegion={r: dict(meshes=len(v), concepts=len({e['fma'] for e in v})) for r, v in sorted(by.items())})
fing = sorted({e['name'] for e in els if e['cat'] in ('artery', 'vein') and re.search(r'digital|princeps|indicis', e['name'], re.I)})
inv['vessels']['digital'] = fing
nv = [e for e in render.ELEMENTS if e['cat'] == 'nerve']
inv['nerves'] = dict(meshes=len(nv), concepts=len({e['fma'] for e in nv}), names=sorted({e['name'] for e in nv}),
                     alsoFiledElsewhere=sorted({e['name'] for e in render.ELEMENTS if re.search(r'optic tract|spinal cord', e['name'], re.I)}),
                     peripheral=[e['name'] for e in nv if not re.search(r'optic|oculomotor|ophthalm|ciliary|ethmoid|frontal|lacrimal|nasociliary|supra|trochle|infratrochlear', e['name'], re.I)])
absent = {}
for k, rx in dict(lungParenchyma=r'\blung\b', pleura=r'pleura', pericardium=r'pericard', thyroidGland=r'thyroid gland|lobe of thyroid',
                  parathyroid=r'parathyroid', spinalCord=r'^spinal cord$|segment of spinal cord', lymphatics=r'lymph', female=r'uterus|ovary|vagina|uterine tube|breast|mammary',
                  caecum=r'^cecum$|^caecum$', sigmoidColon=r'^sigmoid colon$', externalCarotid=r'external carotid', fibularArtery=r'fibular artery|peroneal artery',
                  deepFemoralArtery=r'deep femoral artery|profunda femoris artery', glutealArteries=r'gluteal artery').items():
    absent[k] = sorted({e['name'] for e in render.ELEMENTS if re.search(rx, e['name'], re.I)})
inv['searchedFor'] = absent
json.dump(inv, open(f'{O}/inventory.json', 'w'), indent=1)
for gid, v in inv['organs'].items():
    print(f"{gid}: meshes {v['meshes']}, concepts {v['concepts']}, visible front {v['visibleFront']}, back {v['visibleBack']}, deep {v['visibleDeepFront']}")
print(json.dumps(inv['vessels']['artery']), json.dumps(inv['vessels']['vein']))
print('nerves', inv['nerves']['meshes'], inv['nerves']['concepts'], 'peripheral', inv['nerves']['peripheral'], inv['nerves']['alsoFiledElsewhere'])
print({k: v for k, v in absent.items()})
