"""Split structures of a tile into sets that do not touch, so F13 cannot merge neighbours.
python -I -B split.py <layer> <view> <tile> [--failed FIG] [--min-share S] [--k K] [--tag f]
  --failed FIG: only the structures that failed in figs/FIG.json (share of figure >= S, default 0.001)
Adds '<tile>~<tag>1', '<tile>~<tag>2', ... to refs/plan-<layer>-<view>.json."""
import json, os, re, sys
import numpy as np, cv2
O = os.path.expandvars('$ATLAS_WORK/organs')
sys.path.insert(0, os.path.join(O, 'tools'))
from render import chrome_png, page, set_box
from measure3 import idx_colour, decode
a = sys.argv[1:]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
layer, view, tid = a[0], a[1], a[2]
kmax, tag, minshare = int(opt('--k', 3)), opt('--tag', 's'), float(opt('--min-share', 0.001))
pf = f'{O}/refs/plan-{layer}-{view}.json'
plan = json.load(open(pf))
owned = plan[tid]['owned']
if opt('--failed'):
    rep = json.load(open(f'{O}/figs/{opt("--failed")}.json'))
    owned = [r['id'] for r in rep['per_structure'] if r['status'] not in ('exact', 'split') and r['share_of_figure'] >= minshare]
if opt('--ids'):
    owned = opt('--ids').split(',')
base = f'{O}/refs/{layer}/tile-{tid}-{view}-{layer}'
side = json.load(open(base + '.json')); svg = open(base + '.svg').read()
names = []
def rr(m):
    if m.group(1) not in owned:
        return ''
    names.append(m.group(1))
    b = re.sub(r'fill="[^"]*"', f'fill="{idx_colour(len(names))}"', m.group(0))
    return re.sub(r'stroke="[^"]*"', 'stroke="none"', b).replace('<path ', '<path shape-rendering="crispEdges" ')
isvg = re.sub(r'<g data-part="([^"]+)"[^>]*>.*?</g>', rr, svg, flags=re.S)
rect = side['frame']['rect']; W, H = side['width'] // 2, side['height'] // 2
p = f'{O}/tmp/split-{layer}-{tid}-{view}.png'
chrome_png(page(set_box(isvg, rect, W, H), W, H), W, H, p)
R = decode(p)
n = len(names)
adj = np.zeros((n + 1, n + 1), bool)
k = np.ones((9, 9), np.uint8)
for i in range(1, n + 1):
    m = cv2.dilate((R == i).astype(np.uint8), k) > 0
    for j in np.unique(R[m]):
        if j and j != i:
            adj[i, j] = adj[j, i] = True
size = {i: int((R == i).sum()) for i in range(1, n + 1)}
col = {}
for i in sorted(size, key=lambda i: -size[i]):
    if size[i] == 0:
        continue
    taken = {col[j] for j in col if adj[i, j]}
    c = next((c for c in range(kmax) if c not in taken), None)
    if c is None:
        c = min(range(kmax), key=lambda c: sum(size[j] for j in col if col[j] == c))
    col[i] = c
sets = {}
for i, c in col.items():
    sets.setdefault(c, []).append(names[i - 1])
for k2 in list(plan):
    if k2.startswith(tid + '~' + tag):
        del plan[k2]
for c, ids in sorted(sets.items()):
    plan[f'{tid}~{tag}{c + 1}'] = dict(rect=plan[tid]['rect'], size=plan[tid]['size'], owned=ids, splitOf=tid)
json.dump(plan, open(pf, 'w'), indent=1)
conflicts = sum(1 for i in col for j in col if i < j and adj[i, j] and col[i] == col[j])
print(tid, view, {f'{tag}{c + 1}': v for c, v in sorted(sets.items())}, 'touching pairs in one set:', conflicts)
