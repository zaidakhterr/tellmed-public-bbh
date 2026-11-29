"""Numbers for REPORT.md, from the shipped atlas (atlas/assembly-*.json, the fragment, denominators, requests, shots).
python -I -B tables.py -> prints markdown tables; writes atlas/summary.json"""
import json, glob, os, re, collections
M = os.path.expandvars('$ATLAS_WORK/muscles')
den = json.load(open(f'{M}/atlas/denominators.json'))
frag = json.load(open(f'{M}/atlas/manifest.fragment.json'))
out = {}
print('## Totals per view\n')
print('| View | Drawn before (atlas2, re-mapped) | Drawn now | Visible ≥ 1 unit² | Any visible pixel | In the dataset |')
print('| --- | ---: | ---: | ---: | ---: | ---: |')
for v in ('front', 'back'):
    r = json.load(open(f'{M}/atlas/assembly-muscles-{v}.json'))
    w = {p['id']: p for p in json.load(open(f'{M}/tiles/wbuf-{v}.json'))['parts']}
    vis = {i for i, p in w.items() if p['category'] in ('muscle', 'ligament') and p['px'] and p['area'] >= 1.0}
    anyp = {i for i, p in w.items() if p['category'] in ('muscle', 'ligament') and p['px']}
    m = {x['id'] for x in r['per_structure'] if x['status'] == 'matched'}
    d = den[v]
    out[v] = dict(matched=len(m), matchedVisible=len(m & vis), visible=len(vis), anyPixel=len(anyp), total=d['total'], before=d['drawnBeforeOfVisible'])
    print(f"| {v} | {d['drawnBeforeOfVisible']} / {d['visible']} ({d['drawnBefore']} named in all) | **{len(m & vis)} / {len(vis)}** ({len(m)} named in all) | {len(vis)} | {len(m & anyp)} / {len(anyp)} | {len(m)} / {d['total']} |")
print('\n## Files per view (muscles)\n')
for v in ('front', 'back'):
    fs = [f for f in frag['figures'] if f['system'] == 'muscles' and f['view'] == v]
    c = collections.Counter(f['state'] for f in fs)
    print(f'- {v}: {len(fs)} files: ' + ', '.join(f'{k} {c[k]}' for k in ('passed', 'passed except slivers', 'unchecked')))
print('\n## Per tile\n')
print('| View | Tile | px/unit | Parts (≥ 0.5 u²) | Named | Drawings | Not drawn (≥ 1 u²) |')
print('| --- | --- | ---: | ---: | ---: | ---: | --- |')
tiles = []
for v in ('front', 'back'):
    plan = json.load(open(f'{M}/tiles/plan-{v}.json'))
    r = json.load(open(f'{M}/atlas/assembly-muscles-{v}.json'))
    st = {x['id']: x for x in r['per_structure']}
    drawings = collections.Counter(t for f, t in r['tileOf'].items())
    for tid, t in plan.items():
        own = [s for s in t['owned'] if s in st]
        ok = [s for s in own if st[s]['status'] == 'matched']
        bad = [f"{s} ({st[s]['status']})" for s in own if st[s]['status'] != 'matched' and st[s]['area'] >= 1.0]
        tiles.append(dict(view=v, tile=tid, ppu=t['pxPerUnit'], parts=len(t['owned']), named=len(ok), drawings=drawings.get(tid, 0), notDrawn=bad, skip=t.get('skip')))
        print(f"| {v} | {tid} | {t['pxPerUnit']} | {len(t['owned'])} | {len(ok)} | {drawings.get(tid, 0)} | {', '.join(bad) or '–'}{' (' + t['skip'] + ')' if t.get('skip') else ''} |")
out['tiles'] = tiles
print('\n## Depth layers\n')
print('| Region | View | Layer | Structures | Named | Files (state) |')
print('| --- | --- | --- | ---: | ---: | --- |')
lay = []
for p in sorted(glob.glob(f'{M}/atlas/assembly-layer*.json')):
    r = json.load(open(p))
    st = '; '.join(f"{k}: {d['state']}" for k, d in r['files'].items())
    bad = [x['id'] for x in r['per_structure'] if x['status'] != 'matched']
    lay.append(dict(region=r['region'], view=r['view'], layer=r['layer'], structures=r['structures'], matched=r['matched'], files={k: d['state'] for k, d in r['files'].items()}, notDrawn=bad))
    print(f"| {r['region']} | {r['view']} | {r['layer']} {r['layerName']} | {r['structures']} | {r['matched']} | {st} |")
out['layers'] = lay
print('\n## Heads (third level)\n')
print('| Muscle | View / figure | Heads named / visible | Parent IoU, edge p95, centroid (shipped) |')
print('| --- | --- | --- | --- |')
for p in sorted(glob.glob(f'{M}/atlas/assembly-*.json')):
    r = json.load(open(p))
    for q in r['parents']:
        s = q['shipped'] or {}
        print(f"| {q['name']} | {os.path.basename(p)[9:-5]} | {len(q['children'])} / {len(q['visibleChildren'])}: {', '.join(c.split('-of-')[0].replace('left-', '').replace('right-', '') for c in q['children'])} | "
              f"{s.get('iou')}, {s.get('edge_p95')}, {s.get('centroid_dist')}{'' if q['named'] else ' (not named)'} |")
print('\n## Segments\n')
print('| Collection | Files | Segments before simplification | Shipped |')
print('| --- | ---: | ---: | ---: |')
seg = {}
for p in sorted(glob.glob(f'{M}/atlas/assembly-*.json')):
    r = json.load(open(p))
    k = 'muscles ' + r['view'] if r['kind'] == 'muscles' else f"layers {r['view']}"
    a = seg.setdefault(k, [0, 0, 0])
    a[0] += len(r['files']); a[1] += r.get('segmentsBefore', 0); a[2] += r['segments']
for k, (n, b, s) in seg.items():
    print(f'| {k} | {n} | {b} | {s} |')
out['segments'] = seg
req = [json.loads(l) for l in open(f'{M}/requests.jsonl')]
http = [x for x in req if x.get('http')]
c = collections.Counter(x['status'] for x in http)
kinds = collections.Counter(('key check' if x['slug'] == 'models' else 'layers' if x['slug'].startswith('i-ml-') else 'sternum' if x['slug'].startswith('i-mx-') else 'tiles') for x in http)
print(f'\n## Requests\n\n{len(http)} HTTP requests: ' + ', '.join(f'{k}: {v}' for k, v in sorted(c.items(), key=lambda kv: str(kv[0]))) + '; by kind: ' + ', '.join(f'{k} {v}' for k, v in kinds.items()))
out['requests'] = dict(total=len(http), status=dict(c), kinds=dict(kinds))
json.dump(out, open(f'{M}/atlas/summary.json', 'w'), indent=1, default=str)
