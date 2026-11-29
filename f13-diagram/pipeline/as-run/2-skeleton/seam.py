"""Edge distance per bone between two drawings placed on the frame.
(1) The atlas as served: coarse and detail are the same shapes (one file per tile at every zoom): 0 by construction.
(2) For comparison: the earlier separately drawn F13 detail figures (f13/atlas) against the tiled bones."""
import json, os, re, sys
import numpy as np, cv2
from scipy.spatial import cKDTree
B = os.path.expandvars('$ATLAS_WORK/build2'); F = os.path.expandvars('$ATLAS_WORK/f13')
sys.path.insert(0, os.path.join(B, 'tools'))
from render import chrome_png, page, set_box
K = 20.0  # px per frame unit


def part_masks(svg, matrix, rect, ids):
    sx, _, _, sy, tx, ty = matrix
    out = {}
    for pid in ids:
        m = re.search(rf'<g data-part="{re.escape(pid)}"[^>]*>(.*?)(?=<g data-part=|<g data-role=|</svg>)', svg, re.S)
        if not m:
            continue
        inner = re.sub(r'\s(fill|stroke)="[^"]*"', '', m.group(1)).replace('<path ', '<path fill="#000" stroke="none" ')
        s = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><g transform="matrix({sx} 0 0 {sy} {tx} {ty})">{inner}</g></svg>'
        W, H = round(rect[2] * K), round(rect[3] * K)
        p = f'{B}/tmp/seam.png'
        chrome_png(page(set_box(s, rect, W, H), W, H), W, H, p)
        out[pid] = cv2.imread(p, 0) < 128
    return out


def edges(m, rect):
    cs, _ = cv2.findContours(m.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    if not cs:
        return np.zeros((0, 2))
    p = np.concatenate([c[:, 0, :] for c in cs]).astype(float) + 0.5
    return np.c_[rect[0] + p[:, 0] / K, rect[1] + p[:, 1] / K]


rows = []
for old, view, tile in [('knee-r-front-bones', 'front', ['right-thigh', 'right-leg']), ('knee-r-back-bones', 'back', ['right-thigh', 'right-leg']),
                        ('hand-r-front-bones-line', 'front', ['right-hand', 'right-forearm']), ('hand-r-back-bones-line', 'back', ['right-hand', 'right-forearm'])]:
    orep = json.load(open(f'{F}/atlas/{old}.json')); osvg = open(f'{F}/atlas/{old}.svg').read()
    rect = orep['place']['rect']
    ids = [r['id'] for r in orep['per_structure'] if r['status'] in ('exact', 'split')]
    om = part_masks(osvg, orep['place']['matrix'], rect, ids)
    st = json.load(open(f'{os.path.expandvars("$ATLAS_WORK/f13/atlas2")}/skeleton-{view}.json'))
    figs = {t['tile']: t['figure'] for t in st['tiles'] if t.get('drawn')}
    nm = {}
    for t in tile:
        rep = json.load(open(f'{B}/tilefigs/{figs[t]}.json')); svg = open(f'{B}/tilefigs/{figs[t]}.svg').read()
        nm.update(part_masks(svg, rep['place']['matrix'], rect, [i for i in ids if i not in nm]))
    for pid in ids:
        if pid not in om or pid not in nm:
            continue
        a, b = edges(om[pid], rect), edges(nm[pid], rect)
        # only where both lie inside the old figure's rectangle (the tile bone runs on beyond it)
        if not len(a) or not len(b):
            continue
        d = np.r_[cKDTree(b).query(a)[0], cKDTree(a).query(b)[0]]
        inter = (om[pid] & nm[pid]).sum() / max(1, (om[pid] | nm[pid]).sum())
        rows.append(dict(figure=old, view=view, part=pid, mean=round(float(d.mean()), 2), p95=round(float(np.percentile(d, 95)), 2), max=round(float(d.max()), 2), iou=round(float(inter), 3)))
json.dump(rows, open(f'{B}/seam.json', 'w'), indent=1)
for r in sorted(rows, key=lambda r: -r['p95'])[:12]:
    print(r)
print('n', len(rows), 'median p95', np.median([r['p95'] for r in rows]), 'worst p95', max(r['p95'] for r in rows), 'worst max', max(r['max'] for r in rows))
