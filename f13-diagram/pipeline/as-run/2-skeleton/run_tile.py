"""Draw one tile with F13 and score it: python -B run_tile.py <view> <tile id> [--no-request]"""
import json, os, subprocess, sys
B = os.path.expandvars('$ATLAS_WORK/build2')
WORDS = {
    'head-neck': 'the bones of the skull and the cervical spine', 'thorax': 'the bones of the rib cage: ribs, costal cartilages, sternum and thoracic spine',
    'hand': 'the bones of the {side} hand and wrist', 'forearm': 'the radius and ulna of the {side} forearm', 'arm': 'the {side} clavicle, scapula and humerus',
    'pelvis': 'the bones of the pelvis and the lumbar spine', 'thigh': 'the {side} femur and patella', 'leg': 'the {side} tibia and fibula',
    'foot': 'the bones of the {side} foot',
    'ribs': 'the {side} ribs and costal cartilages', 'thorax-mid': 'the sternum and the thoracic spine',
}
view, tid = sys.argv[1], sys.argv[2]
plan = json.load(open(f'{B}/tiles/plan-{view}.json'))[tid]
btid = tid.split('~')[0]
side = btid.split('-')[0] if btid.split('-')[0] in ('left', 'right') else ''
base = btid.split('-', 1)[1] if side else btid
words = WORDS[base].format(side=side) + f', {view} view, as in this picture'
keep = f'{B}/tiles/keep-{tid.replace("~", "-")}-{view}.json'
json.dump(plan['owned'], open(keep, 'w'))
name = f'{B}/tiles/tile-{btid}-{view}-3-fine-bones'
flat = '--flat' in sys.argv
cmd = [sys.executable, '-B', f'{B}/tools/produce.py', name, f'sk-{tid.replace("~", "-")}-{view}' + ('-flat' if flat else ''), '--style', 'flat' if flat else 'line', '--words', words,
       '--gt', name + '.svg', '--keep', keep, '--categories', 'bone,cartilage'] + [x for x in sys.argv[3:] if x != '--flat']
env = dict(os.environ, ATLAS_OUT=f'{B}/tilefigs')
r = subprocess.run(cmd, env=env)
sys.exit(r.returncode)
