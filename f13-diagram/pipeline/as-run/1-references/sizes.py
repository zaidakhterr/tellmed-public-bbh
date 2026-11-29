"""SVG size budget: as written, and re-encoded compactly (relative commands, 1 decimal, names moved to
a sidecar, fill by class), plus gzip. Usage: sizes.py <svg dir> [<svg dir> ...]; writes out/sizes.json"""
import glob, gzip, json, os, re, sys

def compact(svg):
    head = svg[:svg.index('<g data-part="body">')]
    head = re.sub(r'<desc>.*?</desc>', '', head, flags=re.S)
    out = [head]
    for g in re.finditer(r'<g ([^>]*)><path d="([^"]+)" fill="([^"]+)"[^>]*/></g>', svg):
        attrs, d, fill = g.groups()
        pid = re.search(r'data-part="([^"]+)"', attrs).group(1)
        rel = []
        for sub in re.findall(r'M[^Z]+Z', d):
            pts = [tuple(map(float, p.split())) for p in re.findall(r'[ML]([-\d.]+ [-\d.]+)', sub)]
            x0, y0 = pts[0]
            s = 'M%.1f %.1f' % (x0, y0)
            px, py = round(x0, 1), round(y0, 1)
            seg = []
            for x, y in pts[1:]:
                x, y = round(x, 1), round(y, 1)
                dx, dy = round(x - px, 1), round(y - py, 1)
                if dx == 0 and dy == 0: continue
                seg.append(('%g %g' % (dx, dy)))
                px, py = x, y
            rel.append(s + 'l' + ' '.join(seg) + 'z')
        out.append(f'<path data-part="{pid}" fill="{fill}" d="{"".join(rel)}"/>')
    out.append('</svg>')
    return '\n'.join(out)

res = {}
for d in sys.argv[1:]:
    for f in sorted(glob.glob(os.path.join(d, '*.svg'))):
        s = open(f).read(); c = compact(s)
        res[os.path.relpath(f, os.path.dirname(sys.argv[1].rstrip('/')))] = dict(
            parts=s.count('data-part=') - 1, kb=round(len(s) / 1024, 1), compact_kb=round(len(c) / 1024, 1),
            compact_gzip_kb=round(len(gzip.compress(c.encode())) / 1024, 1))
out = os.path.join(os.path.expandvars('$ATLAS_WORK/data'), os.environ.get('ATLAS_OUT', 'out'), 'sizes.json')
json.dump(res, open(out, 'w'), indent=1)
for k, v in res.items():
    if 'whole-body' in k or 'knee' in k or 'hand' in k: print(k.ljust(58), v)
