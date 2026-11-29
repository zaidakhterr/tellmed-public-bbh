"""Refine pass (G): joint tiles and re-cut tiles for the skeleton, planned from the dataset's own bone boxes.

python -B jtiles.py plan            -> tiles/plan2-<view>.json
python -B jtiles.py render [regex]  -> tiles/tile-<id>-<view>-3-fine-bones.{svg,json,png} (mesh loads: run with several GB of memory free)

Joint tiles (knee, elbow, shoulder, hip, ankle; each side, front and back):
- `owned`: structures the tile draws whole (patella; clavicle and scapula; hip bone; talus);
- `cuts`: long bones the tile owns only inside a band of y (frame units), e.g. the knee owns the femur below
  y = femur bottom - 25. The tile is rendered (and sent) `OVERLAP` units beyond each cut, so the drawing runs past the
  cut and the stitcher can choose where to join it to the shaft tile's drawing.
Re-cut tiles replace a whole earlier tile's ownership with tighter crops (skull / cervical spine, thoracic spine in two,
lumbar spine with the sacrum, hand carpus / fingers, foot tarsus / toes).
Every structure keeps exactly one owner per point: a whole owner, or disjoint bands (asserted at stitch time).
"""
import json, os, re, sys
B = os.path.expandvars('$ATLAS_WORK/build2')
sys.path.insert(0, os.path.join(B, 'snap/scripts'))
sys.path.append(os.path.join(B, 'tools'))
OUT = os.path.join(B, 'tiles')
OVERLAP = 5.0
PX_RENDER = 32.0  # px per frame unit for the mesh render (produce.py then crops and sends at 1600 px long side)


def boxes(view):
    w = json.load(open(f'{OUT}/whole-{view}-3-fine-bones.json'))
    (x0, y0, _, _), u = w['frame']['rect'], w['frame']['unitsPerPixel']
    return {s['id']: [x0 + s['bbox'][0] * u[0], y0 + s['bbox'][1] * u[1], x0 + s['bbox'][2] * u[0], y0 + s['bbox'][3] * u[1]]
            for s in w['structures']}, w


def joint_tiles(bx):
    T = {}
    for s in ('right', 'left'):
        b = lambda n: bx[f'{s}-{n}']
        F, Ti, Fi, H, R, U = b('femur'), b('tibia'), b('fibula'), b('humerus'), b('radius'), b('ulna')
        knee_f, knee_t = F[3] - 25, Ti[1] + 25
        T[f'{s}-knee'] = dict(words=f'the bones of the {s} knee joint: the lower end of the femur, the patella and the upper ends of the tibia and fibula',
                              owned=[f'{s}-patella'], cuts={f'{s}-femur': [knee_f, None], f'{s}-tibia': [None, knee_t], f'{s}-fibula': [None, knee_t]})
        ank = Ti[3] - 22
        T[f'{s}-ankle'] = dict(words=f'the bones of the {s} ankle joint: the lower ends of the tibia and fibula and the talus',
                               owned=[f'{s}-talus'], cuts={f'{s}-tibia': [ank, None], f'{s}-fibula': [ank, None]})
        hip = F[1] + 28
        T[f'{s}-hip'] = dict(words=f'the bones of the {s} hip joint: the hip bone and the upper end of the femur',
                             owned=[f'{s}-hip-bone'], cuts={f'{s}-femur': [None, hip]})
        sh = H[1] + 30
        T[f'{s}-shoulder'] = dict(words=f'the bones of the {s} shoulder: the clavicle, the scapula and the upper end of the humerus',
                                  owned=[f'{s}-clavicle', f'{s}-scapula'], cuts={f'{s}-humerus': [None, sh]})
        el_h, el_f = H[3] - 22, min(R[1], U[1]) + 24
        T[f'{s}-elbow'] = dict(words=f'the bones of the {s} elbow joint: the lower end of the humerus and the upper ends of the radius and ulna',
                               cuts={f'{s}-humerus': [el_h, None], f'{s}-radius': [None, el_f], f'{s}-ulna': [None, el_f]}, owned=[])
    for t in T.values():
        t['kind'] = 'joint'
    return T


def recut_tiles(bx, view):
    ids = list(bx)
    pick = lambda rx: [i for i in ids if re.search(rx, i)]
    T = {}
    cerv = pick(r'cervical-vertebra|^atlas$|^axis$|disk-of-axis')
    T['skull'] = dict(words='the bones of the skull and face', owned=[i for i in pick(r'frontal|parietal|occipital|temporal|sphenoid|ethmoid|zygomatic|maxilla|mandible|nasal|lacrimal|palatine|vomer|concha|hyoid|incus|malleus|stapes') if i not in cerv],
                      replaces=['head-neck'])
    T['cervical'] = dict(words='the cervical vertebrae and their intervertebral discs', owned=cerv, replaces=['head-neck'])
    st = pick(r'sternum|manubrium|xiphoid')
    th = pick(r'thoracic-vertebra')
    cy = {i: (bx[i][1] + bx[i][3]) / 2 for i in th}
    ys = sorted(cy.values()); mid = ys[len(ys) // 2]
    T['sternum'] = dict(words='the sternum: manubrium and body', owned=st, replaces=['thorax-mid'])
    T['thorax-upper'] = dict(words='the upper thoracic vertebrae with their discs', owned=[i for i in th if cy[i] < mid], replaces=['thorax-mid'])
    T['thorax-lower'] = dict(words='the lower thoracic vertebrae with their discs', owned=[i for i in th if cy[i] >= mid], replaces=['thorax-mid'])
    T['lumbar'] = dict(words='the lumbar vertebrae, their intervertebral discs and the sacrum', owned=pick(r'lumbar-vertebra|sacrum|coccyx|^intervertebral-disk$'), replaces=['pelvis'])
    hand = r'phalanx-of-.*(thumb|finger)|sesamoid-bone-of-.*(hand|thumb)'
    if view == 'front':  # the left hand is the unchecked one from the front; the right hand passed as two split sets
        T['left-carpus'] = dict(words='the carpal and metacarpal bones of the left hand', owned=pick(r'^left-(capitate|hamate|lunate|scaphoid|pisiform|trapezium|trapezoid|triquetral|.*metacarpal)'), replaces=['left-hand'])
        T['left-fingers'] = dict(words='the finger bones of the left hand', owned=[i for i in pick(hand) if i.startswith('left-')], replaces=['left-hand'])
    for s in (('left',) if view == 'front' else ('left', 'right')):
        T[f'{s}-tarsus'] = dict(words=f'the tarsal and metatarsal bones of the {s} foot', owned=[i for i in pick(rf'^{s}-(calcaneus|navicular|cuboid|.*cuneiform|.*metatarsal)') if 'cartilage' not in i], replaces=[f'{s}-foot'])
        T[f'{s}-toes'] = dict(words=f'the toe bones of the {s} foot', owned=[i for i in pick(rf'^{s}-.*(toe|sesamoid-bone-of-foot)')], replaces=[f'{s}-foot'])
    for t in T.values():
        t['kind'] = 'recut'
    return T


def plan():
    for view in ('front', 'back'):
        bx, w = boxes(view)
        tiles = {**joint_tiles(bx), **recut_tiles(bx, view)}
        for tid, t in tiles.items():
            xs0, ys0, xs1, ys1 = [], [], [], []
            for sid in t['owned']:
                b = bx[sid]; xs0.append(b[0]); ys0.append(b[1]); xs1.append(b[2]); ys1.append(b[3])
            for sid, (lo, hi) in t.get('cuts', {}).items():
                b = bx[sid]
                xs0.append(b[0]); xs1.append(b[2])
                ys0.append(max(b[1], (lo if lo is not None else b[1]) - OVERLAP)); ys1.append(min(b[3], (hi if hi is not None else b[3]) + OVERLAP))
            if not xs0:
                continue
            rect = [min(xs0) - 1, min(ys0), max(xs1) - min(xs0) + 2, max(ys1) - min(ys0)]
            if not t.get('cuts'):
                rect[1] -= 1; rect[3] += 2
            t['rect'] = [round(v, 3) for v in rect]
            t['size'] = [max(8, round(rect[2] * PX_RENDER)), max(8, round(rect[3] * PX_RENDER))]
            # what produce.py will send: the kept structures' box (here: the render rectangle) + 3 % margin, long side 1600 px
            t['px_per_unit_sent'] = round(1600 / (max(rect[2], rect[3]) * 1.06), 1)
        json.dump(tiles, open(f'{OUT}/plan2-{view}.json', 'w'), indent=1)
        for tid, t in tiles.items():
            print(view, tid, len(t['owned']), 'whole,', {k: [None if v is None else round(v, 1) for v in b] for k, b in t.get('cuts', {}).items()}, 'sent', t.get('px_per_unit_sent'))


def render_all(rx):
    import render
    from tiles import job, LAYER
    for view in ('front', 'back'):
        plan = json.load(open(f'{OUT}/plan2-{view}.json'))
        for tid, t in plan.items():
            if rx and not re.search(rx, tid):
                continue
            name = f'{OUT}/tile-{tid}-{view}-3-fine-bones.json'
            if os.path.exists(name):
                continue
            render.render(job(view, t['rect'], tuple(t['size']), f'tile-{tid}'), LAYER)
            print('rendered', view, tid, flush=True)


if __name__ == '__main__':
    if sys.argv[1] == 'plan':
        plan()
    else:
        render_all(sys.argv[2] if len(sys.argv) > 2 else None)
