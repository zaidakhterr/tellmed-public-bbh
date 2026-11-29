"""Markdown tables for REPORT.md from the stitch reports, the inventory and requests.jsonl.  python -I -B tables.py > tmp/tables.md"""
import glob, json, os, re, collections
O = os.path.expandvars('$ATLAS_WORK/organs')
A = f'{O}/atlas'
inv = json.load(open(f'{O}/inventory.json'))
man = json.load(open(f'{A}/manifest.fragment.json'))
reps = {f"{r['layer']}-{r['view']}": r for r in (json.load(open(p)) for p in sorted(glob.glob(f'{A}/*-front.json') + glob.glob(f'{A}/*-back.json')))}
whole = {}
for k in reps:
    lay, view = k.rsplit('-', 1)
    whole[k] = len(json.load(open(f'{O}/refs/{lay}/whole-{view}-{lay}.json'))['structures'])
tot_organs = sum(v['concepts'] for v in inv['organs'].values())
tot_vessels = inv['vessels']['artery']['concepts'] + inv['vessels']['vein']['concepts']
print('| Layer, view | In the dataset | Visible | In a tile | Drawn and named | Tiles passed / except slivers / unchecked |')
print('| --- | ---: | ---: | ---: | ---: | --- |')
for k, r in reps.items():
    rows = [x for t in r['tiles'].values() for x in t['rows']]
    ids = {x['id'] for x in rows}
    named = {x['id'] for x in rows if x['file'] and r['structures'].get(x['id'], {}).get('matched', True)}
    st = collections.Counter(t['state'] for t in r['tiles'].values())
    total = tot_vessels if k.startswith('vessels') else tot_organs
    print(f"| {k} | {total} | {whole[k]} | {len(ids)} | **{len(named)}** | {st['passed']} / {st['passed except slivers']} / {st['unchecked']} |")
print()
for k, r in reps.items():
    print(f'**{k}**\n')
    print('| Tile | px per unit sent | Matched / structures | State | Drawings used | Failing (share of tile ≥ 0.2 %) |')
    print('| --- | ---: | ---: | --- | --- | --- |')
    for t, x in r['tiles'].items():
        fails = ', '.join(f"{f['id']} ({f['status']})" for f in x['failing'] if f['share'] >= 0.002)
        used = ', '.join(re.sub(r'^.*?-' + re.escape(t), t, u) for u in x['files'])
        print(f"| {t} | {x['pxPerUnitSent']} | {x['matched']} / {x['structures']} | {x['state']} | {used} | {fails or '–'} |")
    if r['unions']:
        print('\n| Whole organ (union) | Parts drawn / visible | IoU | Edge p95 | Centroid | Passes |')
        print('| --- | ---: | ---: | ---: | ---: | --- |')
        for u, v in r['unions'].items():
            print(f"| {u} | {len(v['children'])} / {len(v['childrenVisible'])} | {v['iou']} | {v['edge_p95']} | {v['centroid']} | {'yes' if v['matched'] else '**no**'} |")
    if r['structures']:
        m = r['structures']
        print(f"\nStructures cut by tile windows: {len(m)}; passing as one shape: {sum(1 for v in m.values() if v['matched'])}.")
    print()
seg = collections.Counter()
for f in man['figures']:
    seg[(f['system'], f['view'])] += f['segments']
print('| System, view | Files | Path segments (after simplifying) |')
print('| --- | ---: | ---: |')
for (s, v), n in sorted(seg.items()):
    print(f"| {s}, {v} | {sum(1 for f in man['figures'] if f['system'] == s and f['view'] == v)} | {n} |")
reqs = [json.loads(l) for l in open(f'{O}/requests.jsonl')]
http = [r for r in reqs if 'status' in r]
print(f"\nRequests: {len(http)} HTTP requests, statuses {dict(collections.Counter(r['status'] for r in http))}; retries {sum(1 for r in reqs if 'retry' in r)}")
