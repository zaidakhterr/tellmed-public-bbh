import sys, os, collections
sys.path.insert(0, os.path.expandvars('$ATLAS_WORK/build/snap/scripts'))
import bp3d
INDEX = bp3d.load_index(); par, nm = bp3d.load_tree('isa')
c = collections.Counter(); names = collections.defaultdict(set)
for r in INDEX:
    anc = [nm[a] for a in bp3d.ancestors(par, r['fma'])]
    cat = bp3d.category(r['name'], anc)
    if cat in ('bone', 'cartilage'):
        names[cat].add(r['name'])
for cat in names:
    print('==', cat, len(names[cat]))
    for n in sorted(names[cat]): print(n)
