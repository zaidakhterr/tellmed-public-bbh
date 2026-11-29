#!/usr/bin/env bash
# batch.sh <layer> <view> <tile> ... : one request at a time (f13.ts spaces starts by 2 s and caps the total); stops on auth failure or cap.
P=${ATLAS_WORK:?set ATLAS_WORK}/f13/.venv/bin/python
layer=$1; view=$2; shift 2
for t in "$@"; do
  out=$($P -I -B ${ATLAS_WORK:?set ATLAS_WORK}/organs/tools/run.py $layer $view $t $EXTRA 2>&1); rc=$?
  echo "$layer $view $t rc=$rc $(echo "$out" | tail -1 | cut -c1-330)"
  if echo "$out" | grep -q -E 'AUTH FAILED|CAP REACHED'; then echo STOP; break; fi
done
