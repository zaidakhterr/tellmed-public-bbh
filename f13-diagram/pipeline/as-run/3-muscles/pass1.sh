#!/usr/bin/env bash
# pass1.sh <view> <tile regex>: first pass (flat, whole tile) for every planned tile matching, waiting for its reference render.
M=${ATLAS_WORK:?set ATLAS_WORK}/muscles; P=${ATLAS_WORK:?set ATLAS_WORK}/f13/.venv/bin/python
view=$1; rx=$2
tiles=$($P -I -c "import json,re; p=json.load(open('$M/tiles/plan-$view.json')); print(' '.join(t for t in p if re.search(r'$rx', t) and not p[t].get('skip')))")
jobs=()
for t in $tiles; do
  [ -e $M/figs/mi-$t-$view-flat.json ] && continue
  until [ -e $M/tiles/mt-$t-$view-3-fine-muscles.json ]; do sleep 5; done
  jobs+=("$view $t --flat")
done
$M/tools/batch.sh "${jobs[@]}"
