"""Render the reference of every planned muscle tile (muscles pass I). Mesh loads: run with several GB of memory free.

python -I -B rtiles.py [view] [tile regex]
-> muscles/tiles/mt-<tile>-<view>-3-fine-muscles.{png,json,svg}
Every bone, cartilage, muscle and ligament is in the scene (occlusion is the whole body's); produce.py later keeps only
the tile's own parts. Renderer: muscles/snap (copy of data/scripts, v2 classifier and side fixes, plus the xiphoid fix).
"""
import json, os, re, sys
M = os.path.expandvars('$ATLAS_WORK/muscles')
sys.path.insert(0, f'{M}/snap')
sys.path.append(f'{M}/tools')
import render as R
from jobs import frame_scale
from wholebuf import EXCLUDE, CATS

LAYER = dict(id='3-fine-muscles', level=3, title='level 3: each muscle', cats=CATS, grouping={})


def job(view, rect, size, jid):
    return dict(id=jid, title=jid, side='both', view=view, rect=rect, size=tuple(size), box=[-3000, 3000, -3000, 3000, -3000, 3000],
                mm_per_px=rect[3] / frame_scale() / size[1], refs=f'{M}/tiles', svgdir=f'{M}/tiles', exclude=EXCLUDE, line=3, tol_px=0.8, clip=False)


def main():
    views = [sys.argv[1]] if len(sys.argv) > 1 and sys.argv[1] in ('front', 'back') else ['front', 'back']
    rx = sys.argv[2] if len(sys.argv) > 2 else None
    for view in views:
        plan = json.load(open(f'{M}/tiles/plan-{view}.json'))
        for tid, t in plan.items():
            if rx and not re.search(rx, tid):
                continue
            if os.path.exists(f'{M}/tiles/mt-{tid}-{view}-3-fine-muscles.json'):
                continue
            R.render(job(view, t['rect'], t['size'], f'mt-{tid}'), LAYER)


if __name__ == '__main__':
    main()
