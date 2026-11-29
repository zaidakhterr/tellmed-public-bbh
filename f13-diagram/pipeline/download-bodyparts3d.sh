#!/usr/bin/env bash
# Downloads the BodyParts3D 4.0 files the pipeline renders from (about 2 GB unpacked) into
# $ATLAS_WORK/data/dl/bp3d. Nothing of it belongs in the repository.
#
# Data: BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0
# International. https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
#
#   ATLAS_WORK=/path/to/work f13-diagram/pipeline/download-bodyparts3d.sh
set -euo pipefail
dest="${ATLAS_WORK:?set ATLAS_WORK to the pipeline's working folder}/data/dl/bp3d"
base=https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST
mkdir -p "$dest"
for file in partof_BP3D_4.0_obj_99.zip isa_BP3D_4.0_obj_99.zip \
  partof_parts_list_e.txt partof_element_parts.txt partof_inclusion_relation_list.txt \
  isa_parts_list_e.txt isa_element_parts.txt isa_inclusion_relation_list.txt; do
  [ -f "$dest/$file" ] || curl -fL --retry 3 -o "$dest/$file" "$base/$file"
done
ls -la "$dest"
