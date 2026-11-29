"""Draw a reference crop with each structure's name at its anchor: labelmap.py <ref base> <x0,y0,x1,y1 frame> <out.png> [regex]"""
import json, re, sys, os
import cv2, numpy as np
base, box, out = sys.argv[1], [float(v) for v in sys.argv[2].split(',')], sys.argv[3]
rx = re.compile(sys.argv[4]) if len(sys.argv) > 4 else None
side = json.load(open(base + '.json')); im = cv2.imread(base + '.png')
x0f, y0f = side['frame']['rect'][:2]; ux, uy = side['frame']['unitsPerPixel']
px = lambda x, y: (int((x - x0f) / ux), int((y - y0f) / uy))
a, b = px(box[0], box[1]); c, d = px(box[2], box[3])
crop = im[b:d, a:c].copy(); k = 900 / max(1, crop.shape[1]); crop = cv2.resize(crop, None, fx=k, fy=k)
for s in side['structures']:
    if rx and not rx.search(s['id']): continue
    if not s.get('anchor'): continue
    x, y = (s['anchor'][0] - a) * k, (s['anchor'][1] - b) * k
    if 0 <= x < crop.shape[1] and 0 <= y < crop.shape[0]:
        cv2.circle(crop, (int(x), int(y)), 3, (0, 0, 255), -1)
        cv2.putText(crop, s['id'][:34], (int(x) + 4, int(y) + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (0, 0, 0), 1, cv2.LINE_AA)
cv2.imwrite(out, crop)
