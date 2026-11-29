"""Write f13/atlas2/manifest.json (format f13-atlas/0.1 with extensions, read by zoom/scripts/build-atlas.ts)."""
import json, os, glob
A2 = os.path.expandvars('$ATLAS_WORK/f13/atlas2')
B = os.path.expandvars('$ATLAS_WORK/build2')
LIB = 'BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International'
SIDE_DE = {'right': 'rechts', 'left': 'links'}
BONE_GROUPS = {  # tile stem -> (en, de, parent)
    'head-neck': ('Skull and cervical spine', 'Schädel und Halswirbelsäule', 'axial-skeleton'),
    'thorax-mid': ('Sternum and thoracic spine', 'Brustbein und Brustwirbelsäule', 'axial-skeleton'),
    'pelvis': ('Pelvis, sacrum and lumbar spine', 'Becken, Kreuzbein und Lendenwirbelsäule', 'axial-skeleton'),
    'ribs': ('{S} ribs and costal cartilages', 'Rippen und Rippenknorpel {s}', 'axial-skeleton'),
    'arm': ('{S} shoulder girdle and humerus', 'Schultergürtel und Oberarmknochen {s}', 'upper-limb-bones'),
    'forearm': ('{S} forearm bones', 'Unterarmknochen {s}', 'upper-limb-bones'),
    'hand': ('{S} wrist and hand bones', 'Handwurzel- und Handknochen {s}', 'upper-limb-bones'),
    'thigh': ('{S} femur and patella', 'Oberschenkelknochen und Kniescheibe {s}', 'lower-limb-bones'),
    'leg': ('{S} tibia and fibula', 'Schienbein und Wadenbein {s}', 'lower-limb-bones'),
    'foot': ('{S} ankle and foot bones', 'Fußwurzel- und Fußknochen {s}', 'lower-limb-bones'),
}
MUSCLE_GROUPS = {
    'head': ('Muscles of the head', 'Kopfmuskeln', 'muscles'), 'neck': ('Muscles of the neck', 'Halsmuskeln', 'muscles'),
    'chest': ('Muscles of the chest', 'Brustmuskeln', 'trunk-muscles'), 'abdomen': ('Muscles of the abdominal wall', 'Bauchwandmuskeln', 'trunk-muscles'),
    'pelvis': ('Muscles of the hip and groin', 'Hüft- und Leistenmuskeln', 'trunk-muscles'), 'upper-back': ('Muscles of the upper back', 'Muskeln des oberen Rückens', 'trunk-muscles'),
    'lower-back': ('Muscles of the lower back', 'Muskeln des unteren Rückens', 'trunk-muscles'), 'buttocks': ('Muscles of the buttocks', 'Gesäßmuskeln', 'trunk-muscles'),
    'upper-arm': ('{S} shoulder and upper arm muscles', 'Schulter- und Oberarmmuskeln {s}', 'upper-limb-muscles'),
    'forearm': ('{S} forearm muscles', 'Unterarmmuskeln {s}', 'upper-limb-muscles'), 'hand': ('{S} hand muscles and tendons', 'Handmuskeln und Sehnen {s}', 'upper-limb-muscles'),
    'thigh': ('{S} thigh muscles', 'Oberschenkelmuskeln {s}', 'lower-limb-muscles'), 'leg': ('{S} lower leg muscles', 'Unterschenkelmuskeln {s}', 'lower-limb-muscles'),
    'foot': ('{S} foot muscles and tendons', 'Fußmuskeln und Sehnen {s}', 'lower-limb-muscles'),
}


BASE_TILES = [  # tiles.py's base tiling, used here only to name each bone's anatomical group (stable when tiles change)
    ('head-neck', r'cervical-vertebra|disk-of-axis|^atlas$|^axis$|frontal|parietal|occipital|temporal|sphenoid|ethmoid|zygomatic|maxilla|mandible|nasal|lacrimal|palatine|vomer|concha|hyoid|incus|malleus|stapes', None),
    ('ribs', r'rib$|rib-|costal-cartilage', 'side'),
    ('thorax-mid', r'sternum|manubrium|xiphoid|thoracic-vertebra', None),
    ('hand', r'phalanx-of-.*(thumb|finger)|metacarpal|capitate|hamate|lunate|scaphoid|pisiform|trapezium|trapezoid|triquetral|sesamoid-bone-of-.*(hand|thumb)', 'side'),
    ('forearm', r'radius|ulna', 'side'), ('arm', r'humerus|scapula|clavicle', 'side'),
    ('pelvis', r'lumbar-vertebra|sacrum|coccyx|hip-bone|intervertebral', None), ('thigh', r'femur|patella', 'side'),
    ('leg', r'tibia|fibula', 'side'), ('foot', r'talus|calcaneus|navicular|cuboid|cuneiform|metatarsal|toe|sesamoid', 'side')]


def base_tile(sid):
    import re
    side = 'right' if sid.startswith('right-') else 'left' if sid.startswith('left-') else None
    b = re.sub(r'^(right|left)-', '', sid)
    for tid, rx, sided in BASE_TILES:
        if re.search(rx, b):
            return f'{side or "mid"}-{tid}' if sided else tid
    return None


def group(kind, tid):
    import re
    tid = re.sub(r'-s\d+$', '', tid)
    side = tid.split('-')[0] if tid.split('-')[0] in ('right', 'left') else None
    stem = tid.split('-', 1)[1] if side else tid
    en, de, parent = (BONE_GROUPS if kind == 'skeleton' else MUSCLE_GROUPS)[stem]
    return dict(id=f'{"bones" if kind == "skeleton" else "muscles"}-{tid}', parent=parent, level='group',
                en=en.format(S=(side or '').capitalize()), de=de.format(s=SIDE_DE.get(side, '')).strip())


def main():
    figures, groups, summary = [], {}, []
    for view in ('front', 'back'):
        reg = json.load(open(f'{B}/tilefigs/body-regions-{view}.json'))
        assert 'bound_rule' in reg
        side = json.load(open(f'{B}/regions/regions-{view}.json'))
        de = {s['id']: s.get('nameDe') for s in side['structures']}
        src = open(f'{B}/tilefigs/body-regions-{view}.svg').read()
        # the surface regions file: F13's region shapes, one skin tint. F13's shapes leave hairline gaps between regions,
        # so the silhouette (the union of F13's shapes, gaps closed by 1.5 frame units) is drawn under them as a tint and
        # over them as the one outline.
        import re, sys
        import numpy as np, cv2
        sys.path.insert(0, os.path.join(B, 'tools'))
        from render import chrome_png, page, set_box
        src = re.sub(r'<g fill="[^"]*" stroke="[^"]*">', '<g>', src)
        src = re.sub(r'\sfill="#[0-9a-fA-F]{6}"', ' fill="#f8efe7"', src)
        vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', src).group(1).split()]
        S = 4.0
        Wm, Hm = round(vb[2] * S), round(vb[3] * S)
        mask_svg = re.sub(r'fill="#f8efe7"', 'fill="#000000"', src)
        mp = f'{B}/tmp/silhouette-{view}.png'
        chrome_png(page(set_box(mask_svg, vb, Wm, Hm), Wm, Hm), Wm, Hm, mp)
        m = (cv2.imread(mp, 0) < 128).astype(np.uint8)
        k_units = 1.5 / reg['place']['matrix'][0]  # 1.5 frame units in canvas units
        r = max(1, round(k_units * S))
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        d = ''
        for c in cs:
            if cv2.contourArea(c) < 50:
                continue
            q = cv2.approxPolyDP(c, 0.8, True)[:, 0, :].astype(float) + 0.5
            d += 'M' + 'L'.join(f'{vb[0] + a / S:.2f} {vb[1] + b / S:.2f}' for a, b in q) + 'Z'
        head = re.match(r'<svg[^>]*>(<title>.*?</title>)?(<desc>.*?</desc>)?', src, re.S).group(0)
        tail = src[len(head):].replace('</svg>', '')
        src = (head + f'<g data-keep="" class="body-underlay"><path d="{d}" fill="#f8efe7" stroke="none"/></g>' + tail
               + f'<g data-keep="" class="body-outline"><path d="{d}" fill="none" stroke="#b9a898"/></g></svg>')
        open(f'{A2}/body-regions-{view}.svg', 'w').write(src)
        figures.append(dict(id=f'body-regions-{view}', file=f'body-regions-{view}.svg', level='system', system='body', view=view,
                            matrix=reg['place']['matrix'], checked=reg['pass'], state='passed' if reg['pass'] else 'unchecked', matched=reg['counts']['exact'] + reg['counts']['split'], structures=reg['structures'], passStrict=reg['pass'], kind='surface',
                            counts=reg['counts'], edge=reg['edge_error']['fitted'],
                            note=f'Body surface regions on the 3D pose, drawn by F13 ({reg["counts"]["exact"]} of {reg["structures"]} regions matched). A location map cut by script at bone landmarks, not a clinical map.',
                            parts=[dict(id=r['id'], name=r['name'], nameDe=de.get(r['id']), parent='body', level='part', labelFrom=None) for r in reg['per_structure'] if r['status'] in ('exact', 'split')]))
        summary.append((f'body-regions-{view}', reg['pass'], reg['counts']))
    for system, kind in (('skeleton', 'sk'), ('muscles', 'mu')):
        for view in ('front', 'back'):
            sp = f'{A2}/{system}-{view}.json'
            if not os.path.exists(sp):
                continue
            st = json.load(open(sp))
            per = {}
            for r in st['per_structure']:
                for tl in r.get('tiles') or [r.get('tile')]:  # a cut long bone is listed under every tile holding a piece of it
                    per.setdefault(tl, []).append(r)
            for t in st['tiles']:
                if not t['drawn']:
                    continue
                tid = t['tile']
                g = group(system, tid) if system == 'muscles' else None
                if g:
                    groups[g['id']] = g
                def parent_of(sid):
                    if g:
                        return g['id']
                    gg = group(system, base_tile(sid) or 'thorax-mid')
                    groups[gg['id']] = gg
                    return gg['id']
                rep = json.load(open(f'{B}/tilefigs/{t["figure"]}.json'))
                assert 'bound_rule' in rep, t['figure']
                cc = t['counts']; frac = (cc['exact'] + cc['split']) / max(1, t['structures'])
                ok = t['pass_'] or (t['pass_except_slivers'] and frac >= 0.8)
                state = 'passed' if t['pass_'] else 'passed except slivers' if ok else 'unchecked'
                sub = {k: pid for pid, sp in st.get('subparts', {}).items() if sp['tile'] == tid for k in sp['children']}
                parts = [dict(id=pid, name=sp['name'], nameDe=sp.get('nameDe'), parent=parent_of(sp['children'][0]), level='part', fma='FMA:' + sp['fma'].replace('FMA', ''),
                              status='union of its sub-parts', children=sp['children'])
                         for pid, sp in st.get('subparts', {}).items() if sp['tile'] == tid]
                parts += [dict(id=r['id'], name=r['name'], parent=sub.get(r['id']) or parent_of(r['id']), level='sub-part' if r['id'] in sub else 'part',
                               fma=('FMA:' + r['fma'].replace('FMA', '')) if r.get('fma') else None, status=r['status'], iou=r.get('iou'))
                          for r in per.get(tid, []) if r['status'] in ('exact', 'split')]
                notdrawn = [dict(id=r['id'], status=r['status'], shareOfTile=r.get('share_of_tile')) for r in per.get(tid, []) if r['status'] not in ('exact', 'split')]
                c = t['counts']
                figures.append(dict(
                    id=f'{system}-{view}-{tid}', file=f'{system}-{view}-{tid}.svg', level='system', system=system, view=view, tile=tid,
                    matrix=rep['place']['matrix'], checked=ok, state=state, tileKind=t.get('kind', 'base'), pxPerUnitSent=t.get('pxPerUnitSent'), cuts=t.get('cuts') or None, matched=cc['exact'] + cc['split'], structures=t['structures'], passStrict=t['pass_'], style=t['style'], mirrored=False,
                    counts=c, edge=t['edge'], notDrawn=notdrawn,
                    note=(f'F13 tile {tid} ({t["style"]} reference): {c["exact"] + c["split"]} of {t["structures"]} structures drawn in place and named from the reference; '
                          + (state if ok else 'UNCHECKED: ' + (', '.join(r['id'] for r in notdrawn if (r['shareOfTile'] or 0) >= 0.005)[:300] or f'only {frac:.0%} of structures matched (the rest slivers)'))),
                    parts=parts))
                summary.append((f'{system}-{view}-{tid}', ok, c))
    # Shoulder depth layers (physiotherapy example): the intermediate and deep peels of the data agent's v2 physio set,
    # drawn by F13; superficial is the muscles layer itself. Each is its own system (a chip), off by default.
    for layer, sysid, en, de in (('intermediate', 'shoulder-2', 'Right shoulder muscles, layer 2 (intermediate)', 'Schultermuskeln rechts, Schicht 2'),
                                 ('deep', 'shoulder-3', 'Right shoulder muscles, layer 3 (deep)', 'Schultermuskeln rechts, Schicht 3')):
        gid = f'muscles-{sysid}'
        groups[gid] = dict(id=gid, parent='upper-limb-muscles', level='group', en=en, de=de)
        for view in ('front', 'back'):
            cands = [f for f in (f'shoulder-r-{view}-{layer}', f'shoulder-r-{view}-{layer}-flat') if os.path.exists(f'{B}/layerfigs/{f}.json')]
            if not cands:
                continue
            def sc(f):
                r = json.load(open(f'{B}/layerfigs/{f}.json')); c = r['counts']
                return (r['pass_except_slivers'], c['exact'] + c['split'], -c['merged'] - c['weak'] - c.get('misplaced', 0))
            fid = max(cands, key=sc)
            rep = json.load(open(f'{B}/layerfigs/{fid}.json'))
            assert 'bound_rule' in rep, fid
            import re as _re
            svg = open(f'{B}/layerfigs/{fid}.svg').read()
            svg = _re.sub(r'<g fill="[^"]*" stroke="[^"]*">', '<g>', svg)
            svg = _re.sub(r'\sfill="#[0-9a-fA-F]{6}"', '', svg).replace('<path ', '<path fill="#e7a093" stroke="#8f3a2f" ')
            svg = svg.replace('<g data-role="unmatched"', '<g data-keep="" class="unchecked" data-role="unmatched"')
            open(f'{A2}/{sysid}-{view}.svg', 'w').write(svg)
            c = rep['counts']
            nd = [dict(id=r['id'], status=r['status'], shareOfTile=r['share_of_figure']) for r in rep['per_structure'] if r['status'] not in ('exact', 'split')]
            figures.append(dict(id=f'{sysid}-{view}', file=f'{sysid}-{view}.svg', level='system', system=sysid, view=view, tile=f'right-shoulder-{layer}',
                                matrix=rep['place']['matrix'], checked=rep['pass'] or (rep['pass_except_slivers'] and (c['exact'] + c['split']) / max(1, rep['structures']) >= 0.8),
                                state='passed' if rep['pass'] else 'passed except slivers' if rep['pass_except_slivers'] and (c['exact'] + c['split']) / max(1, rep['structures']) >= 0.8 else 'unchecked',
                                matched=c['exact'] + c['split'], structures=rep['structures'], passStrict=rep['pass'], style=rep['style'], mirrored=False,
                                counts=c, edge=rep['edge_error']['fitted'], notDrawn=nd, source='data/out/v2/refs/physio (depth peel: ' + layer + ')',
                                note=f'Right shoulder, {layer} muscle layer ({view}), F13 from the v2 physio peel: {c["exact"] + c["split"]} of {rep["structures"]} matched.',
                                parts=[dict(id=r['id'], name=r['name'], parent=gid, level='part', fma=('FMA:' + r['fma'].replace('FMA', '')) if r.get('fma') else None)
                                       for r in rep['per_structure'] if r['status'] in ('exact', 'split')]))
    man = dict(format='f13-atlas/0.1', layers={'shoulder-2': 'Right shoulder, muscle layer 2 (intermediate)', 'shoulder-3': 'Right shoulder, muscle layer 3 (deep)'}, extensions='tellmed-build/0.1: checked, tile, groups, replaces, parts[].level/labelFrom',
               frame=[-101.2, 0, 202.4, 481.2], pose='BodyParts3D 4.0, one adult male, frame scale 0.279853 units per mm, crown at y 0, soles at y 481.2',
               replaces=['body', 'skeleton'] + (['muscles'] if any(f['system'] == 'muscles' for f in figures) else []),
               licence=LIB, sources=[LIB + ' (https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html)', 'Drawings: F13 Espresso, from renders of that dataset'],
               passRule='passed: every reference structure is drawn by shapes that overlap it at IoU 0.5 or more (exact or split), whose outline lies within 3 frame units of the reference outline (p95 over the drawn outline points) and whose centroid lies within 2 frame units of the reference centroid (else: misplaced, unnamed). passed except slivers: every structure covering at least 0.5 % of the figure is, and at least 80 % of all its structures are; the rest are slivers, listed in notDrawn. Anything else is unchecked and shown with a dashed frame.',
               groups=list(groups.values()), figures=figures)
    json.dump(man, open(f'{A2}/manifest.json', 'w'), indent=1)
    print(len(figures), 'figures,', sum(1 for f in figures if f['checked']), 'checked')


if __name__ == '__main__':
    main()
