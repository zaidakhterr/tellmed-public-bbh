"""Write muscles/atlas/manifest.fragment.json (FORMAT.md / f13/atlas2 structure, only this pass's entries).

python -I -B fragment.py
Reads atlas/assembly-*.json. Decides, over every file of every system and view, which muscles get the third level:
a muscle with heads is drawn as its parent (the union of its heads, one outline) and its heads become sub-parts (from
z 2.35) only if, in every file where any of its heads is named, the parent union is named too. Otherwise its heads stay
plain parts and the union groups are removed from the SVGs (moved aside to tmp/).
"""
import glob, json, os, re, shutil
M = os.path.expandvars('$ATLAS_WORK/muscles')
LIB = 'BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International'
SIDE_DE = {'right': 'rechts', 'left': 'links'}
REGION_GROUPS = {  # stem -> (en, de, parent). German headings are generic UI words, not structure names.
    'head': ('Muscles of the head', 'Kopfmuskeln', 'muscles'), 'neck': ('Muscles of the neck', 'Halsmuskeln', 'muscles'),
    'chest': ('Muscles of the chest', 'Brustmuskeln', 'trunk-muscles'), 'abdomen': ('Muscles of the abdominal wall', 'Bauchwandmuskeln', 'trunk-muscles'),
    'upper-back': ('Muscles of the upper back', 'Muskeln des oberen Rückens', 'trunk-muscles'), 'lower-back': ('Muscles of the lower back', 'Muskeln des unteren Rückens', 'trunk-muscles'),
    'shoulder': ('{S} shoulder muscles', 'Schultermuskeln {s}', 'upper-limb-muscles'), 'upper-arm': ('{S} upper arm muscles', 'Oberarmmuskeln {s}', 'upper-limb-muscles'),
    'forearm': ('{S} forearm muscles', 'Unterarmmuskeln {s}', 'upper-limb-muscles'), 'hand': ('{S} hand muscles and tendons', 'Handmuskeln und Sehnen {s}', 'upper-limb-muscles'),
    'hip': ('{S} hip and buttock muscles', 'Hüft- und Gesäßmuskeln {s}', 'lower-limb-muscles'), 'thigh': ('{S} thigh muscles', 'Oberschenkelmuskeln {s}', 'lower-limb-muscles'),
    'leg': ('{S} lower leg muscles', 'Unterschenkelmuskeln {s}', 'lower-limb-muscles'), 'foot': ('{S} foot muscles and tendons', 'Fußmuskeln und Sehnen {s}', 'lower-limb-muscles'),
}
LAYER_GROUPS = {'shoulder': ('Right shoulder', 'Schulter rechts', 'upper-limb-muscles'), 'lumbar': ('Lumbar spine and sacrum', 'Lendenwirbelsäule und Kreuzbein', 'trunk-muscles'),
                'hip': ('Right hip', 'Hüfte rechts', 'lower-limb-muscles'), 'knee': ('Right knee', 'Knie rechts', 'lower-limb-muscles')}
LAYER_NAMES = {1: ('superficial', 'oberflächlich'), 2: ('intermediate', 'mittlere Schicht'), 3: ('deep', 'tiefe Schicht')}
PASS_RULE = ('passed: every reference structure is drawn by shapes that overlap it at IoU 0.5 or more (exact or split), whose outline lies within 3 '
             'frame units of the reference outline (p95 over the drawn outline points) and whose centroid lies within 2 frame units of the reference '
             'centroid (else: misplaced, unnamed); scored on the shipped (simplified) paths. passed except slivers: every structure covering at least '
             '0.5 % of the figure is, and at least 80 % of all its structures are; the rest are slivers, listed in notDrawn. Anything else is unchecked '
             'and shown with a dashed frame. Muscle parents (a muscle drawn as the union of its heads) are scored the same way against the union of all '
             'their visible heads.')


def fma(x):
    return ('FMA:' + x.replace('FMA', '').lstrip(':')) if x else None


def region_group(gid):
    stem = gid[len('muscles-'):]
    side = stem.split('-')[0] if stem.split('-')[0] in ('right', 'left') else None
    base = stem.split('-', 1)[1] if side else stem
    en, de, parent = REGION_GROUPS[base]
    return dict(id=gid, parent=parent, level='group', en=en.format(S=(side or '').capitalize()), de=de.format(s=SIDE_DE.get(side, '')).strip())


def main():
    reps = [json.load(open(p)) for p in sorted(glob.glob(f'{M}/atlas/assembly-*.json'))]
    # third level, decided globally
    headed, seen = {}, {}
    for r in reps:
        for p in r['parents']:
            ok = p['named']
            headed[p['id']] = headed.get(p['id'], True) and ok
            seen[p['id']] = p
        named_kids = {x['id'] for x in r['per_structure'] if x['status'] == 'matched'}
        for p in r['parents']:
            pass
    fam_of = {k: pid for pid, p in seen.items() for k in p['visibleChildren']}
    # a family with a named head in some file whose report has no named parent for it is not headed
    for r in reps:
        par = {p['id']: p for p in r['parents']}
        for x in r['per_structure']:
            pid = fam_of.get(x['id'])
            if pid and x['status'] == 'matched' and not (pid in par and par[pid]['named']):
                headed[pid] = False
    # remove union groups of families that are not headed
    removed = []
    for r in reps:
        for p in r['parents']:
            if p['named'] and not headed[p['id']] and p['file']:
                fp = f'{M}/atlas/{p["file"]}.svg'
                svg = open(fp).read()
                svg2, n = re.subn(rf'<g data-part="{re.escape(p["id"])}"[^>]*data-status="union"[^>]*><g id="[^"]+-union">.*?</g></g>', '', svg, flags=re.S)
                if n:
                    shutil.copy(fp, f'{M}/tmp/pre-unhead-{p["file"]}.svg')
                    open(fp, 'w').write(svg2); removed.append((p['file'], p['id']))
    groups, figures = {}, []
    for r in reps:
        kind, view = r['kind'], r['view']
        layer = r.get('layer')
        par = {p['id']: p for p in r['parents']}
        per = {x['id']: x for x in r['per_structure']}
        for fo, f in sorted(r['files'].items()):
            fig = json.load(open(f'{M}/figs/{f["fig"]}.json'))
            parts = []
            for pid in f['parents']:
                p = par[pid]
                if not headed.get(pid): continue
                g = p['group']
                parts.append(dict(id=pid, name=p['name'], parent=g, level='part', fma=fma(p['fma']), status='union of its heads', children=p['children'],
                                  iou=(p['shipped'] or {}).get('iou')))
            for sid in f['named']:
                x = per[sid]
                if x['status'] != 'matched': continue
                pid = fam_of.get(sid)
                sub = bool(pid and headed.get(pid))
                parts.append(dict(id=sid, name=x['name'], parent=pid if sub else x['group'], level='sub-part' if sub else 'part', fma=fma(x['fma']),
                                  status='matched', iou=x['shipped']['iou']))
            for p in parts:
                if p['level'] == 'part' and p['parent'] not in groups:
                    if layer:
                        short = p['parent'].rsplit('-', 1)[1]
                        en, de, gp = LAYER_GROUPS[short]
                        groups[p['parent']] = dict(id=p['parent'], parent=gp, level='group', en=f'{en}, muscle layer {layer} ({LAYER_NAMES[layer][0]})',
                                                   de=f'{de}, Muskelschicht {layer} ({LAYER_NAMES[layer][1]})')
                    else:
                        groups[p['parent']] = region_group(p['parent'])
            c = {'matched': len(f['matched']), 'notDrawn': len(f['notDrawn'])}
            tot = len(f['contributes'])
            state = f['state']
            tile = r.get('tileOf', {}).get(f['fig']) if not layer else f'{r["region"]}-{r["layerName"]}'
            figures.append(dict(
                id=fo, file=f'{fo}.svg', level='system', system=kind, view=view, tile=tile, source=f['fig'],
                matrix=[round(v, 6) for v in fig['place']['matrix']], checked=state != 'unchecked', state=state,
                tileKind='layer' if layer else ('solo' if '-solo-' in f['fig'] else 'sub-tile' if '.d' in (tile or '') else 'set' if re.search(r'-(s\d+|k\d+s\d+)(-|$)', f['fig'][3:]) else 'tile'),
                pxPerUnitSent=round(max(fig['sent_px']) / max(fig['sent_rect'][2:]), 1), matched=c['matched'], structures=tot, passStrict=state == 'passed',
                style=fig['style'], mirrored=False, edge=fig['edge_error']['fitted'], notDrawn=f['notDrawn'], segments=f['segments'], bytes=f['bytes'],
                note=(f'F13 drawing {f["fig"]} ({fig["style"]} reference): {c["matched"]} of {tot} structures it carries drawn in place, named from the '
                      f'reference and checked on the shipped paths; {state}' + (f'; not drawn: {", ".join(x["id"] for x in f["notDrawn"])[:300]}' if f['notDrawn'] else '')),
                parts=parts))
    # finer drawings later in the list, so they paint over the coarse tile they sit in (small muscles stay visible)
    figures.sort(key=lambda f: (f['system'], f['view'], f['pxPerUnitSent']))
    patch = f'{M}/atlas/sternum-patch.json'
    skeleton_patch = json.load(open(patch))['figure'] if os.path.exists(patch) else None
    systems = sorted({f['system'] for f in figures})
    frag = dict(format='f13-atlas/0.1', fragment='muscles pass I', frame=[-101.2, 0, 202.4, 481.2],
                extensions='tellmed-build/0.1: checked, tile, groups, replaces, parts[].level/labelFrom/children',
                pose='BodyParts3D 4.0, one adult male, frame scale 0.279853 units per mm, crown at y 0, soles at y 481.2',
                replaces=['muscles'], replacesNote='these figures replace every muscles figure of f13/atlas2 and its shoulder-2 / shoulder-3 layers',
                layers={s: f'Muscle layer {s[-1]} ({LAYER_NAMES[int(s[-1])][0]}): right shoulder, lumbar spine and sacrum, right hip, right knee'
                        for s in systems if s.startswith('muscles-layer-')},
                layerNamesDe={s: f'Muskelschicht {s[-1]}' for s in systems if s.startswith('muscles-layer-')},
                licence=LIB, sources=[LIB + ' (https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html)', 'Drawings: F13 Espresso, from renders of that dataset'],
                passRule=PASS_RULE, thirdLevel=dict(headed=sorted(k for k, v in headed.items() if v), notHeaded=sorted(k for k, v in headed.items() if not v),
                                                    unionGroupsRemoved=removed),
                groups=sorted(groups.values(), key=lambda g: g['id']), figures=figures,
                skeletonPatch=dict(note='optional: replaces f13/atlas2 skeleton-front-sternum; adds the xiphoid process (see REPORT.md)', figures=[skeleton_patch] if skeleton_patch else []))
    json.dump(frag, open(f'{M}/atlas/manifest.fragment.json', 'w'), indent=1)
    print(len(figures), 'figures,', sum(f['checked'] for f in figures), 'checked;', len(frag['thirdLevel']['headed']), 'muscles with heads as a third level;',
          len(removed), 'union groups removed')


if __name__ == '__main__':
    main()
