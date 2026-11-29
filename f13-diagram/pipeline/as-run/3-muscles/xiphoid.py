"""Sternum reference with the xiphoid process (the classifier fix in muscles/snap/bp3d.py files it as bone).
python -I -B xiphoid.py  (mesh loads: run with several GB of memory free) -> muscles/refs/sternum-front-3-fine-bones.{png,json,svg}"""
import json, os, sys
M = os.path.expandvars('$ATLAS_WORK/muscles')
sys.path.insert(0, f'{M}/snap')
import render as R
from jobs import frame_scale
w = {p['id']: p for p in json.load(open(f'{M}/tiles/wbuf-front.json'))['parts']}
ids = ['manubrium', 'body-of-sternum', 'xiphoid-process']
b = [min(w[i]['bbox'][0] for i in ids), min(w[i]['bbox'][1] for i in ids), max(w[i]['bbox'][2] for i in ids), max(w[i]['bbox'][3] for i in ids)]
mg = 2.0
rect = [b[0] - mg, b[1] - mg, b[2] - b[0] + 2 * mg, b[3] - b[1] + 2 * mg]
H = 1600; W = round(H * rect[2] / rect[3])
rect[2] = rect[3] * W / H
EX = r'cuneiform cartilage|epiglott|tracheal|bronch|biliary|hepatic|arytenoid|corniculate|cricoid|thyroid cartilage|nasal cartilage|alar cartilage|septal nasal'
job = dict(id='sternum', title='Sternum', side='both', view='front', rect=rect, size=(W, H), box=[-3000, 3000, -3000, 3000, -3000, 3000],
           mm_per_px=rect[3] / frame_scale() / H, refs=f'{M}/refs', svgdir=f'{M}/refs', exclude=EX, line=3, tol_px=0.8, clip=False)
side = R.render(job, dict(id='3-fine-bones', level=3, title='level 3: each bone', cats=('bone', 'cartilage'), grouping={}))
print([(s['id'], s['category'], s['pixels']) for s in side['structures'] if s['id'] in ids])
