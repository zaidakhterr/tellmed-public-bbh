"""Merge the muscles and organs fragments into f13/atlas2 (the playground's atlas).

python3 -I -B merge.py            -> f13/atlas2/manifest.json + SVGs; merge/merge.json (what was kept and left out)

Base: f13/atlas2-before-merge (the snapshot). Kept from it: body and skeleton figures (the sternum figure replaced by
the muscles pass's sternum with the xiphoid, re-scored on the shipped file by sternum.py). Its muscles figures and the
shoulder-2 / shoulder-3 layers go. All muscles-system figures of the muscles fragment come in; of its depth peels only
the layers listed in KEEP_LAYERS (see REPORT.md: the others are mostly muscles of the opposite surface seen through).
All figures of the organs fragment come in (organs, organs-deep, vessels). replaces: body, skeleton, muscles, organs,
vessels, nerves (no v1 drawing is left; nerves have no source data).

Edits made to copied SVGs (originals untouched):
- organs-front-unions-unchecked.svg: the small intestine union failed the rule; its group gets class "unchecked"
  (dashed) and data-unchecked, and the manifest part gets unchecked: true (the label says so).
"""
import json, os, re, shutil, subprocess, sys
H = os.path.expandvars('$ATLAS_WORK')
BASE, OUT = f'{H}/f13/atlas2-before-merge', f'{H}/f13/atlas2'
MF, OF = f'{H}/muscles/atlas', f'{H}/organs/atlas'

# Depth peels kept: (region tile prefix, view, layer). Layer 3 everywhere, and layer 2 seen from the front at the
# shoulder and the lumbar spine, are dominated by muscles of the opposite surface seen through the body.
KEEP_LAYERS = {
    ('right-shoulder', 'back', 1), ('right-shoulder', 'front', 1), ('right-shoulder', 'back', 2),
    ('lumbar-spine-sacrum', 'back', 1), ('lumbar-spine-sacrum', 'front', 1), ('lumbar-spine-sacrum', 'back', 2),
    ('right-hip', 'back', 1), ('right-hip', 'front', 1), ('right-hip', 'back', 2), ('right-hip', 'front', 2),
    ('right-knee', 'back', 1), ('right-knee', 'front', 1), ('right-knee', 'back', 2), ('right-knee', 'front', 2),
}
UNCHECKED_PARTS = {('organs-front-unions-unchecked', 'small-intestine')}


def layer_key(f):
    region = re.sub(r'-(superficial|intermediate|deep)$', '', f['tile'])
    return (region, f['view'], int(f['system'][-1]))


def main():
    A = json.load(open(f'{BASE}/manifest.json'))
    M = json.load(open(f'{MF}/manifest.fragment.json'))
    O = json.load(open(f'{OF}/manifest.fragment.json'))
    assert A['frame'] == M['frame'] == O['frame']
    log = dict(kept={}, leftOut=[], edits=[])

    # Sternum patch: only if it passes on the shipped file.
    patch = M['skeletonPatch']['figures'][0]
    score = json.loads(subprocess.run([f'{H}/f13/.venv/bin/python', '-I', '-B', f'{H}/merge/tools/sternum.py', f'{MF}/{patch["file"]}'],
                                      capture_output=True, text=True, check=True).stdout)
    use_patch = score['all_ok']
    log['sternum'] = dict(used=use_patch, score=score)

    base = []
    for f in A['figures']:
        if f['system'] in ('body', 'skeleton'):
            if use_patch and f['id'] == patch['replacesFigure']:
                log['leftOut'].append(dict(id=f['id'], why='replaced by the sternum with the xiphoid process'))
                p = {k: v for k, v in patch.items() if k != 'replacesFigure'}
                p['parts'] = [{k: v for k, v in q.items() if k != 'children'} for q in p['parts']]
                base.append(('M', p))
            else:
                base.append(('A', f))
        else:
            log['leftOut'].append(dict(id=f['id'], why=f'old {f["system"]} figure, replaced by the muscles pass'))
    musc = [('M', f) for f in M['figures'] if f['system'] == 'muscles']
    layers = []
    for f in M['figures']:
        if not f['system'].startswith('muscles-layer'):
            continue
        if layer_key(f) in KEEP_LAYERS:
            layers.append(('M', f))
        else:
            log['leftOut'].append(dict(id=f['id'], why=f'depth peel {layer_key(f)}: mostly muscles of the opposite surface seen through'))
    org = [('O', f) for f in O['figures']]
    figs = base + musc + layers + org

    # Copy SVGs: clear atlas2's SVGs (all are in the snapshot), then copy every figure's file.
    for name in os.listdir(OUT):
        if name.endswith('.svg'):
            subprocess.run(['trash', f'{OUT}/{name}'], check=True)
    src = {'A': BASE, 'M': MF, 'O': OF}
    out_figs = []
    for s, f in figs:
        shutil.copy(f'{src[s]}/{f["file"]}', f'{OUT}/{f["file"]}')
        f = json.loads(json.dumps(f))
        for (fid, pid) in UNCHECKED_PARTS:
            if f['id'] != fid:
                continue
            path = f'{OUT}/{f["file"]}'
            svg = open(path).read()
            pat = re.compile(r'<g data-part="' + re.escape(pid) + r'"')
            assert len(pat.findall(svg)) == 1, (fid, pid)
            svg = pat.sub(f'<g class="unchecked" data-unchecked="" data-part="{pid}"', svg)
            open(path, 'w').write(svg)
            for p in f['parts']:
                if p['id'] == pid:
                    p['unchecked'] = True
            log['edits'].append(dict(file=f['file'], part=pid, edit='dashed (class unchecked) and labelled unchecked: union failed the rule'))
        out_figs.append(f)
        log['kept'].setdefault(f['system'], 0)
        log['kept'][f['system']] += 1

    # Groups: atlas2's non-muscle groups, the muscles pass's (minus groups of dropped layers), the organs pass's.
    used_groups = set()
    for f in out_figs:
        for p in f['parts']:
            used_groups.add(p.get('parent'))
    mgroups = M['groups']
    def has_desc(gid):
        kids = [g['id'] for g in mgroups if g['parent'] == gid]
        return gid in used_groups or any(has_desc(k) for k in kids)
    groups = [g for g in A['groups'] if not g['id'].startswith('muscles-')]
    groups += [g for g in mgroups if has_desc(g['id'])]
    groups += O['groups']
    log['groupsDropped'] = [g['id'] for g in mgroups if not has_desc(g['id'])]

    kept_layers = sorted({f['system'] for f in out_figs if f['system'].startswith('muscles-layer')})
    man = dict(A)
    man['figures'] = out_figs
    man['groups'] = groups
    man['replaces'] = ['body', 'skeleton', 'muscles', 'organs', 'vessels', 'nerves']
    man['layers'] = {**{k: v for k, v in M['layers'].items() if k in kept_layers}, **O['layers']}
    man['layerNamesDe'] = {k: v for k, v in M.get('layerNamesDe', {}).items() if k in kept_layers}
    man['sources'] = list(dict.fromkeys(A['sources'] + M['sources'] + O['sources']))
    man['passRule'] = A['passRule'] + ' Muscles: ' + M['passRule'] + ' Organs and vessels: ' + O['passRule']
    man['merge'] = dict(at='2026-11-29', base='f13/atlas2-before-merge', fragments=['muscles/atlas', 'organs/atlas'],
                        note='See merge/REPORT.md. Nerves, lymphatics and lung tissue are not in BodyParts3D 4.0, so they are not drawn.')
    json.dump(man, open(f'{OUT}/manifest.json', 'w'), indent=1)
    json.dump(log, open(f'{H}/merge/merge.json', 'w'), indent=1)
    print(json.dumps(dict(figures=len(out_figs), kept=log['kept'], leftOut=len(log['leftOut']), sternum=use_patch, groupsDropped=log['groupsDropped'])))


if __name__ == '__main__':
    main()
