#!/usr/bin/env bash
# batch.sh <kind-script> <view:tile> ... : two at a time; stops everything on an auth failure (exit 3).
script=$1; shift
P=${ATLAS_WORK:?set ATLAS_WORK}/f13/.venv/bin/python
run() { local v=${1%%:*} t=${1#*:}; out=$($P -B $script $v $t $EXTRA 2>&1); rc=$?; echo "$v $t rc=$rc $(echo "$out" | tail -1 | cut -c1-260)"; [ $rc = 3 ] && touch ../tmp/AUTH_FAILED; }
for job in "$@"; do
  [ -e ../tmp/AUTH_FAILED ] && { echo "auth failed, stopping"; break; }
  while [ $(jobs -rp | wc -l) -ge 2 ]; do sleep 0.6; done
  run "$job" & sleep 0.6
done
wait
