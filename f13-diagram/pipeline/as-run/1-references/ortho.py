"""Orthopaedic reference set: right-side regions, tightly cropped, coarse-bones / fine-bones / fine-muscles.

Each region is a world box (mm). Structures are clipped to the box (a clean cut), then the image is
cropped to what is drawn plus an even margin, so the subject fills the frame. The crop's rectangle
is recorded in the sidecar (on the app frame for front and back views).

Usage: ortho.py [name-prefix ...]
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render
from render import cast, select, full_box, world_to_screen
from jobs import frame_scale

OUT = os.path.join(render.OUT, 'refs', 'ortho')
SVG = os.path.join(render.OUT, 'svg', 'ortho')
LONG = 1600          # long side in pixels
MARGIN = 0.04        # even margin, fraction of the subject's longer side

BONES = ('bone', 'cartilage')
SOFT = ('muscle', 'ligament')

FOOT_BONES = r'talus|calcaneus|navicular bone|cuboid|cuneiform bone|metatarsal bone|phalanx of .*toe|sesamoid bone of'
LAYERS = {
    'coarse-bones': dict(id='2-coarse-bones', level=2, title='level 2: bones as one group', cats=BONES,
                         grouping={c: 'coarse' for c in BONES}),
    'fine-bones': dict(id='3-fine-bones', level=3, title='level 3: each bone (and disc or cartilage the data has)',
                       cats=BONES, grouping={}),
    'fine-muscles': dict(id='3-fine-muscles', level=3,
                         title='level 3: each muscle, tendon, ligament and fascia the data has, over each bone',
                         cats=BONES + SOFT, grouping={}),
    'deep-back-muscles': dict(id='3-fine-deep-back-muscles', level=3,
                              title='level 3: deep (intrinsic) back muscles over the vertebrae',
                              cats=BONES + SOFT, grouping={},
                              only={'muscle': r'longissimus|iliocostalis|spinalis|multifid|rotator|interspinal|'
                                              r'intertransvers|splenius|quadratus lumborum|levator.*costarum|'
                                              r'rectus capitis|obliquus capitis'}),
}

SPINE_BONES = r'vertebra|^atlas$|^axis$|sacrum|coccyx|intervertebral disk'
REGIONS = [
    # id, title, side, box [x0, x1, y0, y1, z0, z1] (mm), bone regex, views, layers
    ('right-shoulder', 'Right shoulder', 'right', [-265, -45, -200, 80, 1140, 1400],
     r'scapula|clavicle|humerus', ('front', 'back'), ('coarse-bones', 'fine-bones', 'fine-muscles')),
    ('right-elbow', 'Right elbow', 'right', [-300, -150, -200, 60, 930, 1130],
     r'humerus|radius|ulna', ('front', 'back', 'right'), ('coarse-bones', 'fine-bones', 'fine-muscles')),
    ('right-hand-wrist', 'Right hand and wrist', 'right', [-345, -175, -260, 60, 600, 900],
     r'radius|ulna|phalanx|metacarpal|capitate|hamate|lunate|scaphoid|pisiform|trapezium|trapezoid|triquetral|sesamoid',
     ('front', 'back'), ('coarse-bones', 'fine-bones', 'fine-muscles')),
    ('spine', 'Vertebral column with sacrum', 'midline', [-75, 75, -135, 45, 770, 1490],
     SPINE_BONES, ('front', 'back', 'right'), ('coarse-bones', 'fine-bones', 'deep-back-muscles')),
    ('cervical-spine', 'Cervical spine', 'midline', [-60, 60, -110, 10, 1350, 1490],
     SPINE_BONES, ('front', 'back', 'right'), ('coarse-bones', 'fine-bones', 'fine-muscles')),
    ('thoracic-spine', 'Thoracic spine', 'midline', [-60, 60, -120, 20, 1040, 1385],
     SPINE_BONES, ('front', 'back', 'right'), ('coarse-bones', 'fine-bones', 'deep-back-muscles')),
    ('lumbar-spine-sacrum', 'Lumbar spine and sacrum', 'midline', [-75, 75, -135, 45, 770, 1080],
     SPINE_BONES, ('front', 'back', 'right'), ('coarse-bones', 'fine-bones', 'deep-back-muscles')),
    ('hip-pelvis', 'Hip and pelvis', 'midline', [-190, 190, -200, 80, 640, 990],
     r'hip bone|sacrum|coccyx|femur|fifth lumbar vertebra|intervertebral disk of fifth lumbar',
     ('front', 'back'), ('coarse-bones', 'fine-bones', 'fine-muscles')),
    ('right-hip', 'Right hip', 'right', [-180, 5, -200, 80, 650, 990],
     r'hip bone|sacrum|coccyx|femur', ('front', 'back'), ('coarse-bones', 'fine-bones', 'fine-muscles')),
    ('right-knee', 'Right knee', 'right', [-175, -10, -200, 80, 250, 500],
     r'femur|patella|tibia|fibula', ('front', 'back', 'right'), ('coarse-bones', 'fine-bones', 'fine-muscles')),
    ('right-ankle-foot', 'Right ankle and foot', 'right', [-185, -15, -260, 60, -85, 110],
     FOOT_BONES + r'|tibia|fibula', ('front', 'back', 'right'), ('coarse-bones', 'fine-bones', 'fine-muscles')),
    ('right-foot', 'Right foot from above', 'right', [-185, -15, -260, 60, -85, 30],
     FOOT_BONES, ('top',), ('coarse-bones', 'fine-bones')),
]


VISCERAL_MUSCLE = r'taenia|sphincter|tunica|muscular coat|dartos|cremaster|detrusor'  # smooth or visceral muscle
ABDOMINAL_WALL = r'oblique|rectus abdominis|transversus abdominis|pyramidalis|cremaster'
FOREARM_HAND = r'carpi|digitorum superficialis|digitorum profundus|pollicis|palmaris|brachioradialis|pronator|supinator'
EXTRA_EXCLUDE = {  # what hides the region's subject, or does not belong to it (the hanging hands reach the hips)
    'hip-pelvis': ABDOMINAL_WALL + '|' + FOREARM_HAND,
    'right-hip': ABDOMINAL_WALL + '|' + FOREARM_HAND,
}


def tight_rect(job, layer):
    """Project the clip box, cast once at low resolution, crop to what is drawn plus an even margin."""
    b = full_box(job['box'])
    xs, ys = [], []
    for x in b[0:2]:
        for y in b[2:4]:
            for z in b[4:6]:
                u, v = world_to_screen(job['view'], x, y, z)
                xs.append(u); ys.append(v)
    r0 = [min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys)]
    n = 500
    W0 = max(8, round(n * r0[2] / max(r0[2], r0[3]))); H0 = max(8, round(n * r0[3] / max(r0[2], r0[3])))
    rows = select(job, layer)
    if not rows:
        return None
    ids, _, _ = cast(job['view'], r0, W0, H0, rows, job['box'])
    m = ids >= 0
    if not m.any():
        return None
    yy, xx = np.nonzero(m)
    px, py = r0[2] / W0, r0[3] / H0
    u0, u1 = r0[0] + (xx.min() - 1) * px, r0[0] + (xx.max() + 2) * px
    v0, v1 = r0[1] + (yy.min() - 1) * py, r0[1] + (yy.max() + 2) * py
    w, h = u1 - u0, v1 - v0
    mg = MARGIN * max(w, h)
    u0 -= mg; v0 -= mg; w += 2 * mg; h += 2 * mg
    upp = max(w, h) / LONG
    W, H = math.ceil(w / upp), math.ceil(h / upp)
    # square pixels: grow the short side evenly to a whole number of pixels
    u0 -= (W * upp - w) / 2; v0 -= (H * upp - h) / 2
    return [u0, v0, W * upp, H * upp], (W, H), upp


def jobs():
    s = frame_scale()
    for rid, title, side, box, bones, views, layers in REGIONS:
        for view in views:
            for lk in layers:
                layer = dict(LAYERS[lk])
                only = {'bone': bones, 'cartilage': bones}
                excl = [r'cuneiform cartilage|\bleft\b'] if side == 'right' else []
                excl.append(VISCERAL_MUSCLE)
                if rid in EXTRA_EXCLUDE: excl.append(EXTRA_EXCLUDE[rid])
                job = dict(id=rid, title=title, side=side, view=view, box=box, clip=True, only=only,
                           exclude='|'.join(excl) or None,
                           refs=OUT, svgdir=SVG, line=3, tol_px=0.8)
                yield job, layer


def main():
    want = sys.argv[1:]
    s = frame_scale()
    for job, layer in jobs():
        name = f"{job['id']}-{job['view']}-{layer['id']}"
        if want and not any(name.startswith(w) for w in want):
            continue
        t = tight_rect(job, layer)
        if t is None:
            print(name, ': nothing in the box'); continue
        job['rect'], job['size'], upp = t
        job['mm_per_px'] = upp / s
        render.render(job, layer)


if __name__ == '__main__':
    main()
