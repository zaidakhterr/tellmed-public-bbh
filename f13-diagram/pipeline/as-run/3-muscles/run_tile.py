"""Draw one planned muscle tile (or one set of it) with F13 and score it (muscles pass I).

python -I -B run_tile.py <view> <tile> [--set N] [--flat] [--keep-file f.json --tag t] [--no-request]
Figure id: mi-<tile>[-sN|-<tag>]-<view>[-flat]; F13 slug i-<figure id>. Writes muscles/figs/<figure>.{svg,json}.
"""
import json, os, re, subprocess, sys
M = os.path.expandvars('$ATLAS_WORK/muscles')
PY = os.path.expandvars('$ATLAS_WORK/f13/.venv/bin/python')
NAMES = {'head': 'the muscles of the head and face', 'neck': 'the muscles of the neck', 'chest': 'the muscles of the chest',
         'abdomen': 'the muscles of the abdominal wall', 'upper-back': 'the muscles of the upper back', 'lower-back': 'the muscles of the lower back',
         'shoulder': 'the muscles of the {side} shoulder', 'upper-arm': 'the muscles of the {side} upper arm', 'forearm': 'the muscles of the {side} forearm',
         'hand': 'the muscles and tendons of the {side} hand', 'hip': 'the muscles of the {side} hip', 'thigh': 'the muscles of the {side} thigh',
         'leg': 'the muscles of the {side} lower leg', 'foot': 'the muscles and tendons of the {side} foot'}


def words(region, view, some=False, deep=False):
    side = region.split('-')[0] if region.split('-')[0] in ('left', 'right') else ''
    base = region.split('-', 1)[1] if side else region
    w = NAMES[base].format(side=side)
    if deep: w = 'some smaller ' + w.replace('the muscles', 'muscles')
    elif some: w = 'some of ' + w
    return w + f', {view} view, as in this picture'


def main():
    a = sys.argv[1:]
    view, tid = a[0], a[1]
    t = json.load(open(f'{M}/tiles/plan-{view}.json'))[tid]
    flat = '--flat' in a
    k = int(a[a.index('--set') + 1]) if '--set' in a else None
    if '--keep-file' in a:
        owned = json.load(open(a[a.index('--keep-file') + 1])); tag = a[a.index('--tag') + 1]
    elif k:
        owned = t['sets'][k - 1]; tag = f's{k}'
    else:
        owned = t['owned']; tag = ''
    fig = f'mi-{tid}' + (f'-{tag}' if tag else '') + f'-{view}' + ('-flat' if flat else '')
    keep = f'{M}/tiles/keep-{fig}.json'
    json.dump(owned, open(keep, 'w'))
    name = f'{M}/tiles/mt-{tid}-{view}-3-fine-muscles'
    w = words(t['region'], view, some=bool(tag), deep='.d' in tid)
    if tag.startswith('solo-'):  # one structure alone: name it (the dataset's name; words only pick the subject)
        nm = {p['id']: p['name'] for p in json.load(open(f'{M}/tiles/wbuf-{view}.json'))['parts']}[owned[0]]
        w = f'the {re.sub(r" [(](right|left)[)]$", "", nm).lower()}, {view} view, as in this picture'
    cmd = [PY, '-I', '-B', f'{M}/tools/produce.py', name, fig, '--style', 'flat' if flat else 'line', '--words', w, '--answer', f'i-{fig}',
           '--gt', name + '.svg', '--keep', keep, '--categories', 'muscle,ligament'] + (['--no-request'] if '--no-request' in a else [])
    r = subprocess.run(cmd, env=dict(os.environ, ATLAS_OUT=f'{M}/figs'))
    sys.exit(r.returncode)


if __name__ == '__main__':
    main()
