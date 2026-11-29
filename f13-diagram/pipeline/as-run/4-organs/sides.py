"""Left/right by position, on the drawn shapes as shipped (atlas/*.svg placed by their matrices).
Front view: the patient's right is x < 0; back view: x > 0.
1. Every named part whose name has a side: its drawn centroid lies on that side (heart chambers, liver ducts, coronary and
   portal branches excepted: there "left"/"right" names a chamber or lobe, not the body side; listed separately).
2. Anatomical checks by position on the drawn shapes: heart apex to the patient's left, liver mostly right, spleen left,
   stomach left, appendix and ascending colon right, descending colon left, inferior vena cava right of the aorta.
python -I -B sides.py  -> atlas/sides.json"""
import glob, json, os, re, sys
import numpy as np
O = os.path.expandvars('$ATLAS_WORK/organs')
A = f'{O}/atlas'
INTERNAL = r'atri|ventric|hepatic|portal|caudate|coronary|lobe-of-thymus|interventricular|marginal-vein|conus|(?<!epi)gastr|cardiac|cava|caval'
out = dict(sided=[], internalNames=[], anatomy=[])
pts = {}  # (view, id) -> array of frame points (from all shipped shapes)
man = json.load(open(f'{A}/manifest.fragment.json'))
for fig in man['figures']:
    svg = open(f'{A}/{fig["file"]}').read()
    sx, _, _, sy, tx, ty = fig['matrix']
    for m in re.finditer(r'<g data-part="([^"]+)"[^>]*>(.*?)(?=<g data-part=|<g data-role=|</svg>)', svg, flags=re.S):
        xy = np.array([tuple(map(float, q.split())) for d in re.findall(r'\sd="([^"]+)"', m.group(2)) for q in re.findall(r'-?\d+\.?\d* -?\d+\.?\d*', d)])
        if len(xy):
            xy = np.c_[sx * xy[:, 0] + tx, sy * xy[:, 1] + ty]
            k = (fig['view'], m.group(1))
            pts[k] = np.vstack([pts[k], xy]) if k in pts else xy
for (view, sid), xy in sorted(pts.items()):
    side = 'right' if sid.startswith('right-') else 'left' if sid.startswith('left-') else None
    if not side:
        continue
    cx = float(xy[:, 0].mean())
    pos = ('right' if cx < 0 else 'left') if view == 'front' else ('right' if cx > 0 else 'left')
    row = dict(view=view, id=sid, centroidX=round(cx, 2), positionSide=pos, ok=pos == side or abs(cx) < 2.0, midline=abs(cx) < 2.0)
    (out['internalNames'] if re.search(INTERNAL, sid) else out['sided']).append(row)


def cx(view, sid):
    xy = pts.get((view, sid))
    return None if xy is None else float(xy[:, 0].mean())


def check(name, ok, detail):
    out['anatomy'].append(dict(check=name, ok=bool(ok) if ok is not None else None, detail=detail))


for view in ('front', 'back'):
    f = 1 if view == 'front' else -1  # f * x < 0 means the patient's right
    v = pts.get((view, 'wall-of-ventricle'))
    if v is not None:
        apex = v[np.argmax(f * v[:, 0] * 1.0 + 0.4 * v[:, 1])]  # the most leftward-lower point
        check(f'{view}: heart apex on the patient\'s left', f * apex[0] > 0, f'apex at x {apex[0]:.1f}, y {apex[1]:.1f}')
    for sid, want in (('liver', 'right'), ('spleen', 'left'), ('stomach', 'left'), ('appendix', 'right'), ('ascending-colon', 'right'),
                      ('descending-colon', 'left'), ('gallbladder', 'right'), ('right-kidney', 'right'), ('left-kidney', 'left'),
                      ('lateral-segmental-bronchial-tree', 'right'), ('medial-segmental-bronchial-tree', 'right'),
                      ('superior-lingular-bronchial-tree', 'left'), ('inferior-lingular-bronchial-tree', 'left'),
                      ('right-bronchial-tree', 'right'), ('left-bronchial-tree', 'left'), ('right-wall-of-atrium', 'right'),
                      ('superior-vena-cava', 'right'), ('splenic-artery', 'left'), ('splenic-vein', 'left'), ('hepatic-portal-vein', 'right'),
                      ('right-testis', 'right'), ('left-testis', 'left'), ('right-adrenal-gland', 'right'), ('left-adrenal-gland', 'left')):
        c = cx(view, sid)
        if c is None:
            continue
        got = 'right' if f * c < 0 else 'left'
        check(f'{view}: {sid} on the patient\'s {want}', got == want, f'centroid x {c:.1f}')
vc, ao = cx('front', 'inferior-vena-cava'), cx('front', 'abdominal-aorta')
if vc is not None and ao is not None:
    check('front: inferior vena cava to the right of the abdominal aorta', vc < ao, f'IVC x {vc:.1f}, aorta x {ao:.1f}')
json.dump(out, open(f'{A}/sides.json', 'w'), indent=1)
bad = [r for r in out['sided'] if not r['ok']]
print('sided parts', len(out['sided']), 'wrong side', len(bad), bad[:10])
print('internal names (chamber/lobe sides, not checked):', len(out['internalNames']))
for r in out['anatomy']:
    print(r)
