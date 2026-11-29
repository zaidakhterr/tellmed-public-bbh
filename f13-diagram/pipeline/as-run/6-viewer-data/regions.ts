import type { RegionFile } from "./tree.ts";

export const regionFiles: RegionFile[] = [
  {
    id: "knee-right",
    source: "knee-right.placeholder.svg",
    system: "skeleton",
    view: "front",
    // viewBox 0 0 380 560 -> 38 x 56 frame units: 10 file units per frame unit.
    rect: [-44, 334, 38, 56],
    supersedes: ["femur", "patella", "tibia", "fibula"],
    crossfade: [2.35, 2.7],
    loadFrom: 2.1,
    placeholder: true,
    region: "right-knee",
    note: "PLACEHOLDER drawn by hand to exercise the detail level. Not anatomy.",
  },
];
