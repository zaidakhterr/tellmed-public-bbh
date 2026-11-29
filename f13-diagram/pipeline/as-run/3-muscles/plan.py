"""Plan the muscle tiles from the whole-body id buffer (muscles pass I).

python -I -B plan.py            -> muscles/tiles/plan-<view>.json for front and back

1. Every soft part (muscle, tendon, fascia, ligament) with at least MIN_AREA frame units^2 visible is owned by the
   region holding the centroid of its visible pixels (regions: shoulder, upper arm, forearm, hand, hip, thigh, lower
   leg, foot per side; head, neck, chest, abdomen / upper back, lower back in the middle).
2. A tile's rectangle is the box of its parts' visible pixels plus 4 %; the reference is sent at 1600 px on the long
   side (produce.py crops to the kept parts plus 3 %). A part is 'clearly drawn' when, at that scale, its visible area
   is at least MIN_PX pixels, it is at least MIN_THICK px thick (twice its largest inscribed radius) and it holds at least
   MIN_SHARE of the tile's part pixels. Parts that are not move to a sub-tile around their cluster (gap < 4 units),
   recursively, while that raises their scale (at most MAX_PPU px per unit).
3. A tile with more than SET_MAX parts is split into sets of parts that do not touch (dilated by 0.6 units), so F13
   cannot merge neighbours; all sets of a tile share its rectangle and reference render.
Heads of one muscle touch, so they land in different sets.
"""
import json, math, os, re, sys
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import heads
M = os.path.expandvars('$ATLAS_WORK/muscles')
MIN_AREA = 0.5
MIN_PX, MIN_THICK, MIN_SHARE = 3000, 10, 0.008
MAX_PPU = 110.0
SOLO_AREA = 3.0
MIN_SIDE = 1600 / (MAX_PPU * 1.06 * 1.04)  # a tile is at least this long, so at most MAX_PPU px per unit
SET_MAX = 10 ** 6  # sets are made on demand (sets.py) for tiles whose first drawing fails
L = 1600


def region(p, view):
    cx, cy = p['centroid']
    side = 'right' if (cx < 0) == (view == 'front') else 'left'
    ax = abs(cx)
    if cy < 62:
        return 'head'
    if ax > 50 and cy >= 225:
        return f'{side}-hand'
    if ax > 40 and cy < 240:
        if cy < 118:
            return f'{side}-shoulder'
        return f'{side}-upper-arm' if cy < 171 else f'{side}-forearm' if cy < 228 else f'{side}-hand'
    if cy < 86:
        return 'neck' if ax < 26 else f'{side}-shoulder'
    if cy < 132:
        if ax > 30:
            return f'{side}-shoulder'
        return 'chest' if view == 'front' else 'upper-back'
    if cy < 196:
        return 'abdomen' if view == 'front' else 'lower-back'
    if cy < 252:
        return f'{side}-hip' if ax > 4 else ('abdomen' if view == 'front' else 'lower-back')
    if cy < 346:
        return f'{side}-thigh'
    if cy < 456:
        return f'{side}-leg'
    return f'{side}-foot'


def majority_regions(view, soft):
    """part id -> {region: visible pixels in it}: every visible pixel is given the region of its own position."""
    z = np.load(f'{M}/tiles/wbuf-{view}.npz'); pid = z['pid']; ppx = float(z['px_per_unit'])
    index = {p['index']: p for p in soft}
    out = {}
    for i, p in index.items():
        ys, xs = np.nonzero(pid == i)
        cx = -101.2 + (xs + 0.5) / ppx; cy = (ys + 0.5) / ppx
        names = {}
        # region() per pixel, vectorised over a 1-unit grid
        keys = np.unique(np.c_[np.floor(cx), np.floor(cy)], axis=0, return_counts=True)
        for (gx, gy), n in zip(*keys):
            r = region(dict(centroid=[gx + 0.5, gy + 0.5]), view)
            names[r] = names.get(r, 0) + int(n)
        out[p['id']] = names
    return out


def box_of(parts):
    return [min(p['bbox'][0] for p in parts), min(p['bbox'][1] for p in parts), max(p['bbox'][2] for p in parts), max(p['bbox'][3] for p in parts)]


def ppu(b):
    return L / (max(b[2] - b[0], b[3] - b[1], MIN_SIDE) * 1.06 * 1.04)


def clear(p, s, tot):
    return p['area'] * s * s >= MIN_PX and 2 * p['radius'] * s >= MIN_THICK and p['area'] / tot >= MIN_SHARE


def clusters(parts, gap=4.0):
    n = len(parts); lab = list(range(n))
    def f(i):
        while lab[i] != i: lab[i] = lab[lab[i]]; i = lab[i]
        return i
    for i in range(n):
        for j in range(i + 1, n):
            a, b = parts[i]['bbox'], parts[j]['bbox']
            if a[0] - gap < b[2] and b[0] - gap < a[2] and a[1] - gap < b[3] and b[1] - gap < a[3]:
                lab[f(i)] = f(j)
    out = {}
    for i in range(n): out.setdefault(f(i), []).append(parts[i])
    return list(out.values())


def refine(tid, parts, depth=0):
    """-> list of (tile id, parts). Moves parts that are not clearly drawn into sub-tiles while that helps."""
    for _ in range(6):
        b = box_of(parts); s = ppu(b); tot = sum(p['area'] for p in parts)
        bad = [p for p in parts if not clear(p, s, tot)]
        if not bad or depth >= 3:
            return [(tid, parts)]
        subs = []
        # a part seen in scattered pieces (a long box for its area) would stretch a sub-tile: leave the longest out first
        cand = sorted(bad, key=lambda p: -max(p['bbox'][2] - p['bbox'][0], p['bbox'][3] - p['bbox'][1]))
        for k in range(len(cand)):
            for cl in clusters(cand[k:]):
                cb = box_of(cl); cs = min(ppu(cb), MAX_PPU)
                b0 = cl[0]['bbox']; asp = max(b0[2] - b0[0], b0[3] - b0[1]) / max(0.1, min(b0[2] - b0[0], b0[3] - b0[1]))
                worth = len(cl) >= 2 or (cl[0]['area'] >= SOLO_AREA and asp <= 4)  # a lone fragment or thin tendon alone: F13 could not make it (pilot)
                if cs > s * 1.25 and len(cl) < len(parts) and worth:
                    subs.append(cl)
            if subs:
                break
        if not subs:
            return [(tid, parts)]
        moved = {p['id'] for cl in subs for p in cl}
        rest = [p for p in parts if p['id'] not in moved]
        out = []
        for k, cl in enumerate(subs, 1):
            out += refine(f'{tid}.d{depth + 1}{chr(96 + k)}', cl, depth + 1)
        if not rest:
            return out
        parts = rest
        res = refine(tid, parts, depth)
        return res + out
    return [(tid, parts)]


def adjacency(view, ids):
    z = np.load(f'{M}/tiles/wbuf-{view}.npz'); pid = z['pid']; ppx = float(z['px_per_unit'])
    w = json.load(open(f'{M}/tiles/wbuf-{view}.json'))
    index = {p['id']: p['index'] for p in w['parts']}
    k = np.ones((2 * round(0.6 * ppx) + 1,) * 2, np.uint8)
    adj = {i: set() for i in ids}
    for i in ids:
        m = (pid == index[i]).astype(np.uint8)
        ys, xs = np.nonzero(m)
        y0, y1, x0, x1 = max(0, ys.min() - 8), ys.max() + 9, max(0, xs.min() - 8), xs.max() + 9
        d = cv2.dilate(m[y0:y1, x0:x1], k) > 0
        near = set(np.unique(pid[y0:y1, x0:x1][d]).tolist())
        for j in ids:
            if j != i and index[j] in near:
                adj[i].add(j); adj[j].add(i)
    return adj


def sets(parts, adj, kmax):
    col = {}
    for p in sorted(parts, key=lambda p: -p['area']):
        taken = {col[q] for q in adj[p['id']] if q in col}
        c = next((c for c in range(kmax) if c not in taken), None)
        if c is None:
            c = min(range(kmax), key=lambda c: sum(1 for q in col.values() if q == c))
        col[p['id']] = c
    out = {}
    for p in parts: out.setdefault(col[p['id']], []).append(p['id'])
    return [out[c] for c in sorted(out)], sum(1 for i in col for j in adj[i] if i < j and col[i] == col[j])


def main():
    for view in ('front', 'back'):
        w = json.load(open(f'{M}/tiles/wbuf-{view}.json'))
        soft = [p for p in w['parts'] if p['category'] in ('muscle', 'ligament') and p['px'] and p['area'] >= MIN_AREA]
        own = majority_regions(view, soft)
        fam = heads.families(w['parts'])
        for pid, f in fam.items():  # the heads of one muscle are owned by one region: the one holding most of their pixels
            kids = [p for p in soft if p['id'] in f['children']]
            if len(kids) < 2: continue
            tot = {}
            for p in kids:
                for r, n in own[p['id']].items(): tot[r] = tot.get(r, 0) + n
            best = max(tot, key=tot.get)
            for p in kids: own[p['id']] = {best: 1}
        reg = {}
        for p in soft:
            reg.setdefault(max(own[p['id']], key=own[p['id']].get), []).append(p)
        plan = {}
        for rid, parts in sorted(reg.items()):
            for tid, ps in refine(rid, parts):
                b = box_of(ps)
                if max(b[2] - b[0], b[3] - b[1]) < MIN_SIDE:  # grow a tiny box about its centre
                    cx, cy, hs = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, MIN_SIDE / 2
                    b = [cx - hs, cy - hs, cx + hs, cy + hs] if True else b
                mg = 0.04 * max(b[2] - b[0], b[3] - b[1])
                rect = [b[0] - mg, b[1] - mg, b[2] - b[0] + 2 * mg, b[3] - b[1] + 2 * mg]
                size = (L, max(8, round(L * rect[3] / rect[2]))) if rect[2] >= rect[3] else (max(8, round(L * rect[2] / rect[3])), L)
                if rect[3] >= rect[2]: rect[2] = rect[3] * size[0] / size[1]
                else: rect[3] = rect[2] * size[1] / size[0]
                s = ppu(b); tot = sum(p['area'] for p in ps)
                t = dict(region=rid, rect=[round(v, 3) for v in rect], size=list(size), owned=[p['id'] for p in ps], pxPerUnit=round(s, 1),
                         notClear=[p['id'] for p in ps if not clear(p, s, tot)])
                if len(ps) > SET_MAX:
                    adj = adjacency(view, t['owned'])
                    k = min(4, max(2, math.ceil(len(ps) / SET_MAX)))
                    ss, conflicts = sets(ps, adj, k)
                    t['sets'] = ss; t['setConflicts'] = conflicts
                plan[tid] = t
        json.dump(plan, open(f'{M}/tiles/plan-{view}.json', 'w'), indent=1)
        n_req = sum(len(t.get('sets', [0])) for t in plan.values())
        print(view, len(soft), 'parts,', len(plan), 'tiles,', n_req, 'first-pass requests')
        for tid, t in plan.items():
            print(f"  {tid:28s} {len(t['owned']):3d} parts {t['pxPerUnit']:6.1f} px/u  sets {[len(s) for s in t.get('sets', [])]} conflicts {t.get('setConflicts', 0)} notClear {len(t['notClear'])}")


if __name__ == '__main__':
    main()
