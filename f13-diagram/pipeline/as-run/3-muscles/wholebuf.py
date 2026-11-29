"""Whole-body id buffer per view for planning and for the denominators (muscles pass I).

python -I -B wholebuf.py front|back      (mesh loads: run with several GB of memory free)

Casts the whole body (every bone, cartilage, muscle and ligament of the v2 classifier copy in muscles/snap, with the
xiphoid fix) at PX px per frame unit, nearest surface wins, and writes
  muscles/tiles/wbuf-<view>.npz   pid: int16 part index per pixel (-1 none), rect, px_per_unit
  muscles/tiles/wbuf-<view>.json  one row per part: id, name, fma, side, category, px, area (units^2), bbox and
                                  centroid (frame units), radius (largest inscribed radius, units), elements, concepts;
                                  plus 'all': every soft part selected in the dataset, visible or not (the total).
"""
import json, os, re, sys
import numpy as np
from scipy import ndimage
M = os.path.expandvars('$ATLAS_WORK/muscles')
sys.path.insert(0, f'{M}/snap')
import render as R
import bp3d
from jobs import frame_scale

PX = 8.0
FRAME = [-101.2, 0, 202.4, 481.2]
BONE_EXCLUDE = r'cuneiform cartilage|epiglott|tracheal|bronch|biliary|hepatic|arytenoid|corniculate|cricoid|thyroid cartilage|nasal cartilage|alar cartilage|septal nasal'
VISCERAL = r'taenia|sphincter|tunica|muscular coat|dartos|cremaster|detrusor|trachealis|bronch|esophag|oesophag'
EXCLUDE = BONE_EXCLUDE + '|' + VISCERAL
CATS = ('bone', 'cartilage', 'muscle', 'ligament')
SOFT = ('muscle', 'ligament')


def main(view):
    job = dict(id='wbuf', view=view, box=[-3000, 3000, -3000, 3000, -3000, 3000], exclude=EXCLUDE, side='both')
    layer = dict(id='w', cats=CATS, grouping={})
    rows = R.select(job, layer)
    W, H = round(FRAME[2] * PX), round(FRAME[3] * PX)
    ids, thit, hitx = R.cast(view, FRAME, W, H, rows)
    keys, part_of_row = {}, []
    for e in rows:
        k = e['fma'] or 'name:' + e['name']
        if k not in keys: keys[k] = len(keys)
        part_of_row.append(keys[k])
    lut = np.array(part_of_row + [-1], dtype=np.int64)
    pid = np.where(ids >= 0, lut[np.clip(ids, 0, len(rows))], -1).astype(np.int16)
    inv = {v: k for k, v in keys.items()}
    parts, allsoft = [], []
    u = 1.0 / PX
    for p in range(len(keys)):
        members = [rows[i] for i in range(len(rows)) if part_of_row[i] == p]
        e0 = members[0]
        m = pid == p
        px = int(m.sum())
        side = bp3d.side_of(e0['name'], e0['bounds'])
        if side == 'midline' and px:
            wx = float(hitx[m].mean())
            side = 'right' if wx < -15 else 'left' if wx > 15 else 'midline'
        sid = bp3d.kebab_id(e0['name'], side)
        name = e0['name'] if side == 'midline' or side in e0['name'].lower() else f"{e0['name']} ({side})"
        rec = dict(index=p, id=sid, name=name, fma=e0['fma'], side=side, category=e0['cat'], px=px,
                   elements=sorted({x['fj'] for x in members}), concepts=sorted({x['fma'] for x in members}),
                   labelFix=sorted({x['labelFix'] for x in members if x.get('labelFix')}) or None)
        if px:
            ys, xs = np.nonzero(m)
            rec['area'] = round(px * u * u, 2)
            rec['bbox'] = [round(FRAME[0] + xs.min() * u, 2), round(FRAME[1] + ys.min() * u, 2), round(FRAME[0] + (xs.max() + 1) * u, 2), round(FRAME[1] + (ys.max() + 1) * u, 2)]
            rec['centroid'] = [round(FRAME[0] + (xs.mean() + .5) * u, 2), round(FRAME[1] + (ys.mean() + .5) * u, 2)]
            sub = m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            rec['radius'] = round(float(ndimage.distance_transform_edt(np.pad(sub, 1)).max()) * u, 2)
        parts.append(rec)
        if e0['cat'] in SOFT:
            allsoft.append(dict(id=sid, name=name, fma=e0['fma'], category=e0['cat'], visible_px=px))
    np.savez_compressed(f'{M}/tiles/wbuf-{view}.npz', pid=pid, rect=np.array(FRAME), px_per_unit=PX)
    json.dump(dict(view=view, rect=FRAME, pxPerUnit=PX, exclude=EXCLUDE, parts=parts, all=allsoft), open(f'{M}/tiles/wbuf-{view}.json', 'w'), indent=1)
    vis = [p for p in parts if p['category'] in SOFT and p['px']]
    print(view, 'parts', len(parts), 'soft in dataset', len(allsoft), 'soft visible >=1px', len(vis), 'soft >=1 unit^2', sum(1 for p in vis if p['area'] >= 1.0))


if __name__ == '__main__':
    main(sys.argv[1])
