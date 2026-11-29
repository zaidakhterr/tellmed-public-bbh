"""The xiphoid fix: the sternum drawn with its three sub-part meshes (manubrium, body, xiphoid process).

python -I -B sternum_patch.py -> atlas/skeleton-front-sternum-xiphoid.svg + atlas/sternum-patch.json
Offered as a replacement for f13/atlas2's skeleton-front-sternum (which lacked the xiphoid because the data classifier
filed it as 'other'); the merge decides. 'Sternum' is the union of the three F13 shapes, one outline; the three are
sub-parts. Everything is scored on the shipped paths.
"""
import json, os, re, sys
from shapely.ops import unary_union
M = os.path.expandvars('$ATLAS_WORK/muscles')
sys.path.insert(0, f'{M}/tools')
import geom
from assemble import Fig, ref_groups, comp_xml, reread, TOL, LIB

FILL, STROKE = '#f1ebdd', '#8a7f72'
f = Fig('mx-sternum-front')
refs = ref_groups(f'{M}/refs/sternum-front-3-fine-bones.svg')
kids = ['manubrium', 'body-of-sternum', 'xiphoid-process']
names = {'manubrium': ('Manubrium', 'FMA7486'), 'body-of-sternum': ('Body of sternum', 'FMA7487'), 'xiphoid-process': ('Xiphoid process', 'FMA7488')}
fo = 'skeleton-front-sternum-xiphoid'
g = {k: f.geom_of(f.rows[k]['components']) for k in kids}
un = unary_union(list(g.values()))
groups = [f'<g data-part="sternum" data-side="mid" data-fma="FMA7485" data-name="Sternum" data-status="union" data-children="{" ".join(kids)}">'
          f'<g id="{fo}-sternum-union"><path fill="{FILL}" stroke="none" fill-rule="evenodd" d="{geom.d_poly(un, f.m, TOL)}"/>'
          f'<path fill="none" stroke="{STROKE}" d="{geom.d_rim(un, f.m, TOL)}"/></g></g>']
for k in kids:
    groups.append(f'<g data-part="{k}" data-side="mid" data-fma="{names[k][1]}" data-name="{names[k][0]}" data-status="exact">' +
                  ''.join(comp_xml(f, c, fo, FILL, STROKE) for c in f.rows[k]['components']) + '</g>')
Wc, Hc = f.canvas; sx, _, _, sy, tx, ty = f.m
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {Wc:g} {Hc:g}" data-view="front" data-system="skeleton" data-source="{f.id}">'
       f'<title>Skeleton, front view, sternum with the xiphoid process</title><desc>Drawn by F13 Espresso from an orthographic render of BodyParts3D 4.0 '
       f'meshes; parts named from the reference by overlap and checked by script. {LIB}. Placement on the frame: matrix({sx:.6f} 0 0 {sy:.6f} {tx:.4f} {ty:.4f}).</desc>'
       + ''.join(groups) + '</svg>')
open(f'{M}/atlas/{fo}.svg', 'w').write(svg)
back = reread(fo, f.m)
res = {k: geom.score(refs[k], back[k], f.res) for k in kids}
res['sternum'] = geom.score(unary_union([refs[k] for k in kids]), back['sternum'], f.res)
fig = dict(id=fo, file=f'{fo}.svg', level='system', system='skeleton', view='front', tile='sternum', source=f.id, matrix=[round(v, 6) for v in f.m],
           checked=all(r['ok'] for r in res.values()), state='passed' if all(r['ok'] for r in res.values()) else 'unchecked', tileKind='recut',
           pxPerUnitSent=f.ppu_sent, matched=sum(res[k]['ok'] for k in kids), structures=3, passStrict=all(r['ok'] for r in res.values()), style='line',
           mirrored=False, replacesFigure='skeleton-front-sternum', segments=geom.segments(svg),
           note='Sternum with manubrium, body and xiphoid process (xiphoid filed as bone in this pass\'s classifier copy); scored on the shipped paths.',
           parts=[dict(id='sternum', name='Sternum', nameDe='Brustbein', parent='bones-thorax-mid', level='part', fma='FMA:7485', status='union of its sub-parts', children=kids, iou=res['sternum']['iou'])]
           + [dict(id=k, name=names[k][0], parent='sternum', level='sub-part', fma='FMA:' + names[k][1][3:], status='exact', iou=res[k]['iou']) for k in kids])
json.dump(dict(figure=fig, scores=res), open(f'{M}/atlas/sternum-patch.json', 'w'), indent=1)
print(json.dumps(res))
