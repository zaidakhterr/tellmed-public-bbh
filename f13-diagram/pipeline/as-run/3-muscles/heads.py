"""Muscles whose heads or parts are separate meshes in BodyParts3D, and their parent muscle (the third zoom level).

The parent's name comes from the dataset only:
- from a head's own FMA name: 'Long head of right triceps brachii' -> 'Right triceps brachii';
- for the quadriceps, from the is-a ancestor 'zone of quadriceps femoris' that rectus femoris and the three vasti share.
The parent's FMA id is given only where the dataset has one (BodyParts3D's part-of tree: the pectoralis major).
"""
import re

HEAD_RX = re.compile(r'^(?P<head>[a-z ]+?) (?:head|part) of (?P<side>right|left) (?P<muscle>.+)$')
QUADRICEPS = ('rectus femoris', 'vastus lateralis', 'vastus medialis', 'vastus intermedius')
# parents the dataset's part-of tree names, with their FMA ids
PARTOF_FMA = {'right pectoralis major': 'FMA13373', 'left pectoralis major': 'FMA13374'}
SKIP = ('longus colli', 'cricothyroid', 'papillary')  # deep neck, larynx, heart: not this atlas's muscles


def parent_of(name):
    """Dataset name of a part ('Long head of right triceps brachii') -> (parent id, parent name, fma or None) or None."""
    n = re.sub(r'\s*\((right|left)\)$', '', name.strip()).lower()
    m = HEAD_RX.match(n)
    if m:
        mus = m.group('muscle')
        if any(s in mus for s in SKIP):
            return None
        side = m.group('side')
        pname = f'{side.capitalize()} {mus}'
        return f'{side}-{re.sub(r"[^a-z0-9]+", "-", mus).strip("-")}', pname, PARTOF_FMA.get(pname.lower())
    m = re.match(r'^(right|left) (.+)$', n)
    if m and m.group(2) in QUADRICEPS:
        side = m.group(1)
        return f'{side}-quadriceps-femoris', f'{side.capitalize()} quadriceps femoris', None
    return None


def families(parts):
    """parts: rows with 'id' and 'name' -> {parent id: dict(name, fma, children=[ids])} with at least two children."""
    fam = {}
    for p in parts:
        r = parent_of(p['name'])
        if r:
            pid, pname, fma = r
            fam.setdefault(pid, dict(name=pname, fma=fma, children=[]))['children'].append(p['id'])
    return {k: v for k, v in fam.items() if len(v['children']) >= 2}
