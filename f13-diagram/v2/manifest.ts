// Written by scripts/diagram.ts from prompts/ and the saved SVGs. Run `pnpm diagram` again; do not edit by hand.

/** One layer of the body atlas: an F13 figure saved in ./svg (and ./photo). */
export type AtlasLayer = {
  id: string;
  /** English name, from the prompt file. */
  name: string;
  /** German name, from the prompt file. */
  nameDe: string;
  /** The exact words sent to F13. */
  request: string;
  /** Reference image sent with the words, as a path in this folder; null when none was. */
  reference: string | null;
  /** File name in ./photo when the layer is a generated photo under the drawing's labels. */
  photo: string | null;
  view: "front" | "back";
  /** Drawn in the stacked view, over the skeleton's outline. */
  stack: boolean;
  /**
   * Size of this figure against the skeleton's: the figure's coordinates divided
   * by it land in the shared frame. Null for photos, which use their own template.
   */
  scale: number | null;
  /** The figure's own viewBox: x, y, width, height. */
  viewBox: number[];
  /** F13's own <title> and <desc>. */
  title: string;
  description: string;
  /** Named parts (`data-part` ids); context parts are pale landmarks, not the layer's subject. */
  parts: { id: string; name: string; context: boolean }[];
  /** Part ids left out when stacked: context, or drawn in profile. */
  stackHides: string[];
  /** How long F13 took on the generating run (a repeat request is served from its cache). */
  milliseconds: number;
  note: string;
};

/** A regional detail figure saved in ./figures (a knee, a heart). It is not fitted to the body frame. */
export type DiagramFigure = {
  id: string;
  name: string;
  nameDe: string;
  request: string;
  reference: string | null;
  /** Body-surface region ids it details, without side: "knee" covers left-knee and right-knee. */
  regions: string[];
  viewBox: number[];
  title: string;
  description: string;
  parts: { id: string; name: string; context: boolean }[];
  milliseconds: number;
  note: string;
};

export const atlasGeneratedAt = "2026-11-28T23:04:03.136Z";

/** The skeleton's body outline in the shared frame: x, y, width, height. */
export const atlasFrame = [-101.2, 0, 202.4, 481.2];

export const atlasLayers: AtlasLayer[] = [
  {
    id: "skeleton",
    name: "Skeleton",
    nameDe: "Skelett",
    request:
      "Not one request: 38 F13 Espresso drawings of BodyParts3D renders, stitched and imported by scripts/diagram-import.ts (see README.md).",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 1,
    viewBox: [-101.2, 0, 202.4, 481.2],
    title: "Skeleton (BodyParts3D, drawn by F13)",
    description:
      "The skeleton from the front, every bone and cartilage BodyParts3D draws at this size. Drawn by F13 Espresso from orthographic renders of BodyParts3D 4.0 meshes on one pose (38 tiles, stitched), with structures named from the dataset by overlap. 36 of 38 tiles checked against the dataset; the others carry a dashed frame. Imported into the TellMed frame by scripts/diagram-import.ts, straight runs thinned to 0.08 units. BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.",
    parts: [
      {
        id: "atlas",
        name: "Atlas",
        context: false,
      },
      {
        id: "fifth-cervical-vertebra",
        name: "Fifth cervical vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-axis",
        name: "Intervertebral disk of axis",
        context: false,
      },
      {
        id: "seventh-cervical-vertebra",
        name: "Seventh cervical vertebra",
        context: false,
      },
      {
        id: "axis",
        name: "Axis",
        context: false,
      },
      {
        id: "fourth-cervical-vertebra",
        name: "Fourth cervical vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-seventh-cervical-vertebra",
        name: "Intervertebral disk of seventh cervical vertebra",
        context: false,
      },
      {
        id: "sixth-cervical-vertebra",
        name: "Sixth cervical vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-fifth-cervical-vertebra",
        name: "Intervertebral disk of fifth cervical vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-fourth-cervical-vertebra",
        name: "Intervertebral disk of fourth cervical vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-sixth-cervical-vertebra",
        name: "Intervertebral disk of sixth cervical vertebra",
        context: false,
      },
      {
        id: "left-fibula",
        name: "Left fibula",
        context: false,
      },
      {
        id: "left-talus",
        name: "Left talus",
        context: false,
      },
      {
        id: "left-tibia",
        name: "Left tibia",
        context: false,
      },
      {
        id: "left-humerus",
        name: "Left humerus",
        context: false,
      },
      {
        id: "left-capitate",
        name: "Left capitate",
        context: false,
      },
      {
        id: "left-fifth-metacarpal-bone",
        name: "Left fifth metacarpal bone",
        context: false,
      },
      {
        id: "left-first-metacarpal-bone",
        name: "Left first metacarpal bone",
        context: false,
      },
      {
        id: "left-fourth-metacarpal-bone",
        name: "Left fourth metacarpal bone",
        context: false,
      },
      {
        id: "left-hamate",
        name: "Left hamate",
        context: false,
      },
      {
        id: "left-lunate",
        name: "Left lunate",
        context: false,
      },
      {
        id: "left-pisiform",
        name: "Left pisiform",
        context: false,
      },
      {
        id: "left-scaphoid",
        name: "Left scaphoid",
        context: false,
      },
      {
        id: "left-second-metacarpal-bone",
        name: "Left second metacarpal bone",
        context: false,
      },
      {
        id: "left-third-metacarpal-bone",
        name: "Left third metacarpal bone",
        context: false,
      },
      {
        id: "left-trapezium",
        name: "Left trapezium",
        context: false,
      },
      {
        id: "left-trapezoid",
        name: "Left trapezoid",
        context: false,
      },
      {
        id: "left-triquetral",
        name: "Left triquetral",
        context: false,
      },
      {
        id: "left-radius",
        name: "Left radius",
        context: false,
      },
      {
        id: "left-ulna",
        name: "Left ulna",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-index-finger",
        name: "Distal phalanx of left index finger",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-little-finger",
        name: "Distal phalanx of left little finger",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-middle-finger",
        name: "Distal phalanx of left middle finger",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-ring-finger",
        name: "Distal phalanx of left ring finger",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-thumb",
        name: "Distal phalanx of left thumb",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-index-finger",
        name: "Middle phalanx of left index finger",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-little-finger",
        name: "Middle phalanx of left little finger",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-middle-finger",
        name: "Middle phalanx of left middle finger",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-ring-finger",
        name: "Middle phalanx of left ring finger",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-index-finger",
        name: "Proximal phalanx of left index finger",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-little-finger",
        name: "Proximal phalanx of left little finger",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-middle-finger",
        name: "Proximal phalanx of left middle finger",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-ring-finger",
        name: "Proximal phalanx of left ring finger",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-thumb",
        name: "Proximal phalanx of left thumb",
        context: false,
      },
      {
        id: "left-femur",
        name: "Left femur",
        context: false,
      },
      {
        id: "left-hip-bone",
        name: "Left hip bone",
        context: false,
      },
      {
        id: "left-patella",
        name: "Left patella",
        context: false,
      },
      {
        id: "left-eighth-rib",
        name: "Left eighth rib",
        context: false,
      },
      {
        id: "left-eleventh-rib",
        name: "Left eleventh rib",
        context: false,
      },
      {
        id: "left-fifth-costal-cartilage",
        name: "Left fifth costal cartilage",
        context: false,
      },
      {
        id: "left-fifth-rib",
        name: "Left fifth rib",
        context: false,
      },
      {
        id: "left-first-costal-cartilage",
        name: "Left first costal cartilage",
        context: false,
      },
      {
        id: "left-first-rib",
        name: "Left first rib",
        context: false,
      },
      {
        id: "left-fourth-costal-cartilage",
        name: "Left fourth costal cartilage",
        context: false,
      },
      {
        id: "left-fourth-rib",
        name: "Left fourth rib",
        context: false,
      },
      {
        id: "left-ninth-rib",
        name: "Left ninth rib",
        context: false,
      },
      {
        id: "left-second-costal-cartilage",
        name: "Left second costal cartilage",
        context: false,
      },
      {
        id: "left-second-rib",
        name: "Left second rib",
        context: false,
      },
      {
        id: "left-seventh-costal-cartilage",
        name: "Left seventh costal cartilage",
        context: false,
      },
      {
        id: "left-seventh-rib",
        name: "Left seventh rib",
        context: false,
      },
      {
        id: "left-sixth-costal-cartilage",
        name: "Left sixth costal cartilage",
        context: false,
      },
      {
        id: "left-sixth-rib",
        name: "Left sixth rib",
        context: false,
      },
      {
        id: "left-tenth-rib",
        name: "Left tenth rib",
        context: false,
      },
      {
        id: "left-third-costal-cartilage",
        name: "Left third costal cartilage",
        context: false,
      },
      {
        id: "left-third-rib",
        name: "Left third rib",
        context: false,
      },
      {
        id: "left-twelfth-rib",
        name: "Left twelfth rib",
        context: false,
      },
      {
        id: "left-clavicle",
        name: "Left clavicle",
        context: false,
      },
      {
        id: "left-scapula",
        name: "Left scapula",
        context: false,
      },
      {
        id: "left-calcaneus",
        name: "Left calcaneus",
        context: false,
      },
      {
        id: "left-second-metatarsal-bone",
        name: "Left second metatarsal bone",
        context: false,
      },
      {
        id: "left-first-metatarsal-bone",
        name: "Left first metatarsal bone",
        context: false,
      },
      {
        id: "left-navicular-bone-of-foot",
        name: "Navicular bone of left foot",
        context: false,
      },
      {
        id: "left-third-metatarsal-bone",
        name: "Left third metatarsal bone",
        context: false,
      },
      {
        id: "left-fourth-metatarsal-bone",
        name: "Left fourth metatarsal bone",
        context: false,
      },
      {
        id: "left-lateral-cuneiform-bone",
        name: "Left lateral cuneiform bone",
        context: false,
      },
      {
        id: "left-medial-cuneiform-bone",
        name: "Left medial cuneiform bone",
        context: false,
      },
      {
        id: "left-cuboid-bone",
        name: "Left cuboid bone",
        context: false,
      },
      {
        id: "left-fifth-metatarsal-bone",
        name: "Left fifth metatarsal bone",
        context: false,
      },
      {
        id: "left-intermediate-cuneiform-bone",
        name: "Left intermediate cuneiform bone",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-big-toe",
        name: "Distal phalanx of left big toe",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-fourth-toe",
        name: "Distal phalanx of left fourth toe",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-little-toe",
        name: "Distal phalanx of left little toe",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-second-toe",
        name: "Distal phalanx of left second toe",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-third-toe",
        name: "Distal phalanx of left third toe",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-fourth-toe",
        name: "Middle phalanx of left fourth toe",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-little-toe",
        name: "Middle phalanx of left little toe",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-second-toe",
        name: "Middle phalanx of left second toe",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-third-toe",
        name: "Middle phalanx of left third toe",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-big-toe",
        name: "Proximal phalanx of left big toe",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-fourth-toe",
        name: "Proximal phalanx of left fourth toe",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-little-toe",
        name: "Proximal phalanx of left little toe",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-second-toe",
        name: "Proximal phalanx of left second toe",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-third-toe",
        name: "Proximal phalanx of left third toe",
        context: false,
      },
      {
        id: "fifth-lumbar-vertebra",
        name: "Fifth lumbar vertebra",
        context: false,
      },
      {
        id: "first-lumbar-vertebra",
        name: "First lumbar vertebra",
        context: false,
      },
      {
        id: "fourth-lumbar-vertebra",
        name: "Fourth lumbar vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk",
        name: "Intervertebral disk",
        context: false,
      },
      {
        id: "intervertebral-disk-of-fifth-lumbar-vertebra",
        name: "Intervertebral disk of fifth lumbar vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-first-lumbar-vertebra",
        name: "Intervertebral disk of first lumbar vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-fourth-lumbar-vertebra",
        name: "Intervertebral disk of fourth lumbar vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-second-lumbar-vertebra",
        name: "Intervertebral disk of second lumbar vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-third-lumbar-vertebra",
        name: "Intervertebral disk of third lumbar vertebra",
        context: false,
      },
      {
        id: "sacrum",
        name: "Sacrum",
        context: false,
      },
      {
        id: "second-lumbar-vertebra",
        name: "Second lumbar vertebra",
        context: false,
      },
      {
        id: "third-lumbar-vertebra",
        name: "Third lumbar vertebra",
        context: false,
      },
      {
        id: "right-fibula",
        name: "Right fibula",
        context: false,
      },
      {
        id: "right-talus",
        name: "Right talus",
        context: false,
      },
      {
        id: "right-tibia",
        name: "Right tibia",
        context: false,
      },
      {
        id: "right-humerus",
        name: "Right humerus",
        context: false,
      },
      {
        id: "right-radius",
        name: "Right radius",
        context: false,
      },
      {
        id: "right-ulna",
        name: "Right ulna",
        context: false,
      },
      {
        id: "right-calcaneus",
        name: "Right calcaneus",
        context: false,
      },
      {
        id: "right-cuboid-bone",
        name: "Right cuboid bone",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-big-toe",
        name: "Distal phalanx of right big toe",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-fourth-toe",
        name: "Distal phalanx of right fourth toe",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-little-toe",
        name: "Distal phalanx of right little toe",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-second-toe",
        name: "Distal phalanx of right second toe",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-third-toe",
        name: "Distal phalanx of right third toe",
        context: false,
      },
      {
        id: "right-fifth-metatarsal-bone",
        name: "Right fifth metatarsal bone",
        context: false,
      },
      {
        id: "right-first-metatarsal-bone",
        name: "Right first metatarsal bone",
        context: false,
      },
      {
        id: "right-fourth-metatarsal-bone",
        name: "Right fourth metatarsal bone",
        context: false,
      },
      {
        id: "right-intermediate-cuneiform-bone",
        name: "Right intermediate cuneiform bone",
        context: false,
      },
      {
        id: "right-lateral-cuneiform-bone",
        name: "Right lateral cuneiform bone",
        context: false,
      },
      {
        id: "right-medial-cuneiform-bone",
        name: "Right medial cuneiform bone",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-fourth-toe",
        name: "Middle phalanx of right fourth toe",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-little-toe",
        name: "Middle phalanx of right little toe",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-second-toe",
        name: "Middle phalanx of right second toe",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-third-toe",
        name: "Middle phalanx of right third toe",
        context: false,
      },
      {
        id: "right-navicular-bone-of-foot",
        name: "Navicular bone of right foot",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-big-toe",
        name: "Proximal phalanx of right big toe",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-fourth-toe",
        name: "Proximal phalanx of right fourth toe",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-little-toe",
        name: "Proximal phalanx of right little toe",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-second-toe",
        name: "Proximal phalanx of right second toe",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-third-toe",
        name: "Proximal phalanx of right third toe",
        context: false,
      },
      {
        id: "right-second-metatarsal-bone",
        name: "Right second metatarsal bone",
        context: false,
      },
      {
        id: "right-third-metatarsal-bone",
        name: "Right third metatarsal bone",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-middle-finger",
        name: "Distal phalanx of right middle finger",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-ring-finger",
        name: "Distal phalanx of right ring finger",
        context: false,
      },
      {
        id: "right-fifth-metacarpal-bone",
        name: "Right fifth metacarpal bone",
        context: false,
      },
      {
        id: "right-hamate",
        name: "Right hamate",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-index-finger",
        name: "Middle phalanx of right index finger",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-little-finger",
        name: "Middle phalanx of right little finger",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-middle-finger",
        name: "Proximal phalanx of right middle finger",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-ring-finger",
        name: "Proximal phalanx of right ring finger",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-thumb",
        name: "Proximal phalanx of right thumb",
        context: false,
      },
      {
        id: "right-scaphoid",
        name: "Right scaphoid",
        context: false,
      },
      {
        id: "right-second-metacarpal-bone",
        name: "Right second metacarpal bone",
        context: false,
      },
      {
        id: "right-trapezium",
        name: "Right trapezium",
        context: false,
      },
      {
        id: "right-trapezoid",
        name: "Right trapezoid",
        context: false,
      },
      {
        id: "right-triquetral",
        name: "Right triquetral",
        context: false,
      },
      {
        id: "right-capitate",
        name: "Right capitate",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-index-finger",
        name: "Distal phalanx of right index finger",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-little-finger",
        name: "Distal phalanx of right little finger",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-thumb",
        name: "Distal phalanx of right thumb",
        context: false,
      },
      {
        id: "right-first-metacarpal-bone",
        name: "Right first metacarpal bone",
        context: false,
      },
      {
        id: "right-fourth-metacarpal-bone",
        name: "Right fourth metacarpal bone",
        context: false,
      },
      {
        id: "right-lunate",
        name: "Right lunate",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-middle-finger",
        name: "Middle phalanx of right middle finger",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-ring-finger",
        name: "Middle phalanx of right ring finger",
        context: false,
      },
      {
        id: "right-pisiform",
        name: "Right pisiform",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-index-finger",
        name: "Proximal phalanx of right index finger",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-little-finger",
        name: "Proximal phalanx of right little finger",
        context: false,
      },
      {
        id: "right-third-metacarpal-bone",
        name: "Right third metacarpal bone",
        context: false,
      },
      {
        id: "right-femur",
        name: "Right femur",
        context: false,
      },
      {
        id: "right-hip-bone",
        name: "Right hip bone",
        context: false,
      },
      {
        id: "right-patella",
        name: "Right patella",
        context: false,
      },
      {
        id: "right-eighth-rib",
        name: "Right eighth rib",
        context: false,
      },
      {
        id: "right-eleventh-rib",
        name: "Right eleventh rib",
        context: false,
      },
      {
        id: "right-fifth-costal-cartilage",
        name: "Right fifth costal cartilage",
        context: false,
      },
      {
        id: "right-fifth-rib",
        name: "Right fifth rib",
        context: false,
      },
      {
        id: "right-first-costal-cartilage",
        name: "Right first costal cartilage",
        context: false,
      },
      {
        id: "right-first-rib",
        name: "Right first rib",
        context: false,
      },
      {
        id: "right-fourth-costal-cartilage",
        name: "Right fourth costal cartilage",
        context: false,
      },
      {
        id: "right-fourth-rib",
        name: "Right fourth rib",
        context: false,
      },
      {
        id: "right-ninth-rib",
        name: "Right ninth rib",
        context: false,
      },
      {
        id: "right-second-costal-cartilage",
        name: "Right second costal cartilage",
        context: false,
      },
      {
        id: "right-second-rib",
        name: "Right second rib",
        context: false,
      },
      {
        id: "right-seventh-costal-cartilage",
        name: "Right seventh costal cartilage",
        context: false,
      },
      {
        id: "right-seventh-rib",
        name: "Right seventh rib",
        context: false,
      },
      {
        id: "right-sixth-costal-cartilage",
        name: "Right sixth costal cartilage",
        context: false,
      },
      {
        id: "right-sixth-rib",
        name: "Right sixth rib",
        context: false,
      },
      {
        id: "right-tenth-rib",
        name: "Right tenth rib",
        context: false,
      },
      {
        id: "right-third-costal-cartilage",
        name: "Right third costal cartilage",
        context: false,
      },
      {
        id: "right-third-rib",
        name: "Right third rib",
        context: false,
      },
      {
        id: "right-twelfth-rib",
        name: "Right twelfth rib",
        context: false,
      },
      {
        id: "right-clavicle",
        name: "Right clavicle",
        context: false,
      },
      {
        id: "right-scapula",
        name: "Right scapula",
        context: false,
      },
      {
        id: "ethmoid",
        name: "Ethmoid",
        context: false,
      },
      {
        id: "frontal-bone",
        name: "Frontal bone",
        context: false,
      },
      {
        id: "left-inferior-nasal-concha",
        name: "Left inferior nasal concha",
        context: false,
      },
      {
        id: "left-lacrimal-bone",
        name: "Left lacrimal bone",
        context: false,
      },
      {
        id: "left-maxilla",
        name: "Left maxilla",
        context: false,
      },
      {
        id: "left-nasal-bone",
        name: "Left nasal bone",
        context: false,
      },
      {
        id: "left-parietal-bone",
        name: "Left parietal bone",
        context: false,
      },
      {
        id: "left-temporal-bone",
        name: "Left temporal bone",
        context: false,
      },
      {
        id: "left-zygomatic-bone",
        name: "Left zygomatic bone",
        context: false,
      },
      {
        id: "mandible",
        name: "Mandible",
        context: false,
      },
      {
        id: "occipital-bone",
        name: "Occipital bone",
        context: false,
      },
      {
        id: "right-inferior-nasal-concha",
        name: "Right inferior nasal concha",
        context: false,
      },
      {
        id: "right-lacrimal-bone",
        name: "Right lacrimal bone",
        context: false,
      },
      {
        id: "right-maxilla",
        name: "Right maxilla",
        context: false,
      },
      {
        id: "right-nasal-bone",
        name: "Right nasal bone",
        context: false,
      },
      {
        id: "right-parietal-bone",
        name: "Right parietal bone",
        context: false,
      },
      {
        id: "right-temporal-bone",
        name: "Right temporal bone",
        context: false,
      },
      {
        id: "right-zygomatic-bone",
        name: "Right zygomatic bone",
        context: false,
      },
      {
        id: "sphenoid-bone",
        name: "Sphenoid bone",
        context: false,
      },
      {
        id: "sternum",
        name: "Sternum",
        context: false,
      },
      {
        id: "body-of-sternum",
        name: "Body of sternum",
        context: false,
      },
      {
        id: "manubrium",
        name: "Manubrium",
        context: false,
      },
      {
        id: "eighth-thoracic-vertebra",
        name: "Eighth thoracic vertebra",
        context: false,
      },
      {
        id: "eleventh-thoracic-vertebra",
        name: "Eleventh thoracic vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-eighth-thoracic-vertebra",
        name: "Intervertebral disk of eighth thoracic vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-eleventh-thoracic-vertebra",
        name: "Intervertebral disk of eleventh thoracic vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-ninth-thoracic-vertebra",
        name: "Intervertebral disk of ninth thoracic vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-tenth-thoracic-vertebra",
        name: "Intervertebral disk of tenth thoracic vertebra",
        context: false,
      },
      {
        id: "ninth-thoracic-vertebra",
        name: "Ninth thoracic vertebra",
        context: false,
      },
      {
        id: "tenth-thoracic-vertebra",
        name: "Tenth thoracic vertebra",
        context: false,
      },
      {
        id: "twelfth-thoracic-vertebra",
        name: "Twelfth thoracic vertebra",
        context: false,
      },
      {
        id: "first-thoracic-vertebra",
        name: "First thoracic vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-first-thoracic-vertebra",
        name: "Intervertebral disk of first thoracic vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-second-thoracic-vertebra",
        name: "Intervertebral disk of second thoracic vertebra",
        context: false,
      },
      {
        id: "second-thoracic-vertebra",
        name: "Second thoracic vertebra",
        context: false,
      },
      {
        id: "third-thoracic-vertebra",
        name: "Third thoracic vertebra",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 0,
    note: "36 of 38 tiles checked against BodyParts3D. Unchecked, with a dashed frame: left-toes (14/15), thorax-mid (5/8) (named structures there are each in place; the tile misses some).",
  },
  {
    id: "muscles",
    name: "Muscles",
    nameDe: "Muskeln",
    request:
      "Not one request: 28 F13 Espresso drawings of BodyParts3D renders, stitched and imported by scripts/diagram-import.ts (see README.md).",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 1,
    viewBox: [-101.2, 0, 202.4, 481.2],
    title: "Muscles (BodyParts3D, drawn by F13)",
    description:
      "The surface muscles from the front. Drawn by F13 Espresso from orthographic renders of BodyParts3D 4.0 meshes on one pose (28 tiles, stitched), with structures named from the dataset by overlap. 12 of 28 tiles checked against the dataset; the others carry a dashed frame. Imported into the TellMed frame by scripts/diagram-import.ts, straight runs thinned to 0.08 units. BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.",
    parts: [
      {
        id: "right-serratus-anterior",
        name: "Right serratus anterior",
        context: false,
      },
      {
        id: "left-serratus-anterior",
        name: "Left serratus anterior",
        context: false,
      },
      {
        id: "left-sternocostal-part-of-pectoralis-major",
        name: "Sternocostal part of left pectoralis major",
        context: false,
      },
      {
        id: "right-sternocostal-part-of-pectoralis-major",
        name: "Sternocostal part of right pectoralis major",
        context: false,
      },
      {
        id: "right-clavicular-part-of-pectoralis-major",
        name: "Clavicular part of right pectoralis major",
        context: false,
      },
      {
        id: "left-clavicular-part-of-pectoralis-major",
        name: "Clavicular part of left pectoralis major",
        context: false,
      },
      {
        id: "left-longissimus-cervicis",
        name: "Left longissimus cervicis",
        context: false,
      },
      {
        id: "right-superior-pharyngeal-constrictor",
        name: "Right superior pharyngeal constrictor",
        context: false,
      },
      {
        id: "left-superior-pharyngeal-constrictor",
        name: "Left superior pharyngeal constrictor",
        context: false,
      },
      {
        id: "left-levator-palpebrae-superioris",
        name: "Left levator palpebrae superioris",
        context: false,
      },
      {
        id: "right-levator-palpebrae-superioris",
        name: "Right levator palpebrae superioris",
        context: false,
      },
      {
        id: "right-tarsal-plate-of-upper-eyelid",
        name: "Tarsal plate of right upper eyelid",
        context: false,
      },
      {
        id: "left-tarsal-plate-of-upper-eyelid",
        name: "Tarsal plate of left upper eyelid",
        context: false,
      },
      {
        id: "left-palatopharyngeus",
        name: "Left palatopharyngeus",
        context: false,
      },
      {
        id: "right-palatopharyngeus",
        name: "Right palatopharyngeus",
        context: false,
      },
      {
        id: "right-tarsal-plate-of-lower-eyelid",
        name: "Tarsal plate of right lower eyelid",
        context: false,
      },
      {
        id: "left-tarsal-plate-of-lower-eyelid",
        name: "Tarsal plate of left lower eyelid",
        context: false,
      },
      {
        id: "left-stylohyoid",
        name: "Left stylohyoid",
        context: false,
      },
      {
        id: "right-stylohyoid",
        name: "Right stylohyoid",
        context: false,
      },
      {
        id: "right-splenius-capitis",
        name: "Right splenius capitis",
        context: false,
      },
      {
        id: "left-medial-rectus",
        name: "Left medial rectus",
        context: false,
      },
      {
        id: "right-medial-rectus",
        name: "Right medial rectus",
        context: false,
      },
      {
        id: "left-superior-oblique",
        name: "Left superior oblique",
        context: false,
      },
      {
        id: "right-superior-oblique",
        name: "Right superior oblique",
        context: false,
      },
      {
        id: "left-superior-rectus",
        name: "Left superior rectus",
        context: false,
      },
      {
        id: "right-superior-rectus",
        name: "Right superior rectus",
        context: false,
      },
      {
        id: "right-trochlea-of-superior-oblique",
        name: "Trochlea of right superior oblique",
        context: false,
      },
      {
        id: "left-abductor-hallucis",
        name: "Left abductor hallucis",
        context: false,
      },
      {
        id: "left-tibialis-posterior",
        name: "Left tibialis posterior",
        context: false,
      },
      {
        id: "left-flexor-digitorum-brevis",
        name: "Left flexor digitorum brevis",
        context: false,
      },
      {
        id: "left-extensor-hallucis-brevis",
        name: "Left extensor hallucis brevis",
        context: false,
      },
      {
        id: "left-medial-head-of-flexor-hallucis-brevis",
        name: "Medial head of left flexor hallucis brevis",
        context: false,
      },
      {
        id: "left-oblique-head-of-adductor-hallucis",
        name: "Oblique head of left adductor hallucis",
        context: false,
      },
      {
        id: "left-flexor-hallucis-longus",
        name: "Left flexor hallucis longus",
        context: false,
      },
      {
        id: "left-first-plantar-interosseous-of-foot",
        name: "First plantar interosseous of left foot",
        context: false,
      },
      {
        id: "left-lateral-head-of-flexor-hallucis-brevis",
        name: "Lateral head of left flexor hallucis brevis",
        context: false,
      },
      {
        id: "left-brachioradialis",
        name: "Left brachioradialis",
        context: false,
      },
      {
        id: "left-palmaris-longus",
        name: "Left palmaris longus",
        context: false,
      },
      {
        id: "left-tensor-fasciae-latae",
        name: "Left tensor fasciae latae",
        context: false,
      },
      {
        id: "left-flexor-carpi-radialis",
        name: "Left flexor carpi radialis",
        context: false,
      },
      {
        id: "left-humeral-head-of-flexor-carpi-ulnaris",
        name: "Humeral head of left flexor carpi ulnaris",
        context: false,
      },
      {
        id: "left-humeral-head-of-pronator-teres",
        name: "Humeral head of left pronator teres",
        context: false,
      },
      {
        id: "left-pronator-quadratus",
        name: "Left pronator quadratus",
        context: false,
      },
      {
        id: "left-abductor-digiti-minimi-of-hand",
        name: "Abductor digiti minimi of left hand",
        context: false,
      },
      {
        id: "left-abductor-pollicis-brevis",
        name: "Left abductor pollicis brevis",
        context: false,
      },
      {
        id: "left-transverse-head-of-adductor-pollicis",
        name: "Transverse head of left adductor pollicis",
        context: false,
      },
      {
        id: "left-palmar-interossei-of-hand",
        name: "Set of palmar interossei of left hand",
        context: false,
      },
      {
        id: "left-superficial-head-of-flexor-pollicis-brevis",
        name: "Superficial head of left flexor pollicis brevis",
        context: false,
      },
      {
        id: "left-flexor-digiti-minimi-brevis-of-hand",
        name: "Flexor digiti minimi brevis of left hand",
        context: false,
      },
      {
        id: "left-lumbricals-of-hand",
        name: "Set of lumbricals of left hand",
        context: false,
      },
      {
        id: "left-opponens-pollicis",
        name: "Left opponens pollicis",
        context: false,
      },
      {
        id: "left-extensor-pollicis-longus",
        name: "Left extensor pollicis longus",
        context: false,
      },
      {
        id: "left-extensor-pollicis-brevis",
        name: "Left extensor pollicis brevis",
        context: false,
      },
      {
        id: "left-oblique-head-of-adductor-pollicis",
        name: "Oblique head of left adductor pollicis",
        context: false,
      },
      {
        id: "left-flexor-retinaculum-of-wrist",
        name: "Flexor retinaculum of left wrist",
        context: false,
      },
      {
        id: "left-dorsal-interossei-of-hand",
        name: "Set of dorsal interossei of left hand",
        context: false,
      },
      {
        id: "left-abductor-pollicis-longus",
        name: "Left abductor pollicis longus",
        context: false,
      },
      {
        id: "left-opponens-digiti-minimi-of-hand",
        name: "Opponens digiti minimi of left hand",
        context: false,
      },
      {
        id: "left-tibialis-anterior",
        name: "Left tibialis anterior",
        context: false,
      },
      {
        id: "left-medial-head-of-gastrocnemius",
        name: "Medial head of left gastrocnemius",
        context: false,
      },
      {
        id: "left-soleus",
        name: "Left soleus",
        context: false,
      },
      {
        id: "left-flexor-digitorum-longus",
        name: "Left flexor digitorum longus",
        context: false,
      },
      {
        id: "left-extensor-hallucis-longus",
        name: "Left extensor hallucis longus",
        context: false,
      },
      {
        id: "left-long-head-of-biceps-femoris",
        name: "Long head of left biceps femoris",
        context: false,
      },
      {
        id: "left-rectus-femoris",
        name: "Left rectus femoris",
        context: false,
      },
      {
        id: "left-gracilis",
        name: "Left gracilis",
        context: false,
      },
      {
        id: "left-semimembranosus",
        name: "Left semimembranosus",
        context: false,
      },
      {
        id: "left-adductor-brevis",
        name: "Left adductor brevis",
        context: false,
      },
      {
        id: "left-sartorius",
        name: "Left sartorius",
        context: false,
      },
      {
        id: "left-vastus-lateralis",
        name: "Left vastus lateralis",
        context: false,
      },
      {
        id: "left-vastus-medialis",
        name: "Left vastus medialis",
        context: false,
      },
      {
        id: "left-adductor-longus",
        name: "Left adductor longus",
        context: false,
      },
      {
        id: "left-clavicular-part-of-deltoid",
        name: "Clavicular part of left deltoid",
        context: false,
      },
      {
        id: "left-long-head-of-biceps-brachii",
        name: "Long head of left biceps brachii",
        context: false,
      },
      {
        id: "left-short-head-of-biceps-brachii",
        name: "Short head of left biceps brachii",
        context: false,
      },
      {
        id: "left-acromial-part-of-deltoid",
        name: "Acromial part of left deltoid",
        context: false,
      },
      {
        id: "left-brachialis",
        name: "Left brachialis",
        context: false,
      },
      {
        id: "left-long-head-of-triceps-brachii",
        name: "Long head of left triceps brachii",
        context: false,
      },
      {
        id: "left-medial-head-of-triceps-brachii",
        name: "Medial head of left triceps brachii",
        context: false,
      },
      {
        id: "left-spinal-part-of-deltoid",
        name: "Spinal part of left deltoid",
        context: false,
      },
      {
        id: "left-lateral-head-of-triceps-brachii",
        name: "Lateral head of left triceps brachii",
        context: false,
      },
      {
        id: "left-teres-major",
        name: "Left teres major",
        context: false,
      },
      {
        id: "left-coracobrachialis",
        name: "Left coracobrachialis",
        context: false,
      },
      {
        id: "left-platysma",
        name: "Left platysma",
        context: false,
      },
      {
        id: "right-platysma",
        name: "Right platysma",
        context: false,
      },
      {
        id: "left-descending-part-of-trapezius",
        name: "Descending part of left trapezius",
        context: false,
      },
      {
        id: "right-descending-part-of-trapezius",
        name: "Descending part of right trapezius",
        context: false,
      },
      {
        id: "right-sternocleidomastoid",
        name: "Right sternocleidomastoid",
        context: false,
      },
      {
        id: "left-sternocleidomastoid",
        name: "Left sternocleidomastoid",
        context: false,
      },
      {
        id: "right-pectineus",
        name: "Right pectineus",
        context: false,
      },
      {
        id: "left-pectineus",
        name: "Left pectineus",
        context: false,
      },
      {
        id: "right-iliacus",
        name: "Right iliacus",
        context: false,
      },
      {
        id: "left-iliacus",
        name: "Left iliacus",
        context: false,
      },
      {
        id: "right-gluteus-minimus",
        name: "Right gluteus minimus",
        context: false,
      },
      {
        id: "left-gluteus-minimus",
        name: "Left gluteus minimus",
        context: false,
      },
      {
        id: "right-psoas-major",
        name: "Right psoas major",
        context: false,
      },
      {
        id: "left-psoas-major",
        name: "Left psoas major",
        context: false,
      },
      {
        id: "left-puborectalis",
        name: "Left puborectalis",
        context: false,
      },
      {
        id: "right-puborectalis",
        name: "Right puborectalis",
        context: false,
      },
      {
        id: "left-gluteus-maximus",
        name: "Left gluteus maximus",
        context: false,
      },
      {
        id: "right-gluteus-maximus",
        name: "Right gluteus maximus",
        context: false,
      },
      {
        id: "right-iliococcygeus",
        name: "Right iliococcygeus",
        context: false,
      },
      {
        id: "right-abductor-hallucis",
        name: "Right abductor hallucis",
        context: false,
      },
      {
        id: "right-tibialis-posterior",
        name: "Right tibialis posterior",
        context: false,
      },
      {
        id: "right-flexor-digitorum-brevis",
        name: "Right flexor digitorum brevis",
        context: false,
      },
      {
        id: "right-extensor-hallucis-brevis",
        name: "Right extensor hallucis brevis",
        context: false,
      },
      {
        id: "right-medial-head-of-flexor-hallucis-brevis",
        name: "Medial head of right flexor hallucis brevis",
        context: false,
      },
      {
        id: "right-oblique-head-of-adductor-hallucis",
        name: "Oblique head of right adductor hallucis",
        context: false,
      },
      {
        id: "right-first-plantar-interosseous-of-foot",
        name: "First plantar interosseous of right foot",
        context: false,
      },
      {
        id: "right-brachioradialis",
        name: "Right brachioradialis",
        context: false,
      },
      {
        id: "right-tensor-fasciae-latae",
        name: "Right tensor fasciae latae",
        context: false,
      },
      {
        id: "right-flexor-carpi-radialis",
        name: "Right flexor carpi radialis",
        context: false,
      },
      {
        id: "right-palmaris-longus",
        name: "Right palmaris longus",
        context: false,
      },
      {
        id: "right-humeral-head-of-flexor-carpi-ulnaris",
        name: "Humeral head of right flexor carpi ulnaris",
        context: false,
      },
      {
        id: "right-humeral-head-of-pronator-teres",
        name: "Humeral head of right pronator teres",
        context: false,
      },
      {
        id: "right-flexor-digitorum-superficialis",
        name: "Right flexor digitorum superficialis",
        context: false,
      },
      {
        id: "right-pronator-quadratus",
        name: "Right pronator quadratus",
        context: false,
      },
      {
        id: "right-abductor-digiti-minimi-of-hand",
        name: "Abductor digiti minimi of right hand",
        context: false,
      },
      {
        id: "right-abductor-pollicis-brevis",
        name: "Right abductor pollicis brevis",
        context: false,
      },
      {
        id: "right-transverse-head-of-adductor-pollicis",
        name: "Transverse head of right adductor pollicis",
        context: false,
      },
      {
        id: "right-palmar-interossei-of-hand",
        name: "Set of palmar interossei of right hand",
        context: false,
      },
      {
        id: "right-extensor-pollicis-longus",
        name: "Right extensor pollicis longus",
        context: false,
      },
      {
        id: "right-extensor-digiti-minimi",
        name: "Right extensor digiti minimi",
        context: false,
      },
      {
        id: "right-superficial-head-of-flexor-pollicis-brevis",
        name: "Superficial head of right flexor pollicis brevis",
        context: false,
      },
      {
        id: "right-flexor-digiti-minimi-brevis-of-hand",
        name: "Flexor digiti minimi brevis of right hand",
        context: false,
      },
      {
        id: "right-lumbricals-of-hand",
        name: "Set of lumbricals of right hand",
        context: false,
      },
      {
        id: "right-opponens-pollicis",
        name: "Right opponens pollicis",
        context: false,
      },
      {
        id: "right-extensor-pollicis-brevis",
        name: "Right extensor pollicis brevis",
        context: false,
      },
      {
        id: "right-flexor-retinaculum-of-wrist",
        name: "Flexor retinaculum of right wrist",
        context: false,
      },
      {
        id: "right-oblique-head-of-adductor-pollicis",
        name: "Oblique head of right adductor pollicis",
        context: false,
      },
      {
        id: "right-dorsal-interossei-of-hand",
        name: "Set of dorsal interossei of right hand",
        context: false,
      },
      {
        id: "right-opponens-digiti-minimi-of-hand",
        name: "Opponens digiti minimi of right hand",
        context: false,
      },
      {
        id: "right-abductor-pollicis-longus",
        name: "Right abductor pollicis longus",
        context: false,
      },
      {
        id: "right-tibialis-anterior",
        name: "Right tibialis anterior",
        context: false,
      },
      {
        id: "right-medial-head-of-gastrocnemius",
        name: "Medial head of right gastrocnemius",
        context: false,
      },
      {
        id: "right-soleus",
        name: "Right soleus",
        context: false,
      },
      {
        id: "right-flexor-digitorum-longus",
        name: "Right flexor digitorum longus",
        context: false,
      },
      {
        id: "right-long-head-of-biceps-femoris",
        name: "Long head of right biceps femoris",
        context: false,
      },
      {
        id: "right-rectus-femoris",
        name: "Right rectus femoris",
        context: false,
      },
      {
        id: "right-gracilis",
        name: "Right gracilis",
        context: false,
      },
      {
        id: "right-semimembranosus",
        name: "Right semimembranosus",
        context: false,
      },
      {
        id: "right-adductor-brevis",
        name: "Right adductor brevis",
        context: false,
      },
      {
        id: "right-sartorius",
        name: "Right sartorius",
        context: false,
      },
      {
        id: "right-vastus-lateralis",
        name: "Right vastus lateralis",
        context: false,
      },
      {
        id: "right-vastus-medialis",
        name: "Right vastus medialis",
        context: false,
      },
      {
        id: "right-adductor-longus",
        name: "Right adductor longus",
        context: false,
      },
      {
        id: "right-clavicular-part-of-deltoid",
        name: "Clavicular part of right deltoid",
        context: false,
      },
      {
        id: "right-long-head-of-biceps-brachii",
        name: "Long head of right biceps brachii",
        context: false,
      },
      {
        id: "right-short-head-of-biceps-brachii",
        name: "Short head of right biceps brachii",
        context: false,
      },
      {
        id: "right-acromial-part-of-deltoid",
        name: "Acromial part of right deltoid",
        context: false,
      },
      {
        id: "right-brachialis",
        name: "Right brachialis",
        context: false,
      },
      {
        id: "right-long-head-of-triceps-brachii",
        name: "Long head of right triceps brachii",
        context: false,
      },
      {
        id: "right-medial-head-of-triceps-brachii",
        name: "Medial head of right triceps brachii",
        context: false,
      },
      {
        id: "right-spinal-part-of-deltoid",
        name: "Spinal part of right deltoid",
        context: false,
      },
      {
        id: "right-lateral-head-of-triceps-brachii",
        name: "Lateral head of right triceps brachii",
        context: false,
      },
      {
        id: "right-teres-major",
        name: "Right teres major",
        context: false,
      },
      {
        id: "right-coracobrachialis",
        name: "Right coracobrachialis",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 0,
    note: "12 of 28 tiles checked against BodyParts3D. Unchecked, with a dashed frame: abdomen (2/7), chest (5/24), head (20/48), left-foot (9/12), left-forearm-s1 (3/5), left-forearm-s2 (2/3), left-forearm-s3 (0/1), left-forearm-s4 (2/4), left-hand-s1 (4/6), left-leg (6/15), left-thigh-s3 (2/5), neck (6/9), right-foot (7/13), right-forearm (8/12), right-leg (5/16), right-thigh-s3 (2/5) (named structures there are each in place; the tile misses some). Partly unchecked: use as a guide, not for diagnosis.",
  },
  {
    id: "body-front",
    name: "Body surface",
    nameDe: "Körperoberfläche",
    request:
      "Not one request: 1 F13 Espresso drawing of BodyParts3D renders, imported by scripts/diagram-import.ts (see README.md).",
    reference: null,
    photo: null,
    view: "front",
    stack: false,
    scale: 1,
    viewBox: [-101.2, 0, 202.4, 481.2],
    title: "Body surface (BodyParts3D, drawn by F13)",
    description:
      "The body surface from the front, cut into 30 regions at bone landmarks. Drawn by F13 Espresso from orthographic renders of BodyParts3D 4.0 meshes on one pose with structures named from the dataset by overlap. 30 of 30 regions in place. Imported into the TellMed frame by scripts/diagram-import.ts, straight runs thinned to 0.08 units. BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.",
    parts: [
      {
        id: "right-thigh",
        name: "Right thigh",
        context: false,
      },
      {
        id: "left-thigh",
        name: "Left thigh",
        context: false,
      },
      {
        id: "left-abdomen",
        name: "Left abdomen",
        context: false,
      },
      {
        id: "right-abdomen",
        name: "Right abdomen",
        context: false,
      },
      {
        id: "head",
        name: "Head and face",
        context: false,
      },
      {
        id: "right-leg",
        name: "Right shin",
        context: false,
      },
      {
        id: "left-leg",
        name: "Left shin",
        context: false,
      },
      {
        id: "left-pelvis",
        name: "Left groin and hip",
        context: false,
      },
      {
        id: "right-pelvis",
        name: "Right groin and hip",
        context: false,
      },
      {
        id: "left-chest",
        name: "Left chest",
        context: false,
      },
      {
        id: "right-chest",
        name: "Right chest",
        context: false,
      },
      {
        id: "right-upper-arm",
        name: "Right upper arm",
        context: false,
      },
      {
        id: "left-upper-arm",
        name: "Left upper arm",
        context: false,
      },
      {
        id: "neck",
        name: "Neck",
        context: false,
      },
      {
        id: "right-forearm",
        name: "Right forearm",
        context: false,
      },
      {
        id: "left-forearm",
        name: "Left forearm",
        context: false,
      },
      {
        id: "right-hand",
        name: "Right hand",
        context: false,
      },
      {
        id: "left-hand",
        name: "Left hand",
        context: false,
      },
      {
        id: "right-knee",
        name: "Right knee",
        context: false,
      },
      {
        id: "left-knee",
        name: "Left knee",
        context: false,
      },
      {
        id: "left-foot",
        name: "Left foot",
        context: false,
      },
      {
        id: "right-foot",
        name: "Right foot",
        context: false,
      },
      {
        id: "right-shoulder",
        name: "Right shoulder",
        context: false,
      },
      {
        id: "left-shoulder",
        name: "Left shoulder",
        context: false,
      },
      {
        id: "left-elbow",
        name: "Left elbow crease",
        context: false,
      },
      {
        id: "right-elbow",
        name: "Right elbow crease",
        context: false,
      },
      {
        id: "left-ankle",
        name: "Left ankle",
        context: false,
      },
      {
        id: "right-ankle",
        name: "Right ankle",
        context: false,
      },
      {
        id: "right-wrist",
        name: "Right wrist",
        context: false,
      },
      {
        id: "left-wrist",
        name: "Left wrist",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 0,
    note: "Where on the body, not anatomy: 30 regions cut by script at bone landmarks of the 3D pose and drawn by F13; passed (30/30 regions in place).",
  },
  {
    id: "skeleton-back",
    name: "Skeleton, back",
    nameDe: "Skelett, Rücken",
    request:
      "Not one request: 34 F13 Espresso drawings of BodyParts3D renders, stitched and imported by scripts/diagram-import.ts (see README.md).",
    reference: null,
    photo: null,
    view: "back",
    stack: false,
    scale: 1,
    viewBox: [-101.2, 0, 202.4, 481.2],
    title: "Skeleton, back (BodyParts3D, drawn by F13)",
    description:
      "The skeleton from behind. Drawn by F13 Espresso from orthographic renders of BodyParts3D 4.0 meshes on one pose (34 tiles, stitched), with structures named from the dataset by overlap. 29 of 34 tiles checked against the dataset; the others carry a dashed frame. Imported into the TellMed frame by scripts/diagram-import.ts, straight runs thinned to 0.08 units. BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.",
    parts: [
      {
        id: "atlas",
        name: "Atlas",
        context: false,
      },
      {
        id: "axis",
        name: "Axis",
        context: false,
      },
      {
        id: "fifth-cervical-vertebra",
        name: "Fifth cervical vertebra",
        context: false,
      },
      {
        id: "fourth-cervical-vertebra",
        name: "Fourth cervical vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-seventh-cervical-vertebra",
        name: "Intervertebral disk of seventh cervical vertebra",
        context: false,
      },
      {
        id: "seventh-cervical-vertebra",
        name: "Seventh cervical vertebra",
        context: false,
      },
      {
        id: "sixth-cervical-vertebra",
        name: "Sixth cervical vertebra",
        context: false,
      },
      {
        id: "third-cervical-vertebra",
        name: "Third cervical vertebra",
        context: false,
      },
      {
        id: "left-fibula",
        name: "Left fibula",
        context: false,
      },
      {
        id: "left-talus",
        name: "Left talus",
        context: false,
      },
      {
        id: "left-tibia",
        name: "Left tibia",
        context: false,
      },
      {
        id: "left-humerus",
        name: "Left humerus",
        context: false,
      },
      {
        id: "left-radius",
        name: "Left radius",
        context: false,
      },
      {
        id: "left-ulna",
        name: "Left ulna",
        context: false,
      },
      {
        id: "left-capitate",
        name: "Left capitate",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-index-finger",
        name: "Distal phalanx of left index finger",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-little-finger",
        name: "Distal phalanx of left little finger",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-middle-finger",
        name: "Distal phalanx of left middle finger",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-ring-finger",
        name: "Distal phalanx of left ring finger",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-thumb",
        name: "Distal phalanx of left thumb",
        context: false,
      },
      {
        id: "left-fifth-metacarpal-bone",
        name: "Left fifth metacarpal bone",
        context: false,
      },
      {
        id: "left-first-metacarpal-bone",
        name: "Left first metacarpal bone",
        context: false,
      },
      {
        id: "left-fourth-metacarpal-bone",
        name: "Left fourth metacarpal bone",
        context: false,
      },
      {
        id: "left-hamate",
        name: "Left hamate",
        context: false,
      },
      {
        id: "left-lunate",
        name: "Left lunate",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-index-finger",
        name: "Middle phalanx of left index finger",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-little-finger",
        name: "Middle phalanx of left little finger",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-middle-finger",
        name: "Middle phalanx of left middle finger",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-ring-finger",
        name: "Middle phalanx of left ring finger",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-index-finger",
        name: "Proximal phalanx of left index finger",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-little-finger",
        name: "Proximal phalanx of left little finger",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-middle-finger",
        name: "Proximal phalanx of left middle finger",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-ring-finger",
        name: "Proximal phalanx of left ring finger",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-thumb",
        name: "Proximal phalanx of left thumb",
        context: false,
      },
      {
        id: "left-scaphoid",
        name: "Left scaphoid",
        context: false,
      },
      {
        id: "left-second-metacarpal-bone",
        name: "Left second metacarpal bone",
        context: false,
      },
      {
        id: "left-third-metacarpal-bone",
        name: "Left third metacarpal bone",
        context: false,
      },
      {
        id: "left-trapezium",
        name: "Left trapezium",
        context: false,
      },
      {
        id: "left-trapezoid",
        name: "Left trapezoid",
        context: false,
      },
      {
        id: "left-triquetral",
        name: "Left triquetral",
        context: false,
      },
      {
        id: "left-femur",
        name: "Left femur",
        context: false,
      },
      {
        id: "left-hip-bone",
        name: "Left hip bone",
        context: false,
      },
      {
        id: "left-patella",
        name: "Left patella",
        context: false,
      },
      {
        id: "left-eighth-rib",
        name: "Left eighth rib",
        context: false,
      },
      {
        id: "left-eleventh-rib",
        name: "Left eleventh rib",
        context: false,
      },
      {
        id: "left-fifth-costal-cartilage",
        name: "Left fifth costal cartilage",
        context: false,
      },
      {
        id: "left-fifth-rib",
        name: "Left fifth rib",
        context: false,
      },
      {
        id: "left-first-rib",
        name: "Left first rib",
        context: false,
      },
      {
        id: "left-fourth-costal-cartilage",
        name: "Left fourth costal cartilage",
        context: false,
      },
      {
        id: "left-fourth-rib",
        name: "Left fourth rib",
        context: false,
      },
      {
        id: "left-ninth-rib",
        name: "Left ninth rib",
        context: false,
      },
      {
        id: "left-second-costal-cartilage",
        name: "Left second costal cartilage",
        context: false,
      },
      {
        id: "left-second-rib",
        name: "Left second rib",
        context: false,
      },
      {
        id: "left-seventh-costal-cartilage",
        name: "Left seventh costal cartilage",
        context: false,
      },
      {
        id: "left-seventh-rib",
        name: "Left seventh rib",
        context: false,
      },
      {
        id: "left-sixth-costal-cartilage",
        name: "Left sixth costal cartilage",
        context: false,
      },
      {
        id: "left-sixth-rib",
        name: "Left sixth rib",
        context: false,
      },
      {
        id: "left-tenth-rib",
        name: "Left tenth rib",
        context: false,
      },
      {
        id: "left-third-costal-cartilage",
        name: "Left third costal cartilage",
        context: false,
      },
      {
        id: "left-third-rib",
        name: "Left third rib",
        context: false,
      },
      {
        id: "left-twelfth-rib",
        name: "Left twelfth rib",
        context: false,
      },
      {
        id: "left-clavicle",
        name: "Left clavicle",
        context: false,
      },
      {
        id: "left-scapula",
        name: "Left scapula",
        context: false,
      },
      {
        id: "left-calcaneus",
        name: "Left calcaneus",
        context: false,
      },
      {
        id: "left-cuboid-bone",
        name: "Left cuboid bone",
        context: false,
      },
      {
        id: "left-fifth-metatarsal-bone",
        name: "Left fifth metatarsal bone",
        context: false,
      },
      {
        id: "left-first-metatarsal-bone",
        name: "Left first metatarsal bone",
        context: false,
      },
      {
        id: "left-fourth-metatarsal-bone",
        name: "Left fourth metatarsal bone",
        context: false,
      },
      {
        id: "left-lateral-cuneiform-bone",
        name: "Left lateral cuneiform bone",
        context: false,
      },
      {
        id: "left-navicular-bone-of-foot",
        name: "Navicular bone of left foot",
        context: false,
      },
      {
        id: "left-second-metatarsal-bone",
        name: "Left second metatarsal bone",
        context: false,
      },
      {
        id: "left-third-metatarsal-bone",
        name: "Left third metatarsal bone",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-big-toe",
        name: "Distal phalanx of left big toe",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-fourth-toe",
        name: "Distal phalanx of left fourth toe",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-little-toe",
        name: "Distal phalanx of left little toe",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-second-toe",
        name: "Distal phalanx of left second toe",
        context: false,
      },
      {
        id: "left-distal-phalanx-of-third-toe",
        name: "Distal phalanx of left third toe",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-little-toe",
        name: "Middle phalanx of left little toe",
        context: false,
      },
      {
        id: "left-middle-phalanx-of-second-toe",
        name: "Middle phalanx of left second toe",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-big-toe",
        name: "Proximal phalanx of left big toe",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-fourth-toe",
        name: "Proximal phalanx of left fourth toe",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-little-toe",
        name: "Proximal phalanx of left little toe",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-second-toe",
        name: "Proximal phalanx of left second toe",
        context: false,
      },
      {
        id: "left-proximal-phalanx-of-third-toe",
        name: "Proximal phalanx of left third toe",
        context: false,
      },
      {
        id: "left-sesamoid-bone-of-foot",
        name: "Sesamoid bone of left foot",
        context: false,
      },
      {
        id: "fifth-lumbar-vertebra",
        name: "Fifth lumbar vertebra",
        context: false,
      },
      {
        id: "first-lumbar-vertebra",
        name: "First lumbar vertebra",
        context: false,
      },
      {
        id: "fourth-lumbar-vertebra",
        name: "Fourth lumbar vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk",
        name: "Intervertebral disk",
        context: false,
      },
      {
        id: "intervertebral-disk-of-fifth-lumbar-vertebra",
        name: "Intervertebral disk of fifth lumbar vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-first-lumbar-vertebra",
        name: "Intervertebral disk of first lumbar vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-fourth-lumbar-vertebra",
        name: "Intervertebral disk of fourth lumbar vertebra",
        context: false,
      },
      {
        id: "sacrum",
        name: "Sacrum",
        context: false,
      },
      {
        id: "second-lumbar-vertebra",
        name: "Second lumbar vertebra",
        context: false,
      },
      {
        id: "third-lumbar-vertebra",
        name: "Third lumbar vertebra",
        context: false,
      },
      {
        id: "right-fibula",
        name: "Right fibula",
        context: false,
      },
      {
        id: "right-talus",
        name: "Right talus",
        context: false,
      },
      {
        id: "right-tibia",
        name: "Right tibia",
        context: false,
      },
      {
        id: "right-humerus",
        name: "Right humerus",
        context: false,
      },
      {
        id: "right-radius",
        name: "Right radius",
        context: false,
      },
      {
        id: "right-ulna",
        name: "Right ulna",
        context: false,
      },
      {
        id: "right-capitate",
        name: "Right capitate",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-index-finger",
        name: "Distal phalanx of right index finger",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-little-finger",
        name: "Distal phalanx of right little finger",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-middle-finger",
        name: "Distal phalanx of right middle finger",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-ring-finger",
        name: "Distal phalanx of right ring finger",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-thumb",
        name: "Distal phalanx of right thumb",
        context: false,
      },
      {
        id: "right-fifth-metacarpal-bone",
        name: "Right fifth metacarpal bone",
        context: false,
      },
      {
        id: "right-first-metacarpal-bone",
        name: "Right first metacarpal bone",
        context: false,
      },
      {
        id: "right-fourth-metacarpal-bone",
        name: "Right fourth metacarpal bone",
        context: false,
      },
      {
        id: "right-hamate",
        name: "Right hamate",
        context: false,
      },
      {
        id: "right-lunate",
        name: "Right lunate",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-index-finger",
        name: "Middle phalanx of right index finger",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-little-finger",
        name: "Middle phalanx of right little finger",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-middle-finger",
        name: "Middle phalanx of right middle finger",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-ring-finger",
        name: "Middle phalanx of right ring finger",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-index-finger",
        name: "Proximal phalanx of right index finger",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-little-finger",
        name: "Proximal phalanx of right little finger",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-middle-finger",
        name: "Proximal phalanx of right middle finger",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-ring-finger",
        name: "Proximal phalanx of right ring finger",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-thumb",
        name: "Proximal phalanx of right thumb",
        context: false,
      },
      {
        id: "right-scaphoid",
        name: "Right scaphoid",
        context: false,
      },
      {
        id: "right-second-metacarpal-bone",
        name: "Right second metacarpal bone",
        context: false,
      },
      {
        id: "right-third-metacarpal-bone",
        name: "Right third metacarpal bone",
        context: false,
      },
      {
        id: "right-trapezium",
        name: "Right trapezium",
        context: false,
      },
      {
        id: "right-trapezoid",
        name: "Right trapezoid",
        context: false,
      },
      {
        id: "right-triquetral",
        name: "Right triquetral",
        context: false,
      },
      {
        id: "right-femur",
        name: "Right femur",
        context: false,
      },
      {
        id: "right-hip-bone",
        name: "Right hip bone",
        context: false,
      },
      {
        id: "right-patella",
        name: "Right patella",
        context: false,
      },
      {
        id: "right-eighth-rib",
        name: "Right eighth rib",
        context: false,
      },
      {
        id: "right-eleventh-rib",
        name: "Right eleventh rib",
        context: false,
      },
      {
        id: "right-fifth-costal-cartilage",
        name: "Right fifth costal cartilage",
        context: false,
      },
      {
        id: "right-fifth-rib",
        name: "Right fifth rib",
        context: false,
      },
      {
        id: "right-first-costal-cartilage",
        name: "Right first costal cartilage",
        context: false,
      },
      {
        id: "right-first-rib",
        name: "Right first rib",
        context: false,
      },
      {
        id: "right-fourth-costal-cartilage",
        name: "Right fourth costal cartilage",
        context: false,
      },
      {
        id: "right-fourth-rib",
        name: "Right fourth rib",
        context: false,
      },
      {
        id: "right-ninth-rib",
        name: "Right ninth rib",
        context: false,
      },
      {
        id: "right-second-costal-cartilage",
        name: "Right second costal cartilage",
        context: false,
      },
      {
        id: "right-second-rib",
        name: "Right second rib",
        context: false,
      },
      {
        id: "right-seventh-costal-cartilage",
        name: "Right seventh costal cartilage",
        context: false,
      },
      {
        id: "right-seventh-rib",
        name: "Right seventh rib",
        context: false,
      },
      {
        id: "right-sixth-costal-cartilage",
        name: "Right sixth costal cartilage",
        context: false,
      },
      {
        id: "right-sixth-rib",
        name: "Right sixth rib",
        context: false,
      },
      {
        id: "right-tenth-rib",
        name: "Right tenth rib",
        context: false,
      },
      {
        id: "right-third-costal-cartilage",
        name: "Right third costal cartilage",
        context: false,
      },
      {
        id: "right-third-rib",
        name: "Right third rib",
        context: false,
      },
      {
        id: "right-twelfth-rib",
        name: "Right twelfth rib",
        context: false,
      },
      {
        id: "right-clavicle",
        name: "Right clavicle",
        context: false,
      },
      {
        id: "right-scapula",
        name: "Right scapula",
        context: false,
      },
      {
        id: "right-calcaneus",
        name: "Right calcaneus",
        context: false,
      },
      {
        id: "right-cuboid-bone",
        name: "Right cuboid bone",
        context: false,
      },
      {
        id: "right-fifth-metatarsal-bone",
        name: "Right fifth metatarsal bone",
        context: false,
      },
      {
        id: "right-first-metatarsal-bone",
        name: "Right first metatarsal bone",
        context: false,
      },
      {
        id: "right-fourth-metatarsal-bone",
        name: "Right fourth metatarsal bone",
        context: false,
      },
      {
        id: "right-lateral-cuneiform-bone",
        name: "Right lateral cuneiform bone",
        context: false,
      },
      {
        id: "right-navicular-bone-of-foot",
        name: "Navicular bone of right foot",
        context: false,
      },
      {
        id: "right-second-metatarsal-bone",
        name: "Right second metatarsal bone",
        context: false,
      },
      {
        id: "right-third-metatarsal-bone",
        name: "Right third metatarsal bone",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-big-toe",
        name: "Distal phalanx of right big toe",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-fourth-toe",
        name: "Distal phalanx of right fourth toe",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-little-toe",
        name: "Distal phalanx of right little toe",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-second-toe",
        name: "Distal phalanx of right second toe",
        context: false,
      },
      {
        id: "right-distal-phalanx-of-third-toe",
        name: "Distal phalanx of right third toe",
        context: false,
      },
      {
        id: "right-middle-phalanx-of-little-toe",
        name: "Middle phalanx of right little toe",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-big-toe",
        name: "Proximal phalanx of right big toe",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-fourth-toe",
        name: "Proximal phalanx of right fourth toe",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-little-toe",
        name: "Proximal phalanx of right little toe",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-second-toe",
        name: "Proximal phalanx of right second toe",
        context: false,
      },
      {
        id: "right-proximal-phalanx-of-third-toe",
        name: "Proximal phalanx of right third toe",
        context: false,
      },
      {
        id: "right-sesamoid-bone-of-foot",
        name: "Sesamoid bone of right foot",
        context: false,
      },
      {
        id: "left-maxilla",
        name: "Left maxilla",
        context: false,
      },
      {
        id: "left-palatine-bone",
        name: "Left palatine bone",
        context: false,
      },
      {
        id: "left-parietal-bone",
        name: "Left parietal bone",
        context: false,
      },
      {
        id: "left-temporal-bone",
        name: "Left temporal bone",
        context: false,
      },
      {
        id: "left-zygomatic-bone",
        name: "Left zygomatic bone",
        context: false,
      },
      {
        id: "mandible",
        name: "Mandible",
        context: false,
      },
      {
        id: "occipital-bone",
        name: "Occipital bone",
        context: false,
      },
      {
        id: "right-maxilla",
        name: "Right maxilla",
        context: false,
      },
      {
        id: "right-palatine-bone",
        name: "Right palatine bone",
        context: false,
      },
      {
        id: "right-parietal-bone",
        name: "Right parietal bone",
        context: false,
      },
      {
        id: "right-temporal-bone",
        name: "Right temporal bone",
        context: false,
      },
      {
        id: "right-zygomatic-bone",
        name: "Right zygomatic bone",
        context: false,
      },
      {
        id: "eighth-thoracic-vertebra",
        name: "Eighth thoracic vertebra",
        context: false,
      },
      {
        id: "eleventh-thoracic-vertebra",
        name: "Eleventh thoracic vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-eleventh-thoracic-vertebra",
        name: "Intervertebral disk of eleventh thoracic vertebra",
        context: false,
      },
      {
        id: "ninth-thoracic-vertebra",
        name: "Ninth thoracic vertebra",
        context: false,
      },
      {
        id: "seventh-thoracic-vertebra",
        name: "Seventh thoracic vertebra",
        context: false,
      },
      {
        id: "sixth-thoracic-vertebra",
        name: "Sixth thoracic vertebra",
        context: false,
      },
      {
        id: "tenth-thoracic-vertebra",
        name: "Tenth thoracic vertebra",
        context: false,
      },
      {
        id: "twelfth-thoracic-vertebra",
        name: "Twelfth thoracic vertebra",
        context: false,
      },
      {
        id: "manubrium",
        name: "Manubrium",
        context: false,
      },
      {
        id: "intervertebral-disk-of-first-thoracic-vertebra",
        name: "Intervertebral disk of first thoracic vertebra",
        context: false,
      },
      {
        id: "intervertebral-disk-of-fourth-thoracic-vertebra",
        name: "Intervertebral disk of fourth thoracic vertebra",
        context: false,
      },
      {
        id: "fifth-thoracic-vertebra",
        name: "Fifth thoracic vertebra",
        context: false,
      },
      {
        id: "first-thoracic-vertebra",
        name: "First thoracic vertebra",
        context: false,
      },
      {
        id: "third-thoracic-vertebra",
        name: "Third thoracic vertebra",
        context: false,
      },
      {
        id: "fourth-thoracic-vertebra",
        name: "Fourth thoracic vertebra",
        context: false,
      },
      {
        id: "second-thoracic-vertebra",
        name: "Second thoracic vertebra",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 0,
    note: "29 of 34 tiles checked against BodyParts3D. Unchecked, with a dashed frame: left-ribs (18/19), right-toes (12/14), thorax-mid (1/2), thorax-upper (2/4), thorax-upper-s1 (3/4) (named structures there are each in place; the tile misses some).",
  },
  {
    id: "muscles-back",
    name: "Muscles, back",
    nameDe: "Muskeln, Rücken",
    request:
      "Not one request: 24 F13 Espresso drawings of BodyParts3D renders, stitched and imported by scripts/diagram-import.ts (see README.md).",
    reference: null,
    photo: null,
    view: "back",
    stack: false,
    scale: 1,
    viewBox: [-101.2, 0, 202.4, 481.2],
    title: "Muscles, back (BodyParts3D, drawn by F13)",
    description:
      "The surface muscles from behind. Drawn by F13 Espresso from orthographic renders of BodyParts3D 4.0 meshes on one pose (24 tiles, stitched), with structures named from the dataset by overlap. 3 of 24 tiles checked against the dataset; the others carry a dashed frame. Imported into the TellMed frame by scripts/diagram-import.ts, straight runs thinned to 0.08 units. BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.",
    parts: [
      {
        id: "left-gluteus-maximus",
        name: "Left gluteus maximus",
        context: false,
      },
      {
        id: "right-gluteus-maximus",
        name: "Right gluteus maximus",
        context: false,
      },
      {
        id: "left-gluteus-medius",
        name: "Left gluteus medius",
        context: false,
      },
      {
        id: "right-gluteus-medius",
        name: "Right gluteus medius",
        context: false,
      },
      {
        id: "left-coccygeus",
        name: "Left coccygeus",
        context: false,
      },
      {
        id: "right-coccygeus",
        name: "Right coccygeus",
        context: false,
      },
      {
        id: "right-puborectalis",
        name: "Right puborectalis",
        context: false,
      },
      {
        id: "right-descending-part-of-trapezius",
        name: "Descending part of right trapezius",
        context: false,
      },
      {
        id: "left-descending-part-of-trapezius",
        name: "Descending part of left trapezius",
        context: false,
      },
      {
        id: "right-sternocleidomastoid",
        name: "Right sternocleidomastoid",
        context: false,
      },
      {
        id: "left-sternocleidomastoid",
        name: "Left sternocleidomastoid",
        context: false,
      },
      {
        id: "right-splenius-capitis",
        name: "Right splenius capitis",
        context: false,
      },
      {
        id: "left-splenius-capitis",
        name: "Left splenius capitis",
        context: false,
      },
      {
        id: "left-rectus-capitis-posterior-major",
        name: "Left rectus capitis posterior major",
        context: false,
      },
      {
        id: "right-rectus-capitis-posterior-major",
        name: "Right rectus capitis posterior major",
        context: false,
      },
      {
        id: "left-semispinalis-capitis",
        name: "Left semispinalis capitis",
        context: false,
      },
      {
        id: "right-semispinalis-capitis",
        name: "Right semispinalis capitis",
        context: false,
      },
      {
        id: "left-levator-scapulae",
        name: "Left levator scapulae",
        context: false,
      },
      {
        id: "right-levator-scapulae",
        name: "Right levator scapulae",
        context: false,
      },
      {
        id: "left-abductor-digiti-minimi-of-foot",
        name: "Abductor digiti minimi of left foot",
        context: false,
      },
      {
        id: "left-extensor-digitorum-longus",
        name: "Left extensor digitorum longus",
        context: false,
      },
      {
        id: "left-flexor-digitorum-brevis",
        name: "Left flexor digitorum brevis",
        context: false,
      },
      {
        id: "left-flexor-digitorum-longus",
        name: "Left flexor digitorum longus",
        context: false,
      },
      {
        id: "left-long-plantar-ligament",
        name: "Left long plantar ligament",
        context: false,
      },
      {
        id: "left-fibularis-tertius",
        name: "Left fibularis tertius",
        context: false,
      },
      {
        id: "left-opponens-digiti-minimi-of-foot",
        name: "Opponens digiti minimi of left foot",
        context: false,
      },
      {
        id: "left-flexor-accessorius",
        name: "Left flexor accessorius",
        context: false,
      },
      {
        id: "left-extensor-hallucis-brevis",
        name: "Left extensor hallucis brevis",
        context: false,
      },
      {
        id: "left-ulnar-head-of-flexor-carpi-ulnaris",
        name: "Ulnar head of left flexor carpi ulnaris",
        context: false,
      },
      {
        id: "left-extensor-carpi-ulnaris",
        name: "Left extensor carpi ulnaris",
        context: false,
      },
      {
        id: "left-anconeus",
        name: "Left anconeus",
        context: false,
      },
      {
        id: "left-extensor-digiti-minimi",
        name: "Left extensor digiti minimi",
        context: false,
      },
      {
        id: "left-abductor-pollicis-longus",
        name: "Left abductor pollicis longus",
        context: false,
      },
      {
        id: "left-dorsal-interossei-of-hand",
        name: "Set of dorsal interossei of left hand",
        context: false,
      },
      {
        id: "left-abductor-digiti-minimi-of-hand",
        name: "Abductor digiti minimi of left hand",
        context: false,
      },
      {
        id: "left-extensor-indicis",
        name: "Left extensor indicis",
        context: false,
      },
      {
        id: "left-extensor-pollicis-longus",
        name: "Left extensor pollicis longus",
        context: false,
      },
      {
        id: "left-transverse-head-of-adductor-pollicis",
        name: "Transverse head of left adductor pollicis",
        context: false,
      },
      {
        id: "left-lumbricals-of-hand",
        name: "Set of lumbricals of left hand",
        context: false,
      },
      {
        id: "left-flexor-pollicis-longus",
        name: "Left flexor pollicis longus",
        context: false,
      },
      {
        id: "left-opponens-digiti-minimi-of-hand",
        name: "Opponens digiti minimi of left hand",
        context: false,
      },
      {
        id: "left-lateral-head-of-gastrocnemius",
        name: "Lateral head of left gastrocnemius",
        context: false,
      },
      {
        id: "left-medial-head-of-gastrocnemius",
        name: "Medial head of left gastrocnemius",
        context: false,
      },
      {
        id: "left-calcaneal-tendon",
        name: "Left calcaneal tendon",
        context: false,
      },
      {
        id: "left-fibularis-longus",
        name: "Left fibularis longus",
        context: false,
      },
      {
        id: "left-soleus",
        name: "Left soleus",
        context: false,
      },
      {
        id: "left-flexor-hallucis-longus",
        name: "Left flexor hallucis longus",
        context: false,
      },
      {
        id: "left-plantaris",
        name: "Left plantaris",
        context: false,
      },
      {
        id: "left-long-head-of-biceps-femoris",
        name: "Long head of left biceps femoris",
        context: false,
      },
      {
        id: "left-iliotibial-tract",
        name: "Left iliotibial tract",
        context: false,
      },
      {
        id: "left-semitendinosus",
        name: "Left semitendinosus",
        context: false,
      },
      {
        id: "left-semimembranosus",
        name: "Left semimembranosus",
        context: false,
      },
      {
        id: "left-vastus-lateralis",
        name: "Left vastus lateralis",
        context: false,
      },
      {
        id: "left-spinal-part-of-deltoid",
        name: "Spinal part of left deltoid",
        context: false,
      },
      {
        id: "left-long-head-of-triceps-brachii",
        name: "Long head of left triceps brachii",
        context: false,
      },
      {
        id: "left-lateral-head-of-triceps-brachii",
        name: "Lateral head of left triceps brachii",
        context: false,
      },
      {
        id: "left-acromial-part-of-deltoid",
        name: "Acromial part of left deltoid",
        context: false,
      },
      {
        id: "left-medial-head-of-triceps-brachii",
        name: "Medial head of left triceps brachii",
        context: false,
      },
      {
        id: "left-brachialis",
        name: "Left brachialis",
        context: false,
      },
      {
        id: "right-serratus-posterior-inferior",
        name: "Right serratus posterior inferior",
        context: false,
      },
      {
        id: "left-serratus-posterior-inferior",
        name: "Left serratus posterior inferior",
        context: false,
      },
      {
        id: "right-iliocostalis-lumborum",
        name: "Right iliocostalis lumborum",
        context: false,
      },
      {
        id: "left-iliocostalis-lumborum",
        name: "Left iliocostalis lumborum",
        context: false,
      },
      {
        id: "left-external-oblique",
        name: "Left external oblique",
        context: false,
      },
      {
        id: "right-external-oblique",
        name: "Right external oblique",
        context: false,
      },
      {
        id: "right-serratus-anterior",
        name: "Right serratus anterior",
        context: false,
      },
      {
        id: "left-serratus-anterior",
        name: "Left serratus anterior",
        context: false,
      },
      {
        id: "left-longissimus-thoracis",
        name: "Left longissimus thoracis",
        context: false,
      },
      {
        id: "right-longissimus-thoracis",
        name: "Right longissimus thoracis",
        context: false,
      },
      {
        id: "right-iliocostalis-thoracis",
        name: "Right iliocostalis thoracis",
        context: false,
      },
      {
        id: "left-iliocostalis-thoracis",
        name: "Left iliocostalis thoracis",
        context: false,
      },
      {
        id: "left-external-intercostal-muscle",
        name: "External intercostal muscle (left)",
        context: false,
      },
      {
        id: "right-diaphragm",
        name: "Diaphragm (right)",
        context: false,
      },
      {
        id: "left-internal-intercostal-muscle",
        name: "Internal intercostal muscle (left)",
        context: false,
      },
      {
        id: "thoracic-rotator",
        name: "Thoracic rotator",
        context: false,
      },
      {
        id: "right-transverse-part-of-trapezius",
        name: "Transverse part of right trapezius",
        context: false,
      },
      {
        id: "left-transverse-part-of-trapezius",
        name: "Transverse part of left trapezius",
        context: false,
      },
      {
        id: "right-platysma",
        name: "Right platysma",
        context: false,
      },
      {
        id: "right-flexor-hallucis-longus",
        name: "Right flexor hallucis longus",
        context: false,
      },
      {
        id: "right-flexor-digitorum-brevis",
        name: "Right flexor digitorum brevis",
        context: false,
      },
      {
        id: "right-extensor-digitorum-longus",
        name: "Right extensor digitorum longus",
        context: false,
      },
      {
        id: "right-flexor-digitorum-longus",
        name: "Right flexor digitorum longus",
        context: false,
      },
      {
        id: "right-abductor-digiti-minimi-of-foot",
        name: "Abductor digiti minimi of right foot",
        context: false,
      },
      {
        id: "right-long-plantar-ligament",
        name: "Right long plantar ligament",
        context: false,
      },
      {
        id: "right-fibularis-tertius",
        name: "Right fibularis tertius",
        context: false,
      },
      {
        id: "right-lateral-head-of-flexor-hallucis-brevis",
        name: "Lateral head of right flexor hallucis brevis",
        context: false,
      },
      {
        id: "right-opponens-digiti-minimi-of-foot",
        name: "Opponens digiti minimi of right foot",
        context: false,
      },
      {
        id: "right-extensor-digitorum",
        name: "Right extensor digitorum",
        context: false,
      },
      {
        id: "right-ulnar-head-of-flexor-carpi-ulnaris",
        name: "Ulnar head of right flexor carpi ulnaris",
        context: false,
      },
      {
        id: "right-anconeus",
        name: "Right anconeus",
        context: false,
      },
      {
        id: "right-abductor-digiti-minimi-of-hand",
        name: "Abductor digiti minimi of right hand",
        context: false,
      },
      {
        id: "right-dorsal-interossei-of-hand",
        name: "Set of dorsal interossei of right hand",
        context: false,
      },
      {
        id: "right-opponens-pollicis",
        name: "Right opponens pollicis",
        context: false,
      },
      {
        id: "right-extensor-pollicis-longus",
        name: "Right extensor pollicis longus",
        context: false,
      },
      {
        id: "right-transverse-head-of-adductor-pollicis",
        name: "Transverse head of right adductor pollicis",
        context: false,
      },
      {
        id: "right-lateral-head-of-gastrocnemius",
        name: "Lateral head of right gastrocnemius",
        context: false,
      },
      {
        id: "right-medial-head-of-gastrocnemius",
        name: "Medial head of right gastrocnemius",
        context: false,
      },
      {
        id: "right-calcaneal-tendon",
        name: "Right calcaneal tendon",
        context: false,
      },
      {
        id: "right-soleus",
        name: "Right soleus",
        context: false,
      },
      {
        id: "right-long-head-of-biceps-femoris",
        name: "Long head of right biceps femoris",
        context: false,
      },
      {
        id: "right-gracilis",
        name: "Right gracilis",
        context: false,
      },
      {
        id: "right-iliotibial-tract",
        name: "Right iliotibial tract",
        context: false,
      },
      {
        id: "right-semitendinosus",
        name: "Right semitendinosus",
        context: false,
      },
      {
        id: "right-adductor-magnus",
        name: "Right adductor magnus",
        context: false,
      },
      {
        id: "right-semimembranosus",
        name: "Right semimembranosus",
        context: false,
      },
      {
        id: "right-vastus-lateralis",
        name: "Right vastus lateralis",
        context: false,
      },
      {
        id: "right-spinal-part-of-deltoid",
        name: "Spinal part of right deltoid",
        context: false,
      },
      {
        id: "right-long-head-of-triceps-brachii",
        name: "Long head of right triceps brachii",
        context: false,
      },
      {
        id: "right-lateral-head-of-triceps-brachii",
        name: "Lateral head of right triceps brachii",
        context: false,
      },
      {
        id: "right-acromial-part-of-deltoid",
        name: "Acromial part of right deltoid",
        context: false,
      },
      {
        id: "right-medial-head-of-triceps-brachii",
        name: "Medial head of right triceps brachii",
        context: false,
      },
      {
        id: "right-brachialis",
        name: "Right brachialis",
        context: false,
      },
      {
        id: "left-infraspinatus-muscle",
        name: "Left infraspinatus muscle",
        context: false,
      },
      {
        id: "right-infraspinatus-muscle",
        name: "Right infraspinatus muscle",
        context: false,
      },
      {
        id: "left-teres-major",
        name: "Left teres major",
        context: false,
      },
      {
        id: "right-teres-major",
        name: "Right teres major",
        context: false,
      },
      {
        id: "right-teres-minor",
        name: "Right teres minor",
        context: false,
      },
      {
        id: "left-teres-minor",
        name: "Left teres minor",
        context: false,
      },
      {
        id: "left-splenius-cervicis",
        name: "Left splenius cervicis",
        context: false,
      },
      {
        id: "right-splenius-cervicis",
        name: "Right splenius cervicis",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 0,
    note: "3 of 24 tiles checked against BodyParts3D. Unchecked, with a dashed frame: buttocks (7/11), head (12/16), left-foot (9/14), left-forearm-s1 (1/3), left-forearm-s2 (1/4), left-forearm-s3 (1/4), left-forearm-s4 (2/4), left-hand (8/15), left-leg (7/9), left-thigh (5/7), left-upper-arm (6/9), lower-back (16/24), neck (3/4), right-foot (9/15), right-forearm (3/15), right-hand-s1 (3/4), right-hand-s2 (2/5), right-hand-s3 (0/6), right-leg (4/8), right-upper-arm (6/9), upper-back (8/13) (named structures there are each in place; the tile misses some). Partly unchecked: use as a guide, not for diagnosis.",
  },
  {
    id: "body-back",
    name: "Body surface, back",
    nameDe: "Körperoberfläche, Rücken",
    request:
      "Not one request: 1 F13 Espresso drawing of BodyParts3D renders, imported by scripts/diagram-import.ts (see README.md).",
    reference: null,
    photo: null,
    view: "back",
    stack: false,
    scale: 1,
    viewBox: [-101.2, 0, 202.4, 481.2],
    title: "Body surface, back (BodyParts3D, drawn by F13)",
    description:
      "The body surface from behind, cut into 30 regions at bone landmarks. Drawn by F13 Espresso from orthographic renders of BodyParts3D 4.0 meshes on one pose with structures named from the dataset by overlap. 30 of 30 regions in place. Imported into the TellMed frame by scripts/diagram-import.ts, straight runs thinned to 0.08 units. BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.",
    parts: [
      {
        id: "right-thigh",
        name: "Back of the right thigh",
        context: false,
      },
      {
        id: "left-thigh",
        name: "Back of the left thigh",
        context: false,
      },
      {
        id: "right-lower-back",
        name: "Right lower back",
        context: false,
      },
      {
        id: "left-lower-back",
        name: "Left lower back",
        context: false,
      },
      {
        id: "head",
        name: "Back of the head",
        context: false,
      },
      {
        id: "left-leg",
        name: "Left calf",
        context: false,
      },
      {
        id: "right-leg",
        name: "Right calf",
        context: false,
      },
      {
        id: "right-buttock",
        name: "Right buttock",
        context: false,
      },
      {
        id: "left-buttock",
        name: "Left buttock",
        context: false,
      },
      {
        id: "right-upper-arm",
        name: "Back of the right upper arm",
        context: false,
      },
      {
        id: "left-upper-arm",
        name: "Back of the left upper arm",
        context: false,
      },
      {
        id: "right-upper-back",
        name: "Right upper back",
        context: false,
      },
      {
        id: "left-upper-back",
        name: "Left upper back",
        context: false,
      },
      {
        id: "neck",
        name: "Back of the neck",
        context: false,
      },
      {
        id: "left-forearm",
        name: "Back of the left forearm",
        context: false,
      },
      {
        id: "right-forearm",
        name: "Back of the right forearm",
        context: false,
      },
      {
        id: "right-hand",
        name: "Back of the right hand",
        context: false,
      },
      {
        id: "left-hand",
        name: "Back of the left hand",
        context: false,
      },
      {
        id: "left-knee",
        name: "Back of the left knee",
        context: false,
      },
      {
        id: "right-knee",
        name: "Back of the right knee",
        context: false,
      },
      {
        id: "right-foot",
        name: "Right heel and sole",
        context: false,
      },
      {
        id: "left-foot",
        name: "Left heel and sole",
        context: false,
      },
      {
        id: "left-shoulder",
        name: "Back of the left shoulder",
        context: false,
      },
      {
        id: "right-shoulder",
        name: "Back of the right shoulder",
        context: false,
      },
      {
        id: "right-ankle",
        name: "Back of the right ankle",
        context: false,
      },
      {
        id: "left-ankle",
        name: "Back of the left ankle",
        context: false,
      },
      {
        id: "left-elbow",
        name: "Left elbow",
        context: false,
      },
      {
        id: "right-elbow",
        name: "Right elbow",
        context: false,
      },
      {
        id: "right-wrist",
        name: "Back of the right wrist",
        context: false,
      },
      {
        id: "left-wrist",
        name: "Back of the left wrist",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 0,
    note: "Where on the body, not anatomy: 30 regions cut by script at bone landmarks of the 3D pose and drawn by F13; passed (30/30 regions in place).",
  },
];

export const diagramFigures: DiagramFigure[] = [];
