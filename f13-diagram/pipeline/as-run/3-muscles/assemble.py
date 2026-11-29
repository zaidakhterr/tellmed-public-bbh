"""Assemble the muscle atlas from every drawing made (muscles pass I), score what ships, write muscles/atlas/.

python -I -B assemble.py tiles front|back          -> atlas/muscles-<view>-*.svg, atlas/assembly-muscles-<view>.json
python -I -B assemble.py layers <region> <view>     -> atlas/layer<k>-<region>-<view>-*.svg, atlas/assembly-layers-<region>-<view>.json

1. Candidates. Every F13 drawing that had a structure in its reference (a whole tile, a set of it, a sub-tile, line or
   flat) is a candidate for that structure: the F13 shapes produce.py assigned to it (each shape goes to the reference
   structure it overlaps most), placed on the frame by the drawing's own fit.
2. Score each candidate with the pass rule (IoU >= 0.5 against the structure's visible reference shape; drawn outline
   p95 <= 3 frame units from the reference outline; centroid <= 2 units), on a grid at the drawing's own scoring
   resolution (half the sent pixels, as produce.py). If a candidate overlaps well but fails the bound and has several
   shapes, shapes are dropped one at a time while that helps (a stray shape assigned by overlap must not carry the name).
3. Each structure is named from the best passing candidate (highest IoU). One structure, one drawing: the other
   drawings' shapes for it are not shipped. A structure no candidate passes keeps its best candidate's shapes as
   unnamed dashed geometry, unless they mostly lie on named shapes.
4. Muscles with heads (heads.py): the parent is the union of its matched heads' shapes, scored against the union of all
   its visible heads' references; it is named only if that passes.
5. Files are written (one per source drawing), then read back and every named shape (parents included) is scored again
   from the shipped paths. Anything that fails now loses its name. The numbers reported are these.
"""
import collections, glob, json, os, re, sys
import numpy as np
from shapely.ops import unary_union
from shapely.geometry import Polygon
M = os.path.expandvars('$ATLAS_WORK/muscles')
sys.path.insert(0, f'{M}/tools')
import geom, heads
from measure2 import drawing_only

FILL, STROKE = '#f2b5aa', '#a8473b'
LAYER_FILL = {1: ('#f0ad9f', '#a8473b'), 2: ('#e7a093', '#8f3a2f'), 3: ('#d98b7e', '#7a2f25')}
LIB = 'BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International'
TOL = 0.05  # frame units: simplification of the union fills and rims written by this script
MIN_COMP_AREA = 0.02  # frame units^2: F13 specks smaller than this are not shipped
SLIVER = 0.005
CLOSE = 1.0  # frame units: closing of a parent's union of heads


def ref_groups(svg_path):
    svg = open(svg_path).read()
    out = {}
    for m in re.finditer(r'<g data-part="([^"]+)"[^>]*>(.*?)</g>', svg, re.S):
        if m.group(1) == 'body': continue
        rings = [r for d in re.findall(r'\sd="([^"]+)"', m.group(2)) for r in geom.parse_rings(d)]
        out[m.group(1)] = geom.evenodd_geom(rings)
    return out


class Fig:
    def __init__(self, fid):
        self.id = fid
        self.rep = json.load(open(f'{M}/figs/{fid}.json'))
        assert 'bound_rule' in self.rep, fid
        self.m = self.rep['place']['matrix']
        self.canvas = self.rep['canvas']
        self.res = (self.rep['sent_px'][0] / 2) / self.rep['sent_rect'][2]
        self.ppu_sent = round(max(self.rep['sent_px']) / max(self.rep['sent_rect'][2:]), 1)
        raw = open(f'{M}/raw/i-{fid}.svg').read()
        comps = re.findall(r'<g id="component-\d+"[^>]*>.*?</g></g>', drawing_only(raw), flags=re.S)
        self.comp_d, self.comp_name, self.comp_geom = {}, {}, {}
        for i, c in enumerate(comps, 1):
            self.comp_name[i] = ((re.search(r'<!--(.*?)-->', c) or [None, f'component-{i}'])[1]).strip().replace('"', "'")
            self.comp_d[i] = re.findall(r'\sd="([^"]+)"', c)
        self.rows = {r['id']: r for r in self.rep['per_structure']}

    def geom_of(self, comps):
        gs = []
        for c in comps:
            if c not in self.comp_geom:
                self.comp_geom[c] = geom.nonzero_geom(geom.to_frame([r for d in self.comp_d[c] for r in geom.parse_rings(d)], self.m))
            gs.append(self.comp_geom[c])
        return unary_union(gs) if gs else Polygon()


def evaluate(fig, sid, ref):
    comps = list(fig.rows[sid]['components'])
    if not comps:
        return None
    s = geom.score(ref, fig.geom_of(comps), fig.res)
    pruned = []
    while s['iou'] >= geom.IOU and not s['bound'] and len(comps) > 1:
        trials = []
        for c in comps:
            rest = [x for x in comps if x != c]
            t = geom.score(ref, fig.geom_of(rest), fig.res)
            trials.append((t['ok'], t['iou'] >= geom.IOU, -(t['edge_p95'] + t['centroid_dist']), c, t))
        best = max(trials, key=lambda x: x[:3])
        if not best[1] or -best[2] >= s['edge_p95'] + s['centroid_dist']:
            break
        comps.remove(best[3]); pruned.append(best[3]); s = best[4]
    return dict(fig=fig.id, comps=comps, pruned=pruned, res=round(fig.res, 2), **s)


def choose(structs, figs, refs, home):
    """structs: ids; figs: {fid: Fig}; refs: {sid: geometry}; home: {sid: fid}. -> per-structure decision rows."""
    rows = {}
    for sid in structs:
        cands = [evaluate(f, sid, refs[sid]) for f in figs.values() if sid in f.rows]
        cands = [c for c in cands if c]
        ok = [c for c in cands if c['ok']]
        listed = [f for f in figs.values() if sid in f.rows]
        if ok:
            best = max(ok, key=lambda c: (c['iou'], c['res']))
            rows[sid] = dict(id=sid, status='matched', chosen=best, candidates=len(cands), drawings=len(listed))
        else:
            prim = max(cands, key=lambda c: c['iou']) if cands else None
            ov = [f.rows[sid].get('status_overlap', f.rows[sid]['status']) for f in listed]
            st = ('misplaced' if prim['iou'] >= geom.IOU else 'weak') if prim else ('merged' if 'merged' in ov else 'missing')
            rows[sid] = dict(id=sid, status=st, primary=prim, candidates=len(cands), drawings=len(listed))
        rows[sid]['home'] = rows[sid]['chosen']['fig'] if 'chosen' in rows[sid] else (rows[sid]['primary']['fig'] if rows[sid].get('primary') else home.get(sid))
    return rows


def comp_xml(fig, c, fid_out, fill, stroke):
    return (f'<g id="{fid_out}-c{c}" data-f13-name="{fig.comp_name[c]}">' +
            ''.join(f'<path fill="{fill}" stroke="{stroke}" fill-rule="nonzero" d="{d}"/>' for d in fig.comp_d[c]) + '</g>')


def build(kind, view, figs, refs, meta, home, file_id, fill_of, group_of, title):
    structs = sorted(refs)
    rows = choose(structs, figs, refs, home)
    named_geom = {sid: figs[r['chosen']['fig']].geom_of(r['chosen']['comps']) for sid, r in rows.items() if r['status'] == 'matched'}
    # unmatched shapes: shipped (dashed, unnamed) only where they do not mostly lie on named shapes
    allnamed = unary_union(list(named_geom.values())) if named_geom else Polygon()
    unmatched = {}
    for sid, r in rows.items():
        p = r.get('primary')
        if r['status'] == 'matched' or not p: continue
        g = figs[p['fig']].geom_of(p['comps'])
        if g.is_empty: continue
        share = g.intersection(allnamed).area / g.area if g.area else 1
        if share < 0.5:
            unmatched[sid] = (p['fig'], p['comps'])
        r['unmatchedShipped'] = share < 0.5
    # parents (heads): union of matched heads against the union of all visible heads
    # families over the whole dataset (a view or a layer may show only one head; it still needs its parent shape)
    fams = heads.families(json.load(open(f'{M}/tiles/wbuf-front.json'))['parts'])
    parents = {}
    for pid, fam in fams.items():
        kids = [k for k in fam['children'] if k in refs]
        got = [k for k in kids if rows[k]['status'] == 'matched']
        if not got: continue
        # the heads' drawings leave hairline gaps between them (F13 separates shapes); the parent is one muscle, so its
        # union is closed by CLOSE units (dilate, then erode): one outline, no gap lines inside
        ug = unary_union([named_geom[k] for k in got])
        if len(got) > 1:  # one head alone has no gaps to close: its own shape is the parent
            ug = ug.buffer(CLOSE, join_style=2).buffer(-CLOSE, join_style=2)
        ur = unary_union([refs[k] for k in kids])
        res = max(rows[k]['chosen']['res'] for k in got)
        s = geom.score(ur, ug, res)
        host = max(got, key=lambda k: named_geom[k].area)
        parents[pid] = dict(id=pid, name=fam['name'], fma=fam['fma'], children=got, visibleChildren=kids, host=rows[host]['chosen']['fig'], res=res, geom=ug, refgeom=ur, **s)
    # overlap check: a named shape sitting on a neighbour named from another drawing
    overlaps = []
    ids = list(named_geom)
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            if rows[a]['chosen']['fig'] == rows[b]['chosen']['fig']: continue
            ga, gb = named_geom[a], named_geom[b]
            if not ga.intersects(gb): continue
            inter = ga.intersection(gb).area
            sh = inter / max(1e-9, min(ga.area, gb.area))
            if sh > 0.10:
                overlaps.append(dict(a=a, b=b, share=round(sh, 3), figs=[rows[a]['chosen']['fig'], rows[b]['chosen']['fig']]))
    return rows, named_geom, unmatched, parents, overlaps


def write_files(kind, view, figs, rows, unmatched, parents, meta, refs, file_id, fill_of, demoted, demoted_parents, title):
    """One SVG per source drawing that ships anything. Returns {file id: dict(fig, contributes, named, parents)}."""
    out = {}
    by_fig = {}
    for sid, r in rows.items():
        if r['status'] == 'matched' and sid not in demoted:
            by_fig.setdefault(r['chosen']['fig'], {'named': [], 'unmatched': []})['named'].append(sid)
    for sid, (fid, comps) in unmatched.items():
        by_fig.setdefault(fid, {'named': [], 'unmatched': []})['unmatched'].append(sid)
    for sid in demoted:  # named before the shipped re-score, now unmatched geometry
        r = rows[sid]
        by_fig.setdefault(r['chosen']['fig'], {'named': [], 'unmatched': []})['unmatched'].append(sid)
    for fid, d in sorted(by_fig.items()):
        f = figs[fid]
        fo = file_id(f)
        fill, stroke = fill_of(f)
        groups, segs_raw = [], 0
        segs_union_after, segs_specks = 0, 0
        for pid, p in parents.items():
            if p['host'] != fid or pid in demoted_parents: continue
            df, dr = geom.d_poly(p['geom'], f.m, TOL), geom.d_rim(p['geom'], f.m, TOL)
            segs_union_after += geom.segments(f' d="{df}"')
            segs_raw += geom.segments(f' d="{geom.d_poly(p["geom"], f.m)}" d="{geom.d_rim(p["geom"], f.m)}"')
            side = pid.split('-')[0]
            groups.append(f'<g data-part="{pid}" data-side="{side}" data-fma="{p["fma"] or ""}" data-name="{p["name"]}" data-status="union" data-children="{" ".join(p["children"])}">'
                          f'<g id="{fo}-{pid}-union"><path fill="{fill}" stroke="{stroke}" fill-rule="evenodd" d="{df}"/></g></g>')  # one path: its stroke is the rim
        for sid in sorted(d['named'], key=lambda s: min(rows[s]['chosen']['comps'])):
            c = rows[sid]['chosen']
            mt = meta[sid]
            inner = ''.join(comp_xml(f, k, fo, fill, stroke) for k in c['comps'] if f.geom_of([k]).area >= MIN_COMP_AREA)
            segs_specks += sum(geom.segments(comp_xml(f, k, fo, fill, stroke)) for k in c['comps'] if f.geom_of([k]).area < MIN_COMP_AREA)
            groups.append(f'<g data-part="{sid}" data-side="{mt["side"] if mt["side"] in ("left", "right") else "mid"}" data-fma="{mt.get("fma") or ""}" '
                          f'data-name="{mt["name"]}" data-status="{"exact" if len(c["comps"]) == 1 else "split"}" data-iou="{c["iou"]}">{inner}</g>')
        for sid in d['unmatched']:
            comps = rows[sid]['chosen']['comps'] if sid in demoted else unmatched[sid][1]
            inner = ''.join(comp_xml(f, k, fo, fill, stroke) for k in comps if f.geom_of([k]).area >= MIN_COMP_AREA)
            segs_specks += sum(geom.segments(comp_xml(f, k, fo, fill, stroke)) for k in comps if f.geom_of([k]).area < MIN_COMP_AREA)
            st = 'failed-after-simplification' if sid in demoted else rows[sid]['status']
            groups.append(f'<g data-role="unmatched" data-keep="" class="unchecked" data-status="{st}" data-nearest="{sid}">{inner}</g>')
        Wc, Hc = f.canvas
        sx, _, _, sy, tx, ty = f.m
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {Wc:g} {Hc:g}" data-view="{view}" data-system="{kind}" data-source="{fid}">'
               f'<title>{title(f)}</title><desc>Drawn by F13 Espresso from an orthographic render of BodyParts3D 4.0 meshes; parts named from the reference by overlap '
               f'and checked by script. {LIB}. Placement on the frame: matrix({sx:.6f} 0 0 {sy:.6f} {tx:.4f} {ty:.4f}).</desc>' + ''.join(groups) + '</svg>')
        open(f'{M}/atlas/{fo}.svg', 'w').write(svg)
        out[fo] = dict(fig=fid, named=d['named'], unmatched=d['unmatched'], parents=[p for p in parents if parents[p]['host'] == fid and p not in demoted_parents],
                       segments=geom.segments(svg), segmentsUnsimplifiedUnions=segs_raw, segmentsUnions=segs_union_after, segmentsSpecksDropped=segs_specks,
                       segmentsBefore=geom.segments(svg) - segs_union_after + segs_raw + segs_specks, bytes=len(svg))
    return out


def reread(fo, m):
    """Named groups of a shipped file -> {part id: geometry on the frame} (parents: their fill path)."""
    svg = open(f'{M}/atlas/{fo}.svg').read()
    out = {}
    for mm in re.finditer(r'(<g data-part="([^"]+)"[^>]*>)(.*?)(?=<g data-part=|<g data-role=|</svg>)', svg, re.S):
        pid, union, inner = mm.group(2), 'data-status="union"' in mm.group(1), mm.group(3)
        if union:
            d = re.search(r'fill-rule="evenodd" d="([^"]*)"', inner).group(1)
            out[pid] = geom.evenodd_geom(geom.to_frame(geom.parse_rings(d), m))
        else:
            parts = [geom.nonzero_geom(geom.to_frame(geom.parse_rings(d), m)) for comp in re.findall(r'<g id="[^"]+-c\d+"[^>]*>(.*?)</g>', inner, re.S)
                     for d in [' '.join(re.findall(r'\sd="([^"]+)"', comp))]]
            out[pid] = unary_union(parts) if parts else Polygon()
    return out


def run(kind, view, figs, refs, meta, home, file_id, fill_of, title, group_of, report_name, extra=None):
    os.makedirs(f'{M}/atlas', exist_ok=True)
    prefix = file_id(None)
    for old in glob.glob(f'{M}/atlas/{prefix}*.svg'):
        os.replace(old, f'{M}/tmp/old-' + os.path.basename(old))
    rows, named_geom, unmatched, parents, overlaps = build(kind, view, figs, refs, meta, home, file_id, fill_of, group_of, title)
    demoted, demoted_parents = set(), set()
    for p in parents.values():
        if not p['ok']: demoted_parents.add(p['id'])
    for it in range(3):
        files = write_files(kind, view, figs, rows, unmatched, parents, meta, refs, file_id, fill_of, demoted, demoted_parents, title)
        final = {}
        new_fail = False
        for fo, d in files.items():
            g = reread(fo, figs[d['fig']].m)
            for sid in d['named']:
                s = geom.score(refs[sid], g[sid], figs[d['fig']].res)
                final[sid] = s
                if not s['ok']:
                    demoted.add(sid); new_fail = True
            for pid in d['parents']:
                p = parents[pid]
                s = geom.score(p['refgeom'], g[pid], p['res'])
                final[pid] = s
                if not s['ok']:
                    demoted_parents.add(pid); new_fail = True
        if not new_fail:
            break
    # per-file state over what it contributes (named, unmatched shipped, and structures homed there without shapes)
    contributes = {}
    fid_to_fo = {d['fig']: fo for fo, d in files.items()}
    orphans = []
    for sid, r in rows.items():
        fo = fid_to_fo.get(r['home'])
        if not fo:  # its home drawing ships nothing: count it in a shipped file of a drawing that had it in its reference
            fo = next((fid_to_fo[f] for f in sorted(figs) if f in fid_to_fo and sid in figs[f].rows), None)
        if not fo:  # none of its drawings ships anything: the shipped file holding most of its region group's named parts
            same = collections.Counter(fid_to_fo[rows[o]['chosen']['fig']] for o in rows if rows[o]['status'] == 'matched' and o not in demoted
                                       and group_of(o) == group_of(sid) and rows[o]['chosen']['fig'] in fid_to_fo)
            fo = same.most_common(1)[0][0] if same else None
        if fo: contributes.setdefault(fo, []).append(sid)
        else: orphans.append(sid)
    accounted = [s for v in contributes.values() for s in v]
    assert len(accounted) == len(set(accounted)) and set(accounted) | set(orphans) == set(rows), 'every structure in exactly one file'
    total_px = {sid: refs[sid].area for sid in refs}
    states = {}
    for fo, sids in contributes.items():
        ok = [s for s in sids if rows[s]['status'] == 'matched' and s not in demoted]
        bad = [s for s in sids if s not in ok]
        tot = sum(total_px[s] for s in sids) or 1
        big_bad = [s for s in bad if total_px[s] / tot >= SLIVER]
        state = 'passed' if not bad else 'passed except slivers' if (not big_bad and len(ok) / len(sids) >= 0.8) else 'unchecked'
        states[fo] = dict(state=state, contributes=sids, matched=ok, notDrawn=[dict(id=s, status=('failed-after-simplification' if s in demoted else rows[s]['status']),
                          shareOfTile=round(total_px[s] / tot, 4)) for s in bad])
    for fo in files:
        files[fo].update(states.get(fo, dict(state='unchecked', contributes=[], matched=[], notDrawn=[])))
    per = []
    for sid, r in sorted(rows.items()):
        c = r.get('chosen')
        matched = r['status'] == 'matched' and sid not in demoted
        per.append(dict(id=sid, name=meta[sid]['name'], fma=meta[sid].get('fma'), side=meta[sid]['side'], status='matched' if matched else ('failed-after-simplification' if sid in demoted else r['status']),
                        file=fid_to_fo.get(c['fig']) if c and matched else None, drawing=c['fig'] if c else None, pruned=c['pruned'] if c else None,
                        candidates=r['candidates'], drawings=r['drawings'], tileScore={k: c[k] for k in ('iou', 'edge_p95', 'centroid_dist', 'res')} if c else None,
                        shipped=final.get(sid), area=round(refs[sid].area, 2), group=group_of(sid), unmatchedShipped=r.get('unmatchedShipped')))
    par = [dict(id=p['id'], name=p['name'], fma=p['fma'], children=p['children'], visibleChildren=p['visibleChildren'], named=p['id'] not in demoted_parents,
                file=fid_to_fo.get(p['host']), assembled={k: p[k] for k in ('iou', 'edge_p95', 'centroid_dist', 'ok')}, shipped=final.get(p['id']),
                group=group_of(p['children'][0])) for p in parents.values()]
    rep = dict(kind=kind, view=view, structures=len(rows), matched=sum(1 for x in per if x['status'] == 'matched'), files=files, per_structure=per, parents=par,
               overlaps=overlaps, orphans=orphans, simplification=f'unions: written as one filled and stroked path (before: a fill path plus a rim path), Douglas-Peucker {TOL} frame units; F13 shapes kept as F13 drew them (cubic curves), specks under {MIN_COMP_AREA} units^2 dropped',
               segments=sum(d['segments'] for d in files.values()), segmentsBefore=sum(d['segmentsBefore'] for d in files.values()), **(extra or {}))
    json.dump(rep, open(f'{M}/atlas/{report_name}.json', 'w'), indent=1, default=float)
    print(json.dumps(dict(kind=kind, view=view, structures=rep['structures'], matched=rep['matched'], parents=sum(1 for p in par if p['named']), files=len(files),
                          states={s: sum(1 for d in files.values() if d['state'] == s) for s in ('passed', 'passed except slivers', 'unchecked')},
                          overlaps=len(overlaps), segments=rep['segments'], demoted=sorted(demoted))))
    return rep


# ---------------- the two collections ----------------
def tiles(view):
    plan = json.load(open(f'{M}/tiles/plan-{view}.json'))
    owner = {sid: tid for tid, t in plan.items() for sid in t['owned']}
    refs, meta = {}, {}
    w = {p['id']: p for p in json.load(open(f'{M}/tiles/wbuf-{view}.json'))['parts']}
    for tid, t in plan.items():
        gp = f'{M}/tiles/mt-{tid}-{view}-3-fine-muscles.svg'
        if not os.path.exists(gp): continue
        g = ref_groups(gp)
        for sid in t['owned']:
            if sid in g:
                refs[sid] = g[sid]; meta[sid] = dict(name=w[sid]['name'], fma=w[sid]['fma'], side=w[sid]['side'])
    figs = {}
    for jp in sorted(glob.glob(f'{M}/figs/mi-*.json')):
        if jp.endswith('.prebound.json'): continue
        fid = os.path.basename(jp)[:-5]
        rep = json.load(open(jp))
        if rep['view'] != view: continue
        figs[fid] = Fig(fid)
    def tile_of(fid):
        return re.match(r'.*/mt-(.+)-(front|back)-3-fine-muscles$', figs[fid].rep['reference']).group(1)
    home = {}
    for sid, tid in owner.items():  # the first-pass drawing of its tile (flat whole, else line whole)
        for fid in (f'mi-{tid}-{view}-flat', f'mi-{tid}-{view}'):
            if fid in figs: home[sid] = fid; break
    refs = {s: g for s, g in refs.items() if s in owner}
    file_id = lambda f: f'muscles-{view}-' if f is None else 'muscles-' + view + '-' + re.sub(rf'^mi-|-{view}', '', f.id).replace('.', '-')
    fill_of = lambda f: (FILL, STROKE)
    title = lambda f: f'Muscles, {view} view, from F13 drawing {f.id}'
    group_of = lambda sid: 'muscles-' + plan[owner[sid]]['region']
    return run('muscles', view, figs, refs, meta, home, file_id, fill_of, title, group_of, f'assembly-muscles-{view}',
               extra=dict(tileOf={fid: tile_of(fid) for fid in figs}))


def layers(region, view, k):
    """One depth-layer figure set: region, view, layer k (structures of that peel, as run_layer.py keeps them)."""
    sys.path.insert(0, f'{M}/tools')
    from run_layer import LAYERS, owned, V2
    ids = owned(region, view, k)
    side = json.load(open(f'{V2}/refs/physio/{region}-{view}-3-fine-muscles-{LAYERS[k]}.json'))
    st = {s['id']: s for s in side['structures']}
    g = ref_groups(f'{V2}/svg/physio/{region}-{view}-3-fine-muscles-{LAYERS[k]}.svg')
    refs = {sid: g[sid] for sid in ids if sid in g}
    meta = {sid: dict(name=st[sid]['name'], fma=st[sid].get('fma'), side=st[sid].get('side'), depthLayer=st[sid].get('depthLayer')) for sid in refs}
    figs = {}
    for jp in sorted(glob.glob(f'{M}/figs/ml-{region}-{view}-{k}*.json')):
        if jp.endswith('.prebound.json'): continue
        fid = os.path.basename(jp)[:-5]
        if not re.match(rf'ml-{region}-{view}-{k}(-s\d+|-solo-[a-z0-9-]+?)?(-flat)?$', fid): continue
        figs[fid] = Fig(fid)
    home = {sid: next((f for f in (f'ml-{region}-{view}-{k}-flat', f'ml-{region}-{view}-{k}') if f in figs), None) for sid in refs}
    short = {'right-shoulder': 'shoulder', 'lumbar-spine-sacrum': 'lumbar', 'right-hip': 'hip', 'right-knee': 'knee'}[region]
    file_id = lambda f: f'layer{k}-{short}-{view}-' if f is None else f'layer{k}-{short}-{view}-' + (re.sub(rf'^ml-{region}-{view}-{k}-?', '', f.id) or 'line')
    fill_of = lambda f: LAYER_FILL[k]
    title = lambda f: f'Muscles of the {region.replace("-", " ")}, {LAYERS[k]} layer, {view} view, from F13 drawing {f.id}'
    group_of = lambda sid: f'muscles-layer-{k}-{short}'
    return run(f'muscles-layer-{k}', view, figs, refs, meta, home, file_id, fill_of, title, group_of, f'assembly-layer{k}-{short}-{view}',
               extra=dict(region=region, layer=k, layerName=LAYERS[k], reference=f'data/out/v2/refs/physio/{region}-{view}-3-fine-muscles-{LAYERS[k]}'))


if __name__ == '__main__':
    if sys.argv[1] == 'tiles':
        tiles(sys.argv[2])
    elif sys.argv[1] == 'layers':
        for reg in (sys.argv[2:3] or ['right-shoulder', 'lumbar-spine-sacrum', 'right-hip', 'right-knee']):
            for view in (sys.argv[3:4] or ['front', 'back']):
                for k in (1, 2, 3):
                    if glob.glob(f'{M}/figs/ml-{reg}-{view}-{k}*.json'):
                        layers(reg, view, k)
