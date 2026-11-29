"""Score a whole-body answer against the whole-body structure list at one resolution.
python -B score_whole.py stitched <atlas2 svg> <view> <sk|mu> | single <raw f13 svg> <atlas json with place.matrix> <view> <sk|mu>
Same rule as produce.py: a structure is exact/split when the shapes assigned to it overlap it at IoU >= 0.5."""
import json, os, re, sys
import numpy as np
B = os.path.expandvars('$ATLAS_WORK/build2')
sys.path.insert(0, os.path.join(B, 'tools'))
from render import chrome_png, page, set_box
from measure3 import idx_colour, decode
from measure2 import drawing_only
FRAME = (-101.2, 0.0, 202.4, 481.2)
H = 4096; W = round(H * FRAME[2] / FRAME[3])


def recolour_components(svg):
    n = [0]
    def rep(m):
        n[0] += 1
        b = re.sub(r'\s(fill|stroke)="[^"]*"', '', m.group(0))
        b = re.sub(r'\svector-effect="[^"]*"', '', b)
        return b.replace('<path ', f'<path fill="{idx_colour(n[0])}" stroke="none" shape-rendering="crispEdges" ')
    out = re.sub(r'<g id="[^"]+"[^>]*>.*?</g></g>', rep, svg, flags=re.S)
    return out, n[0]


def main():
    a = sys.argv[1:]
    mode = a[0]
    if mode == 'stitched':
        svg, view, kind = open(a[1]).read(), a[2], a[3]
        svg = re.sub(r'<g data-role="unmatched"', '<g data-role="unmatched"', svg)
    else:
        raw, rep, view, kind = open(a[1]).read(), json.load(open(a[2])), a[3], a[4]
        sx, _, _, sy, tx, ty = rep['place']['matrix']
        d = drawing_only(raw)
        inner = d[d.index('>') + 1:d.rindex('</svg>')]
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><g transform="matrix({sx} 0 0 {sy} {tx} {ty})">{inner}</g></svg>'
    isvg, nA = recolour_components(svg)
    p = f'{B}/tmp/sw-a-{os.getpid()}.png'
    chrome_png(page(set_box(isvg, FRAME, W, H), W, H), W, H, p)
    A = decode(p)
    gt = open(f'{B}/tiles/{"whole" if kind == "sk" else "mwhole"}-{view}-3-fine-{"bones" if kind == "sk" else "muscles"}.svg').read()
    side = json.load(open(f'{B}/tiles/{"whole" if kind == "sk" else "mwhole"}-{view}-3-fine-{"bones" if kind == "sk" else "muscles"}.json'))
    cats = ('bone', 'cartilage') if kind == 'sk' else ('muscle', 'ligament')
    want = [s['id'] for s in side['structures'] if s['category'] in cats]
    names = []
    def rr(m):
        if m.group(1) not in want:
            return ''
        names.append(m.group(1))
        b = re.sub(r'fill="[^"]*"', f'fill="{idx_colour(len(names))}"', m.group(0))
        return re.sub(r'stroke="[^"]*"', 'stroke="none"', b).replace('<path ', '<path shape-rendering="crispEdges" ')
    gsvg = re.sub(r'<g data-part="([^"]+)"[^>]*>.*?</g>', rr, gt, flags=re.S)
    p2 = f'{B}/tmp/sw-r-{os.getpid()}.png'
    chrome_png(page(set_box(gsvg, FRAME, W, H), W, H), W, H, p2)
    R = decode(p2)
    nR = len(names)
    M = np.zeros((nA + 1, nR + 1), np.int64)
    np.add.at(M, (A.ravel(), R.ravel()), 1)
    assign, invented = {}, 0
    for i in range(1, nA + 1):
        n = M[i].sum()
        if n == 0:
            continue
        if M[i, 0] / n >= 0.5:
            invented += 1; continue
        j = int(np.argmax(M[i, 1:])) + 1
        assign.setdefault(j, []).append(i)
    counts = dict(exact=0, split=0, merged=0, weak=0, missing=0)
    for j in range(1, nR + 1):
        cs = assign.get(j, [])
        sm = R == j
        iou = float((np.isin(A, cs) & sm).sum() / max(1, (np.isin(A, cs) | sm).sum())) if cs else 0.0
        if cs and iou >= 0.5:
            st = 'exact' if len(cs) == 1 else 'split'
        elif cs:
            st = 'weak'
        else:
            col = M[1:, j]
            st = 'merged' if col.sum() and col.max() / max(1, sm.sum()) >= 0.5 else 'missing'
        counts[st] += 1
    print(json.dumps(dict(mode=mode, view=view, kind=kind, px_per_unit=round(H / FRAME[3], 2), structures=nR, components=nA, counts=counts, invented=invented)))


if __name__ == '__main__':
    main()
