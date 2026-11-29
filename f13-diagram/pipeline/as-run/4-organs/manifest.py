"""Write atlas/manifest.fragment.json (f13-atlas/0.1 with the tellmed-build extensions, only this agent's entries) from the
stitch reports atlas/<layer>-<view>.json.  python -I -B manifest.py"""
import glob, json, os, re, sys
O = os.path.expandvars('$ATLAS_WORK/organs')
sys.path.insert(0, os.path.join(O, 'tools'))
from lod import lod_of, UNIONS, UNION_REGION, GROUPS, union_of

A = f'{O}/atlas'
REPORTS = [json.load(open(p)) for p in sorted(glob.glob(f'{A}/*-front.json') + glob.glob(f'{A}/*-back.json'))]
SYSTEM = {'organs': 'organs', 'organs-deep': 'organs-deep', 'vessels': 'vessels'}


def fma(f):
    return ('FMA:' + f[3:]) if f and f.startswith('FMA') and not f.startswith('FMA:') else f


# a union node exists when it passed in some view; its children are sub-parts of it only then
union_ok = {u for r in REPORTS for u, v in r['unions'].items() if v['matched']}
union_any = {u for r in REPORTS for u, v in r['unions'].items() if v['children']}
figures, summary = [], []
for r in REPORTS:
    layer, view = r['layer'], r['view']
    for fid, f in r['files'].items():
        t = f['tile']
        if t == 'unions':
            tile = dict(state='passed', checked=True)
            parts = []
            for u in f['parts']:
                spec = UNIONS[u]
                parts.append(dict(id=u, name=spec['en'], nameDe=spec['de'], parent=UNION_REGION[u], level='part', fma=fma(spec['fma']),
                                  status='union of its parts', children=r['unions'][u]['children'], iou=r['unions'][u]['iou'],
                                  edgeP95=r['unions'][u]['edge_p95'], centroid=r['unions'][u]['centroid']))
            checked = not fid.endswith('-unchecked')
            if not checked:
                tile = dict(state='unchecked', checked=False)
                parts = []
                for u, v in r['unions'].items():
                    if v['children'] and not v['matched']:
                        spec = UNIONS[u]
                        parts.append(dict(id=u, name=spec['en'], nameDe=spec['de'], parent=UNION_REGION[u], level='part', fma=fma(spec['fma']),
                                          status='union failed the rule', children=v['children'], iou=v['iou'], edgeP95=v['edge_p95'], centroid=v['centroid']))
            figures.append(dict(id=fid, file=f'{fid}.svg', level='system', system=SYSTEM[layer], view=view, tile='unions', matrix=[1, 0, 0, 1, 0, 0],
                                checked=checked, state=tile['state'], kind='union', mirrored=False, segments=f['segments'],
                                note=('Whole organs as the union of their drawn parts (closed by 0.5 units), scored as one shape against the '
                                      'reference union' + ('' if checked else '; these unions failed the rule'))))
            figures[-1]['parts'] = parts
            continue
        tile = r['tiles'][t]
        rows = {x['id']: x for x in tile['rows']}
        parts = []
        for sid in f['parts']:
            m = r['meta'][sid]
            multi = r['structures'].get(sid)
            if multi and not multi['matched']:
                continue  # a vessel cut by windows whose pieces do not pass as one shape: left unnamed (see stitch)
            level, parent = lod_of(sid, layer, m.get('organGroup'), m.get('centre'))
            u = union_of(sid)
            if u and u not in union_ok and u not in union_any:
                level, parent = 'part', UNION_REGION.get(u, parent)
            row = rows[sid]
            p = dict(id=sid, name=m['name'], parent=parent, level=level, fma=fma(m['fma']), status=row['status'], iou=row['iou'])
            if sid.startswith('hepatovenous-segment'):
                p['labelFrom'] = None  # drawn, but not labelled by default: the dataset's segment layout is doubtful (REPORT.md §2)
            if m.get('renamedFrom'):
                p['renamedFrom'] = m['renamedFrom']
            if multi:
                p['union'] = {k: multi[k] for k in ('pieces', 'iou', 'edge_p95', 'centroid', 'matched')}
            parts.append(p)
        base = tile['files'][0] if tile['files'] else None
        notdrawn = [dict(id=x['id'], status=x['status'], shareOfTile=x['share']) for x in tile['failing']] if fid == f'{layer}-{view}-{t}' or fid == f'{layer}-{view}-{t}-flat' else []
        figures.append(dict(id=fid, file=f'{fid}.svg', level='system', system=SYSTEM[layer], view=view, tile=t, matrix=f['matrix'],
                            checked=tile['checked'], state=tile['state'], matched=tile['matched'], structures=tile['structures'],
                            pxPerUnitSent=tile['pxPerUnitSent'], style=f['style'], mirrored=False, segments=f['segments'],
                            note=f'F13 tile {t} ({f["style"]}): {tile["matched"]} of {tile["structures"]} structures drawn in place and named from the reference; {tile["state"]}',
                            notDrawn=notdrawn, parts=parts))
groups = [dict(id=g['id'], parent=g['parent'], level='group', en=g['en'], de=g['de']) for g in GROUPS]
doc = {
    'format': 'f13-atlas/0.1',
    'extensions': 'tellmed-build/0.1: checked, tile, groups, replaces, parts[].level, kind union; fragment: only organs, organs-deep, vessels',
    'fragment': 'organs agent, 29 Nov 2026: merge into the atlas manifest (groups, figures, replaces, layers)',
    'frame': [-101.2, 0, 202.4, 481.2],
    'pose': 'BodyParts3D 4.0, one adult male, frame scale 0.279853 units per mm, crown at y 0, soles at y 481.2',
    'replaces': ['organs', 'vessels'],
    'layers': {'organs-deep': 'Organs, deep layer (front view): kidneys, adrenals, pancreas, duodenum, ureters, oesophagus and airways behind the heart and the gut'},
    'licence': 'BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International',
    'sources': ['BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International (https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html)',
                'Drawings: F13 Espresso, from renders of that dataset'],
    'passRule': ('passed: every reference structure is drawn by shapes that overlap it at IoU 0.5 or more (exact or split), whose outline lies within 3 '
                 'frame units of the reference outline (p95 over the drawn outline points) and whose centroid lies within 2 frame units of the reference '
                 'centroid. passed except slivers: every structure covering at least 0.5 % of the tile is, and at least 80 % of all its structures are. '
                 'A vessel cut by tile windows, and a whole organ drawn as the union of its parts, must also pass as one shape against the reference. '
                 'Anything else is unchecked and shown with a dashed frame.'),
    'groups': groups,
    'figures': figures,
}
json.dump(doc, open(f'{A}/manifest.fragment.json', 'w'), indent=1)
print(len(figures), 'figures,', sum(len(f['parts']) for f in figures), 'part entries')
