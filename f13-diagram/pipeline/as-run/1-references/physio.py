"""Physiotherapy references: muscles by depth layer (peeled per view), and lateral views of the whole body.

Depth layers, per region and view: a muscle (or fascia sheet) belongs to the first peel in which at
least PEEL_SHOW of its own silhouette is visible. Peel 1 is the full set (bones stay as opaque
context); each later peel removes everything assigned so far. That is a geometric layering for this
one view, not a textbook one, so a muscle can be "deep" from the front and "superficial" from the
back. Images: `3-fine-muscles-superficial` shows all muscles; `-intermediate` drops peel 1;
`-deep` drops peels 1 and 2; `-deepest` (when there is a fourth peel) drops peels 1 to 3. Each
sidecar entry carries `depthLayer` (1 to 4) and `depthLayerName`.

Usage: physio.py [name-prefix ...]   (writes to $ATLAS_OUT/refs/physio)
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render, ortho
from render import cast, select, full_box, world_to_screen
from jobs import frame_scale

OUT = os.path.join(render.OUT, 'refs', 'physio')
SVG = os.path.join(render.OUT, 'svg', 'physio')
PEEL_SHOW = 0.25
BEHIND_BONE = 0.2   # under 20 % visible with only the bones in front: behind bone in this view
NAMES = ['superficial', 'intermediate', 'deep', 'deepest']
BONES = ('bone', 'cartilage')
SOFT = ('muscle', 'ligament')

REGIONS = [  # id, title, side, box, bone regex, views
    ('right-shoulder', 'Right shoulder', 'right', [-265, -45, -200, 80, 1140, 1400],
     r'scapula|clavicle|humerus|rib|sternum|manubrium|vertebra', ('front', 'back')),
    ('lumbar-spine-sacrum', 'Lumbar spine and sacrum', 'midline', [-110, 110, -170, 80, 770, 1080],
     ortho.SPINE_BONES + r'|hip bone|rib', ('front', 'back', 'right')),
    ('right-hip', 'Right hip', 'right', [-180, 5, -200, 80, 650, 990],
     r'hip bone|sacrum|coccyx|femur|vertebra', ('front', 'back', 'right')),
    ('right-knee', 'Right knee', 'right', [-175, -10, -200, 80, 250, 500],
     r'femur|patella|tibia|fibula', ('front', 'back', 'right')),
]


def base_job(rid, title, side, box, bones, view):
    excl = [r'cuneiform cartilage|\bleft\b'] if side == 'right' else []
    excl.append(ortho.VISCERAL_MUSCLE)
    if rid in ('right-hip', 'lumbar-spine-sacrum'):
        excl.append(ortho.FOREARM_HAND)
    return dict(id=rid, title=title, side=side, view=view, box=box, clip=True,
                only={'bone': bones, 'cartilage': bones}, exclude='|'.join(excl),
                refs=OUT, svgdir=SVG, line=3, tol_px=0.8)


def low_rect(job):
    b = full_box(job['box'])
    xs, ys = [], []
    for x in b[0:2]:
        for y in b[2:4]:
            for z in b[4:6]:
                u, v = world_to_screen(job['view'], x, y, z); xs.append(u); ys.append(v)
    r = [min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys)]
    n = 420
    return r, max(8, round(n * r[2] / max(r[2], r[3]))), max(8, round(n * r[3] / max(r[2], r[3])))


def peel(job, layer):
    rows = select(job, layer)
    bones = [e for e in rows if e['cat'] in BONES]
    soft = [e for e in rows if e['cat'] in SOFT]
    concept = {}
    for e in soft:
        concept.setdefault(e['fma'] or 'name:' + e['name'], []).append(e)
    r, W, H = low_rect(job)
    full, behind = {}, set()
    for c, members in concept.items():
        ids, _, _ = cast(job['view'], r, W, H, members, job['box'])
        alone = int((ids >= 0).sum())
        ids, _, _ = cast(job['view'], r, W, H, bones + members, job['box'])
        vis = int((ids >= len(bones)).sum())   # members come after the bones in the scene
        full[c] = vis
        if alone and vis < BEHIND_BONE * alone:
            behind.add(c)   # mostly behind bone from this view: not one of this view's layers
    remaining = {c for c in concept if full[c] > 0 and c not in behind}
    peels = []
    while remaining:
        if len(peels) == len(NAMES) - 1:
            peels.append(set(remaining)); break
        scene = bones + [e for c in remaining for e in concept[c]]
        ids, _, _ = cast(job['view'], r, W, H, scene, job['box'])
        vis = {}
        for c in remaining:
            idx = {i for i, e in enumerate(scene) if (e['fma'] or 'name:' + e['name']) == c}
            vis[c] = int(np.isin(ids, list(idx)).sum())
        exposed = {c for c in remaining if vis[c] >= PEEL_SHOW * full[c]}
        if not exposed:
            exposed = {max(remaining, key=lambda c: vis[c] / full[c])}
        peels.append(exposed); remaining -= exposed
    return concept, peels, behind


def main():
    want = sys.argv[1:]
    s = frame_scale()
    report = {}
    for rid, title, side, box, bones, views in REGIONS:
        for view in views:
            job = base_job(rid, title, side, box, bones, view)
            base = dict(id='peel', level=3, title='', cats=BONES + SOFT, grouping={})
            stem = f'{rid}-{view}-3-fine-muscles'
            if want and not any(stem.startswith(w) for w in want): continue
            concept, peels, behind = peel(job, base)
            extra = {}
            for k, p in enumerate(peels):
                for c in p:
                    extra[c] = dict(depthLayer=k + 1, depthLayerName=NAMES[k])
            for c in behind:
                extra[c] = dict(depthLayer=None, depthLayerName='behind bone in this view')
            report[f'{rid}-{view}'] = dict(peels=[sorted({concept[c][0]['name'] for c in p}) for p in peels],
                                           behindBone=sorted({concept[c][0]['name'] for c in behind}))
            behind_fj = {e['fj'] for c in behind for e in concept[c]}
            for k in range(len(peels)):
                drop = {e['fj'] for p in peels[:k] for c in p for e in concept[c]} | behind_fj
                layer = dict(id=f'3-fine-muscles-{NAMES[k]}', level=3,
                             title=f'level 3: muscles, {NAMES[k]} layer from this view (peel {k + 1} of {len(peels)})',
                             cats=BONES + SOFT, grouping={}, drop_fj=drop, extra=extra)
                j = dict(job)
                t = ortho.tight_rect(j, layer)
                if t is None: continue
                j['rect'], j['size'], upp = t
                j['mm_per_px'] = upp / s
                render.render(j, layer)
    # lateral views of the whole body: outline and skeleton
    for lid, title, cats, grouping, sil in (('1-outline', 'level 1: body outline', (), {}, True),
                                             ('3-fine-skeleton', 'level 3: each bone', BONES, {}, False)):
        name = f'whole-body-right-{lid}'
        if want and not any(name.startswith(w) for w in want): continue
        job = dict(id='whole-body', title='Whole body', side='both', view='right', box=[-400, 400, -400, 400, -100, 1700],
                   clip=False, refs=OUT, svgdir=SVG, line=2, tol_px=0.8)
        layer = dict(id=lid, level=1 if sil else 3, title=title, cats=cats, grouping=grouping, silhouette=sil, inner=not sil)
        # the whole skin: crop to the skin's side silhouette with an even margin
        r, W0, H0 = low_rect(dict(job, view='right'))
        skin = [e for e in render.ELEMENTS if e['cat'] == 'skin' and e['name'] == 'Skin']
        ids, _, _ = cast('right', r, W0, H0, skin)
        yy, xx = np.nonzero(ids >= 0)
        px, py = r[2] / W0, r[3] / H0
        u0, u1 = r[0] + (xx.min() - 1) * px, r[0] + (xx.max() + 2) * px
        v0, v1 = r[1] + (yy.min() - 1) * py, r[1] + (yy.max() + 2) * py
        w, h = u1 - u0, v1 - v0; mg = ortho.MARGIN * max(w, h)
        u0 -= mg; v0 -= mg; w += 2 * mg; h += 2 * mg
        upp = max(w, h) / 2048
        Wp, Hp = math.ceil(w / upp), math.ceil(h / upp)
        u0 -= (Wp * upp - w) / 2; v0 -= (Hp * upp - h) / 2
        job.update(rect=[u0, v0, Wp * upp, Hp * upp], size=(Wp, Hp), mm_per_px=upp / s)
        render.render(job, layer)
    if report:
        import json
        os.makedirs(OUT, exist_ok=True)
        json.dump(report, open(os.path.join(OUT, 'peels.json'), 'w'), indent=1)
        for k, v in report.items():
            print(k, [len(p) for p in v['peels']], 'behind bone', len(v['behindBone']))


if __name__ == '__main__':
    main()
