"""Tables for build/REPORT.md from the manifest and reports."""
import json, os
A2 = os.path.expandvars('$ATLAS_WORK/f13/atlas2'); B = os.path.expandvars('$ATLAS_WORK/build2')
man = json.load(open(f'{A2}/manifest.json'))
out = []
out.append('| Figure (file in `f13/atlas2/`) | Style | Matched / structures | Exact | Split | Merged | Weak | Missing | Edge p95 (u) | Result |')
out.append('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |')
for f in man['figures']:
    c = f['counts']; n = sum(c.values())
    big = ', '.join(r['id'] for r in f.get('notDrawn', []) if (r.get('shareOfTile') or 0) >= 0.005)[:160]
    res = {'passed': '**passed**', 'passed except slivers': 'passed except slivers'}.get(f['state']) or ('UNCHECKED: ' + (big or f"only {f['matched']} of {f['structures']} matched, the rest slivers"))
    out.append(f"| {f['file'].replace('.svg', '')} | {f.get('style', 'line')} | {f['matched']} / {n} | {c['exact']} | {c['split']} | {c['merged']} | {c['weak']} | {c['missing']} | {f['edge']['p95'] if f.get('edge') else '–'} | {res} |")
s = '\n'.join(out)
tot = []
for system in ('skeleton', 'muscles'):
    for view in ('front', 'back'):
        p = f'{A2}/{system}-{view}.json'
        if os.path.exists(p):
            d = json.load(open(p))
            figs = [f for f in man['figures'] if f['system'] == system and f['view'] == view]
            tot.append(f"| {system} {view} | {d['structures']} | {d['counts']['exact']} | {d['counts']['split']} | {d['counts']['merged']} | {d['counts']['weak']} | {d['counts']['missing']} | {d['invented_dropped']} | {sum(1 for f in figs if f['state'] == 'passed')} passed, {sum(1 for f in figs if f['state'] == 'passed except slivers')} except slivers, {sum(1 for f in figs if f['state'] == 'unchecked')} unchecked |")
open(f'{B}/tmp/tables.md', 'w').write('| Stitched | Structures | Exact | Split | Merged | Weak | Missing | Invented (dropped) | Tiles |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |\n' + '\n'.join(tot) + '\n\n' + s + '\n')
print('\n'.join(tot)); print(len(man['figures']), 'figures', sum(1 for f in man['figures'] if f['checked']), 'checked')

REG = [  # region, bone tiles, muscle tiles, extra systems, lacks (data REPORT.md section 4)
    ('Shoulder', ['arm'], ['upper-arm'], ['shoulder-2', 'shoulder-3'], 'labrum, capsule, glenohumeral/coracoacromial/coracohumeral/AC ligaments, rotator cuff tendons as separate parts, bursa, brachial plexus'),
    ('Elbow', ['arm', 'forearm'], ['upper-arm', 'forearm'], [], 'collateral and annular ligaments, capsule, ulnar/median/radial nerves'),
    ('Wrist and hand', ['hand', 'forearm'], ['hand', 'forearm'], [], 'TFCC, carpal ligaments, extensor retinaculum, palmar aponeurosis, pulleys, hand sesamoids, nerves'),
    ('Spine', ['head-neck', 'thorax-mid', 'pelvis'], ['neck', 'upper-back', 'lower-back'], [], 'coccyx, spinal ligaments, ligamentum nuchae, facet capsules, cord and roots; each disc one mesh'),
    ('Hip and pelvis', ['pelvis', 'thigh'], ['pelvis', 'buttocks', 'thigh'], [], 'labrum, hip ligaments, sacrotuberous/sacrospinous/iliolumbar/SI ligaments, inguinal ligament, symphysis disc, sciatic and femoral nerves'),
    ('Knee', ['thigh', 'leg'], ['thigh', 'leg'], [], 'menisci, cruciate and collateral ligaments, patellar ligament, capsule'),
    ('Ankle and foot', ['leg', 'foot'], ['leg', 'foot'], [], 'deltoid, talofibular, calcaneofibular, syndesmosis and spring ligaments, plantar aponeurosis, retinacula, nerves'),
]
import re
def cell(system, stems):
    parts = []
    for f in man['figures']:
        if f['system'] != system:
            continue
        t = re.sub(r'-s\d+$', '', f.get('tile', ''))
        stem = re.sub(r'^(right|left)-', '', t)
        if stem in stems:
            st = {'passed': 'pass', 'passed except slivers': 'pass*', 'unchecked': '**unchecked**'}[f['state']]
            parts.append(f"{f['view'][0]}:{f['tile']} {st} {f['matched']}/{f['structures']}")
    return '; '.join(parts)
rt = ['| Region | Bones (tile: state matched/structures) | Muscles | Not in BodyParts3D |', '| --- | --- | --- | --- |']
for name, bt, mt, extra, lacks in REG:
    m = cell('muscles', mt) + ''.join('; ' + '; '.join(f"{f['system']} {f['view']} {({'passed': 'pass', 'passed except slivers': 'pass*', 'unchecked': '**unchecked**'})[f['state']]} {f['matched']}/{f['structures']}" for f in man['figures'] if f['system'] == x) for x in extra)
    rt.append(f'| {name} | {cell("skeleton", bt)} | {m} | {lacks} |')
open(f'{B}/tmp/regions-table.md', 'w').write('f: front, b: back; pass* = passed except slivers.\n\n' + '\n'.join(rt) + '\n')
