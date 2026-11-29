"""A local merge for screenshots only: f13/atlas2 (read only) with its muscles figures and shoulder layers replaced by this
pass's fragment -> muscles/viewer/atlas-in/ (manifest.json + every SVG it names). The real merge is a later step.

python -I -B merge_local.py
"""
import json, os, shutil, glob
H = os.path.expandvars('$ATLAS_WORK')
A2, M = f'{H}/f13/atlas2', f'{H}/muscles'
OUT = f'{M}/viewer/atlas-in'


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in glob.glob(f'{OUT}/*'):
        os.replace(f, f'{M}/tmp/old-atlas-in-' + os.path.basename(f))
    man = json.load(open(f'{A2}/manifest.json'))
    frag = json.load(open(f'{M}/atlas/manifest.fragment.json'))
    patch = {f['replacesFigure']: f for f in frag.get('skeletonPatch', {}).get('figures', [])}
    keep = [f for f in man['figures'] if f['system'] not in ('muscles', 'shoulder-2', 'shoulder-3') and f['id'] not in patch]
    for f in keep:
        shutil.copy(f'{A2}/{f["file"]}', f'{OUT}/{f["file"]}')
    for f in frag['figures'] + list(patch.values()):
        shutil.copy(f'{M}/atlas/{f["file"]}', f'{OUT}/{f["file"]}')
    old_groups = [g for g in man['groups'] if not g['id'].startswith('muscles-')]
    man['groups'] = old_groups + frag['groups']
    man['figures'] = keep + list(patch.values()) + frag['figures']
    man['layers'] = frag['layers']
    man['passRule'] = man['passRule'] + ' Muscles: ' + frag['passRule']
    json.dump(man, open(f'{OUT}/manifest.json', 'w'), indent=1)
    print(len(keep), 'figures kept from atlas2,', len(frag['figures']), 'from this pass')


if __name__ == '__main__':
    main()
