#!/usr/bin/env bash
# Render every ground-truth SVG to a 390-px-wide PNG with headless Chrome. Usage: shots.sh
set -euo pipefail
shopt -s nullglob
D=${ATLAS_WORK:?set ATLAS_WORK}/data/${ATLAS_OUT:-out}
mkdir -p "$D/png390" "$D/png390/ortho" "$D/png390/physio"
PROFILE=$(mktemp -d ${ATLAS_WORK:?set ATLAS_WORK}/data/.chrome-XXXX)
for f in "$D"/svg/*.svg "$D"/svg/ortho/*.svg "$D"/svg/physio/*.svg; do
  rel=${f#"$D/svg/"}; out="$D/png390/${rel%.svg}.png"
  vb=$(grep -o 'viewBox="[^"]*"' "$f" | head -1 | tr -d '"' | cut -d= -f2)
  read -r _ _ w h <<<"$vb"
  H=$(python3 -c "print(round(390*$h/$w))")
  google-chrome --headless=new --disable-gpu --no-sandbox --hide-scrollbars --user-data-dir="$PROFILE" \
    --default-background-color=ffffffff --window-size=390,"$H" --screenshot="$out" "file://$f" >/dev/null 2>&1
done
trash "$PROFILE"
ls "$D"/png390/*.png "$D"/png390/ortho/*.png "$D"/png390/physio/*.png | wc -l
