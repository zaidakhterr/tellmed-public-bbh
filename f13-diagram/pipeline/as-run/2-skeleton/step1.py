"""Step 1 summary: which manifest figures changed state, and why (the bound itself, or the stitcher choosing another
alternative of the same tile under the new scores); which would flip under a symmetric edge reading; and a check that
no checked figure holds a structure beyond the bound (skeleton, muscles, shoulder layers, body regions)."""
import json, os, sys
H = os.path.expandvars('$ATLAS_WORK'); B2 = f'{H}/build2'
prev = {f['id']: f for f in json.load(open(f'{H}/f13/atlas2-prev/manifest.json'))['figures']}
now = {f['id']: f for f in json.load(open(f'{H}/f13/atlas2/manifest.json'))['figures']}
def src(f):
    if f['system'] in ('skeleton', 'muscles'):
        st = json.load(open(f'{H}/f13/atlas2/{f["system"]}-{f["view"]}.json'))
        return f'{B2}/tilefigs/' + [t['figure'] for t in st['tiles'] if t['tile'] == f['tile']][0]
    if f['id'].startswith('body-regions'):
        return f'{B2}/tilefigs/{f["id"]}'
    layer = 'intermediate' if f['system'] == 'shoulder-2' else 'deep'
    c = [p for p in (f'{B2}/layerfigs/shoulder-r-{f["view"]}-{layer}', f'{B2}/layerfigs/shoulder-r-{f["view"]}-{layer}-flat') if os.path.exists(p + '.json')]
    return max(c, key=lambda p: (json.load(open(p + '.json'))['pass_except_slivers'], sum(json.load(open(p + '.json'))['counts'][k] for k in ('exact', 'split'))))
prev_fig = {}
for v in ('front', 'back'):
    for s in ('skeleton', 'muscles'):
        for t in json.load(open(f'{H}/f13/atlas2-prev/{s}-{v}.json'))['tiles']:
            prev_fig[f'{s}-{v}-{t["tile"]}'] = t.get('figure')
changes = []
for k in sorted(set(prev) | set(now)):
    a, b = prev.get(k), now.get(k)
    if a and b and a['state'] == b['state']:
        continue
    why = 'bound' if a and b else 'stitcher chose sets / whole tile differently under the new scores'
    changes.append(dict(id=k, before=a and a['state'], after=b and b['state'], matchedBefore=a and a['matched'], matchedAfter=b and b['matched'],
                        structures=(a or b)['structures'], why=why))
held, sym_flip, worst = [], [], {}
for k, f in now.items():
    rep = json.load(open(src(f) + '.json'))
    if f['system'] in ('skeleton', 'muscles'):  # only what the tile draws in the stitched atlas
        st = json.load(open(f'{H}/f13/atlas2/{f["system"]}-{f["view"]}.json'))
        t = next(t for t in st['tiles'] if t['tile'] == f['tile'])
        if t.get('contributes') is not None:
            rep = dict(rep, per_structure=[s for s in rep['per_structure'] if s['id'] in set(t['contributes'])])
    named = [s for s in rep['per_structure'] if s['status'] in ('exact', 'split')]
    if f['checked']:
        held += [(k, s['id']) for s in rep['per_structure'] if s['status'] == 'misplaced']
        held += [(k, s['id'], 'beyond') for s in named if not s.get('bound', True) or s.get('edge_p95', 0) > 3 or s.get('centroid_dist', 0) > 2]
        if named:
            worst[k] = dict(edge=max(s['edge_p95'] for s in named), centroid=max(s['centroid_dist'] for s in named))
    sym_bad = [s['id'] for s in named if s.get('edge_p95_symmetric', 0) > 3]
    if sym_bad and f['checked']:
        sym_flip.append(dict(id=k, structures=sym_bad, shares=[s['share_of_figure'] for s in named if s['id'] in sym_bad]))
out = dict(changes=changes, checkedHoldBeyondBound=held, wouldFlipUnderSymmetric=sym_flip,
           worstInChecked=dict(edge=max(worst.items(), key=lambda w: w[1]['edge']), centroid=max(worst.items(), key=lambda w: w[1]['centroid'])),
           counts=dict(prev={s: sum(1 for f in prev.values() if f['state'] == s) for s in ('passed', 'passed except slivers', 'unchecked')},
                       now={s: sum(1 for f in now.values() if f['state'] == s) for s in ('passed', 'passed except slivers', 'unchecked')}))
json.dump(out, open(f'{B2}/' + (sys.argv[1] if len(sys.argv) > 1 else 'step1.json'), 'w'), indent=1)
for c in changes: print(c)
print('held beyond bound in checked figures:', held)
print('would flip under symmetric:', [(x['id'], x['structures']) for x in sym_flip])
print(out['worstInChecked'], out['counts'])
