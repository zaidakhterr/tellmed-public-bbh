"""Draw one refine-pass tile with F13 and score it: python -B run_jtile.py <view> <tile id> [--flat] [--no-request]"""
import json, os, subprocess, sys
B = os.path.expandvars('$ATLAS_WORK/build2')
view, tid = sys.argv[1], sys.argv[2]
t = json.load(open(f'{B}/tiles/plan2-{view}.json'))[tid]
fid = tid.replace('~', '-')
keep = f'{B}/tiles/keep2-{fid}-{view}.json'
json.dump(t['owned'] + list(t.get('cuts', {})), open(keep, 'w'))
flat = '--flat' in sys.argv
name = f'{B}/tiles/tile-{tid.split("~")[0]}-{view}-3-fine-bones'
cmd = [sys.executable, '-B', f'{B}/tools/produce.py', name, f'sk2-{fid}-{view}' + ('-flat' if flat else ''), '--style', 'flat' if flat else 'line',
       '--words', f"{t['words']}, {view} view, as in this picture", '--gt', name + '.svg', '--keep', keep, '--categories', 'bone,cartilage'] + [x for x in sys.argv[3:] if x != '--flat']
r = subprocess.run(cmd, env=dict(os.environ, ATLAS_OUT=f'{B}/tilefigs'))
sys.exit(r.returncode)
