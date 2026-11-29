"""Second-pass jobs: split a tile (or a layer figure) whose structures still fail into sets of structures that do not
touch, and list only the sets that hold a failing structure (muscles pass I).

python -I -B sets.py tiles <view> [k]          -> prints batch jobs; writes plan-<view>.json 'sets2'
python -I -B sets.py layers [k]                -> prints batch jobs; writes tiles/lsets-<region>-<view>-<layer>.json
A structure fails when no drawing so far names it (atlas/assembly-*.json) and it shows at least MIN_AREA units^2.
Touching = reference shapes closer than GAP frame units.
"""
import glob, json, math, os, re, sys
M = os.path.expandvars('$ATLAS_WORK/muscles')
sys.path.insert(0, f'{M}/tools')
from assemble import ref_groups
MIN_AREA, GAP, PER_SET = 1.0, 0.6, 7


def colour(ids, geo, k):
    adj = {i: {j for j in ids if j != i and geo[i].distance(geo[j]) < GAP} for i in ids}
    col = {}
    for i in sorted(ids, key=lambda i: -geo[i].area):
        taken = {col[j] for j in adj[i] if j in col}
        c = next((c for c in range(k) if c not in taken), None)
        if c is None:
            c = min(range(k), key=lambda c: sum(1 for v in col.values() if v == c))
        col[i] = c
    out = [[i for i in ids if col[i] == c] for c in range(k)]
    return [s for s in out if s]


def main():
    mode = sys.argv[1]
    jobs = []
    if mode == 'tiles':
        view = sys.argv[2]
        kforce = int(sys.argv[3]) if len(sys.argv) > 3 else None
        plan = json.load(open(f'{M}/tiles/plan-{view}.json'))
        rep = json.load(open(f'{M}/atlas/assembly-muscles-{view}.json'))
        st = {r['id']: r for r in rep['per_structure']}
        for tid, t in plan.items():
            if t.get('skip') or not os.path.exists(f'{M}/tiles/mt-{tid}-{view}-3-fine-muscles.svg'):
                continue
            if not glob.glob(f'{M}/figs/mi-{tid}-{view}*.json') or (len(sys.argv) > 4 and not re.search(sys.argv[4], tid)):
                continue  # first pass not drawn yet, or outside the regex
            fail = [s for s in t['owned'] if s in st and st[s]['status'] != 'matched' and st[s]['area'] >= MIN_AREA]
            if not fail or len(t['owned']) < 2:
                continue
            geo = ref_groups(f'{M}/tiles/mt-{tid}-{view}-3-fine-muscles.svg')
            ids = [s for s in t['owned'] if s in geo]
            k = kforce or min(4, max(2, math.ceil(len(ids) / PER_SET)))
            ss = colour(ids, geo, k)
            t['sets2'] = ss
            for n, s in enumerate(ss, 1):
                if any(f in s for f in fail):
                    json.dump(s, open(f'{M}/tiles/sets2-{tid}-{view}-s{n}.json', 'w'))
                    jobs.append(f'{view} {tid} --keep-file {M}/tiles/sets2-{tid}-{view}-s{n}.json --tag k{k}s{n} --flat')
        json.dump(plan, open(f'{M}/tiles/plan-{view}.json', 'w'), indent=1)
    else:
        from run_layer import LAYERS, owned, V2
        for jp in sorted(glob.glob(f'{M}/atlas/assembly-layer*.json')):
            rep = json.load(open(jp))
            region, view, k = rep['region'], rep['view'], rep['layer']
            fail = [r['id'] for r in rep['per_structure'] if r['status'] != 'matched' and r['area'] >= MIN_AREA]
            if not fail: continue
            geo = ref_groups(f'{V2}/svg/physio/{region}-{view}-3-fine-muscles-{LAYERS[k]}.svg')
            ids = [s for s in owned(region, view, k) if s in geo]
            if len(ids) < 2: continue
            n_sets = min(4, max(2, math.ceil(len(ids) / PER_SET)))
            ss = colour(ids, geo, n_sets)
            json.dump(ss, open(f'{M}/tiles/lsets-{region}-{view}-{k}.json', 'w'))
            for n, s in enumerate(ss, 1):
                if any(f in s for f in fail):
                    jobs.append(f'L {region} {view} {k} --set {n} --flat')
    for j in jobs:
        print(j)


if __name__ == '__main__':
    main()
