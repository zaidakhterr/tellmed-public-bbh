"""Organs and vessels references from BodyParts3D, with the data agent's frozen renderer (organs/snap/scripts).

The frozen classifier files most organs as "other", the liver's segments as "vein" ("Hepatovenous") and the biliary
tree as "bone" ("tributary" matched "rib"). Here every element is given its layer by a hand-checked table (ORGANS,
EXCLUDE_ORGAN, VESSEL_FIX) at import time; the renderer itself is not edited.

python -I -B orender.py list <layer> <view>          whole-body render (the denominator), 861 x 2048
python -I -B orender.py tile <layer> <view> <tile>   one tile from organs/refs/plan-<layer>-<view>.json
layers: organs (superficial), organs-deep (front: the anterior organs removed), vessels (arteries and veins)
"""
import json, os, re, sys
O = os.path.expandvars('$ATLAS_WORK/organs')
sys.path.insert(0, os.path.join(O, 'snap/scripts'))
import render, bp3d
from jobs import frame_scale

BIG = 3000.0

# group id -> (English, German, regex on the element name). Order matters: first match wins.
ORGANS = [
    ('brain', 'Brain', 'Gehirn', r'gyrus|lobule|occipital lobe|insula$|cerebellum|^pons$|midbrain|medulla oblongata|white matter of .*cerebral|'
     r'corpus callosum|thalamus|caudate nucleus|putamen|globus pallidus|hippocampus|amygdala|fornix|internal capsule|choroid plexus|'
     r'lateral ventricle|third ventricle|fourth ventricle|commissure|colliculus|geniculate|habenula|hypothalamus|mammillary|pineal|'
     r'tuber cinereum|lamina terminalis|septum of telencephalon|stria (medullaris|terminalis)|^stria terminalis|interpeduncular|'
     r'cerebral aqueduct|interventricular foramen'),
    ('pituitary', 'Pituitary gland', 'Hirnanhangdrüse', r'pituitary'),
    ('eyes', 'Eyes', 'Augen', r'sclera|cornea|\biris\b|\blens$|retina|choroid$|vitreous|corona ciliaris|anterior chamber|suspensory ligament of .*lens'),
    ('lacrimal', 'Lacrimal apparatus', 'Tränenapparat', r'lacrimal (gland|sac|canaliculus|lake)|nasolacrimal'),
    ('mouth', 'Mouth', 'Mund', r'^tongue$|sublingual gland|submandibular gland|tooth$|gingiva'),
    ('larynx', 'Larynx', 'Kehlkopf', r'^epiglottis$|thyroid cartilage|cricoid cartilage|arytenoid cartilage|corniculate cartilage|cuneiform cartilage'),
    ('airways', 'Trachea and bronchial tree', 'Luftröhre und Bronchialbaum', r'^trachea$|main bronchus|bronchial tree'),
    ('oesophagus', 'Oesophagus', 'Speiseröhre', r'^esophagus$'),
    ('thymus', 'Thymus', 'Thymus', r'lobe of thymus'),
    ('heart', 'Heart', 'Herz', r'wall of (left|right) atrium|wall of ventricle|cavity of (left|right) (atrium|ventricle)|leaflet of (mitral|tricuspid)|'
     r'cusp of (aortic|pulmonary) valve|papillary muscle'),
    ('liver', 'Liver', 'Leber', r'hepatovenous segment|caudate lobe of liver'),
    ('biliary', 'Gallbladder and bile ducts', 'Gallenblase und Gallengänge', r'gallbladder|hepatic duct|cystic duct|biliary tree|duct of caudate lobe'),
    ('stomach', 'Stomach', 'Magen', r'^stomach$'),
    ('spleen', 'Spleen', 'Milz', r'^spleen$'),
    ('pancreas', 'Pancreas', 'Bauchspeicheldrüse', r'^pancreas$|pancreatic duct'),
    ('small-intestine', 'Small intestine', 'Dünndarm', r'^duodenum$|jejunum|ileum$|ileocecal junction'),
    ('large-intestine', 'Large intestine', 'Dickdarm', r'^appendix$|ascending colon|transverse colon|descending colon|^rectum$'),
    ('adrenals', 'Adrenal glands', 'Nebennieren', r'adrenal gland'),
    ('urinary', 'Kidneys and urinary tract', 'Nieren und Harnwege', r'kidney$|ureter$|urinary bladder|^urethra$'),
    ('genital', 'Male genital organs', 'Männliche Geschlechtsorgane', r'^prostate$|seminal vesicle|deferent duct|testis$|epididymis|corpus cavernosum|corpus spongiosum|glans penis'),
]
# not drawn as organs (membranes, folds, raphes; a duplicate of the pancreas mesh)
EXCLUDE_ORGAN = r'parenchyma of pancreas|mesentery|mesocolon|mesoappendix|taenia|tentorium|central canal'
# the frozen classifier's misfiles that matter here
VESSEL_FIX = {'FJ3431': 'artery'}   # "Set of oesophageal branches of thoracic aorta" was "other"
# meshes left out of every scene: exact or near duplicates of another mesh (tools/coincide.py, tools/overlaps.py), and a stray
DROP = {
    'FJ2629': 'Parenchyma of pancreas: same box as Pancreas (FJ1895), z-fights with it',
    'FJ2630': 'Pancreatic duct tree: overlaps Pancreatic duct (FJ1896)',
    'FJ3094': 'Left duct of caudate lobe of liver: same vertices as FJ1883',
    'FJ1846': 'Celiac artery: same vertices as Celiac trunk (FJ3421)',
    'FJ2013': 'Celiac artery: same vertices as Celiac trunk (FJ3421)',
    'FJ3082': 'Pre-hepatic portal vein: same vertices as Hepatic portal vein (FJ1853)',
    'FJ2025': 'Marginal colic artery: same vertices as Marginal artery of colon (FJ3534)',
    'FJ3427': 'Descending aorta: one mesh over Descending thoracic aorta and Abdominal aorta (z-fights); the aorta is their union',
    'FJ3644': 'Trunk of superior mesenteric artery: same box as Superior mesenteric artery, overlapping',
    'FJ3615': 'Right superior epigastric vein: same box as Right superficial epigastric vein (FJ2178); the box is in the lower abdominal wall',
    'FJ3530': 'Left superior epigastric vein: same box as Left superficial epigastric vein (FJ2122); the box is in the lower abdominal wall',
    'FJ3116': 'Posterior superior segmental hepatic artery: 99 % of its vertices lie on Right lobe branch of right hepatic artery',
    'FJ1916': 'Caudate lobe branch of right hepatic artery: 90 % of its vertices lie on FJ3115',
    'FJ2386': 'Caudate lobe branch of right hepatic artery: 90 % of its vertices lie on FJ3115',
    'FJ2190': 'Right fibular vein piece lying in the left leg over Left fibular vein (FJ2187); the data agent relabelled it later',
}
# names whose side contradicts the position (BodyParts3D +x is the patient's left): renamed by position, recorded
RENAME = {
    'FJ3493': ('Left ascending lumbar vein', 'Right ascending lumbar vein'),
    'FJ3589': ('Right ascending lumbar vein', 'Left ascending lumbar vein'),
    'FJ1735': ('Brachium of left superior colliculus', 'Brachium of right superior colliculus'),
    'FJ1736': ('Brachium of right superior colliculus', 'Brachium of left superior colliculus'),
}
# "right" eye meshes about 75 mm wide that hold both eyes: only their faces on the patient's right are kept
WIDE_RIGHT_EYE = ('FJ1368', 'FJ1337', 'FJ1340', 'FJ1371')

# front deep layer: the organs in front of the retroperitoneum and the posterior mediastinum are taken out of the scene
ANTERIOR = {'liver', 'biliary', 'stomach', 'spleen', 'small-intestine', 'heart', 'thymus'}
DEEP_KEEP = r'^duodenum$'   # retroperitoneal part of the small intestine stays
DEEP_DROP_LARGE = r'transverse colon'


def organ_group(name):
    n = name.lower()
    if re.search(EXCLUDE_ORGAN, n):
        return None
    for gid, en, de, rx in ORGANS:
        if re.search(rx, n):
            return gid
    return None


def patch():
    import numpy as np
    render.ELEMENTS[:] = [e for e in render.ELEMENTS if e['fj'] not in DROP]
    for e in render.ELEMENTS:
        if e['fj'] in RENAME:
            assert e['name'] == RENAME[e['fj']][0], e
            e['name'] = RENAME[e['fj']][1]
            e['renamedFrom'] = RENAME[e['fj']][0]
        if e['fj'] in WIDE_RIGHT_EYE:
            v, f = render.load_mesh(e)
            keep = v[f].mean(axis=1)[:, 0] < 0
            render._mesh_cache[e['fj']] = (v, np.ascontiguousarray(f[keep]))
            e['halved'] = True
        if e['fj'] in VESSEL_FIX:
            e['cat'] = VESSEL_FIX[e['fj']]
            continue
        g = organ_group(e['name'])
        if g and e['cat'] in ('other', 'vein', 'bone', 'cartilage', 'muscle'):
            e['organ'] = g
            e['cat'] = 'organ'
        elif e['cat'] == 'organ':
            e['cat'] = 'other'
    render.FAMILIES['organ'] = ((8, 48), 0.45, [0.66, 0.56, 0.76, 0.61, 0.71])
    render.FAMILIES['organ2'] = ((8, 48), 0.45, [0.66, 0.56, 0.76, 0.61, 0.71])


patch()

LAYERS = {
    'organs': dict(id='organs', level=3, title='organs', cats=('organ',), grouping={}),
    'organs-deep': dict(id='organs-deep', level=3, title='organs, deep', cats=('organ',), grouping={}),
    'vessels': dict(id='vessels', level=3, title='arteries and veins', cats=('artery', 'vein'), grouping={}),
}


def deep_exclude():
    names = []
    for e in render.ELEMENTS:
        if e.get('organ') in ANTERIOR and not re.search(DEEP_KEEP, e['name'].lower()):
            names.append(re.escape(e['name'].lower()))
        elif re.search(DEEP_DROP_LARGE, e['name'].lower()):
            names.append(re.escape(e['name'].lower()))
    return '^(' + '|'.join(sorted(set(names))) + ')$'


def job(layer, view, rect, size, jid):
    s = frame_scale()
    refs = os.path.join(O, 'refs', layer)
    j = dict(id=jid, title=jid, side='both', view=view, rect=rect, size=size, box=[-BIG, BIG, -BIG, BIG, -BIG, BIG],
             mm_per_px=rect[3] / s / size[1], refs=refs, svgdir=refs, line=3, tol_px=0.8, clip=False)
    if layer == 'organs-deep':
        j['exclude'] = deep_exclude()
    return j


def name_side(name):
    n = name.lower()
    return 'right' if re.search(r'\bright\b', n) else 'left' if re.search(r'\bleft\b', n) else 'midline'


def build_ids():
    """One id per FMA concept, from its (possibly renamed) name: the side only when the name has one."""
    ids, names = {}, {}
    for e in render.ELEMENTS:
        if e['cat'] not in ('organ', 'artery', 'vein'):
            continue
        sd = name_side(e['name'])
        i = bp3d.kebab_id(e['name'], sd)
        if e['fma'] in ids and ids[e['fma']][0] != i:
            # one concept, meshes named differently (should not happen); keep the first
            continue
        ids[e['fma']] = (i, e['name'], sd)
    seen = {}
    for f, (i, n, sd) in ids.items():
        assert i not in seen or seen[i] == f, ('id clash', i, f, seen.get(i))
        seen[i] = f
    return ids


IDS = build_ids()


def unpaired(name, bounds):
    """True when the name has no side and the structure is in the head or trunk: its id and name get no side."""
    n = name.lower()
    if re.search(r'\b(right|left)\b', n):
        return False
    cz = (bounds[2] + bounds[5]) / 2
    cx = (bounds[0] + bounds[3]) / 2
    return cz > 760 and abs(cx) < 140


def fix_sides(base):
    """Rewrite the renderer's ids, names and sides from the FMA table (the renderer adds a side from the position)."""
    js, svgp = base + '.json', base + '.svg'
    side = json.load(open(js))
    svg = open(svgp).read()
    byfj = {e['fj']: e for e in render.ELEMENTS}
    mapping = {}
    for s in side['structures'] + side.get('notInView', []):
        new, name, sd = IDS[s['fma']]
        old = s['id']
        e = next((byfj[f] for f in s.get('elements', []) if f in byfj), None)
        if e is not None and e.get('organ'):
            s['organGroup'] = e['organ']
        if e is not None and e.get('renamedFrom'):
            s['renamedFrom'] = e['renamedFrom']
        if 'side' in s:
            s['rendererSide'] = s['side']
            s['side'] = sd
        s['name'] = name
        s['id'] = new
        mapping[old] = (new, name, sd)
    def rep(m):
        old = m.group(1)
        if old not in mapping:
            return m.group(0)
        new, name, sd = mapping[old]
        g = m.group(0)
        g = g.replace(f'data-part="{old}"', f'data-part="{new}"')
        g = re.sub(r'data-name="[^"]*"', f'data-name="{name}"', g)
        g = re.sub(r'data-side="[^"]*"', f'data-side="{sd}"', g)
        return g
    svg = re.sub(r'<g data-part="([^"]+)"[^>]*>', rep, svg)
    json.dump(side, open(js, 'w'), indent=1)
    open(svgp, 'w').write(svg)


def fix_sides_old(base):
    js, svgp = base + '.json', base + '.svg'
    side = json.load(open(js))
    byfj = {e['fj']: e for e in render.ELEMENTS}
    svg = open(svgp).read()
    seen = {}
    for s in side['structures'] + side.get('notInView', []):
        fj = s.get('elements', [None])[0] if s.get('elements') else None
        e = byfj.get(fj) if fj else None
        if e is None:
            e = next((x for x in render.ELEMENTS if x['fma'] == s.get('fma')), None)
        if e is None:
            continue
        s['element_name'] = e['name']
        if e.get('organ'):
            s['organGroup'] = e['organ']
        if unpaired(e['name'], e['bounds']):
            old = s['id']
            new = re.sub(r'^(right|left)-', '', old)
            if 'side' in s:
                s['positionSide'] = s['side']
                s['side'] = 'midline'
            s['name'] = re.sub(r' \((right|left)\)$', '', s['name'])
            if new != old:
                assert new not in seen, (new, old)
                svg = svg.replace(f'data-part="{old}"', f'data-part="{new}"')
                svg = re.sub(rf'(data-part="{re.escape(new)}"[^>]*data-name=")[^"]*(")', lambda m: m.group(1) + s['name'] + m.group(2), svg)
                svg = svg.replace(f'data-part="{new}" data-fma="{s.get("fma")}" data-name="{s["name"]}" data-side="{s.get("positionSide")}"',
                                  f'data-part="{new}" data-fma="{s.get("fma")}" data-name="{s["name"]}" data-side="midline"')
                s['id'] = new
        seen[s['id']] = True
    json.dump(side, open(js, 'w'), indent=1)
    open(svgp, 'w').write(svg)


def main():
    mode, layer, view = sys.argv[1], sys.argv[2], sys.argv[3]
    L = LAYERS[layer]
    if mode == 'list':
        j = job(layer, view, [-101.2, 0, 202.4, 481.2], (861, 2048), 'whole')
        render.render(j, L)
        fix_sides(os.path.join(j['refs'], f'whole-{view}-{L["id"]}'))
        return
    plan = json.load(open(os.path.join(O, 'refs', f'plan-{layer}-{view}.json')))
    for tid in sys.argv[4:]:
        p = plan[tid]
        j = job(layer, view, p['rect'], tuple(p['size']), f'tile-{tid}')
        render.render(j, L)
        fix_sides(os.path.join(j['refs'], f'tile-{tid}-{view}-{L["id"]}'))


if __name__ == '__main__':
    main()
