"""For screenshots only: a merged atlas folder (organs/viewer-atlas) = a copy of f13/atlas2 (read only) + this fragment."""
import json, os, shutil, glob
H = os.path.expandvars('$ATLAS_WORK')
src, frag, out = f'{H}/f13/atlas2', f'{H}/organs/atlas', f'{H}/organs/viewer-atlas'
os.makedirs(out, exist_ok=True)
m = json.load(open(f'{src}/manifest.json'))
f = json.load(open(f'{frag}/manifest.fragment.json'))
assert m['frame'] == f['frame']
for fig in m['figures']:
    shutil.copy(f'{src}/{fig["file"]}', f'{out}/{fig["file"]}')
for fig in f['figures']:
    shutil.copy(f'{frag}/{fig["file"]}', f'{out}/{fig["file"]}')
m['replaces'] = sorted(set(m['replaces']) | set(f['replaces']))
m['layers'] = dict(m.get('layers', {}), **f['layers'])
m['groups'] = m['groups'] + f['groups']
m['figures'] = m['figures'] + f['figures']
m['sources'] = list(dict.fromkeys(m['sources'] + f['sources']))
json.dump(m, open(f'{out}/manifest.json', 'w'), indent=1)
print(len(m['figures']), 'figures')
