#!/usr/bin/env bash
# jbatch.sh <view:tile> ... : two at a time (F13 allows 2 requests a second); stops on an auth failure (exit 3).
P=${ATLAS_WORK:?set ATLAS_WORK}/f13/.venv/bin/python
cd ${ATLAS_WORK:?set ATLAS_WORK}/build2/tools
run() { local v=${1%%:*} t=${1#*:}; out=$($P -B run_jtile.py $v $t $EXTRA 2>&1); rc=$?; echo "$v $t rc=$rc $(echo "$out" | tail -1 | cut -c1-200)"; [ $rc = 3 ] && touch ../tmp/AUTH_FAILED; }
for job in "$@"; do
  [ -e ../tmp/AUTH_FAILED ] && { echo "auth failed, stopping"; break; }
  while [ $(jobs -rp | wc -l) -ge 2 ]; do sleep 0.6; done
  run "$job" & sleep 0.7
done
wait
