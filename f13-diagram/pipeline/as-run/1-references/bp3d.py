"""BodyParts3D helpers: index, is-a / part-of trees, categories, ids. Data paths are passed in, never imported from."""
import csv, collections, json, os, re

DATA = os.path.expandvars('$ATLAS_WORK/data')
DL = os.path.join(DATA, 'dl', 'bp3d')
MESH = os.path.join(DATA, 'mesh')

def load_index():
    return json.load(open(os.path.join(DATA, 'index.json')))

def load_tree(kind):
    par = collections.defaultdict(set); name = {}
    with open(os.path.join(DL, f'{kind}_inclusion_relation_list.txt')) as fh:
        for row in csv.reader(fh, delimiter='\t'):
            if row[0] == 'parent id': continue
            par[row[2]].add(row[0]); name[row[0]] = row[1]; name[row[2]] = row[3]
    return par, name

def ancestors(par, c):
    out, stack, seen = [], [c], set()
    while stack:
        x = stack.pop()
        for p in sorted(par.get(x, ())):
            if p not in seen:
                seen.add(p); out.append(p); stack.append(p)
    return out

def side_of(name, bounds):
    n = name.lower()
    if re.search(r'\bright\b', n): return 'right'
    if re.search(r'\bleft\b', n): return 'left'
    cx = (bounds[0] + bounds[3]) / 2
    w = bounds[3] - bounds[0]
    if abs(cx) < 15 or (bounds[0] < -10 and bounds[3] > 10): return 'midline'
    return 'right' if cx < 0 else 'left'   # BodyParts3D: +x is the patient's left

def kebab_id(name, side):
    n = name.lower()
    n = re.sub(r'^set of ', '', n)
    n = re.sub(r'\b(right|left)\b', ' ', n)
    n = re.sub(r'\bof\s+(?=of\b)', '', n)
    n = re.sub(r'[^a-z0-9]+', '-', n).strip('-')
    n = re.sub(r'-of$', '', n)
    n = re.sub(r'-+', '-', n)
    return n if side == 'midline' else f'{side}-{n}'

CATS = [  # first match on the is-a ancestor names (and own name) wins
    ('skin', ['skin']),
    ('nerve', ['nerve', 'neural']),
    ('artery', ['artery', 'arterial', 'arteria']),
    ('vein', ['vein', 'venous', 'vena']),
    ('ligament', ['ligament', 'tendon', 'fascia', 'tract', 'membrane', 'retinaculum', 'aponeurosis']),
    ('muscle', ['muscle', 'head of muscle organ', 'zone of muscle organ', 'trapezius', 'interossei', 'lumbrical']),
    ('cartilage', ['cartilage', 'intervertebral disk']),
    ('bone', ['bone organ', 'bone', 'phalanx', 'vertebra', 'rib', 'sesamoid', 'sternum', 'manubrium']),
]

VISCERAL = r'mesentery|meso|peritone|omentum|laryn|thyro|hyo|vocal|conus elasticus|epiglott|lens|levator ani|' \
           r'optic|eyelid|tarsal plate|trochlea of|palpebr|falciform|coronary ligament|triangular ligament|round ligament|broad ligament|check ligament|cricoid|arytenoid'


def category(name, anc_names):
    """Nearest match wins: own name first, then is-a ancestors from the nearest up."""
    own = name.lower()
    if re.search(r'arteries|arterial', own): return 'artery'
    if re.search(r'veins|venous', own): return 'vein'
    if 'tensor fasciae' in own: return 'muscle'
    cat = None
    for term in [own] + [a.lower() for a in anc_names]:
        for c, kws in CATS:
            if any(re.search(r'\b' + re.escape(k), term) for k in kws):  # word start: no "rib" in "tributary
                cat = c; break
        if cat: break
    cat = cat or 'other'
    if cat == 'ligament' and re.search(VISCERAL, ' | '.join([own] + [a.lower() for a in anc_names[:4]])):
        return 'other'
    return cat


def obj_path(row):
    files = row['files']
    f = next((x for x in files if x.startswith('partof')), files[0])
    return os.path.join(MESH, f)
