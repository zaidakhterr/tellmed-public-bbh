"""Draw one depth-layer figure with F13 and score it (muscles pass I).

python -I -B run_layer.py <region> <view> <k> [--flat] [--set N] [--no-request]
Reference: the data agent's v2 physio peel (read only), data/out/v2/refs/physio/<region>-<view>-3-fine-muscles-<layer>.
Layer k = 1 superficial, 2 intermediate, 3 deep. The figure keeps the soft parts of that peel (depthLayer == k; for the
deep figure depthLayer >= 3, so a fourth 'deepest' peel is drawn where it shows through the third), so every muscle is
drawn in one layer figure per view. Sets (--set) split those parts into groups that do not touch (sets in
muscles/tiles/lsets-<region>-<view>-<k>.json).
"""
import json, os, subprocess, sys
M = os.path.expandvars('$ATLAS_WORK/muscles')
V2 = os.path.expandvars('$ATLAS_WORK/data/out/v2')
PY = os.path.expandvars('$ATLAS_WORK/f13/.venv/bin/python')
LAYERS = {1: 'superficial', 2: 'intermediate', 3: 'deep'}
WHERE = {'right-shoulder': 'of the right shoulder', 'lumbar-spine-sacrum': 'of the lower back, lumbar spine and sacrum', 'right-hip': 'of the right hip',
         'right-knee': 'around the right knee'}


def owned(region, view, k):
    side = json.load(open(f'{V2}/refs/physio/{region}-{view}-3-fine-muscles-{LAYERS[k]}.json'))
    return [s['id'] for s in side['structures'] if s['category'] in ('muscle', 'ligament') and s.get('depthLayer') and
            (s['depthLayer'] == k if k < 3 else s['depthLayer'] >= 3)]


def main():
    a = sys.argv[1:]
    region, view, k = a[0], a[1], int(a[2])
    flat = '--flat' in a
    ids = owned(region, view, k)
    tag = ''
    if '--set' in a:
        n = int(a[a.index('--set') + 1])
        ids = json.load(open(f'{M}/tiles/lsets-{region}-{view}-{k}.json'))[n - 1]; tag = f'-s{n}'
    if '--solo' in a:
        ids = [a[a.index('--solo') + 1]]; tag = f'-solo-{ids[0]}'
    fig = f'ml-{region}-{view}-{k}{tag}' + ('-flat' if flat else '')
    keep = f'{M}/tiles/keep-{fig}.json'
    json.dump(ids, open(keep, 'w'))
    name = f'{V2}/refs/physio/{region}-{view}-3-fine-muscles-{LAYERS[k]}'
    words = f'the {"" if not tag else "some of the "}{LAYERS[k]} muscles {WHERE[region]}, {view} view, as in this picture'.replace('the some of the', 'some of the')
    if '--solo' in a:
        side = json.load(open(f'{V2}/refs/physio/{region}-{view}-3-fine-muscles-{LAYERS[k]}.json'))
        nm = {x['id']: x['name'] for x in side['structures']}[ids[0]]
        words = f'the {nm.lower()}, {view} view, as in this picture'
    cmd = [PY, '-I', '-B', f'{M}/tools/produce.py', name, fig, '--style', 'flat' if flat else 'line', '--words', words, '--answer', f'i-{fig}',
           '--gt', f'{V2}/svg/physio/{region}-{view}-3-fine-muscles-{LAYERS[k]}.svg', '--keep', keep, '--categories', 'muscle,ligament'] + (['--no-request'] if '--no-request' in a else [])
    r = subprocess.run(cmd, env=dict(os.environ, ATLAS_OUT=f'{M}/figs'))
    sys.exit(r.returncode)


if __name__ == '__main__':
    main()
