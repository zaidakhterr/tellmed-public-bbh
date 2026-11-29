"""Render BodyParts3D structures to reference PNGs, sidecar JSON and ground-truth SVGs.

Orthographic ray casting (Open3D) gives one nearest-structure id per pixel; the PNG, the SVG
contours, the bounding boxes, the label anchors and the visible-structure lists are all derived
from that one id buffer, so image and sidecar cannot disagree.

Usage: render.py [job-prefix ...]   (no argument: every job in jobs.py)
"""
import colorsys, json, math, os, re, sys, time
import numpy as np
import open3d as o3d
import trimesh
from PIL import Image
from scipy import ndimage
from shapely.geometry import Polygon
from skimage import measure

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bp3d
from jobs import JOBS, coarse_group, frame_scale, ZTOP

OUT = os.path.join(bp3d.DATA, os.environ.get('ATLAS_OUT', 'out'))   # out/v2 for the second version
REFS = os.path.join(OUT, 'refs')
SVGD = os.path.join(OUT, 'svg')
SS = 2  # supersampling for the PNG

INDEX = bp3d.load_index()
ISA_PAR, ISA_NAME = bp3d.load_tree('isa')
_mesh_cache = {}


def side_word(name):
    n = name.lower()
    return 'right' if re.search(r'\bright\b', n) else 'left' if re.search(r'\bleft\b', n) else None


NAME_TO_FMA = {v.lower(): k for k, v in ISA_NAME.items()}
ORGAN_SIDE = r'coronary|ventric|atri|cusp|valve|hepatic|portal|lobe|lung|bronch|pulmonary|colliculus|pharyng'


def label_fixes(rows):
    """BodyParts3D swaps right and left on a few limb meshes (FJ1469 'Left flexor pollicis brevis' lies
    on the patient's right hand). For meshes more than 40 mm from the midline whose name names the
    other side, take the name and FMA id of the mirror mesh (FJxxxx <-> FJxxxxM) when it is the
    matching swap, else just swap the side word. Midline organs (heart, liver) are left alone."""
    by = {r['fj']: r for r in rows}
    fixes = {}
    for r in rows:
        b = r['bounds']; cx = (b[0] + b[3]) / 2
        said = side_word(r['name'])
        if not said or abs(cx) < 40 or (b[0] < -5 and b[3] > 5): continue
        if re.search(ORGAN_SIDE, r['name'].lower()): continue   # "right coronary artery" names the artery, not the side
        geo = 'right' if cx < 0 else 'left'
        if said == geo: continue
        mfj = r['fj'][:-1] if r['fj'].endswith('M') else r['fj'] + 'M'
        m = by.get(mfj)
        if m and side_word(m['name']) == geo:
            fixes[r['fj']] = (m['name'], m['fma'])
        else:
            nn = re.sub(r'\b' + said + r'\b', geo, r['name'], flags=re.I)
            nn = nn[0].upper() + nn[1:]
            fixes[r['fj']] = (nn, NAME_TO_FMA.get(nn.lower()))   # FMA id of the swapped name, if FMA has it
    return fixes


def elements():
    """One record per element mesh, with category and ancestors (skin kept apart)."""
    out = []
    fixes = label_fixes(INDEX)
    for r in INDEX:
        r = dict(r)
        if r['fj'] in fixes:
            name, fma = fixes[r['fj']]
            r['labelFix'] = (f"BodyParts3D names mesh {r['fj']} '{r['name']}' ({r['fma']}), but it lies on the "
                             f"patient's {side_word(name)}; relabelled '{name}' ({fma})")
            r['name'], r['fma'] = name, fma
        anc = [ISA_NAME[a] for a in bp3d.ancestors(ISA_PAR, r['fma'])]
        cat = bp3d.category(r['name'], anc)
        out.append(dict(r, cat=cat, anc=anc))
    return out


ELEMENTS = elements()


def load_mesh(row):
    key = row['fj']
    if key not in _mesh_cache and row.get('loader'):
        _mesh_cache[key] = row['loader'](row)
    if key not in _mesh_cache:
        m = trimesh.load(bp3d.obj_path(row), process=False, force='mesh')
        _mesh_cache[key] = (np.asarray(m.vertices, dtype=np.float32), np.asarray(m.faces, dtype=np.uint32))
    return _mesh_cache[key]


FRONT_BACK = ('front', 'back')
VIEW_NOTE = {
    'front': "front view: the patient's right is on the viewer's left; on the TellMed frame [-101.2, 0, 202.4, 481.2]",
    'back': "back view: the patient's left is on the viewer's left; on the TellMed frame [-101.2, 0, 202.4, 481.2]",
    'right': "right lateral view: seen from the patient's right, anterior on the viewer's right, head up; not on the app frame",
    'top': "superior view: seen from above, anterior at the top, the patient's right on the viewer's left; not on the app frame",
}
SCREEN_MAP = {
    'front': 'screenX = frameX = {s:.6f} * x; screenY = frameY = {s:.6f} * ({z} - z)',
    'back': 'screenX = frameX = -{s:.6f} * x; screenY = frameY = {s:.6f} * ({z} - z)',
    'right': 'screenX = -{s:.6f} * y; screenY = {s:.6f} * ({z} - z)',
    'top': 'screenX = {s:.6f} * x; screenY = {s:.6f} * y',
}
BIG = 3000.0


def full_box(box):
    """Old jobs give [x0, x1, z0, z1]; new ones [x0, x1, y0, y1, z0, z1]."""
    if len(box) == 4:
        return [box[0], box[1], -BIG, BIG, box[2], box[3]]
    return list(box)


def screen_to_world(view, U, V):
    """Screen units are mm times the frame scale. front/back screens are the app frame itself.
    Returns (X, Y, Z) arrays with NaN on the ray axis, plus the ray direction and its axis."""
    s = frame_scale()
    nan = np.full_like(U, np.nan)
    if view == 'front':   # viewer in front (anterior is -y), looking towards +y
        return (U / s, nan, ZTOP - V / s), (0, 1, 0), 1
    if view == 'back':
        return (-U / s, nan, ZTOP - V / s), (0, -1, 0), 1
    if view == 'right':   # viewer at the patient's right, looking towards +x; anterior on the viewer's right
        return (nan, -U / s, ZTOP - V / s), (1, 0, 0), 0
    if view == 'top':     # viewer above, looking down; anterior at the top, patient's right on the left
        return (U / s, V / s, nan), (0, 0, -1), 2
    raise ValueError(view)


def world_to_screen(view, x, y, z):
    s = frame_scale()
    return {'front': (s * x, s * (ZTOP - z)), 'back': (-s * x, s * (ZTOP - z)),
            'right': (-s * y, s * (ZTOP - z)), 'top': (s * x, s * y)}[view]


def frame_to_world(view, fx, fy):  # kept for front/back
    (X, _, Z), _, _ = screen_to_world(view, np.asarray(fx, dtype=float), np.asarray(fy, dtype=float))
    return X, Z


def cast(view, rect, W, H, rows, box=None, keep_outside=False):
    """Return (ids HxW, -1 = none; t_hit; hit world x) for the element rows; ids index into rows.
    With a box, rays start on its near face and hits outside it are dropped (a clean cut)."""
    scene = o3d.t.geometry.RaycastingScene()
    gid_to_row = {}
    for i, row in enumerate(rows):
        v, f = load_mesh(row)
        gid = scene.add_triangles(o3d.core.Tensor(v), o3d.core.Tensor(f))
        gid_to_row[gid] = i
    fx0, fy0, fw, fh = rect
    us = fx0 + (np.arange(W) + 0.5) * fw / W
    vs = fy0 + (np.arange(H) + 0.5) * fh / H
    U, V = np.meshgrid(us, vs)
    (X, Y, Z), d, ax = screen_to_world(view, U, V)
    b = full_box(box) if box is not None else [-BIG, BIG, -BIG, BIG, -BIG, BIG]
    start = b[2 * ax] if d[ax] > 0 else b[2 * ax + 1]
    start = max(min(start, BIG), -BIG)
    O = [X, Y, Z]
    O[ax] = np.full_like(U, start)
    rays = np.zeros((H, W, 6), dtype=np.float32)
    for k in range(3):
        rays[..., k] = O[k]; rays[..., 3 + k] = d[k]
    ans = scene.cast_rays(o3d.core.Tensor(rays))
    g = ans['geometry_ids'].numpy().astype(np.int64)
    t = ans['t_hit'].numpy()
    lut = np.full(max(gid_to_row) + 2, -1, dtype=np.int64)
    for gid, i in gid_to_row.items():
        lut[gid] = i
    inv = o3d.t.geometry.RaycastingScene.INVALID_ID
    ids = np.where(g == inv, -1, lut[np.clip(g, 0, len(lut) - 1)])
    tt = np.where(np.isfinite(t), t, 0)
    hit = [rays[..., k] + tt * d[k] for k in range(3)]
    if box is not None and not keep_outside:
        inside = np.ones_like(ids, dtype=bool)
        for k in range(3):
            inside &= (hit[k] >= b[2 * k]) & (hit[k] <= b[2 * k + 1])
        ids = np.where(inside, ids, -1)
    return ids, t, hit[0]


# ---------- colours ----------
FAMILIES = {  # (hue range in degrees, saturation, lightness list)
    'bone': ((28, 58), 0.55, [0.80, 0.70, 0.88, 0.75, 0.84]),
    'cartilage': ((180, 200), 0.35, [0.85, 0.78]),
    'muscle': ((345, 395), 0.60, [0.62, 0.50, 0.72, 0.56, 0.67]),
    'ligament': ((190, 215), 0.25, [0.86, 0.78, 0.92]),
    'artery': ((350, 375), 0.80, [0.48, 0.58, 0.40]),
    'vein': ((205, 240), 0.65, [0.50, 0.62, 0.42]),
    'nerve': ((48, 58), 0.90, [0.60, 0.70]),
    'other': ((260, 300), 0.35, [0.75, 0.65]),
    'skin': ((25, 30), 0.30, [0.90]),
    'context': ((30, 30), 0.05, [0.88]),
}


def palette(fam, n=10):
    (h0, h1), s, ls = FAMILIES.get(fam, FAMILIES['other'])
    cols = []
    for k in range(n):
        h = (h0 + (h1 - h0) * ((k * 0.618034) % 1.0)) % 360
        l = ls[k % len(ls)]
        r, g, b = colorsys.hls_to_rgb(h / 360, l, s)
        cols.append((int(r * 255), int(g * 255), int(b * 255)))
    return cols


def assign_colours(parts, adj):
    """Greedy: distinct from already-coloured neighbours, within the part's family."""
    used = {}
    order = sorted(range(len(parts)), key=lambda i: -parts[i]['px'])
    for i in order:
        fam = parts[i]['family']
        pal = palette(fam)
        taken = {used[j] for j in adj.get(i, ()) if j in used}
        counts = {c: sum(1 for v in used.values() if v == c) for c in pal}
        choice = min((c for c in pal if c not in taken), key=lambda c: counts[c], default=pal[0])
        used[i] = choice
    return used


def hexc(c):
    return '#%02x%02x%02x' % c


# ---------- geometry from masks ----------
def mask_rings(mask, tol_px):
    """Outer and inner rings of a boolean mask, in pixel coordinates (x, y), simplified."""
    padded = np.pad(mask, 1).astype(np.float32)
    rings = []
    for c in measure.find_contours(padded, 0.5):
        if len(c) < 4: continue
        pts = np.column_stack([c[:, 1] - 1 + 0.5, c[:, 0] - 1 + 0.5])  # (x, y) pixel centres
        poly = Polygon(pts)
        if not poly.is_valid: poly = poly.buffer(0)
        if poly.area < 2.0: continue
        simp = poly.simplify(tol_px, preserve_topology=True)
        geoms = getattr(simp, 'geoms', [simp])
        for gm in geoms:
            if gm.is_empty: continue
            rings.append(np.asarray(gm.exterior.coords))
    return rings


def path_d(rings, to_frame):
    parts = []
    for r in rings:
        p = to_frame(r)
        seg = ['M%.2f %.2f' % tuple(p[0])] + ['L%.2f %.2f' % tuple(q) for q in p[1:-1]]
        parts.append(''.join(seg) + 'Z')
    return ''.join(parts)


def anchor(mask):
    lab, n = ndimage.label(mask)
    if n == 0: return None
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    big = lab == (int(np.argmax(sizes)) + 1)
    dist = ndimage.distance_transform_edt(np.pad(big, 1))[1:-1, 1:-1]
    y, x = np.unravel_index(int(np.argmax(dist)), dist.shape)
    return [int(x), int(y)], float(dist[y, x])


# ---------- one image ----------
def select(job, layer):
    box = full_box(job['box'])  # world mm
    only = dict(job.get('only', {})); only.update(layer.get('only', {}))   # category -> regex on the name
    excl = '|'.join(x for x in (job.get('exclude'), layer.get('exclude')) if x) or None
    out = []
    for e in ELEMENTS:
        b = e['bounds']
        if e['cat'] == 'skin': continue
        if not (b[0] < box[1] and b[3] > box[0] and b[1] < box[3] and b[4] > box[2]
                and b[2] < box[5] and b[5] > box[4]): continue
        if e['cat'] not in layer['cats']: continue
        n = e['name'].lower()
        if e['cat'] in only and not re.search(only[e['cat']], n): continue
        if excl and re.search(excl, n): continue
        if e['fj'] in layer.get('drop_fj', ()): continue
        out.append(e)
    return out


def part_key(e, layer, region_side):
    """Group elements into parts: fine = one per FMA concept, coarse = per group table."""
    mode = layer['grouping'].get(e['cat'], 'fine')
    if mode == 'fine':
        return ('fma', e['fma'] or 'name:' + e['name'])
    if mode == 'context':
        return ('context', 'context')
    g = coarse_group(e, region_side)
    return ('group', g['id'])


def render(job, layer):
    view = job['view']
    rect = job['rect']
    W, H = job['size']
    t0 = time.time()
    rows = select(job, layer)
    skin = [e for e in ELEMENTS if e['cat'] == 'skin']
    # skin silhouette (backdrop and level 1)
    clip = job['box'] if job.get('clip') else None
    sk_ids, _, _ = cast(view, rect, W * SS, H * SS, skin, clip, keep_outside=True)
    skin_mask = sk_ids >= 0
    if rows:
        ids, thit, hitx = cast(view, rect, W * SS, H * SS, rows, clip)
    else:
        ids, thit = np.full((H * SS, W * SS), -1), np.full((H * SS, W * SS), np.inf)
        hitx = np.zeros((H * SS, W * SS))

    # elements -> parts
    keys, part_of_row = {}, []
    for e in rows:
        k = part_key(e, layer, job['side'])
        if k not in keys: keys[k] = len(keys)
        part_of_row.append(keys[k])
    lut = np.array(part_of_row + [-1], dtype=np.int64)
    pid = np.where(ids >= 0, lut[np.clip(ids, 0, len(rows))], -1)

    s = frame_scale()
    fx0, fy0, fw, fh = rect

    def to_frame_px(pts, ss=1):
        return np.column_stack([fx0 + pts[:, 0] * fw / (W * ss), fy0 + pts[:, 1] * fh / (H * ss)])

    # describe parts
    parts = []
    inv = {v: k for k, v in keys.items()}
    for p in range(len(keys)):
        k = inv[p]
        members = [rows[i] for i in range(len(rows)) if part_of_row[i] == p]
        e0 = members[0]
        m1 = pid[::SS, ::SS] == p
        px = int(m1.sum())
        if k[0] == 'fma':
            side = bp3d.side_of(e0['name'], e0['bounds'])
            if side == 'midline' and px and view != 'right':  # a "set of" mesh spanning both sides: side from visible pixels
                wx = float(hitx[pid == p].mean())
                side = 'right' if wx < -15 else 'left' if wx > 15 else 'midline'
            pidn = bp3d.kebab_id(e0['name'], side)
            name = e0['name']
            if side != 'midline' and side not in name.lower():
                name = f'{name} ({side})'
            fam, fma, group = e0['cat'], e0['fma'], coarse_group(e0, job['side'])['id']
        elif k[0] == 'context':
            side, pidn, name, fam, fma, group = job['side'], 'context', 'context (not this layer)', 'context', None, None
        else:
            g = coarse_group(e0, job['side'])
            side, pidn, name, fam, fma, group = job['side'], g['id'], g['name'], g['family'], g.get('fma'), g['id']
        parts.append(dict(index=p, id=pidn, name=name, fma=fma, side=side, family=fam, group=group, px=px,
                          elements=sorted({m['fj'] for m in members}),
                          concepts=sorted({m['fma'] for m in members})))
    # adjacency for colouring
    adj = {}
    a, b = pid[:, :-1], pid[:, 1:]
    c, d = pid[:-1, :], pid[1:, :]
    for x, y in ((a, b), (c, d)):
        m = (x != y) & (x >= 0) & (y >= 0)
        for i, j in set(zip(x[m].tolist(), y[m].tolist())):
            adj.setdefault(i, set()).add(j); adj.setdefault(j, set()).add(i)
    cols = assign_colours(parts, adj)
    if layer.get('mono'):
        for p in parts: cols[p['index']] = layer['mono']

    # ---- PNG ----
    img = np.full((H * SS, W * SS, 3), 255, dtype=np.uint8)
    if layer.get('backdrop', True) or layer.get('silhouette'):
        img[skin_mask] = (232, 226, 220) if not layer.get('silhouette') else (222, 205, 190)
    for p in parts:
        img[pid == p['index']] = cols[p['index']]
    # edges: any id change (parts, skin, background)
    lab = np.where(pid >= 0, pid + 2, np.where(skin_mask, 1, 0))
    e = np.zeros_like(lab, dtype=bool)
    e[:, 1:] |= lab[:, 1:] != lab[:, :-1]; e[1:, :] |= lab[1:, :] != lab[:-1, :]
    skin_edge = e & ((lab <= 1) & (np.roll(lab, 1, 0) <= 1) & (np.roll(lab, 1, 1) <= 1))
    part_edge = e & ~skin_edge
    lw = job.get('line', 3)
    part_edge = ndimage.binary_dilation(part_edge, iterations=max(1, lw // 2))
    img[skin_edge] = (150, 140, 132) if not layer.get('silhouette') else (60, 55, 50)
    img[part_edge] = (40, 40, 44)
    # inner contour lines: depth jumps inside one part (overlapping lobes, condyles)
    if layer.get('inner', True) and rows:
        tt = np.where(np.isfinite(thit), thit, 0)
        same_h = (pid[:, 1:] == pid[:, :-1]) & (pid[:, 1:] >= 0)
        same_v = (pid[1:, :] == pid[:-1, :]) & (pid[1:, :] >= 0)
        jump = job['mm_per_px'] / SS * 6 + 4.0
        inner = np.zeros_like(e)
        inner[:, 1:] |= same_h & (np.abs(tt[:, 1:] - tt[:, :-1]) > jump)
        inner[1:, :] |= same_v & (np.abs(tt[1:, :] - tt[:-1, :]) > jump)
        img[inner & ~part_edge] = (95, 90, 90)
    im = Image.fromarray(img).resize((W, H), Image.LANCZOS)
    refs = job.get('refs', REFS); svgd = job.get('svgdir', SVGD)
    os.makedirs(refs, exist_ok=True)
    name = f"{job['id']}-{job['view']}-{layer['id']}"
    png = os.path.join(refs, name + '.png')
    im.save(png, optimize=True)
    assert Image.open(png).size == (W, H)

    # ---- sidecar + SVG ----
    tol = job.get('tol_px', 1.0) * SS
    svg_parts, visible = [], []
    for p in parts:
        m = pid == p['index']
        if p['px'] == 0: continue
        ys, xs = np.nonzero(m[::SS, ::SS])
        an = anchor(m[::SS, ::SS])
        rec = dict(id=p['id'], name=p['name'], ontology='FMA' if (p['fma'] or '').startswith('FMA') else None,
                   fma=p['fma'], side=p['side'], category=p['family'], group=p['group'],
                   fill=hexc(cols[p['index']]), pixels=p['px'],
                   bbox=[int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1],
                   anchor=an[0] if an else None, anchorClearancePx=round(an[1], 1) if an else None,
                   readable=bool(an and an[1] >= 3),
                   elements=p['elements'], concepts=p['concepts'])
        notes = sorted({m['labelFix'] for m in rows if m['fj'] in p['elements'] and m.get('labelFix')})
        if notes: rec['labelFix'] = notes
        rec.update(layer.get('extra', {}).get(p['concepts'][0] if p['concepts'] else None, {}))
        visible.append(rec)
        rings = mask_rings(m, tol)
        d = path_d(rings, lambda r: to_frame_px(r, SS))
        attrs = f'data-part="{p["id"]}"' + (f' data-fma="{p["fma"]}"' if p['fma'] else '')
        svg_parts.append(f'<g {attrs} data-name="{p["name"]}" data-side="{p["side"]}" '
                         f'data-category="{p["family"]}"><path d="{d}" fill="{hexc(cols[p["index"]])}" '
                         f'stroke="#28282c" stroke-width="{fw / W * 1.2:.3f}" fill-rule="evenodd"/></g>')
    sm1 = skin_mask[::SS, ::SS]
    ys, xs = np.nonzero(sm1)
    an = anchor(sm1)
    outline_rec = dict(id='body', name='Body outline (skin)', ontology='FMA', fma='FMA7163', pixels=int(sm1.sum()),
                       bbox=[int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1] if len(xs) else None,
                       anchor=an[0] if an else None,
                       note='the skin silhouette; in a region crop it is cut by the image edge')
    skin_rings = mask_rings(skin_mask, tol)
    skin_d = path_d(skin_rings, lambda r: to_frame_px(r, SS))
    level = layer['level']
    title = f"{job['title']}, {view} view, {layer['title']}"
    desc = (f"Orthographic projection of {job.get('source', 'BodyParts3D 4.0')} meshes, nearest surface per pixel; "
            f"{len(visible)} visible parts. " + VIEW_NOTE[view] + ". "
            + job.get('licence', 'BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International') + ".")
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{fx0:.2f} {fy0:.2f} {fw:.2f} {fh:.2f}" '
           f'data-level="{level}" data-view="{view}">\n<title>{title}</title>\n<desc>{desc}</desc>\n'
           f'<g data-part="body"><path d="{skin_d}" fill="#f3efeb" stroke="#968c84" '
           f'stroke-width="{fw / W * 1.2:.3f}" fill-rule="evenodd"/></g>\n'
           + '\n'.join(svg_parts) + '\n</svg>\n')
    os.makedirs(svgd, exist_ok=True)
    svgp = os.path.join(svgd, name + '.svg')
    open(svgp, 'w').write(svg)

    side_note = VIEW_NOTE[view]
    sidecar = dict(
        image=os.path.basename(png), svg=os.path.relpath(svgp, OUT), width=W, height=H,
        region=job['id'], regionTitle=job['title'], view=view, level=level, layer=layer['id'],
        layerTitle=layer['title'], sideConvention=side_note,
        frame=None if view not in FRONT_BACK else dict(atlasFrame=[-101.2, 0, 202.4, 481.2], rect=[round(v, 3) for v in rect],
                   unitsPerPixel=[fw / W, fh / H],
                   pixelToFrame=f'frameX = {fx0:.3f} + (px + 0.5) * {fw / W:.6f}; frameY = {fy0:.3f} + (py + 0.5) * {fh / H:.6f}',
                   pinToPixel='px = (pinX * 202.4 - 101.2 - rect[0]) / unitsPerPixel[0] - 0.5; py = (pinY * 481.2 - rect[1]) / unitsPerPixel[1] - 0.5'),
        screen=dict(rect=[round(v, 3) for v in rect], unitsPerPixel=[fw / W, fh / H],
                    note='screen units are mm x 0.279853; for front and back views they are the app frame'),
        world=dict(dataset='BodyParts3D 4.0 (99% polygon reduction)', units='mm', mmPerPixel=job['mm_per_px'],
                   mapping=SCREEN_MAP[view].format(s=s, z=ZTOP),
                   axes="BodyParts3D: +x is the patient's left, -y anterior, z up; skin crown z=1641.36, soles z=-78.111",
                   clipBox=full_box(job['box']) if job.get('clip') else None),
        licence=job.get('licence', 'BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International'),
        outline=outline_rec,
        structures=visible,
        notInView=[dict(id=p['id'], name=p['name'], fma=p['fma']) for p in parts if p['px'] == 0],
    )
    json.dump(sidecar, open(os.path.join(refs, name + '.json'), 'w'), indent=1)
    print(f'{name}: {len(visible)} parts, png {os.path.getsize(png) // 1024} KB, svg {len(svg) // 1024} KB, '
          f'{time.time() - t0:.1f}s', flush=True)
    return sidecar


def main():
    want = sys.argv[1:]
    for job in JOBS:
        for layer in job['layers']:
            name = f"{job['id']}-{job['view']}-{layer['id']}"
            if want and not any(name.startswith(w) for w in want): continue
            render(job, layer)


if __name__ == '__main__':
    main()
