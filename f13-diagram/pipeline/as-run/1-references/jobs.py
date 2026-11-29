"""What to render: regions, views, layers, and the coarse grouping table."""
import re
import bp3d

ZTOP = 1641.36      # skin crown (BodyParts3D z, mm); hair reaches 1651.63 and is ignored
ZSOLE = -78.1112    # skin soles
FRAME = [-101.2, 0, 202.4, 481.2]


def frame_scale():
    return FRAME[3] / (ZTOP - ZSOLE)   # frame units per mm, uniform


_ISA_PAR, _ISA_NAME = bp3d.load_tree('isa')
_BY_NAME = {v: k for k, v in _ISA_NAME.items()}

# (test on is-a ancestor names or own name, group key, English name, family)
MUSCLE_GROUPS = [
    (lambda e: 'zone of quadriceps femoris' in e['anc'] or 'muscle of anterior compartment of thigh' in e['anc'],
     'anterior-thigh-muscles', 'muscle of anterior compartment of thigh', 'Anterior thigh muscles (quadriceps, sartorius)'),
    (lambda e: 'muscle of posterior compartment of thigh' in e['anc'] or 'biceps femoris' in e['name'].lower(),
     'posterior-thigh-muscles', 'muscle of posterior compartment of thigh', 'Posterior thigh muscles (hamstrings)'),
    (lambda e: 'muscle of medial compartment of thigh' in e['anc'],
     'medial-thigh-muscles', 'muscle of medial compartment of thigh', 'Medial thigh muscles (adductors, gracilis)'),
    (lambda e: 'muscle of anterior compartment of leg' in e['anc'],
     'anterior-leg-muscles', 'muscle of anterior compartment of leg', 'Anterior leg muscles'),
    (lambda e: 'muscle of lateral compartment of leg' in e['anc'],
     'lateral-leg-muscles', 'muscle of lateral compartment of leg', 'Lateral leg muscles (fibular)'),
    (lambda e: 'muscle of posterior compartment of leg' in e['anc'] or 'gastrocnemius' in e['name'].lower(),
     'posterior-leg-muscles', 'muscle of posterior compartment of leg', 'Posterior leg muscles (calf)'),
    (lambda e: 'muscle of anterior compartment of forearm' in e['anc'] or 'flexor carpi ulnaris' in e['name'].lower(),
     'anterior-forearm-muscles', 'muscle of anterior compartment of forearm', 'Anterior forearm muscles (flexors)'),
    (lambda e: 'muscle of posterior compartment of forearm' in e['anc'],
     'posterior-forearm-muscles', 'muscle of posterior compartment of forearm', 'Posterior forearm muscles (extensors)'),
    (lambda e: 'muscle of hand' in e['anc'] or re.search(r'pollicis|digiti minimi|interossei|lumbrical', e['name'].lower()),
     'hand-muscles', 'muscle of hand', 'Muscles of the hand'),
    (lambda e: 'muscle of pelvic girdle' in e['anc'],
     'hip-muscles', 'muscle of pelvic girdle', 'Hip muscles'),
]


def coarse_group(e, region_side):
    side = bp3d.side_of(e['name'], e['bounds'])
    if side == 'midline' and region_side in ('right', 'left'):
        side = region_side
    if region_side == 'both':
        side = 'midline'
    pre = '' if side == 'midline' else side + '-'
    sname = '' if side == 'midline' else f' ({side})'
    cat = e['cat']
    if cat in ('bone', 'cartilage'):
        return dict(id=pre + 'bones', name='Bones' + sname, family='bone', fma=_BY_NAME.get('bone organ'))
    if cat == 'muscle':
        for test, key, cls, name in MUSCLE_GROUPS:
            if test(e):
                return dict(id=pre + key, name=name + sname, family='muscle', fma=_BY_NAME.get(cls))
        cls = next((a for a in e['anc'] if a.startswith('muscle of ')), None)
        if cls:
            return dict(id=pre + re.sub(r'[^a-z0-9]+', '-', cls).strip('-'), name=cls.capitalize() + sname,
                        family='muscle', fma=_BY_NAME.get(cls))
        return dict(id=pre + 'other-muscles', name='Other muscles' + sname, family='muscle', fma=None)
    if cat == 'ligament':
        return dict(id=pre + 'fascia-and-ligaments', name='Fascia, ligaments, membranes' + sname, family='ligament', fma=None)
    plural = {'artery': 'arteries', 'vein': 'veins', 'nerve': 'nerves'}.get(cat, cat)
    return dict(id=pre + plural, name=plural.capitalize() + sname, family=cat, fma=_BY_NAME.get(cat))


BONES = ('bone', 'cartilage')
SOFT = ('muscle', 'ligament')
VESSELS = ('artery', 'vein', 'nerve')

REGION_LAYERS = [
    dict(id='1-silhouette', level=1, title='level 1: region silhouette', cats=(), grouping={}, silhouette=True, inner=False),
    dict(id='2-coarse-bones', level=2, title='level 2: bones as one group', cats=BONES,
         grouping={c: 'coarse' for c in BONES}),
    dict(id='2-coarse-muscles', level=2, title='level 2: muscle groups over the bones', cats=BONES + SOFT,
         grouping={c: 'coarse' for c in BONES + SOFT}),
    dict(id='3-fine-bones', level=3, title='level 3: each bone', cats=BONES, grouping={}),
    dict(id='3-fine-muscles', level=3, title='level 3: each muscle and fascia over each bone', cats=BONES + SOFT, grouping={}),
    dict(id='3-fine-vessels', level=3, title='level 3: each vessel, bones as grey context', cats=BONES + VESSELS,
         grouping={'bone': 'context', 'cartilage': 'context'}),
]

BODY_LAYERS = [
    dict(id='1-outline', level=1, title='level 1: body outline', cats=(), grouping={}, silhouette=True, inner=False),
    dict(id='2-coarse-skeleton', level=2, title='level 2: skeleton as one group', cats=BONES,
         grouping={c: 'coarse' for c in BONES}),
    dict(id='3-fine-skeleton', level=3, title='level 3: each bone', cats=BONES, grouping={}),
    dict(id='3-fine-muscles', level=3, title='level 3: each muscle (size probe)', cats=BONES + SOFT, grouping={}),
    dict(id='3-fine-vessels', level=3, title='level 3: each vessel (size probe)', cats=BONES + VESSELS,
         grouping={'bone': 'context', 'cartilage': 'context'}),
]


def region(rid, title, side, front_rect, long_px, layers, tol_px=1.0, line=3):
    """front_rect in frame units for the front view; the back view mirrors it."""
    s = frame_scale()
    out = []
    for view in ('front', 'back'):
        x0, y0, w, h = front_rect
        rect = [x0, y0, w, h] if view == 'front' else [-(x0 + w), y0, w, h]
        if h >= w:
            H = long_px; W = round(long_px * w / h)
        else:
            W = long_px; H = round(long_px * h / w)
        wx = sorted([x0 / s, (x0 + w) / s])
        box = [wx[0] - 5, wx[1] + 5, ZTOP - (y0 + h) / s - 5, ZTOP - y0 / s + 5]
        out.append(dict(id=rid, title=title, side=side, view=view, rect=rect, size=(W, H), box=box,
                        mm_per_px=h / s / H, layers=layers, tol_px=tol_px, line=line))
    return out


JOBS = (
    region('right-knee', 'Right knee', 'right', [-52, 300, 54, 100], 1600, REGION_LAYERS)
    + region('right-hand-wrist', 'Right hand and wrist', 'right', [-98, 205, 52, 84], 1600, REGION_LAYERS)
    + region('whole-body', 'Whole body', 'both', [-101.2, 0, 202.4, 481.2], 2048, BODY_LAYERS, tol_px=0.8, line=2)
)
