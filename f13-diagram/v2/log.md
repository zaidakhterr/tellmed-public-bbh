# Attempt log, v2

v2 made no F13 request of its own. Its drawings were requested outside this repo on 28 Nov 2026,
from BodyParts3D renders, and stitched there into one atlas folder; the importer read that folder's
`manifest.json` (130 figures) and its six stitched SVGs. The requests themselves are logged in `../pipeline/requests/`.

| Date       | Request (options)                                                                                         | Engine | Time | Named parts                     | Kept or dropped, and why                                                                                                                                                                                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------- | ------ | ---- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-29 | (none) `pnpm diagram:import` of a frozen atlas copy, manifest SHA-256 `73c29093…e5e11beb`, tolerance 0.08 | –      | –    | 223 / 157 / 30 / 200 / 120 / 30 | **Kept** as `skeleton`, `muscles`, `body-front`, `skeleton-back`, `muscles-back`, `body-back`, all hand-fixed. Muscles kept although most tiles are unchecked (front 12 / 28, back 3 / 24), marked in the SVGs and notes. `frame.json` box unchanged, `start` moved to (16, 58.2). |
