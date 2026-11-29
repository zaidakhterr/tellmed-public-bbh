"""Level of detail for organs and vessels: which node is a whole organ (part), which is a dataset part of it (sub-part),
and the union parents (a whole organ the dataset only has in parts). Names and FMA ids of the parents come from the
BodyParts3D part-of tree (checked with tools/tree.py); none is invented.
"""
import re

# union parent id -> English, German, FMA (part-of tree concept), and how a child is recognised
UNIONS = {
    'liver': dict(en='Liver', de='Leber', fma='FMA7197'),
    'heart': dict(en='Heart', de='Herz', fma='FMA7088'),
    'brain': dict(en='Brain', de='Gehirn', fma='FMA50801'),
    'right-eyeball': dict(en='Right eyeball', de='Rechter Augapfel', fma='FMA12514', side='right'),
    'left-eyeball': dict(en='Left eyeball', de='Linker Augapfel', fma='FMA12515', side='left'),
    'small-intestine': dict(en='Small intestine', de='Dünndarm', fma='FMA7200'),
    'large-intestine': dict(en='Large intestine', de='Dickdarm', fma='FMA7201'),
    'thymus': dict(en='Thymus', de='Thymus', fma='FMA9607'),
    'right-bronchial-tree': dict(en='Right bronchial tree', de='Rechter Bronchialbaum', fma='FMA26661', side='right'),
    'left-bronchial-tree': dict(en='Left bronchial tree', de='Linker Bronchialbaum', fma='FMA26662', side='left'),
    'aorta': dict(en='Aorta', de='Aorta', fma='FMA3734'),
}

BRAIN = r'gyrus|lobule|occipital-lobe|insula$|cerebellum|^pons$|midbrain|medulla-oblongata|white-matter|corpus-callosum|thalamus|caudate-nucleus|' \
        r'putamen|globus-pallidus|hippocampus|amygdala|fornix|internal-capsule|choroid-plexus|ventricle$|commissure|colliculus|geniculate|' \
        r'habenula|hypothalamus|mammillary|pineal|tuber-cinereum|lamina-terminalis|septum-of-telencephalon|stria|interpeduncular|aqueduct|interventricular-foramen'
EYE = r'sclera|cornea|iris$|lens$|retina|choroid$|vitreous|corona-ciliaris|anterior-chamber|suspensory-ligament'


def union_of(sid, meta=None):
    s = sid
    if re.match(r'hepatovenous-segment|caudate-lobe-of-liver$', s):
        return 'liver'
    if re.match(r'(right-|left-)?wall-of-(atrium|ventricle)$', s):
        return 'heart'
    if re.search(EYE, s):
        return 'right-eyeball' if s.startswith('right-') else 'left-eyeball' if s.startswith('left-') else None
    if re.search(BRAIN, s) and not re.search(r'artery|vein', s):
        return 'brain'
    if re.match(r'duodenum$|(proximal|middle|distal)-part-of-(jejunum|ileum)$|ileocecal-junction$', s):
        return 'small-intestine'
    if re.match(r'appendix$|(ascending|transverse|descending)-colon$|rectum$', s):
        return 'large-intestine'
    if re.match(r'(right|left)-lobe-of-thymus$', s):
        return 'thymus'
    if re.match(r'right-(main-bronchus-proper|.*bronchial-tree)$|(lateral|medial)-segmental-bronchial-tree$', s):
        return 'right-bronchial-tree'
    if re.match(r'left-(main-bronchus|.*bronchial-tree)$|(superior|inferior)-lingular-bronchial-tree$', s):
        return 'left-bronchial-tree'
    if re.match(r'ascending-aorta$|arch-of-aorta$|descending-thoracic-aorta$|abdominal-aorta$', s):
        return 'aorta'
    return None


GROUPS = [
    dict(id='organs-head-neck', parent='organs', en='Head and neck organs', de='Organe von Kopf und Hals'),
    dict(id='organs-thorax', parent='organs', en='Chest organs', de='Brustorgane'),
    dict(id='organs-abdomen', parent='organs', en='Abdominal organs', de='Bauchorgane'),
    dict(id='organs-pelvis', parent='organs', en='Pelvic organs', de='Beckenorgane'),
    dict(id='organs-teeth', parent='organs-head-neck', en='Teeth', de='Zähne'),
    dict(id='vessels-head-neck', parent='vessels', en='Vessels of head and neck', de='Gefäße von Kopf und Hals'),
    dict(id='vessels-thorax', parent='vessels', en='Vessels of the chest', de='Gefäße des Brustkorbs'),
    dict(id='vessels-abdomen-pelvis', parent='vessels', en='Vessels of abdomen and pelvis', de='Gefäße von Bauch und Becken'),
    dict(id='vessels-right-upper-limb', parent='vessels', en='Vessels of the right arm', de='Gefäße des rechten Arms'),
    dict(id='vessels-left-upper-limb', parent='vessels', en='Vessels of the left arm', de='Gefäße des linken Arms'),
    dict(id='vessels-right-lower-limb', parent='vessels', en='Vessels of the right leg', de='Gefäße des rechten Beins'),
    dict(id='vessels-left-lower-limb', parent='vessels', en='Vessels of the left leg', de='Gefäße des linken Beins'),
]
DE = {u: v['de'] for u, v in UNIONS.items()}

ORGAN_GROUP_REGION = {
    'brain': 'organs-head-neck', 'pituitary': 'organs-head-neck', 'eyes': 'organs-head-neck', 'lacrimal': 'organs-head-neck',
    'mouth': 'organs-head-neck', 'larynx': 'organs-head-neck', 'airways': 'organs-thorax', 'oesophagus': 'organs-thorax',
    'thymus': 'organs-thorax', 'heart': 'organs-thorax', 'liver': 'organs-abdomen', 'biliary': 'organs-abdomen',
    'stomach': 'organs-abdomen', 'spleen': 'organs-abdomen', 'pancreas': 'organs-abdomen', 'small-intestine': 'organs-abdomen',
    'large-intestine': 'organs-abdomen', 'adrenals': 'organs-abdomen', 'urinary': 'organs-abdomen', 'genital': 'organs-pelvis',
}
UNION_REGION = {'liver': 'organs-abdomen', 'heart': 'organs-thorax', 'brain': 'organs-head-neck', 'right-eyeball': 'organs-head-neck',
                'left-eyeball': 'organs-head-neck', 'small-intestine': 'organs-abdomen', 'large-intestine': 'organs-abdomen',
                'thymus': 'organs-thorax', 'right-bronchial-tree': 'organs-thorax', 'left-bronchial-tree': 'organs-thorax', 'aorta': 'vessels-thorax'}

# main vessels: parts (drawn and labelled at the whole-body level); every other vessel is a sub-part (from z 2.35)
TRUNK = re.compile(r'^((right|left)-)?(pulmonary-trunk|pulmonary-artery|(superior|inferior)-pulmonary-vein|superior-vena-cava|inferior-vena-cava|'
                   r'brachiocephalic-(artery|vein)|subclavian-(artery|vein)|axillary-(artery|vein)|brachial-artery|(radial|ulnar)-artery|'
                   r'common-carotid-artery|internal-carotid-artery|vertebral-artery|basilar-artery|internal-jugular-vein|'
                   r'(common|external|internal)-iliac-(artery|vein)|femoral-(artery|vein)|popliteal-(artery|vein)|(anterior|posterior)-tibial-artery|'
                   r'(great|small)-saphenous-vein|(cephalic|basilic)-vein|celiac-trunk|(superior|inferior)-mesenteric-(artery|vein)|renal-(artery|vein)|'
                   r'splenic-(artery|vein)|hepatic-portal-vein|azygos-vein|plantar-arch|superficial-palmar-arterial-arch|deep-palmar-arch|'
                   r'dorsalis-pedis-artery|dorsal-venous-arch-of-foot)$')


def vessel_region(meta_box_centre, sid):
    x, y = meta_box_centre
    side = 'right' if sid.startswith('right-') else 'left' if sid.startswith('left-') else None
    if y < 70:
        return 'vessels-head-neck'
    if abs(x) > 42 and y < 290:
        return f'vessels-{side or ("right" if x < 0 else "left")}-upper-limb'
    if y >= 245:
        return f'vessels-{side or ("right" if x < 0 else "left")}-lower-limb'
    if y < 165:
        return 'vessels-thorax'
    return 'vessels-abdomen-pelvis'


def lod_of(sid, layer, organ_group=None, centre=None):
    """(level, parent) of a node."""
    u = union_of(sid)
    if u:
        return 'sub-part', u
    if layer == 'vessels':
        return ('part' if TRUNK.match(sid) else 'sub-part'), vessel_region(centre or (0, 100), sid)
    if re.search(r'tooth$', sid):
        return 'part', 'organs-teeth'
    return 'part', ORGAN_GROUP_REGION.get(organ_group or '', 'organs-abdomen')


def colours(layer, sid, meta):
    if layer == 'vessels' or sid == 'aorta':
        cat = (meta or {}).get('category')
        vein = cat == 'vein' or (cat is None and re.search(r'vein|vena|venous', sid))
        return ('#4f74c8', '#1f3570') if vein else ('#d8493f', '#7a1d18')
    g = (meta or {}).get('organGroup') or {'liver': 'liver', 'heart': 'heart', 'brain': 'brain', 'right-eyeball': 'eyes', 'left-eyeball': 'eyes',
                                            'small-intestine': 'small-intestine', 'large-intestine': 'large-intestine', 'thymus': 'thymus',
                                            'right-bronchial-tree': 'airways', 'left-bronchial-tree': 'airways'}.get(sid)
    return ORGAN_FILL.get(g, '#e3a596'), '#6e332c'


# muted textbook hues per organ group (the skeleton and muscles use one fill per system; organs are told apart by colour)
ORGAN_FILL = {
    'brain': '#eab8b0', 'pituitary': '#d9a0a8', 'eyes': '#eef0f2', 'lacrimal': '#c9d8e6', 'mouth': '#f1ece0', 'larynx': '#cfe0e8',
    'airways': '#cfdfe6', 'oesophagus': '#e7b2a0', 'thymus': '#ead6b0', 'heart': '#c95a50', 'liver': '#b0675a', 'biliary': '#a9c27a',
    'stomach': '#e6ab95', 'spleen': '#9c5868', 'pancreas': '#e8c88a', 'small-intestine': '#f0bfae', 'large-intestine': '#d9a58e',
    'adrenals': '#e5c070', 'urinary': '#b06a5e', 'genital': '#dcaab6',
}
