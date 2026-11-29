import os, sys, numpy as np
sys.path.insert(0, os.path.expandvars('$ATLAS_WORK/organs/tools'))
import orender, render
for e in render.ELEMENTS:
    if e.get('organ') == 'liver':
        v, f = render.load_mesh(e)
        c = v[f].mean(axis=1).mean(axis=0)
        print(f"{e['name']:32s} {e['fj']}  x {c[0]:7.1f} (+ = patient's left)  y {c[1]:7.1f} (- = anterior)  z {c[2]:7.1f}  verts {len(v)}")
