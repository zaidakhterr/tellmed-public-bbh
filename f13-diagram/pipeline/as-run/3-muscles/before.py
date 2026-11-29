"""Denominators, and the atlas before this pass (f13/atlas2, read only) re-mapped onto this pass's structure list by FMA id.

python -I -B before.py -> muscles/atlas/denominators.json
- total in the dataset: every soft part (muscle, tendon, fascia, ligament) the v2 classifier copy selects for the whole
  body, visible or not (396);
- visible in the reference, per view: at least VISIBLE frame units^2 of it is the nearest surface in the whole-body
  render at 8 px per unit (~3.6 x 3.6 mm on the body); the raw count of parts with at least one pixel is given too;
- before: atlas2's named muscle parts (exact or split under the position bound) whose FMA id is one of ours.
"""
import json, os
H = os.path.expandvars('$ATLAS_WORK')
M = f'{H}/muscles'
VISIBLE = 1.0


def main():
    man = json.load(open(f'{H}/f13/atlas2/manifest.json'))
    out = {}
    for view in ('front', 'back'):
        w = json.load(open(f'{M}/tiles/wbuf-{view}.json'))
        soft = [p for p in w['parts'] if p['category'] in ('muscle', 'ligament')]
        vis = [p for p in soft if p['px'] and p['area'] >= VISIBLE]
        any_px = [p for p in soft if p['px']]
        fma_vis = {p['fma'] for p in vis}
        fma_any = {p['fma'] for p in any_px}
        before = set()
        for f in man['figures']:
            if f['system'] != 'muscles' or f['view'] != view: continue
            for p in f['parts']:
                if p.get('fma') and p.get('status') in ('exact', 'split'):
                    before.add('FMA' + p['fma'].split(':')[1])
        out[view] = dict(total=len(w['all']), visible=len(vis), visibleAnyPixel=len(any_px), drawnBefore=len(before),
                         drawnBeforeOfVisible=len(before & fma_vis), drawnBeforeOfAnyPixel=len(before & fma_any),
                         note='before = f13/atlas2 muscle parts named (exact or split, position bound) re-mapped by FMA id; atlas2 used the frozen classifier, '
                              'so a few of its parts (filed differently) are not in this list',
                         beforeNotInList=sorted(before - fma_any))
    json.dump(dict(visibleThreshold=f'{VISIBLE} frame units^2', **out), open(f'{M}/atlas/denominators.json', 'w'), indent=1)
    print(json.dumps(out, indent=1))


if __name__ == '__main__':
    main()
