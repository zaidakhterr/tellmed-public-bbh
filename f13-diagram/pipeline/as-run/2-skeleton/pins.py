"""Old pins (v1 drawing) -> new body (3D pose): landmarks on both, and a leave-one-out test of the mapping.
python -B pins.py  -> build/pins.json and build/out/pins-landmarks.png"""
import json, os, re, sys
import numpy as np, cv2
from scipy.interpolate import RBFInterpolator
B = os.path.expandvars('$ATLAS_WORK/build2')
sys.path.insert(0, os.path.join(B, 'tools'))
from render import chrome_png, page, set_box
from measure3 import idx_colour, decode
FRAME = (-101.2, 0.0, 202.4, 481.2)
K = 4.0
W, H = round(FRAME[2] * K), round(FRAME[3] * K)
CARPAL = r'capitate|hamate|lunate|scaphoid|pisiform|trapezium|trapezoid|triquetral'
HANDB = CARPAL + r'|metacarpal|phalanx-of-.*(thumb|finger)'


def css_render(svg, groups, name):
    """Render the svg with each data-part group in `groups` (part -> index) filled in its index colour."""
    css = 'svg *{fill:none!important;stroke:none!important} text{display:none} ' + ' '.join(
        f'[data-part="{p}"], [data-part="{p}"] *{{fill:{idx_colour(i)}!important; stroke:{idx_colour(i)}!important; shape-rendering:crispEdges}}' for p, i in groups.items())
    svg = re.sub(r'<title.*?</title>|<desc.*?</desc>', '', svg, flags=re.S)
    p = f'{B}/tmp/pins-{name}.png'
    chrome_png(page(set_box(svg, FRAME, W, H), W, H, css), W, H, p)
    return decode(p)


def to_frame(ys, xs):
    return np.c_[FRAME[0] + (xs + 0.5) / K, (ys + 0.5) / K]


def ends(mask):
    ys, xs = np.nonzero(mask)
    if not len(ys):
        return None, None, None
    L = ys.max() - ys.min()
    top = ys <= ys.min() + 0.06 * L
    bot = ys >= ys.max() - 0.06 * L
    return to_frame(ys[top], xs[top]).mean(0), to_frame(ys[bot], xs[bot]).mean(0), to_frame(ys, xs).mean(0)


def side_masks(R, i):
    m = R == i
    xs = np.arange(W)[None, :]
    fx = FRAME[0] + (xs + 0.5) / K
    return {'right': m & (fx < 0), 'left': m & (fx > 0)}


def landmarks(R, idx, outline):
    L = {}
    ys, xs = np.nonzero(outline)
    top = ys == ys.min()
    L['crown'] = to_frame(ys[top], xs[top]).mean(0)
    for side in ('right', 'left'):
        hum = side_masks(R, idx['humerus'])[side]; t, b, _ = ends(hum)
        L[f'{side} shoulder (humeral head)'] = t; L[f'{side} elbow'] = b
        _, _, c = ends(side_masks(R, idx['carpals'])[side]); L[f'{side} wrist (carpus)'] = c
        hand = side_masks(R, idx['hand'])[side]; _, tip, _ = ends(hand); L[f'{side} fingertips'] = tip
        fem = side_masks(R, idx['femur'])[side]; t, _, _ = ends(fem); L[f'{side} hip (femoral head)'] = t
        _, _, c = ends(side_masks(R, idx['patella'])[side]); L[f'{side} knee (patella)'] = c
        tib = side_masks(R, idx['tibia'])[side]; _, b, _ = ends(tib); L[f'{side} ankle'] = b
    return L


def main():
    v1 = open(os.path.expandvars('$ATLAS_WORK/zoom/src-svg/skeleton.svg')).read()
    # v1: "phalanges" holds hand and foot; hand = above y 380
    idx = {'humerus': 1, 'carpals': 2, 'hand': 3, 'femur': 4, 'patella': 5, 'tibia': 6, 'body': 7}
    R1 = css_render(v1, {'humerus': 1, 'carpals': 2, 'phalanges': 3, 'metacarpals': 3, 'femur': 4, 'patella': 5, 'tibia': 6}, 'v1')
    R1[int(380 * K):][R1[int(380 * K):] == 3] = 0
    hand1 = (R1 == 3) | (R1 == 2)
    R1[hand1] = np.where(R1[hand1] == 2, 2, 3)
    O1 = css_render(v1, {'body': 1}, 'v1-body') == 1
    new = open(f'{B}/tiles/whole-front-3-fine-bones.svg').read()
    ids = re.findall(r'data-part="([^"]+)"', new)
    g = {}
    for p in ids:
        b = re.sub(r'^(right|left)-', '', p)
        if b == 'humerus': g[p] = 1
        elif re.search(CARPAL, b): g[p] = 2
        elif re.search(r'metacarpal|phalanx-of-.*(thumb|finger)', b): g[p] = 3
        elif b == 'femur': g[p] = 4
        elif b == 'patella': g[p] = 5
        elif b == 'tibia': g[p] = 6
    R2 = css_render(new, g, 'new')
    R2h = R2.copy(); R2h[R2 == 2] = 3
    sil = open(os.path.expandvars('$ATLAS_WORK/f13/atlas2/body-regions-front.svg')).read()
    reg = json.load(open(f'{B}/tilefigs/body-regions-front.json'))
    sx, _, _, sy, tx, ty = reg['place']['matrix']
    under = re.search(r'<g data-keep="" class="body-underlay">(.*?)</g>', sil, re.S).group(1)
    sil_svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><g data-part="body" transform="matrix({sx} 0 0 {sy} {tx} {ty})">{under}</g></svg>'
    O2 = css_render(sil_svg, {'body': 1}, 'new-body') == 1
    def lm(R, O):
        Rh = R.copy()
        L = landmarks(R, idx, O)
        hand = landmarks(np.where(R == 2, 3, R), idx, O)  # fingertips from carpals + hand together
        for s in ('right', 'left'):
            L[f'{s} fingertips'] = hand[f'{s} fingertips']
        return L
    Lo, Ln = lm(R1, O1), lm(R2, O2)
    names = list(Lo)
    P0 = np.array([Lo[n] for n in names]); P1 = np.array([Ln[n] for n in names])
    # chain mapping: a point near an old segment a->b keeps its fraction t along it and its perpendicular offset
    # (scaled by the segment length ratio) on the new segment; held-out joint J is predicted from the segment
    # joining its two neighbours, which never saw J.
    def chain_map(q, a0, b0, a1, b1):
        u0 = b0 - a0; l0 = np.linalg.norm(u0); u0 = u0 / l0; n0 = np.array([-u0[1], u0[0]])
        u1 = b1 - a1; l1 = np.linalg.norm(u1); u1 = u1 / l1; n1 = np.array([-u1[1], u1[0]])
        t = (q - a0) @ u0 / l0; d = (q - a0) @ n0 / l0
        return a1 + t * l1 * u1 + d * l1 * n1
    nb = {}
    for s_ in ('right', 'left'):
        nb[f'{s_} elbow'] = (f'{s_} shoulder (humeral head)', f'{s_} wrist (carpus)')
        nb[f'{s_} wrist (carpus)'] = (f'{s_} elbow', f'{s_} fingertips')
        nb[f'{s_} knee (patella)'] = (f'{s_} hip (femoral head)', f'{s_} ankle')
        nb[f'{s_} ankle'] = (f'{s_} knee (patella)', f'{s_} hip (femoral head)')
        nb[f'{s_} shoulder (humeral head)'] = ('crown', f'{s_} elbow')
        nb[f'{s_} hip (femoral head)'] = (f'{s_} shoulder (humeral head)', f'{s_} knee (patella)')
        nb[f'{s_} fingertips'] = (f'{s_} elbow', f'{s_} wrist (carpus)')
    nb['crown'] = ('right shoulder (humeral head)', 'left shoulder (humeral head)')
    rows = []
    for i, n in enumerate(names):
        keep = [j for j in range(len(names)) if j != i]
        tps = RBFInterpolator(P0[keep], P1[keep], kernel='thin_plate_spline', smoothing=0.0)
        pred = tps(P0[i:i + 1])[0]
        A, *_ = np.linalg.lstsq(np.c_[P0[keep], np.ones(len(keep))], P1[keep], rcond=None)
        aff = np.r_[P0[i], 1] @ A
        a, b = nb[n]
        ch = chain_map(P0[i], Lo[a], Lo[b], Ln[a], Ln[b])
        rows.append(dict(landmark=n, old=[round(float(v), 1) for v in P0[i]], new=[round(float(v), 1) for v in P1[i]], chain_from=[a, b],
                         chain_loo_error=round(float(np.linalg.norm(ch - P1[i])), 1),
                         unmapped_error=round(float(np.linalg.norm(P1[i] - P0[i])), 1),
                         affine_loo_error=round(float(np.linalg.norm(aff - P1[i])), 1),
                         tps_loo_error=round(float(np.linalg.norm(pred - P1[i])), 1)))
    tps_all = RBFInterpolator(P0, P1, kernel='thin_plate_spline', smoothing=0.0)
    # outline check: how far the mapped old outline lies from the new one (points on the old silhouette edge)
    e1, _ = cv2.findContours(O1.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    e2, _ = cv2.findContours(O2.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    p_old = to_frame(*np.flip(np.concatenate([c[:, 0, :] for c in e1]), 1).T)
    p_new = to_frame(*np.flip(np.concatenate([c[:, 0, :] for c in e2]), 1).T)
    from scipy.spatial import cKDTree
    t = cKDTree(p_new)
    d_un = t.query(p_old)[0]; d_map = t.query(tps_all(p_old))[0]
    out = dict(rows=rows, outline=dict(unmapped_p50=round(float(np.median(d_un)), 1), unmapped_p95=round(float(np.percentile(d_un, 95)), 1),
                                       mapped_p50=round(float(np.median(d_map)), 1), mapped_p95=round(float(np.percentile(d_map, 95)), 1)),
               control_points={n: dict(old=[round(v, 2) for v in P0[i]], new=[round(v, 2) for v in P1[i]]) for i, n in enumerate(names)})
    json.dump(out, open(f'{B}/pins.json', 'w'), indent=1)
    for r in rows:
        print(f"{r['landmark']:30s} old {r['old']} new {r['new']}  unmapped {r['unmapped_error']:5.1f}  chain LOO {r['chain_loo_error']:5.1f}  affine LOO {r['affine_loo_error']:5.1f}  TPS LOO {r['tps_loo_error']:5.1f}")
    print('outline', out['outline'])
    vis = np.full((H, W, 3), 255, np.uint8)
    vis[O1] = (235, 220, 200); vis[O2 & ~O1] = (200, 225, 235); vis[O1 & O2] = (215, 215, 215)
    for i in range(len(names)):
        a = tuple(int(v) for v in ((P0[i] - [FRAME[0], 0]) * K)); b = tuple(int(v) for v in ((P1[i] - [FRAME[0], 0]) * K))
        cv2.circle(vis, a, 6, (0, 90, 220), -1); cv2.circle(vis, b, 6, (30, 150, 30), -1); cv2.line(vis, a, b, (0, 0, 0), 2)
    cv2.imwrite(f'{B}/out/pins-landmarks.png', cv2.resize(vis, (W // 2, H // 2)))


if __name__ == '__main__':
    main()
