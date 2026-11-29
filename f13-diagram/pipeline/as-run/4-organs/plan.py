"""Tile plans. Organs: each structure is owned by one tile (by organ group, or by where its box centre lies); the
tile's rectangle is the owned structures' visible box plus 6 %, long side 1600 px. Vessels: fixed windows on the frame;
a tile owns every structure piece visible in its window (pieces of one vessel in several windows are one node).

python -I plan.py organs front | organs back | organs-deep front | vessels front
Writes refs/plan-<layer>-<view>.json.
"""
import json, os, re, sys
O = os.path.expandvars('$ATLAS_WORK/organs')
layer, view = sys.argv[1], sys.argv[2]
side = json.load(open(f'{O}/refs/{layer}/whole-{view}-{layer}.json'))
(x0f, y0f, _, _), (ux, uy) = side['frame']['rect'], side['frame']['unitsPerPixel']
for s in side['structures']:
    b = s['bbox']
    s['_box'] = [x0f + b[0] * ux, y0f + b[1] * uy, x0f + b[2] * ux, y0f + b[3] * uy]
    s['_c'] = ((s['_box'][0] + s['_box'][2]) / 2, (s['_box'][1] + s['_box'][3]) / 2)


def organ_tile(s):
    g, cy = s.get('organGroup'), s['_c'][1]
    if g in ('brain', 'pituitary', 'eyes', 'lacrimal'):
        return 'head'
    if g == 'mouth':
        return 'mouth'
    if g == 'larynx':
        return 'larynx'
    if g in ('heart', 'airways', 'thymus', 'oesophagus'):
        return 'thorax'
    if layer == 'organs' and view == 'front':
        if g in ('liver', 'biliary', 'stomach', 'spleen', 'pancreas', 'adrenals') or s['id'] == 'duodenum':
            return 'upper-abdomen'
        if g in ('small-intestine', 'large-intestine') and s['id'] != 'rectum':
            return 'lower-abdomen'
        if g == 'urinary' and 'kidney' in s['id']:
            return 'lower-abdomen'
        return 'pelvis'
    if layer == 'organs' and view == 'back':
        if g in ('liver', 'biliary', 'stomach', 'spleen', 'pancreas', 'adrenals') or 'kidney' in s['id']:
            return 'upper-abdomen'
        if g in ('genital',) or s['id'] in ('rectum', 'urinary-bladder', 'urethra'):
            return 'pelvis'
        return 'lower-abdomen'
    # deep, front: by box centre
    return 'deep-upper' if cy < 205 else 'deep-lower'


def deep_owned():
    a = {s['id']: s['pixels'] for s in json.load(open(f'{O}/refs/organs/whole-front-organs.json'))['structures']}
    own = []
    for s in side['structures']:
        p0, p1 = a.get(s['id'], 0), s['pixels']
        if p1 - p0 >= 150 and p1 >= 1.5 * p0:
            own.append(s['id'])
    return set(own)


def fit_rect(bx0, by0, bx1, by1, L=1600, margin=0.06):
    w, h = bx1 - bx0, by1 - by0
    mg = margin * max(w, h)
    rect = [bx0 - mg, by0 - mg, w + 2 * mg, h + 2 * mg]
    size = (L, max(8, round(L * rect[3] / rect[2]))) if rect[2] >= rect[3] else (max(8, round(L * rect[2] / rect[3])), L)
    if rect[3] >= rect[2]:
        rect[2] = rect[3] * size[0] / size[1]
    else:
        rect[3] = rect[2] * size[1] / size[0]
    return rect, size


plan = {}
if layer.startswith('organs'):
    keep = deep_owned() if layer == 'organs-deep' else None
    own = {}
    for s in side['structures']:
        if keep is not None and s['id'] not in keep:
            continue
        own.setdefault(organ_tile(s), []).append(s)
    for tid, sts in sorted(own.items()):
        bx0 = min(s['_box'][0] for s in sts); by0 = min(s['_box'][1] for s in sts)
        bx1 = max(s['_box'][2] for s in sts); by1 = max(s['_box'][3] for s in sts)
        rect, size = fit_rect(bx0, by0, bx1, by1)
        plan[tid] = dict(rect=rect, size=size, owned=[s['id'] for s in sts], pxPerUnit=round(size[0] / rect[2], 1))
else:
    # vessel windows (frame units, front view): x0, y0, x1, y1; limbs per side (patient's right is x < 0 from the front)
    W = json.load(open(f'{O}/refs/vessel-windows-{view}.json'))
    for tid, (bx0, by0, bx1, by1) in W.items():
        sts = [s for s in side['structures'] if s['_box'][0] < bx1 and s['_box'][2] > bx0 and s['_box'][1] < by1 and s['_box'][3] > by0]
        rect, size = fit_rect(bx0, by0, bx1, by1, margin=0.0)
        plan[tid] = dict(rect=rect, size=size, window=[bx0, by0, bx1, by1], owned=[s['id'] for s in sts], pxPerUnit=round(size[0] / rect[2], 1))
json.dump(plan, open(f'{O}/refs/plan-{layer}-{view}.json', 'w'), indent=1)
for k, v in plan.items():
    print(k, len(v['owned']), [round(x, 1) for x in v['rect']], v['size'], v['pxPerUnit'], 'px/unit')
