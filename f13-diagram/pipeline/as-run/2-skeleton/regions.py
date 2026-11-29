"""Body-surface regions on the 3D-pose outline (front and back): python -B regions.py
Each skin pixel takes the bone group nearest to it (limbs follow the real pose); the trunk is cut at
bone landmarks (chin, clavicles, lower end of the sternum, top of the pelvis); joints are bands
around the joint line. A location map for the app, not a clinical one. Writes build/regions/.
"""
import json, os, re, sys
import numpy as np, cv2
from scipy import ndimage
B = os.path.expandvars('$ATLAS_WORK/build2')
sys.path.insert(0, os.path.join(B, 'tools'))
from render import chrome_png, page, set_box
from measure3 import idx_colour, decode
import landmarks as LM

FRAME = (-101.2, 0.0, 202.4, 481.2)
K = 4.0  # px per frame unit
W, H = round(FRAME[2] * K), round(FRAME[3] * K)
OUT = f'{B}/regions'
GROUPS = [('humerus', r'humerus'), ('forearm', r'radius|ulna'), ('hand', r'phalanx-of-.*(thumb|finger)|metacarpal|capitate|hamate|lunate|scaphoid|pisiform|trapez|triquetral|sesamoid-bone-of-.*hand'),
          ('femur', r'femur|patella'), ('leg', r'tibia|fibula'), ('foot', r'talus|calcaneus|navicular|cuboid|cuneiform|metatarsal|toe|sesamoid-bone-of-foot')]
NAMES = {  # id stem -> (en front, en back, de front, de back)
    'head': ('Head and face', 'Back of the head', 'Kopf und Gesicht', 'Hinterkopf'),
    'neck': ('Neck', 'Back of the neck', 'Hals', 'Nacken'),
    'chest': ('{S} chest', '{S} upper back', 'Brust {s}', 'Oberer Rücken {s}'),
    'abdomen': ('{S} abdomen', '{S} lower back', 'Bauch {s}', 'Unterer Rücken {s}'),
    'pelvis': ('{S} groin and hip', '{S} buttock', 'Leiste und Hüfte {s}', 'Gesäß {s}'),
    'shoulder': ('{S} shoulder', 'Back of the {s_} shoulder', 'Schulter {s}', 'Schulter hinten {s}'),
    'upper-arm': ('{S} upper arm', 'Back of the {s_} upper arm', 'Oberarm {s}', 'Oberarm hinten {s}'),
    'elbow': ('{S} elbow crease', '{S} elbow', 'Ellenbeuge {s}', 'Ellenbogen {s}'),
    'forearm': ('{S} forearm', 'Back of the {s_} forearm', 'Unterarm {s}', 'Unterarm hinten {s}'),
    'wrist': ('{S} wrist', 'Back of the {s_} wrist', 'Handgelenk {s}', 'Handgelenk hinten {s}'),
    'hand': ('{S} hand', 'Back of the {s_} hand', 'Hand {s}', 'Handrücken {s}'),
    'thigh': ('{S} thigh', 'Back of the {s_} thigh', 'Oberschenkel {s}', 'Oberschenkel hinten {s}'),
    'knee': ('{S} knee', 'Back of the {s_} knee', 'Knie {s}', 'Kniekehle {s}'),
    'leg': ('{S} shin', '{S} calf', 'Schienbein {s}', 'Wade {s}'),
    'ankle': ('{S} ankle', 'Back of the {s_} ankle', 'Sprunggelenk {s}', 'Ferse und Achillessehne {s}'),
    'foot': ('{S} foot', '{S} heel and sole', 'Fuß {s}', 'Ferse {s}'),
}


def raster(svg_text, colour_of):
    s = re.sub(r'<g data-part="([^"]+)"[^>]*>.*?</g>', lambda m: colour_of(m), svg_text, flags=re.S)
    p = f'{B}/tmp/reg-{os.getpid()}.png'
    chrome_png(page(set_box(s, FRAME, W, H), W, H), W, H, p)
    return decode(p)


def run(view):
    skin_svg = open(f'{B}/snap/svg/whole-body-{view}-1-outline.svg').read()
    skin = raster(skin_svg, lambda m: re.sub(r'(fill|stroke)="[^"]*"', lambda a: f'{a.group(1)}="{idx_colour(1) if a.group(1) == "fill" else "none"}"', m.group(0)).replace('<path ', '<path shape-rendering="crispEdges" ') if m.group(1) == 'body' else '') == 1
    bones_svg = open(f'{B}/tiles/whole-{view}-3-fine-bones.svg').read()
    gid = {}
    def col(m):
        pid = m.group(1)
        if pid == 'body':
            return ''
        side = 'right' if pid.startswith('right-') else 'left' if pid.startswith('left-') else None
        g = next((n for n, rx in GROUPS if re.search(rx, pid)), None)
        key = f'{side}-{g}' if g and side else 'trunk'
        gid.setdefault(key, len(gid) + 1)
        b = re.sub(r'fill="[^"]*"', f'fill="{idx_colour(gid[key])}"', m.group(0))
        return re.sub(r'stroke="[^"]*"', 'stroke="none"', b).replace('<path ', '<path shape-rendering="crispEdges" ')
    bones = raster(bones_svg, col)
    names = {v: k for k, v in gid.items()}
    _, (iy, ix) = ndimage.distance_transform_edt(bones == 0, return_indices=True)
    near = bones[iy, ix]
    L = LM.landmarks(view)
    ys, xs = np.mgrid[0:H, 0:W]
    fx, fy = FRAME[0] + (xs + 0.5) / K, (ys + 0.5) / K
    pat = (lambda s: L[s]['patella'])
    lab = np.full((H, W), '', dtype=object)
    for code, key in names.items():
        m = skin & (near == code)
        if key == 'trunk':
            sd = np.where((fx < 0) == (view == 'front'), 'right', 'left')
            chin, clav = L['mandible'][3], min(L['right']['clavicle'][1], L['left']['clavicle'][1]) + 4
            st, pel = L['sternum'][3], L['pelvis'][1] + 6
            stem = np.select([fy < chin, fy < clav, fy < st, fy < pel], ['head', 'neck', 'chest', 'abdomen'], 'pelvis')
            # shoulder caps belong to the shoulder: trunk skin lateral to the clavicles' outer ends above the armpit
            lab[m] = np.where(np.isin(stem[m], ['head', 'neck']), stem[m], np.char.add(np.char.add(sd[m].astype(str), '-'), stem[m].astype(str)))
            continue
        side, g = key.split('-', 1)
        S = L[side]
        if g == 'humerus':
            stem = np.select([fy < S['humerus'][1] + 18, fy < S['humerus'][3] - 7], ['shoulder', 'upper-arm'], 'elbow')
        elif g == 'forearm':
            stem = np.select([fy < S['forearm'][1] + 6, fy < S['forearm'][3] - 6], ['elbow', 'forearm'], 'wrist')
        elif g == 'hand':
            stem = np.where(fy < S['hand'][1] + 5, 'wrist', 'hand')
        elif g == 'femur':
            kn = (S['femur'][3] - 18) if view == 'back' else S['patella'][1] - 6
            stem = np.where(fy < kn, 'thigh', 'knee')
        elif g == 'leg':
            stem = np.select([fy < S['leg'][1] + 14, fy < S['leg'][3] - 14], ['knee', 'leg'], 'ankle')
        else:
            top = S['foot'][1]
            stem = np.where(fy < top + 6, 'ankle', 'foot')
        lab[m] = np.char.add(f'{side}-', stem[m].astype(str))
    ids = sorted({v for v in lab[skin].tolist() if v})
    idx = np.zeros((H, W), np.int32)
    for i, r in enumerate(ids, 1):
        idx[lab == r] = i
    # tidy: drop specks (each region keeps its largest piece; the rest joins the neighbour around it)
    for i in range(1, len(ids) + 1):
        cc, n = ndimage.label(idx == i)
        if n > 1:
            sizes = ndimage.sum(np.ones_like(cc), cc, range(1, n + 1))
            keepc = 1 + int(np.argmax(sizes))
            idx[(cc > 0) & (cc != keepc)] = 0
    hole = skin & (idx == 0)
    _, (jy, jx) = ndimage.distance_transform_edt(hole, return_indices=True)
    idx[hole] = idx[jy, jx][hole]
    os.makedirs(OUT, exist_ok=True)
    # vector map: one path per region (traced), and a sidecar the producer reads
    parts, structures = [], []
    pal = ['#f6d6c4', '#e9c3a8', '#f1dccd', '#e3cbb8', '#f8e3d4', '#dcc0a8']
    for i, r in enumerate(ids, 1):
        m = idx == i
        if not m.any():
            continue
        d = ''
        cs, _ = cv2.findContours(m.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
        for c in cs:
            if cv2.contourArea(c) < 4:
                continue
            q = cv2.approxPolyDP(c, 0.6, True)[:, 0, :].astype(float) + 0.5
            q = np.c_[FRAME[0] + q[:, 0] / K, q[:, 1] / K]
            d += 'M' + 'L'.join(f'{a:.2f} {b:.2f}' for a, b in q) + 'Z'
        side = r.split('-')[0] if r.split('-')[0] in ('right', 'left') else None
        stem = r.split('-', 1)[1] if side else r
        en_f, en_b, de_f, de_b = NAMES[stem]
        en = (en_f if view == 'front' else en_b).format(S=(side or '').capitalize(), s_=side or '')
        de = (de_f if view == 'front' else de_b).format(s=('rechts' if side == 'right' else 'links') if side else '').strip()
        fill = pal[i % len(pal)]
        yy, xx = np.nonzero(m)
        an = ndimage.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]
        ay, ax = np.unravel_index(int(np.argmax(an)), an.shape)
        rid = f'{view}-{r}' if r in ('head', 'neck') else f'{r}-{view}' if False else f'{r}'
        rid = r if view == 'front' else f'{r}-back'
        parts.append(f'<g data-part="{rid}" data-name="{en}"><path d="{d}" fill="{fill}" stroke="#28282c" stroke-width="0.45" fill-rule="evenodd"/></g>')
        structures.append(dict(id=rid, name=en, nameDe=de[0].upper() + de[1:], fma=None, side=side or 'midline', category='region', fill=fill,
                               pixels=int(m.sum()), bbox=[int(xx.min() / K * 0 + xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1],
                               anchor=[int(ax), int(ay)]))
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(f"{v:g}" for v in FRAME)}"><g data-part="body"><path d="" fill="none"/></g>'
           + ''.join(parts) + '</svg>')
    open(f'{OUT}/regions-{view}.svg', 'w').write(svg)
    side = dict(width=W, height=H, region='whole-body', regionTitle='Body surface regions', view=view, level=1, layer='1-regions',
                frame=dict(rect=list(FRAME), unitsPerPixel=[1 / K, 1 / K]), structures=structures,
                method='nearest bone group per skin pixel, trunk cut at bone landmarks, joint bands; a location map, not a clinical one')
    json.dump(side, open(f'{OUT}/regions-{view}.json', 'w'), indent=1)
    vis = np.full((H, W, 3), 255, np.uint8)
    rng = np.random.default_rng(1)
    cols = rng.integers(80, 240, (len(ids) + 1, 3)); cols[0] = 255
    vis = cols[idx].astype(np.uint8)
    cv2.imwrite(f'{OUT}/regions-{view}-check.png', cv2.resize(vis, (W // 2, H // 2), interpolation=cv2.INTER_NEAREST))
    print(view, len(ids), 'regions')


if __name__ == '__main__':
    for v in sys.argv[1:] or ['front', 'back']:
        run(v)
