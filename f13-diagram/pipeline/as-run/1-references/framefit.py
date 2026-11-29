"""How far is the BodyParts3D skin silhouette from the app's body outline on the frame?

Reads the v1 outline (<g data-part="body"> of a copy of f13-diagram/v1/svg/skeleton.svg, which
defines the frame) and casts the BodyParts3D skin onto the same frame, uniform scale, crown at
y 0 and soles at y 481.2. Writes out/framefit.json and out/framefit-<view>.png (overlay).

Usage: framefit.py <copy of skeleton.svg> <copy of muscles-back.svg>
"""
import json, os, re, sys
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render

FRAME = [-101.2, 0, 202.4, 481.2]
RES = 0.2  # frame units per pixel


def outline_points(svg):
    s = open(svg).read()
    i = s.index('<g data-part="body">'); j = s.index('</g>', i)
    d = re.search(r'd="([^"]+)"', s[i:j]).group(1)
    toks = re.findall(r'[MCLZmclz]|-?\d*\.?\d+(?:e-?\d+)?', d)
    pts, cur, k, cmd = [], (0, 0), 0, None
    while k < len(toks):
        t = toks[k]
        if t in 'MCLZ':
            cmd = t; k += 1
            if t == 'Z': continue
        if cmd == 'M' or cmd == 'L':
            cur = (float(toks[k]), float(toks[k + 1])); pts.append(cur); k += 2
            if cmd == 'M': cmd = 'L'
        elif cmd == 'C':
            p1 = (float(toks[k]), float(toks[k + 1])); p2 = (float(toks[k + 2]), float(toks[k + 3]))
            p3 = (float(toks[k + 4]), float(toks[k + 5])); k += 6
            for t_ in np.linspace(0.1, 1, 10):
                a = (1 - t_) ** 3; b = 3 * (1 - t_) ** 2 * t_; c = 3 * (1 - t_) * t_ ** 2; e = t_ ** 3
                pts.append((a * cur[0] + b * p1[0] + c * p2[0] + e * p3[0], a * cur[1] + b * p1[1] + c * p2[1] + e * p3[1]))
            cur = p3
        else:
            raise ValueError(f'unsupported path command {cmd!r}')
    return np.array(pts)


def raster_poly(pts, W, H):
    im = Image.new('1', (W, H), 0)
    xy = [((x - FRAME[0]) / RES, (y - FRAME[1]) / RES) for x, y in pts]
    ImageDraw.Draw(im).polygon(xy, fill=1)
    return np.array(im, dtype=bool)


def extents(mask):
    """Per row: leftmost and rightmost filled pixel (frame units), NaN when empty."""
    H, W = mask.shape
    xs = np.arange(W) * RES + FRAME[0] + RES / 2
    left = np.full(H, np.nan); right = np.full(H, np.nan)
    for r in range(H):
        c = np.nonzero(mask[r])[0]
        if len(c): left[r] = xs[c[0]]; right[r] = xs[c[-1]]
    return left, right


def boundary_distances(a, b):
    """For each boundary pixel of a: distance (frame units) to the nearest boundary pixel of b."""
    ea = a & ~ndimage.binary_erosion(a); eb = b & ~ndimage.binary_erosion(b)
    dt = ndimage.distance_transform_edt(~eb) * RES
    return dt[ea]


def landmarks(mask):
    H, W = mask.shape
    ys = np.arange(H) * RES + RES / 2
    left, right = extents(mask)
    rows = np.nonzero(mask.any(1))[0]
    out = dict(crown=float(ys[rows[0]]), soles=float(ys[rows[-1]]))
    # widest extent (fingertips/hands reach) and its row
    w = right - left
    out['max_width'] = float(np.nanmax(w)); out['max_width_y'] = float(ys[int(np.nanargmax(w))])
    out['left_reach_x'] = float(np.nanmin(left)); out['right_reach_x'] = float(np.nanmax(right))
    # lowest row where the hand (outermost column band) still has skin: fingertip y on the viewer's left
    band = mask[:, : int((40) / RES)]   # frame x < -61.2: only hands and arms there
    hr = np.nonzero(band.any(1))[0]
    out['viewer_left_hand_lowest_y'] = float(ys[hr[-1]]) if len(hr) else None
    # crotch: first row (from the top, below the hands' level start) where the centre column is empty below the trunk
    cx = int((0 - FRAME[0]) / RES)
    trunk = np.nonzero(mask[:, cx])[0]
    gaps = [r for r in range(trunk[0], H) if not mask[r, cx]]
    out['crotch_y'] = float(ys[gaps[0]]) if gaps else None
    # shoulder width: max width in y 70..110 restricted to the trunk (no arms yet at this height)
    sl = slice(int(70 / RES), int(110 / RES))
    out['shoulder_width_max'] = float(np.nanmax(w[sl]))
    # head width at y 30
    r = int(30 / RES); out['head_width_y30'] = float(w[r])
    return out


def main():
    skel, back = sys.argv[1], sys.argv[2]
    W, H = int(FRAME[2] / RES), int(FRAME[3] / RES)
    skin = [e for e in render.ELEMENTS if e['cat'] == 'skin']
    out = {}
    for view, svg in (('front', skel), ('back', back)):
        app = raster_poly(outline_points(svg), W, H)
        ids, _, _ = render.cast(view, FRAME, W, H, skin)
        bp = ids >= 0
        inter = (app & bp).sum(); union = (app | bp).sum()
        d_ab = boundary_distances(app, bp); d_ba = boundary_distances(bp, app)
        la, lb = landmarks(app), landmarks(bp)
        out[view] = dict(
            iou=round(float(inter / union), 4),
            app_area_px=int(app.sum()), bp3d_area_px=int(bp.sum()),
            boundary_app_to_bp3d=dict(mean=round(float(d_ab.mean()), 2), p50=round(float(np.percentile(d_ab, 50)), 2),
                                      p90=round(float(np.percentile(d_ab, 90)), 2), max=round(float(d_ab.max()), 2)),
            boundary_bp3d_to_app=dict(mean=round(float(d_ba.mean()), 2), p50=round(float(np.percentile(d_ba, 50)), 2),
                                      p90=round(float(np.percentile(d_ba, 90)), 2), max=round(float(d_ba.max()), 2)),
            landmarks_app={k: round(v, 1) if v is not None else None for k, v in la.items()},
            landmarks_bp3d={k: round(v, 1) if v is not None else None for k, v in lb.items()},
            units='frame units (frame is 202.4 x 481.2; 1 unit = %.2f mm of the BodyParts3D body)' % (1 / render.frame_scale()),
        )
        img = np.full((H, W, 3), 255, np.uint8)
        img[bp] = (230, 205, 185)
        img[app & ~bp] = (170, 200, 240)
        e = app & ~ndimage.binary_erosion(app)
        img[ndimage.binary_dilation(e)] = (20, 60, 200)
        e2 = bp & ~ndimage.binary_erosion(bp)
        img[e2] = (150, 60, 30)
        Image.fromarray(img).resize((390, round(390 * H / W)), Image.LANCZOS).save(
            os.path.join(render.OUT, f'framefit-{view}.png'))
        Image.fromarray(img).save(os.path.join(render.OUT, f'framefit-{view}-full.png'))
    json.dump(out, open(os.path.join(render.OUT, 'framefit.json'), 'w'), indent=1)
    print(json.dumps(out, indent=1))


if __name__ == '__main__':
    main()
