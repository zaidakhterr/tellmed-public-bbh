"""How many non-touching sets each vessel window needs (greedy colouring, touching = within 4 px at half the tile resolution)."""
import json, os, re, sys
import numpy as np, cv2
O = os.path.expandvars('$ATLAS_WORK/organs')
sys.path.insert(0, os.path.join(O, 'tools'))
from render import chrome_png, page, set_box
from measure3 import idx_colour, decode
layer, view = sys.argv[1], sys.argv[2]
plan = json.load(open(f'{O}/refs/plan-{layer}-{view}.json'))
res = {}
for tid, p in plan.items():
    if '~' in tid: continue
    base = f'{O}/refs/{layer}/tile-{tid}-{view}-{layer}'
    side = json.load(open(base + '.json')); svg = open(base + '.svg').read()
    names = []
    def rr(m):
        if m.group(1) not in p['owned']: return ''
        names.append(m.group(1))
        b = re.sub(r'fill="[^"]*"', f'fill="{idx_colour(len(names))}"', m.group(0))
        return re.sub(r'stroke="[^"]*"', 'stroke="none"', b).replace('<path ', '<path shape-rendering="crispEdges" ')
    isvg = re.sub(r'<g data-part="([^"]+)"[^>]*>.*?</g>', rr, svg, flags=re.S)
    rect = side['frame']['rect']; W, H = side['width'] // 2, side['height'] // 2
    pth = f'{O}/tmp/col-{tid}.png'
    chrome_png(page(set_box(isvg, rect, W, H), W, H), W, H, pth)
    R = decode(pth); n = len(names)
    adj = [set() for _ in range(n + 1)]
    k = np.ones((9, 9), np.uint8)
    for i in range(1, n + 1):
        m = cv2.dilate((R == i).astype(np.uint8), k) > 0
        for j in np.unique(R[m]):
            if j and j != i: adj[i].add(int(j)); adj[int(j)].add(i)
    size = {i: int((R == i).sum()) for i in range(1, n + 1)}
    col = {}
    for i in sorted(size, key=lambda i: -len(adj[i])):
        if size[i] == 0: continue
        taken = {col[j] for j in adj[i] if j in col}
        col[i] = next(c for c in range(99) if c not in taken)
    sets = {}
    for i, c in col.items(): sets.setdefault(c, []).append(names[i - 1])
    res[tid] = sets
    print(tid, n, 'sets', len(sets), [len(v) for v in sets.values()])
json.dump(res, open(f'{O}/tmp/colouring-{layer}-{view}.json', 'w'), indent=1)
