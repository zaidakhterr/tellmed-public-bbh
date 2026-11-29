"""Whole-body skeleton by tiles: render the whole-body bone list (the denominator), then one render
per tile in which the tile's own bones fill the image. Occlusion is the whole skeleton's (every bone
is in the scene), so a bone's visible pixels in its tile are its visible pixels in the whole body.

python -B tiles.py list|tiles [front|back ...]
Uses a frozen copy of the data agent's scripts (build/snap/scripts); writes only under build/tiles.
"""
import json, math, os, re, sys
B = os.path.expandvars('$ATLAS_WORK/build2')
sys.path.insert(0, os.path.join(B, 'snap/scripts'))
import render
from jobs import frame_scale

OUT = os.path.join(B, 'tiles')
EXCLUDE = r'cuneiform cartilage|epiglott|tracheal|bronch|biliary|hepatic|arytenoid|corniculate|cricoid|thyroid cartilage|nasal cartilage|alar cartilage|septal nasal'
LAYER = dict(id='3-fine-bones', level=3, title='level 3: each bone', cats=('bone', 'cartilage'), grouping={})
BIG = 3000.0

# tile id -> (regex on structure id, side or None). Order matters: first match owns.
TILES = [
    ('head-neck', r'cervical-vertebra|disk-of-axis|^atlas$|^axis$|frontal|parietal|occipital|temporal|sphenoid|ethmoid|zygomatic|maxilla|mandible|nasal|lacrimal|palatine|vomer|concha|hyoid|incus|malleus|stapes', None),
    ('ribs', r'rib$|rib-|costal-cartilage', 'side'),
    ('thorax-mid', r'sternum|manubrium|xiphoid|thoracic-vertebra', None),
    ('hand', r'phalanx-of-.*(thumb|finger)|metacarpal|capitate|hamate|lunate|scaphoid|pisiform|trapezium|trapezoid|triquetral|sesamoid-bone-of-.*(hand|thumb)', 'side'),
    ('forearm', r'radius|ulna', 'side'),
    ('arm', r'humerus|scapula|clavicle', 'side'),
    ('pelvis', r'lumbar-vertebra|sacrum|coccyx|hip-bone|intervertebral', None),
    ('thigh', r'femur|patella', 'side'),
    ('leg', r'tibia|fibula', 'side'),
    ('foot', r'talus|calcaneus|navicular|cuboid|cuneiform|metatarsal|toe|sesamoid', 'side'),
]


def owner(sid):
    side = 'right' if sid.startswith('right-') else 'left' if sid.startswith('left-') else None
    base = re.sub(r'^(right|left)-', '', sid)
    for tid, rx, sided in TILES:
        if re.search(rx, base):
            if sided:
                return f'{side or "mid"}-{tid}'
            return tid
    return None


def job(view, rect, size, jid):
    s = frame_scale()
    return dict(id=jid, title=jid, side='both', view=view, rect=rect, size=size, box=[-BIG, BIG, -BIG, BIG, -BIG, BIG],
                mm_per_px=rect[3] / s / size[1], refs=OUT, svgdir=OUT, exclude=EXCLUDE, line=3, tol_px=0.8, clip=False)


def main():
    mode, views = sys.argv[1], sys.argv[2:] or ['front', 'back']
    os.makedirs(OUT, exist_ok=True)
    for view in views:
        if mode == 'list':
            render.render(job(view, [-101.2, 0, 202.4, 481.2], (861, 2048), 'whole'), LAYER)
            continue
        side = json.load(open(os.path.join(OUT, f'whole-{view}-3-fine-bones.json')))
        upp = side['frame']['unitsPerPixel']
        x0f, y0f = side['frame']['rect'][:2]
        own = {}
        for st in side['structures']:
            o = owner(st['id'])
            if o is None:
                print('NO OWNER', view, st['id']); continue
            own.setdefault(o, []).append(st)
        only = os.environ.get('TILE_ONLY')
        pf = os.path.join(OUT, f'plan-{view}.json')
        plan = json.load(open(pf)) if only and os.path.exists(pf) else {}
        if only:
            plan = {k: v for k, v in plan.items() if k in own}
        for tid, sts in sorted(own.items()):
            if only and not __import__('re').search(only, tid):
                continue
            bx0 = min(s['bbox'][0] for s in sts); by0 = min(s['bbox'][1] for s in sts)
            bx1 = max(s['bbox'][2] for s in sts); by1 = max(s['bbox'][3] for s in sts)
            x0, y0 = x0f + bx0 * upp[0], y0f + by0 * upp[1]
            w, h = (bx1 - bx0) * upp[0], (by1 - by0) * upp[1]
            mg = 0.06 * max(w, h)
            rect = [x0 - mg, y0 - mg, w + 2 * mg, h + 2 * mg]
            L = 1600
            size = (L, max(8, round(L * rect[3] / rect[2]))) if rect[2] >= rect[3] else (max(8, round(L * rect[2] / rect[3])), L)
            rect[2] = rect[3] * size[0] / size[1] if rect[3] >= rect[2] else rect[2]
            if rect[2] >= rect[3]:
                rect[3] = rect[2] * size[1] / size[0]
            plan[tid] = dict(rect=rect, size=size, owned=[s['id'] for s in sts])
            render.render(job(view, rect, size, f'tile-{tid}'), LAYER)
        json.dump(plan, open(os.path.join(OUT, f'plan-{view}.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
