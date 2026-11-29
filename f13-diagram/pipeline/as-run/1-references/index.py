"""Index BodyParts3D element OBJ headers: FJ id, FMA id, name, bounds. Usage: index.py <mesh_dir> <out.json>"""
import json, os, re, sys
root, out = sys.argv[1], sys.argv[2]
rows = {}
for tree in sorted(os.listdir(root)):
    d = os.path.join(root, tree)
    for f in sorted(os.listdir(d)):
        if not f.endswith('.obj'): continue
        h = {}
        with open(os.path.join(d, f), errors='replace') as fh:
            for line in fh:
                if not line.startswith('#'): break
                m = re.match(r'#\s*([^:]+?)\s*:\s*(.*)', line)
                if m: h[m.group(1)] = m.group(2).strip()
        b = re.findall(r'-?\d+\.?\d*', h.get('Bounds(mm)', ''))
        fj = f[:-4]
        r = rows.setdefault(fj, {'fj': fj, 'fma': h.get('Concept ID'), 'name': h.get('English name'),
            'bounds': [float(x) for x in b], 'files': [], 'logic': []})
        r['files'].append(os.path.join(tree, f)); r['logic'].append(h.get('Build-up logic'))
json.dump(list(rows.values()), open(out, 'w'), indent=0)
print(len(rows))
