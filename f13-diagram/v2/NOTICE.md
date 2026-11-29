# Licence notice, v2

The drawings in `svg/` are derived from **BodyParts3D**:

> BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International
> (https://creativecommons.org/licenses/by/4.0/; dataset page:
> https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html).

How they were made: orthographic renders of BodyParts3D 4.0 meshes (one adult male, one pose) were
sent tile by tile to F13 Espresso, which drew each tile as an SVG. Each drawn outline was matched back
to the dataset's structures by overlap and named with the dataset's English names and FMA ids;
each tile was then checked against the dataset's positions, and the ones that failed are marked
(README.md, "Checked"). `scripts/diagram-import.ts` then moved every
path onto the TellMed frame, thinned straight runs and recoloured the layers. These are changes to the
original material, which CC BY 4.0 asks us to say.

The app shows the credit line above wherever the body picture is shown, in English and German.

No other anatomy source is used (in particular nothing from Z-Anatomy). The layers of `v1/` are
F13's own textbook drawings and are not derived from BodyParts3D.
