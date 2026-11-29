#!/usr/bin/env bash
# batch.sh "<view> <tile> [opts]" ... : two at a time (the client also spaces starts 2 s apart); stops on an auth failure.
P=${ATLAS_WORK:?set ATLAS_WORK}/f13/.venv/bin/python
M=${ATLAS_WORK:?set ATLAS_WORK}/muscles
run() { [ -e $M/tmp/AUTH_FAILED ] && return; case "$1" in L\ *) s=run_layer.py; a=${1#L };; *) s=run_tile.py; a=$1;; esac; out=$($P -I -B $M/tools/$s $a 2>&1); rc=$?; echo "[$1] rc=$rc $(echo "$out" | tail -1 | cut -c1-330)"; [ $rc = 3 ] && touch $M/tmp/AUTH_FAILED; }
export -f run; export P M
printf '%s\n' "$@" | xargs -P 2 -I{} bash -c 'run "{}"'
