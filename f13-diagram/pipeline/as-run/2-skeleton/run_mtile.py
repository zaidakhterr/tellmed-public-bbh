"""Draw one muscle tile with F13 and score it: python -B run_mtile.py <view> <tile id>"""
import json, os, subprocess, sys
B = os.path.expandvars('$ATLAS_WORK/build2')
NAMES = {'head': 'the muscles of the head and face', 'neck': 'the muscles of the neck', 'chest': 'the muscles of the chest',
         'abdomen': 'the muscles of the abdominal wall', 'pelvis': 'the muscles of the hips and groin', 'upper-back': 'the muscles of the upper back',
         'lower-back': 'the muscles of the lower back', 'buttocks': 'the muscles of the buttocks', 'upper-arm': 'the muscles of the {side} shoulder and upper arm',
         'forearm': 'the muscles of the {side} forearm', 'hand': 'the muscles and tendons of the {side} hand', 'thigh': 'the muscles of the {side} thigh',
         'leg': 'the muscles of the {side} lower leg', 'foot': 'the muscles and tendons of the {side} foot'}
view, tid = sys.argv[1], sys.argv[2]
plan = json.load(open(f'{B}/tiles/mplan-{view}.json'))[tid]
btid = tid.split('~')[0]
side = btid.split('-')[0] if btid.split('-')[0] in ('left', 'right') else ''
base = btid.split('-', 1)[1] if side else btid
words = NAMES[base].format(side=side) + f', {view} view, as in this picture'
keep = f'{B}/tiles/mkeep-{tid.replace("~", "-")}-{view}.json'
json.dump(plan['owned'], open(keep, 'w'))
name = f'{B}/tiles/mtile-{btid}-{view}-3-fine-muscles'
flat = '--flat' in sys.argv
cmd = [sys.executable, '-B', f'{B}/tools/produce.py', name, f'mu-{tid.replace("~", "-")}-{view}' + ('-flat' if flat else ''), '--style', 'flat' if flat else 'line', '--words', words,
       '--gt', name + '.svg', '--keep', keep, '--categories', 'muscle,ligament'] + [x for x in sys.argv[3:] if x != '--flat']
r = subprocess.run(cmd, env=dict(os.environ, ATLAS_OUT=f'{B}/tilefigs'))
sys.exit(r.returncode)
