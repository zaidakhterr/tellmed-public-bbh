import json, os, sys, re
import numpy as np, trimesh
B = os.path.expandvars('$ATLAS_WORK/build2')
sys.path.insert(0, f'{B}/snap/scripts')
import bp3d
idx = bp3d.load_index()
want = ['Right radius', 'Right ulna', 'Right scaphoid', 'Right lunate', 'Right triquetral', 'Right pisiform', 'Right hamate', 'Right capitate', 'Right trapezium', 'Right trapezoid',
        'Right first metacarpal bone', 'Right fifth metacarpal bone']
C = {}
for r in idx:
    for w in want:
        if r['name'].lower() == w.lower():
            m = trimesh.load(bp3d.obj_path(r), process=False, force='mesh')
            C[w] = np.asarray(m.vertices).mean(0)
print({k: np.round(v, 1).tolist() for k, v in C.items()})
# forearm frame: long axis from the radius+ulna centroid to the carpus; across axis from radius to ulna, made perpendicular
carp = np.mean([C[k] for k in ('Right scaphoid', 'Right lunate', 'Right triquetral', 'Right capitate', 'Right hamate')], 0)
fore = (C['Right radius'] + C['Right ulna']) / 2
ax = carp - fore; ax /= np.linalg.norm(ax)
across = C['Right ulna'] - C['Right radius']; across -= across.dot(ax) * ax; across /= np.linalg.norm(across)
for k in want:
    v = C[k] - C['Right radius']
    print(f'{k:32s} radius->ulna {v.dot(across):7.1f} mm   along the arm {v.dot(ax):7.1f} mm')
# reference pixel under the viewer's lunate anchor
side = json.load(open(f'{B}/snap/refs/right-hand-wrist-front-3-fine-bones.json'))
x0, y0 = side['frame']['rect'][:2]; ux, uy = side['frame']['unitsPerPixel']
from PIL import Image
im = np.asarray(Image.open(f'{B}/snap/refs/right-hand-wrist-front-3-fine-bones.png').convert('RGB'))
for name, (fx, fy) in {'lunate label anchor': (-68.54, 234.4), 'triquetral anchor': (-66.98, 235.87), 'pisiform anchor': (-65.94, 236.97)}.items():
    px, py = round((fx - x0) / ux - 0.5), round((fy - y0) / uy - 0.5)
    c = '#%02x%02x%02x' % tuple(im[py, px])
    hit = [s['id'] for s in side['structures'] if s['fill'] == c]
    print(name, (px, py), c, hit)
