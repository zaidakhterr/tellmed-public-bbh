"""Assertions on the rendered refs: image sizes, side conventions, frame mirroring. Usage: check.py"""
import glob, json, os
from PIL import Image
REFS = os.path.join(os.path.expandvars('$ATLAS_WORK/data'), os.environ.get('ATLAS_OUT', 'out'), 'refs')
ok = fail = 0
def check(cond, msg):
    global ok, fail
    if cond: ok += 1
    else: fail += 1; print('FAIL', msg)
def fx(sc, st):  # screen x (frame x for front and back) of a structure's label anchor
    x0, y0, w, h = (sc.get('screen') or sc['frame'])['rect']
    return x0 + (st['anchor'][0] + 0.5) * w / sc['width']
side = {}
margins = []
for p in sorted(glob.glob(f'{REFS}/*.json') + glob.glob(f'{REFS}/ortho/*.json') + [q for q in glob.glob(f'{REFS}/physio/*.json') if not q.endswith('peels.json')]):
    sc = json.load(open(p))
    im = Image.open(os.path.join(os.path.dirname(p), sc['image']))
    check(im.size == (sc['width'], sc['height']), f"{sc['image']} size {im.size}")
    by = {s['id']: s for s in sc['structures']}
    for st in sc['structures']:
        x0, y0, x1, y1 = st['bbox']
        check(0 <= x0 < x1 <= sc['width'] and 0 <= y0 < y1 <= sc['height'], f"{sc['image']} bbox {st['id']}")
        ax, ay = st['anchor']
        check(x0 <= ax < x1 and y0 <= ay < y1, f"{sc['image']} anchor {st['id']}")
        # the anchor pixel shows the structure's own fill
        px = im.getpixel((ax, ay))[:3]
        f = tuple(int(st['fill'][i:i + 2], 16) for i in (1, 3, 5))
        check(not st['readable'] or max(abs(a - b) for a, b in zip(px, f)) < 12, f"{sc['image']} anchor colour {st['id']} {px} vs {f}")
    v = sc['view']
    if ('ortho' in p or 'physio' in p) and sc['structures']:   # tight crop: even margin around what is drawn
        bx = [min(t['bbox'][0] for t in sc['structures']), min(t['bbox'][1] for t in sc['structures']),
              max(t['bbox'][2] for t in sc['structures']), max(t['bbox'][3] for t in sc['structures'])]
        m = [bx[0], bx[1], sc['width'] - bx[2], sc['height'] - bx[3]]
        margins.append(max(m) - min(m))
        check(min(m) >= 0.025 * max(sc['width'], sc['height']) and max(m) - min(m) <= 0.012 * max(sc['width'], sc['height']) + 2,
              f"{sc['image']} uneven margin {m}")
    if v == 'right':
        if 'right-patella' in by and 'right-femur' in by:   # anterior is on the viewer's right
            check(fx(sc, by['right-patella']) > fx(sc, by['right-femur']), f"{sc['image']} patella anterior")
            side['lateral-view patella'] = side.get('lateral-view patella', 0) + 1
        continue
    sign = -1 if v in ('front', 'top') else 1   # patient's right: viewer's left in front (x<0), right in back
    pairs = [('right-patella', None), ('right-femur', None)]
    if 'right-tibia' in by and 'right-fibula' in by:   # fibula is lateral: further from the midline
        d = fx(sc, by['right-fibula']) - fx(sc, by['right-tibia'])
        check(d * sign > 0, f"{sc['image']} fibula lateral of tibia (d={d:.1f})"); side['fibula'] = side.get('fibula', 0) + 1
    if 'right-first-metacarpal-bone' in by and 'right-fifth-metacarpal-bone' in by:  # thumb is lateral
        d = fx(sc, by['right-first-metacarpal-bone']) - fx(sc, by['right-fifth-metacarpal-bone'])
        check(d * sign > 0, f"{sc['image']} thumb lateral (d={d:.1f})"); side['thumb'] = side.get('thumb', 0) + 1
    for pid in ('right-patella', 'right-femur', 'right-radius'):
        if pid in by:
            check(fx(sc, by[pid]) * sign > 0, f"{sc['image']} {pid} on the {v} side"); side[pid] = side.get(pid, 0) + 1
    if 'left-femur' in by:
        check(fx(sc, by['left-femur']) * sign < 0, f"{sc['image']} left-femur side")
    # back rect mirrors the front rect
    twin = p.replace('-front-', '-back-') if v == 'front' else None
    if twin and os.path.exists(twin) and 'ortho' not in p and 'physio' not in p:  # ortho crops are per view
        tb = json.load(open(twin))
        a, b = sc['frame']['rect'], tb['frame']['rect']
        check(abs(a[0] + a[2] + b[0]) < 1e-6 and a[1:] == b[1:], f"{sc['image']} back rect mirrors front")
    # every id unique
    ids = [s['id'] for s in sc['structures']]
    check(len(ids) == len(set(ids)), f"{sc['image']} duplicate ids {[i for i in ids if ids.count(i) > 1][:5]}")
print('largest margin spread (px):', max(margins) if margins else None)
print(f'{ok} passed, {fail} failed; side checks run: {side}')
