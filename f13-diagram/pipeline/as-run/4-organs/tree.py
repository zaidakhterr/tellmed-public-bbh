"""Print the part-of subtree under a concept name, marking concepts that have a mesh: python -I tree.py "<name>" [depth]"""
import csv, json, os, sys, collections
DL = os.path.expandvars('$ATLAS_WORK/data/dl/bp3d')
el = json.load(open(os.path.expandvars('$ATLAS_WORK/organs/tmp/elements.json')))
mesh = collections.defaultdict(list)
for e in el: mesh[e['fma']].append(e)
kids = collections.defaultdict(list); name = {}
for row in csv.reader(open(f'{DL}/partof_inclusion_relation_list.txt'), delimiter='\t'):
    if row[0] == 'parent id': continue
    kids[row[0]].append(row[2]); name[row[0]] = row[1]; name[row[2]] = row[3]
target = sys.argv[1].lower(); depth = int(sys.argv[2]) if len(sys.argv) > 2 else 9
roots = [c for c, n in name.items() if n.lower() == target]
def walk(c, d):
    ms = mesh.get(c, [])
    tag = ' '.join(f"[{m['fj']} {m['cat']} {m['size']}]" for m in ms[:4]) + (f' +{len(ms)-4}' if len(ms) > 4 else '')
    print('  ' * d + f'{name[c]} ({c}) {tag}')
    if d < depth:
        for k in sorted(kids.get(c, []), key=lambda k: name[k]): walk(k, d + 1)
for r in roots: walk(r, 0)
