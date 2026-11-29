"""Simplify F13 path data: flatten cubic curves, Douglas-Peucker each ring at a tolerance, write M/L/Z polygons.
Segments are counted as path commands after M (L and C each count one)."""
import re
import numpy as np
from shapely.geometry import LineString

TOK = re.compile(r'[MLCZmlcz]|-?\d*\.?\d+(?:e-?\d+)?')


def rings_of(d):
    toks = TOK.findall(d)
    rings, cur, i, cmd = [], [], 0, None
    pos = np.zeros(2)
    while i < len(toks):
        t = toks[i]
        if t in 'MLCZmlcz':
            cmd = t; i += 1
            if cmd in 'Zz':
                if cur: rings.append(np.array(cur)); cur = []
            continue
        if cmd in ('M', 'L'):
            p = np.array([float(toks[i]), float(toks[i + 1])]); i += 2
            if cmd == 'M':
                if cur: rings.append(np.array(cur))
                cur = [p]; cmd = 'L'
            else:
                cur.append(p)
            pos = p
        elif cmd == 'C':
            c1 = np.array([float(toks[i]), float(toks[i + 1])]); c2 = np.array([float(toks[i + 2]), float(toks[i + 3])])
            p = np.array([float(toks[i + 4]), float(toks[i + 5])]); i += 6
            for t_ in np.linspace(0, 1, 9)[1:]:
                u = 1 - t_
                cur.append(u ** 3 * pos + 3 * u * u * t_ * c1 + 3 * u * t_ * t_ * c2 + t_ ** 3 * p)
            pos = p
        else:
            raise ValueError('relative path command ' + str(cmd))
    if cur: rings.append(np.array(cur))
    return rings


def segments(d):
    return len(re.findall(r'[LC]', d))


def simplify_d(d, tol):
    out = []
    for r in rings_of(d):
        if len(r) < 3: continue
        ls = LineString(np.vstack([r, r[:1]])).simplify(tol, preserve_topology=False)
        pts = np.asarray(ls.coords)
        if len(pts) < 4: continue
        pts = pts[:-1]
        out.append('M' + 'L'.join(f'{x:.2f} {y:.2f}' for x, y in pts) + 'Z')
    return ''.join(out)


def simplify_comp(comp, tol):
    return re.sub(r'(\sd=")([^"]+)(")', lambda m: m.group(1) + simplify_d(m.group(2), tol) + m.group(3), comp)
