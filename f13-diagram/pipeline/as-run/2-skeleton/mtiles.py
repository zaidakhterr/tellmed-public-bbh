"""Whole-body muscles by tiles. Like tiles.py, but a structure's tile is the body zone holding the
centre of its bounding box (zones from the bone landmarks). Bones stay in the scene (they hide what
lies behind them) but are not drawn: each tile reference holds only its own muscles, tendons,
fascia and ligaments.

python -B mtiles.py list|tiles [front|back ...]
"""
import json, os, sys
B = os.path.expandvars('$ATLAS_WORK/build2')
sys.path.insert(0, os.path.join(B, 'snap/scripts'))
sys.path.append(os.path.join(B, 'tools'))
import render
from tiles import job, EXCLUDE as BONE_EXCLUDE

OUT = os.path.join(B, 'tiles')
VISCERAL = r'taenia|sphincter|tunica|muscular coat|dartos|cremaster|detrusor|trachealis|bronch|esophag|oesophag'
EXCLUDE = BONE_EXCLUDE + '|' + VISCERAL
LAYER = dict(id='3-fine-muscles', level=3, title='level 3: each muscle', cats=('bone', 'cartilage', 'muscle', 'ligament'), grouping={})


def zone(cx, cy, view):
    """Zone of a point on the frame. Patient's right is x < 0 from the front, x > 0 from the back."""
    side = 'right' if (cx < 0) == (view == 'front') else 'left'
    ax = abs(cx)
    if cy < 62:
        return 'head'
    if ax > 40 and cy < 240:
        return f'{side}-upper-arm' if cy < 171 else f'{side}-forearm' if cy < 233 else f'{side}-hand'
    if ax > 50 and cy < 285:
        return f'{side}-hand'
    if cy < 86:
        return 'neck'
    if cy < 130:
        return 'chest' if view == 'front' else 'upper-back'
    if cy < 192:
        return 'abdomen' if view == 'front' else 'lower-back'
    if cy < 249:
        return 'pelvis' if view == 'front' else 'buttocks'
    if cy < 346:
        return f'{side}-thigh'
    if cy < 456:
        return f'{side}-leg'
    return f'{side}-foot'


def main():
    mode, views = sys.argv[1], sys.argv[2:] or ['front', 'back']
    for view in views:
        if mode == 'list':
            j = job(view, [-101.2, 0, 202.4, 481.2], (861, 2048), 'mwhole'); j['exclude'] = EXCLUDE
            render.render(j, LAYER)
            continue
        side = json.load(open(os.path.join(OUT, f'mwhole-{view}-3-fine-muscles.json')))
        (x0f, y0f, _, _), upp = side['frame']['rect'], side['frame']['unitsPerPixel']
        own = {}
        for st in side['structures']:
            if st['category'] not in ('muscle', 'ligament'):
                continue
            b = st['bbox']
            cx, cy = x0f + (b[0] + b[2]) / 2 * upp[0], y0f + (b[1] + b[3]) / 2 * upp[1]
            st['_box'] = [x0f + b[0] * upp[0], y0f + b[1] * upp[1], x0f + b[2] * upp[0], y0f + b[3] * upp[1]]
            own.setdefault(zone(cx, cy, view), []).append(st)
        only = os.environ.get('TILE_ONLY')
        pf = os.path.join(OUT, f'mplan-{view}.json')
        plan = json.load(open(pf)) if only and os.path.exists(pf) else {}
        for tid, sts in sorted(own.items()):
            if only and not __import__('re').search(only, tid):
                continue
            bx0 = min(s['_box'][0] for s in sts); by0 = min(s['_box'][1] for s in sts)
            bx1 = max(s['_box'][2] for s in sts); by1 = max(s['_box'][3] for s in sts)
            w, h = bx1 - bx0, by1 - by0
            mg = 0.06 * max(w, h)
            rect = [bx0 - mg, by0 - mg, w + 2 * mg, h + 2 * mg]
            L = 1600
            size = (L, max(8, round(L * rect[3] / rect[2]))) if rect[2] >= rect[3] else (max(8, round(L * rect[2] / rect[3])), L)
            if rect[3] >= rect[2]:
                rect[2] = rect[3] * size[0] / size[1]
            else:
                rect[3] = rect[2] * size[1] / size[0]
            plan[tid] = dict(rect=rect, size=size, owned=[s['id'] for s in sts])
            j = job(view, rect, size, f'mtile-{tid}'); j['exclude'] = EXCLUDE
            render.render(j, LAYER)
        json.dump(plan, open(pf, 'w'), indent=1)


if __name__ == '__main__':
    main()
