"""Split a refine-pass tile into sets of structures that do not touch (as split.py does for the base tiles):
python -B jsplit.py <view> <tile> [max sets] -> adds '<tile>~s1', ... to tiles/plan2-<view>.json (kind recut, replaces <tile>)"""
import json, os, sys
import numpy as np, cv2
B = os.path.expandvars('$ATLAS_WORK/build2')
sys.path.insert(0, os.path.join(B, 'tools'))
from render import chrome_png, page, set_box
from measure3 import idx_colour, decode
import re
view, tid = sys.argv[1], sys.argv[2]
kmax = int(sys.argv[3]) if len(sys.argv) > 3 else 2
pf = f'{B}/tiles/plan2-{view}.json'
plan = json.load(open(pf))
t = plan[tid]
owned = t['owned']
side = json.load(open(f'{B}/tiles/tile-{tid}-{view}-3-fine-bones.json'))
svg = open(f'{B}/tiles/tile-{tid}-{view}-3-fine-bones.svg').read()
names = []
def rr(m):
    if m.group(1) not in owned:
        return ''
    names.append(m.group(1))
    b = re.sub(r'fill="[^"]*"', f'fill="{idx_colour(len(names))}"', m.group(0))
    return re.sub(r'stroke="[^"]*"', 'stroke="none"', b).replace('<path ', '<path shape-rendering="crispEdges" ')
isvg = re.sub(r'<g data-part="([^"]+)"[^>]*>.*?</g>', rr, svg, flags=re.S)
rect = side['frame']['rect']; W, H = side['width'] // 2, side['height'] // 2
p = f'{B}/tmp/jsplit-{tid}-{view}.png'
chrome_png(page(set_box(isvg, rect, W, H), W, H), W, H, p)
R = decode(p)
n = len(names)
adj = np.zeros((n + 1, n + 1), bool)
k = np.ones((7, 7), np.uint8)
for i in range(1, n + 1):
    m = cv2.dilate((R == i).astype(np.uint8), k) > 0
    for j in np.unique(R[m]):
        if j and j != i:
            adj[i, j] = adj[j, i] = True
size = {i: int((R == i).sum()) for i in range(1, n + 1)}
col = {}
for i in sorted(size, key=lambda i: -size[i]):
    taken = {col[j] for j in col if adj[i, j]}
    c = next((c for c in range(kmax) if c not in taken), None)
    if c is None:
        c = min(range(kmax), key=lambda c: sum(size[j] for j in col if col[j] == c))
    col[i] = c
sets = {}
for i, c in col.items():
    sets.setdefault(c, []).append(names[i - 1])
for k2 in list(plan):
    if k2.startswith(tid + '~'):
        del plan[k2]
for c, ids in sorted(sets.items()):
    plan[f'{tid}~s{c + 1}'] = dict(t, owned=ids, kind='recut', replaces=[tid], splitOf=tid, words=t['words'] + ' (some of them)')
json.dump(plan, open(pf, 'w'), indent=1)
conflicts = sum(1 for i in col for j in col if i < j and adj[i, j] and col[i] == col[j])
print(tid, view, {f's{c + 1}': len(v) for c, v in sorted(sets.items())}, 'touching pairs in one set:', conflicts)
