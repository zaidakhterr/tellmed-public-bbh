"""Re-score the muscles pass's sternum patch from the file as shipped in f13/atlas2 (no F13 call: local files only).

python -I -B sternum.py <shipped svg> -> prints JSON with IoU, edge p95 and centroid per structure, and ok.
Rule (build2): IoU >= 0.5, drawn outline p95 <= 3 frame units from the reference outline, centroid <= 2 units.
Reference: muscles/refs/sternum-front-3-fine-bones.svg (frame units). Scoring resolution: the drawing's own (sent px / 2).
"""
import json, os, re, sys
from shapely.ops import unary_union
H = os.path.expandvars('$ATLAS_WORK')
sys.path.insert(0, f'{H}/muscles/tools')
import geom  # noqa: E402

shipped = sys.argv[1]
svg = open(shipped).read()
m = [float(v) for v in re.search(r'matrix\(([^)]+)\)', svg).group(1).split()]
m = [m[0], 0, 0, m[3], m[4], m[5]]
rep = json.load(open(f'{H}/muscles/figs/mx-sternum-front.json'))
res = (rep['sent_px'][0] / 2) / rep['sent_rect'][2]
assert abs(rep['place']['matrix'][0] - m[0]) < 1e-5, (rep['place']['matrix'], m)
m = rep['place']['matrix']

ref = {}
rsvg = open(f'{H}/muscles/refs/sternum-front-3-fine-bones.svg').read()
for mm in re.finditer(r'<g data-part="([^"]+)"[^>]*>(.*?)</g>', rsvg, re.S):
    if mm.group(1) != 'body':
        ref[mm.group(1)] = geom.evenodd_geom([r for d in re.findall(r'\sd="([^"]+)"', mm.group(2)) for r in geom.parse_rings(d)])

drawn = {}
for mm in re.finditer(r'(<g data-part="([^"]+)"[^>]*>)(.*?)(?=<g data-part=|</svg>)', svg, re.S):
    pid, head, inner = mm.group(2), mm.group(1), mm.group(3)
    if 'data-status="union"' in head:
        d = re.search(r'fill-rule="evenodd" d="([^"]*)"', inner).group(1)
        drawn[pid] = geom.evenodd_geom(geom.to_frame(geom.parse_rings(d), m))
    else:
        comps = re.findall(r'<g id="[^"]+-c\d+"[^>]*>(.*?)</g>', inner, re.S)
        drawn[pid] = unary_union([geom.nonzero_geom(geom.to_frame(geom.parse_rings(' '.join(re.findall(r'\sd="([^"]+)"', c))), m)) for c in comps])

kids = ['manubrium', 'body-of-sternum', 'xiphoid-process']
out = {k: geom.score(ref[k], drawn[k], res) for k in kids}
out['sternum'] = geom.score(unary_union([ref[k] for k in kids]), drawn['sternum'], res)
out['all_ok'] = all(v['ok'] for v in out.values() if isinstance(v, dict))
out['res_px_per_unit'] = round(res, 2)
print(json.dumps(out, indent=1))
