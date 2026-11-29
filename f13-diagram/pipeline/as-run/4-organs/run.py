"""Draw one tile (or split set) with F13 and score it: python -I -B run.py <layer> <view> <tile id>[~sN] [--flat] [--no-request]"""
import json, os, subprocess, sys
O = os.path.expandvars('$ATLAS_WORK/organs')
WORDS = {
    'head': 'the brain and the eyes', 'mouth': 'the teeth, gums and tongue', 'larynx': 'the cartilages of the larynx',
    'thorax': 'the organs of the chest: heart, trachea and bronchial tree, oesophagus and thymus',
    'upper-abdomen': 'the organs of the upper abdomen: liver, gallbladder, stomach, spleen and pancreas',
    'lower-abdomen': 'the small and large intestine', 'pelvis': 'the organs of the pelvis: bladder, rectum and male genital organs',
    'deep-upper': 'the kidneys, adrenal glands, pancreas and duodenum', 'deep-lower': 'the ureters, colon, rectum and bladder',
}
layer, view, tid = sys.argv[1], sys.argv[2], sys.argv[3]
plan = json.load(open(f'{O}/refs/plan-{layer}-{view}.json'))[tid]
btid = tid.split('~')[0]
if layer == 'vessels':
    words = 'the arteries and veins of this region'
else:
    words = WORDS[btid]
if '~' in tid or '--plain' in sys.argv:
    side = json.load(open(f'{O}/refs/{layer}/tile-{btid}-{view}-{layer}.json'))
    nm = {x['id']: x['name'] for x in side['structures']}
    names = [nm[i].lower() for i in plan['owned'] if i in nm]
    words = ('only the outlined shapes in this picture, each one where it is, nothing added: ' + '; '.join(names))[:600]
words += f', {view} view, as in this picture'
safe = tid.replace('~', '-')
keep = f'{O}/tmp/keep-{layer}-{safe}-{view}.json'
json.dump(plan['owned'], open(keep, 'w'))
name = f'{O}/refs/{layer}/tile-{btid}-{view}-{layer}'
flat = '--flat' in sys.argv
fig = f'{layer}-{view}-{safe}' + ('-flat' if flat else '') + ('-' + sys.argv[sys.argv.index('--suffix') + 1] if '--suffix' in sys.argv else '')
cats = 'artery,vein' if layer == 'vessels' else 'organ'
cmd = [sys.executable, '-B', f'{O}/tools/produce.py', name, fig, '--style', 'flat' if flat else 'line', '--words', words,
       '--gt', name + '.svg', '--keep', keep, '--categories', cats] + [x for i, x in enumerate(sys.argv[4:], 4) if x not in ('--flat', '--plain', '--suffix') and sys.argv[i - 1] != '--suffix']
env = dict(os.environ, ATLAS_OUT=f'{O}/figs')
os.makedirs(f'{O}/figs', exist_ok=True)
r = subprocess.run(cmd, env=env)
sys.exit(r.returncode)
