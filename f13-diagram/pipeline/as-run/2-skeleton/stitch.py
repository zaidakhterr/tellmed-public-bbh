"""Stitch tile figures into one whole-body figure on the frame, and score it.

python -B stitch.py sk|mu front|back
Keeps, per tile, only the structures that tile owns (each structure has exactly one owner tile, so
nothing is drawn twice). Named parts keep their tile's check result; shapes that did not match their
structure are kept as unnamed geometry (data-role="unmatched", drawn as unchecked); shapes F13
invented over the background are dropped (counted). Colours and strokes are normalised: one fill and
one stroke per system, strokes of constant width on screen (vector-effect: non-scaling-stroke).
"""
import json, os, re, sys
import numpy as np
B = os.path.expandvars('$ATLAS_WORK/build2')
A2 = os.path.expandvars('$ATLAS_WORK/f13/atlas2')
sys.path.insert(0, os.path.join(B, 'tools'))
from render import chrome_png, page, set_box
from measure3 import idx_colour, decode

FRAME = (-101.2, 0.0, 202.4, 481.2)
STYLE = {'sk': ('skeleton', '#f1ebdd', '#8a7f72'), 'mu': ('muscles', '#f2b5aa', '#a8473b')}
LIB = 'BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International'


def restyle(block, fill, stroke):
    block = re.sub(r'<g fill="[^"]*" stroke="[^"]*">', '<g>', block)
    block = re.sub(r'\sfill="[^"]*"', '', block)
    return block.replace('<path ', f'<path fill="{fill}" stroke="{stroke}" ')


def stitch(kind, view):
    system, fill, stroke = STYLE[kind]
    import glob
    for old in glob.glob(f'{A2}/{system}-{view}-*.svg'):  # tile files of an earlier stitch (moved aside, not deleted)
        os.replace(old, f'{B}/tmp/old-' + os.path.basename(old))
    plan = json.load(open(f'{B}/tiles/{"plan" if kind == "sk" else "mplan"}-{view}.json'))
    whole = json.load(open(f'{B}/tiles/{"whole" if kind == "sk" else "mwhole"}-{view}-3-fine-{"bones" if kind == "sk" else "muscles"}.json'))
    cats = ('bone', 'cartilage') if kind == 'sk' else ('muscle', 'ligament')
    denominator = {s['id']: s for s in whole['structures'] if s['category'] in cats}
    def score(f):
        r = json.load(open(f'{B}/tilefigs/{f}.json'))
        assert 'bound_rule' in r, f'{f}: scored without the position bound (run rescore.py)'
        c = r['counts']
        frac = (c['exact'] + c['split']) / max(1, r['structures'])
        checked = r['pass'] or (r['pass_except_slivers'] and frac >= 0.8)  # the manifest's rule (80 % floor included)
        return (checked, c['exact'] + c['split'], -c['merged'] - c['weak'] - c.get('misplaced', 0), c['exact'])

    def best(fid):
        c = [f for f in (fid, fid + '-flat') if os.path.exists(f'{B}/tilefigs/{f}.json')]
        return max(c, key=score) if c else None

    # per base tile: the whole tile (line or flat, the better) or its split sets (all drawn), the better by the same rule
    units = []  # (unit id, figure id or None, owned)
    for tid in sorted(t for t in plan if '~' not in t):
        whole_fid = best(f'{kind}-{tid}-{view}')
        sets = sorted(t for t in plan if t.startswith(tid + '~'))
        set_figs = [best(f'{kind}-{t.replace("~", "-")}-{view}') for t in sets]
        use_sets = False
        if sets and all(set_figs):
            ss = [score(f) for f in set_figs]
            comp = (all(x[0] for x in ss), sum(x[1] for x in ss), sum(x[2] for x in ss), sum(x[3] for x in ss))
            use_sets = whole_fid is None or comp > score(whole_fid)
        if use_sets:
            for t, f in zip(sets, set_figs):
                units.append((t.replace('~', '-'), f, plan[t]['owned']))
        else:
            units.append((tid, whole_fid, plan[tid]['owned']))
    # A structure whose name says one side but which lies on the other (BodyParts3D FJ1469 / FJ1469M, flexor pollicis
    # brevis) is named by where it lies; the correction is recorded.
    (wx0, wy0, _, _), wu = whole['frame']['rect'], whole['frame']['unitsPerPixel']
    renamed = {}
    for sid, st in denominator.items():
        sd = 'right' if sid.startswith('right-') else 'left' if sid.startswith('left-') else None
        if not sd:
            continue
        cx = wx0 + (st['bbox'][0] + st['bbox'][2]) / 2 * wu[0]
        if abs(cx) > 15 and (cx < 0) != ((sd == 'right') == (view == 'front')):
            other = 'left' if sd == 'right' else 'right'
            renamed[sid] = (other + sid[len(sd):], st['name'].replace(sd.capitalize(), other.capitalize()).replace(sd, other))
    owners = {}
    for uid, _, owned in units:
        for sid in owned:
            owners.setdefault(sid, []).append(uid)
    assert all(len(v) == 1 for v in owners.values()), 'a structure with two owners'
    body, rows, tiles, invented, comps = [], [], [], 0, []
    for tid, fid, owned_l in units:
        owned = set(owned_l)
        if fid is None:
            tiles.append(dict(tile=tid, drawn=False, structures=len(owned)))
            for sid in owned:
                if sid in denominator:
                    rows.append(dict(id=sid, tile=tid, status='missing', why='tile not drawn'))
            continue
        jp, sp = f'{B}/tilefigs/{fid}.json', f'{B}/tilefigs/{fid}.svg'
        rep = json.load(open(jp)); svg = open(sp).read()
        sx, _, _, sy, tx, ty = rep['place']['matrix']
        per = {r['id']: r for r in rep['per_structure']}
        groups = []
        for m in re.finditer(r'<g (data-part="([^"]+)"|data-role="unmatched" data-status="([^"]+)"(?: data-nearest="([^"]+)")?)[^>]*>(.*?)(?=<g data-part=|<g data-role=|</svg>)', svg, re.S):
            part, status, nearest, inner = m.group(2), m.group(3), m.group(4), m.group(5)
            assert inner.endswith('</g>')
            inner = inner[:-4]
            if status == 'invented':
                invented += len(re.findall(r'<g id="', inner)); continue
            sid = part or nearest
            if sid not in owned:
                continue
            r = per[sid]
            inner = restyle(inner, fill, stroke)
            for cm in re.finditer(r'<g id="([^"]+)"', inner):
                comps.append((cm.group(1), tid))
            if part:
                nid, nname = renamed.get(sid, (sid, r['name']))
                note = f' data-renamed-from="{sid}"' if sid in renamed else ''
                groups.append(f'<g data-part="{nid}" data-side="{nid.split("-")[0] if nid.split("-")[0] in ("left", "right") else "mid"}" data-fma="{r.get("fma") or ""}" data-name="{nname}" data-status="{r["status"]}" data-iou="{r["iou"]}"{note}>{inner}</g>')
            else:
                groups.append(f'<g data-role="unmatched" data-keep="" class="unchecked" data-status="{status}" data-nearest="{sid}">{inner}</g>')
        Wc, Hc = rep['canvas']
        open(f'{A2}/{system}-{view}-{tid}.svg', 'w').write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {Wc:g} {Hc:g}" data-view="{view}" data-system="{system}" data-tile="{tid}">'
            f'<title>{system.capitalize()}, {view} view, tile {tid}</title><desc>Drawn by F13 Espresso from an orthographic render of BodyParts3D 4.0 meshes; '
            f'parts named from the reference by overlap. {LIB}. Placement on the frame: matrix({sx:.6f} 0 0 {sy:.6f} {tx:.4f} {ty:.4f}).</desc>' + ''.join(groups) + '</svg>')
        body.append(f'<g data-tile="{tid}" transform="matrix({sx:.6f} 0 0 {sy:.6f} {tx:.4f} {ty:.4f})">' + ''.join(groups) + '</g>')
        for sid in owned:
            if sid not in denominator:
                continue
            r = per.get(sid)
            rows.append(dict(id=renamed.get(sid, (sid,))[0], renamedFrom=sid if sid in renamed else None, name=renamed.get(sid, (None, denominator[sid]['name']))[1], fma=denominator[sid].get('fma'), side=denominator[sid].get('side'), tile=tid,
                             status=r['status'] if r else 'missing', iou=r['iou'] if r else 0.0,
                             share_of_body=round(denominator[sid]['pixels'] / max(1, sum(s['pixels'] for s in denominator.values())), 5),
                             share_of_tile=r['share_of_figure'] if r else None, why=None if r else 'not visible in its tile'))
        t = dict(tile=tid, figure=fid, style=rep['style'], drawn=True, structures=rep['structures'], counts=rep['counts'], pass_=rep['pass'],
                 pass_except_slivers=rep['pass_except_slivers'], edge=rep['edge_error']['fitted'], rect=[tx, ty, rep['canvas'][0] * sx, rep['canvas'][1] * sy])
        tiles.append(t)
    for sid in denominator:
        if sid not in owners:
            rows.append(dict(id=sid, status='missing', why='no owner tile'))
    counts = {k: sum(1 for r in rows if r['status'] == k) for k in ('exact', 'split', 'merged', 'weak', 'missing', 'misplaced')}
    slivers = [r['id'] for r in rows if r['status'] in ('merged', 'weak', 'missing', 'misplaced') and (r.get('share_of_tile') or 0) < 0.005]
    other = [r['id'] for r in rows if r['status'] in ('merged', 'weak', 'missing', 'misplaced') and r['id'] not in slivers]
    fig = f'{system}-{view}'
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(f"{v:g}" for v in FRAME)}" data-view="{view}" data-system="{system}">'
           f'<title>{system.capitalize()}, {view} view, stitched from {len(units)} F13 tiles</title>'
           f'<desc>Each tile drawn by F13 Espresso from an orthographic render of BodyParts3D 4.0 meshes on one pose; parts named from the reference by overlap. {LIB}.</desc>'
           + ''.join(body) + '</svg>')
    open(f'{A2}/{fig}.svg', 'w').write(svg)
    report = dict(renamed={k: v[0] for k, v in renamed.items()}, id=fig, system=system, view=view, structures=len(denominator), tiles=tiles, counts=counts, invented_dropped=invented,
                  passed=not (counts['merged'] or counts['weak'] or counts['missing'] or counts['misplaced']), pass_except_slivers=not other,
                  failed_slivers=slivers, failed_other=other, per_structure=sorted(rows, key=lambda r: r['id']))
    json.dump(report, open(f'{A2}/{fig}.json', 'w'), indent=1)
    print(json.dumps({k: report[k] for k in ('id', 'structures', 'counts', 'invented_dropped', 'passed', 'pass_except_slivers')}), len(other), 'failed (not slivers)')
    return fig


if __name__ == '__main__':
    stitch(sys.argv[1], sys.argv[2])
