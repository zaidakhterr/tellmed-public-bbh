#!/usr/bin/env bash
# Rebuild everything from the downloads. Run from anywhere: ${ATLAS_WORK:?set ATLAS_WORK}/data/scripts/run_all.sh
# Needs: uv; downloads in ../dl (see REPORT.md "Re-run").
set -euo pipefail
cd "$(dirname "$0")"
export ATLAS_OUT=${ATLAS_OUT:-out/v2}   # v1 (out/) is frozen: other agents draw from it
D=..
P=.venv/bin/python
[ -x "$P" ] || { uv venv -q .venv && uv pip install -q --python "$P" numpy trimesh shapely scipy open3d pillow scikit-image; }
if [ ! -d "$D/mesh/partof_BP3D_4.0_obj_99" ]; then
  mkdir -p "$D/mesh" && (cd "$D/mesh" && unzip -q ../dl/bp3d/partof_BP3D_4.0_obj_99.zip && unzip -q ../dl/bp3d/isa_BP3D_4.0_obj_99.zip)
fi
"$P" -I index.py "$D/mesh" "$D/index.json"
"$P" -I render.py          # whole body + first knee and hand set -> $ATLAS_OUT/refs, svg
"$P" -I ortho.py           # orthopaedic set -> refs/ortho, svg/ortho
"$P" -I physio.py          # muscles by depth layer, lateral whole body -> refs/physio
"$P" -I framefit.py "$D/ref-app/skeleton-v1.svg" "$D/ref-app/muscles-back-v1.svg"
"$P" -I check.py
"$P" -I sizes.py "$D/$ATLAS_OUT/svg" "$D/$ATLAS_OUT/svg/ortho" "$D/$ATLAS_OUT/svg/physio" > /dev/null
./shots.sh                 # 390-px PNGs of every SVG -> png390
