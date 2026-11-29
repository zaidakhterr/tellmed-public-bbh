"""Left/right check on every named part of the chosen figures (front: patient's right at x < 0; back: x > 0)."""
import json, os
A2 = os.path.expandvars('$ATLAS_WORK/f13/atlas2'); B = os.path.expandvars('$ATLAS_WORK/build2')
PAIRS = [('first-metacarpal-bone', 'fifth-metacarpal-bone'), ('radius', 'ulna'), ('fibula', 'tibia'), ('scaphoid', 'pisiform'),
         ('fifth-metatarsal-bone', 'first-metatarsal-bone'), ('vastus-lateralis', 'vastus-medialis'), ('long-head-of-biceps-femoris', 'semitendinosus')]
out, bad, n = [], [], 0
for system in ('skeleton', 'muscles'):
    for view in ('front', 'back'):
        p = f'{A2}/{system}-{view}.json'
        if not os.path.exists(p):
            continue
        st = json.load(open(p))
        cent = {}
        for t in st['tiles']:
            if not t.get('drawn'):
                continue
            rep = json.load(open(f'{B}/tilefigs/{t["figure"]}.json'))
            for r in rep['per_structure']:
                if r['status'] in ('exact', 'split') and r['drawn_centroid']:
                    cent[r['id']] = r['drawn_centroid']
        for sid, (x, y) in cent.items():
            side = 'right' if sid.startswith('right-') else 'left' if sid.startswith('left-') else None
            if not side or abs(x) < 3:
                continue
            n += 1
            want_neg = (side == 'right') == (view == 'front')
            if (x < 0) != want_neg:
                bad.append((system, view, sid, round(x, 1)))
        for lat, med in PAIRS:
            for side in ('right', 'left'):
                a, b = cent.get(f'{side}-{lat}'), cent.get(f'{side}-{med}')
                if not a or not b:
                    continue
                # lateral = farther from the midline
                ok = abs(a[0]) > abs(b[0])
                out.append(dict(system=system, view=view, pair=f'{side} {lat} lateral of {med}', lateral_x=a[0], medial_x=b[0], ok=ok))
# the region maps and the shoulder layers (the figures as chosen in the manifest)
man = json.load(open(f'{A2}/manifest.json'))
for f in man['figures']:
    if f['system'] in ('skeleton', 'muscles'):
        continue
    if f['system'] == 'body':
        rep = json.load(open(f'{B}/tilefigs/body-regions-{f["view"]}.json'))
    else:
        layer = f['tile'].split('-')[-1]
        cands = [x for x in (f'shoulder-r-{f["view"]}-{layer}', f'shoulder-r-{f["view"]}-{layer}-flat') if os.path.exists(f'{B}/layerfigs/{x}.json')]
        rep = next(json.load(open(f'{B}/layerfigs/{x}.json')) for x in cands if json.load(open(f'{B}/layerfigs/{x}.json'))['style'] == f['style'])
    for r in rep['per_structure']:
        if r['status'] not in ('exact', 'split') or not r['drawn_centroid']:
            continue
        sid, (x, y) = r['id'], r['drawn_centroid']
        side = 'right' if sid.startswith('right-') else 'left' if sid.startswith('left-') else None
        if not side or abs(x) < 3:
            continue
        n += 1
        if (x < 0) != ((side == 'right') == (f['view'] == 'front')):
            bad.append((f['id'], sid, round(x, 1)))
json.dump(dict(parts_checked=n, wrong_side=bad, pairs=out), open(f'{B}/sides.json', 'w'), indent=1)
print('parts checked', n, 'wrong side', bad)
for o in out:
    print(('OK ' if o['ok'] else 'BAD'), o['system'], o['view'], o['pair'], o['lateral_x'], o['medial_x'])
