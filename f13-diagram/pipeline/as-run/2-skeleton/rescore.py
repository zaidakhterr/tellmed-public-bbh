"""Step 1 of the refine pass: add a position bound to the pass rule and re-score every figure already drawn.

python -B rescore.py [figure ids ...]   (default: every figure json in tilefigs/ and layerfigs/)

A structure counts as matched (exact or split) only if, besides IoU >= 0.5, its drawn shapes' outline lies within
EDGE_P95 frame units of the reference structure's outline (p95 of the symmetric nearest-point distances, both
directions pooled) and the drawn centroid lies within CENTROID frame units of the reference centroid. A structure that
had IoU >= 0.5 but fails the bound becomes "misplaced" (it is not named; its shapes stay as unmatched geometry).

Inputs: the index rasters produce.py wrote for the figure (reference structures and answer components, same grid);
they are read from build2/tmp (new figures) or build/tmp (figures of the build pass) and accepted only when every
structure's pixel count equals the report's (else the figure is reported as not re-scored). No F13 request.
Writes the figure's json (adds per-structure edge_p95 / centroid_dist / bound, new counts and pass flags,
'bound_rule') and rewrites its svg so that misplaced structures are unnamed. The old report is kept as <id>.prebound.json.
"""
import json, os, re, sys, glob, shutil
import numpy as np, cv2
from scipy.spatial import cKDTree
HOME = os.path.expandvars('$ATLAS_WORK')
B2 = f'{HOME}/build2'
sys.path.insert(0, f'{B2}/tools')
from measure3 import decode

EDGE_P95, CENTROID = 3.0, 2.0
RULE = (f'position bound: a structure is matched only if IoU >= 0.5, its drawn outline is within {EDGE_P95:g} frame units of the '
        f'reference outline (p95 over the drawn outline points) and its drawn centroid within {CENTROID:g} frame units of the reference centroid')


def outline(mask):
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    if not cs:
        return np.zeros((0, 2))
    return np.concatenate([c[:, 0, :] for c in cs]).astype(float) + 0.5


def rasters(fig):
    for d in (f'{B2}/tmp', f'{HOME}/build/tmp'):
        r, a = f'{d}/{fig}-refidx.png', f'{d}/{fig}-ansidx.png'
        if os.path.exists(r) and os.path.exists(a):
            yield d, r, a


def rescore(jp):
    rep = json.load(open(jp))
    fig = rep['id']
    pre = jp.replace('.json', '.prebound.json')
    if os.path.exists(pre) and 'bound_rule' not in rep:  # produce.py rewrote the figure: its new report is the base
        for f in (pre, jp.replace('.json', '.prebound.svg')):  # moved aside, not deleted
            if os.path.exists(f):
                os.replace(f, f'{B2}/tmp/stale-' + os.path.basename(f))
    if os.path.exists(pre):
        rep = json.load(open(pre))  # always start from the report as produce.py wrote it
    else:
        shutil.copy(jp, pre)
    per = rep['per_structure']
    found = None
    for d, rp, ap in rasters(fig):
        R, A = decode(rp), decode(ap)
        # structure index j is the order of per_structure (rnames order in produce.py)
        ok = all(int((R == j).sum()) == r['px'] for j, r in enumerate(per, 1))
        for j, r in enumerate(per, 1):  # the answer raster too: recompute each IoU
            if ok and r['components']:
                sm, um = R == j, np.isin(A, r['components'])
                ok = abs((um & sm).sum() / max(1, (um | sm).sum()) - r['iou']) < 0.002
        if ok:
            found = (d, R, A); break
    if not found:
        return dict(id=fig, rescored=False, why='no raster matching the report')
    d, R, A = found
    rect = rep['sent_rect']
    Ha, Wa = R.shape
    ux, uy = rect[2] / Wa, rect[3] / Ha
    to_frame = lambda p: np.c_[rect[0] + p[:, 0] * ux, rect[1] + p[:, 1] * uy]
    counts = {k: 0 for k in ('exact', 'split', 'merged', 'weak', 'missing', 'misplaced')}
    changed = []
    for j, r in enumerate(per, 1):
        st = r['status']
        r['status_overlap'] = st
        if st in ('exact', 'split'):
            sm = R == j
            dm = np.isin(A, r['components'])
            pe, pd = to_frame(outline(sm)), to_frame(outline(dm))
            if len(pe) and len(pd):
                d_dr = cKDTree(pe).query(pd)[0]  # each drawn outline point to the nearest reference outline point
                d_rd = cKDTree(pd).query(pe)[0]
            else:
                d_dr = d_rd = np.array([1e9])
            e95 = float(np.percentile(d_dr, 95))
            r['edge_p95_symmetric'] = round(float(np.percentile(np.r_[d_dr, d_rd], 95)), 2)
            ys, xs = np.where(sm); yd, xd = np.where(dm)
            c_ref = np.array([rect[0] + (xs.mean() + .5) * ux, rect[1] + (ys.mean() + .5) * uy])
            c_drw = np.array([rect[0] + (xd.mean() + .5) * ux, rect[1] + (yd.mean() + .5) * uy])
            cd = float(np.hypot(*(c_ref - c_drw)))
            r['edge_p95'], r['centroid_dist'] = round(e95, 2), round(cd, 2)
            r['bound'] = bool(e95 <= EDGE_P95 and cd <= CENTROID)
            if not r['bound']:
                r['status'] = 'misplaced'
                changed.append(r['id'])
        counts[r['status']] += 1
    bad = [r for r in per if r['status'] not in ('exact', 'split')]
    rep['counts'] = counts
    rep['pass'] = not bad
    rep['failed_slivers'] = [r['id'] for r in bad if r['share_of_figure'] < 0.005]
    rep['failed_other'] = [r['id'] for r in bad if r['share_of_figure'] >= 0.005]
    rep['pass_except_slivers'] = not rep['failed_other']
    rep['bound_rule'] = RULE
    rep['misplaced'] = changed
    rep['rasters_from'] = d.replace(HOME + '/', '')
    json.dump(rep, open(jp, 'w'), indent=1)
    # svg: misplaced structures lose their name (kept as unmatched geometry, like a weak match)
    sp = jp.replace('.json', '.svg')
    svg = open(sp.replace('.svg', '.prebound.svg') if os.path.exists(sp.replace('.svg', '.prebound.svg')) else sp).read()
    if not os.path.exists(sp.replace('.svg', '.prebound.svg')):
        shutil.copy(sp, sp.replace('.svg', '.prebound.svg'))
    for sid in changed:
        svg, n = re.subn(rf'<g data-part="{re.escape(sid)}" data-node="[^"]*" data-side="[^"]*" data-fma="[^"]*" data-name="[^"]*">',
                         f'<g data-role="unmatched" data-status="misplaced" data-nearest="{sid}">', svg)
        assert n == 1, (fig, sid, n)
    open(sp, 'w').write(svg)
    return dict(id=fig, rescored=True, misplaced=changed, counts=counts, passed=rep['pass'], pass_except_slivers=rep['pass_except_slivers'])


if __name__ == '__main__':
    ids = sys.argv[1:]
    files = [f for f in sorted(glob.glob(f'{B2}/tilefigs/*.json') + glob.glob(f'{B2}/layerfigs/*.json')) if not f.endswith('.prebound.json')]
    if ids:
        files = [f for f in files if os.path.basename(f)[:-5] in ids]
    out = [rescore(f) for f in files]
    json.dump(out, open(f'{B2}/rescore.json', 'w') if not ids else open(os.devnull, 'w'), indent=1)
    for o in out:
        if not o['rescored'] or o['misplaced']:
            print(o)
    print(len(out), 'figures,', sum(o['rescored'] for o in out), 're-scored,', sum(1 for o in out if o.get('misplaced')), 'with a misplaced structure')
