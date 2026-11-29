"""Sidedness check on atlas figures: is the drawing mirrored? Uses drawn and reference centroids (frame x).
Front view: the patient's right is on the viewer's left, so for a right limb lateral = smaller x.
Back view: lateral of a right limb = larger x."""
import json, pathlib, sys
A = pathlib.Path(__import__("os").environ["ATLAS_WORK"]) / "f13/atlas"
pairs = {  # (lateral structure, medial structure)
    "knee": [("right-fibula", "right-tibia"), ("right-vastus-lateralis", "right-vastus-medialis"),
             ("right-long-head-of-biceps-femoris", "right-semitendinosus"),
             ("right-lateral-head-of-gastrocnemius", "right-medial-head-of-gastrocnemius")],
    "hand": [("right-first-metacarpal-bone", "right-fifth-metacarpal-bone"), ("right-radius", "right-ulna"),
             ("right-scaphoid", "right-hamate")],
}
rows = []
for f in sorted(A.glob("*.json")):
    if f.name == "manifest.json":
        continue
    r = json.loads(f.read_text())
    kind = "knee" if "knee" in r["region"] else "hand" if "hand" in r["region"] else None
    if not kind:
        continue
    by = {s["id"]: s for s in r["per_structure"]}
    sign = -1 if r["view"] == "front" else 1  # lateral direction in frame x
    for lat, med in pairs[kind]:
        if lat not in by or med not in by or not by[lat]["ref_centroid"] or not by[med]["ref_centroid"]:
            continue
        L, M = by[lat], by[med]
        ref_ok = (L["ref_centroid"][0] - M["ref_centroid"][0]) * sign > 0
        if L["drawn_centroid"] and M["drawn_centroid"]:
            drawn_ok = (L["drawn_centroid"][0] - M["drawn_centroid"][0]) * sign > 0
        else:
            drawn_ok = None
        rows.append((r["id"], r["view"], lat, med, ref_ok, drawn_ok, L["f13_names"], M["f13_names"]))
for row in rows:
    print("%-26s %-5s lateral %-36s medial %-36s ref-ok %-5s drawn-ok %-5s F13 called them %s / %s" % row)
