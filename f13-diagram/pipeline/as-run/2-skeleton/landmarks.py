"""Landmarks of the 3D-pose body on the frame, from the whole-body bone render (front and back)."""
import json, os
B = os.path.expandvars('$ATLAS_WORK/build2')


def boxes(view):
    d = json.load(open(f'{B}/tiles/whole-{view}-3-fine-bones.json'))
    (x0, y0, _, _), (ux, uy) = d['frame']['rect'], d['frame']['unitsPerPixel']
    out = {}
    for s in d['structures']:
        b = s['bbox']
        out[s['id']] = [x0 + b[0] * ux, y0 + b[1] * uy, x0 + b[2] * ux, y0 + b[3] * uy]
    return out


def union(bx, pred):
    sel = [v for k, v in bx.items() if pred(k)]
    return [min(v[0] for v in sel), min(v[1] for v in sel), max(v[2] for v in sel), max(v[3] for v in sel)]


def landmarks(view='front'):
    bx = boxes(view)
    L = {}
    for side in ('right', 'left'):
        hum = bx[f'{side}-humerus']; rad = union(bx, lambda k: k in (f'{side}-radius', f'{side}-ulna'))
        hand = union(bx, lambda k: k.startswith(side) and any(w in k for w in ('phalanx', 'metacarpal', 'capitate', 'hamate', 'lunate', 'scaphoid', 'pisiform', 'trapez', 'triquetral')) and ('finger' in k or 'thumb' in k or 'phalanx' not in k))
        fem = bx[f'{side}-femur']; tib = union(bx, lambda k: k in (f'{side}-tibia', f'{side}-fibula'))
        foot = union(bx, lambda k: k.startswith(side) and any(w in k for w in ('talus', 'calcaneus', 'navicular', 'cuboid', 'cuneiform', 'metatarsal', 'toe')))
        clav = bx[f'{side}-clavicle']; hip = bx[f'{side}-hip-bone']
        pat = bx.get(f'{side}-patella')
        L[side] = dict(humerus=hum, forearm=rad, hand=hand, femur=fem, leg=tib, foot=foot, clavicle=clav, hip=hip, patella=pat)
    L['skull'] = union(bx, lambda k: any(w in k for w in ('frontal', 'parietal', 'occipital', 'mandible', 'maxilla', 'zygomatic', 'temporal')))
    L['mandible'] = bx.get('mandible')
    L['ribs'] = union(bx, lambda k: k.endswith('rib'))
    st = [v for k, v in bx.items() if 'sternum' in k or 'xiphoid' in k or 'manubrium' in k]
    L['sternum'] = [min(v[0] for v in st), min(v[1] for v in st), max(v[2] for v in st), max(v[3] for v in st)] if st else None
    L['pelvis'] = union(bx, lambda k: 'hip-bone' in k or k == 'sacrum')
    return L


if __name__ == '__main__':
    for v in ('front', 'back'):
        L = landmarks(v)
        print(v)
        for k, x in L.items():
            if isinstance(x, dict):
                for kk, vv in x.items(): print(' ', k, kk, [round(a, 1) for a in vv] if vv else None)
            else:
                print(' ', k, [round(a, 1) for a in x] if x else None)
