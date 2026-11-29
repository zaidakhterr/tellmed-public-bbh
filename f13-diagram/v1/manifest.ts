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

export const atlasGeneratedAt = "2026-11-28T13:34:14.686Z";

/** The skeleton's body outline in the shared frame: x, y, width, height. */
export const atlasFrame = [-101.2, 0, 202.4, 481.2];

export const atlasLayers: AtlasLayer[] = [
  {
    id: "skeleton",
    name: "Skeleton",
    nameDe: "Skelett",
    request: "the human skeleton, labelled",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 1,
    viewBox: [-335, -21, 640, 523],
    title: "Human skeleton",
    description:
      "The human skeleton from the front, standing with the palms forward, drawn inside the outline of the body.",
    parts: [
      {
        id: "vertebral-column",
        name: "Vertebral column",
        context: false,
      },
      {
        id: "pelvis",
        name: "Pelvis",
        context: false,
      },
      {
        id: "scapula",
        name: "Scapula",
        context: false,
      },
      {
        id: "costal-cartilage",
        name: "Costal cartilage",
        context: false,
      },
      {
        id: "ribs",
        name: "Ribs",
        context: false,
      },
      {
        id: "sternum",
        name: "Sternum",
        context: false,
      },
      {
        id: "clavicle",
        name: "Clavicle",
        context: false,
      },
      {
        id: "ulna",
        name: "Ulna",
        context: false,
      },
      {
        id: "radius",
        name: "Radius",
        context: false,
      },
      {
        id: "humerus",
        name: "Humerus",
        context: false,
      },
      {
        id: "carpals",
        name: "Carpals",
        context: false,
      },
      {
        id: "metacarpals",
        name: "Metacarpals",
        context: false,
      },
      {
        id: "phalanges",
        name: "Phalanges",
        context: false,
      },
      {
        id: "fibula",
        name: "Fibula",
        context: false,
      },
      {
        id: "tibia",
        name: "Tibia",
        context: false,
      },
      {
        id: "femur",
        name: "Femur",
        context: false,
      },
      {
        id: "patella",
        name: "Patella",
        context: false,
      },
      {
        id: "tarsals",
        name: "Tarsals",
        context: false,
      },
      {
        id: "metatarsals",
        name: "Metatarsals",
        context: false,
      },
      {
        id: "jaw",
        name: "Jaw (mandible)",
        context: false,
      },
      {
        id: "skull",
        name: "Skull",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 447,
    note: "The base layer: its body outline is the frame every other layer is fitted to.",
  },
  {
    id: "muscles",
    name: "Muscles",
    nameDe: "Muskeln",
    request: "the muscles of the human body, front view",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 1,
    viewBox: [-320, -45, 640, 547],
    title: "Major muscles of the body",
    description:
      "The major muscles of the body from the front, drawn on the outline of the body: the trapezius, deltoid, pectorals, biceps, abdominals and quadriceps.",
    parts: [
      {
        id: "abdominals",
        name: "Abdominals",
        context: false,
      },
      {
        id: "pectorals",
        name: "Pectorals",
        context: false,
      },
      {
        id: "trapezius",
        name: "Trapezius",
        context: false,
      },
      {
        id: "biceps",
        name: "Biceps",
        context: false,
      },
      {
        id: "deltoid",
        name: "Deltoid",
        context: false,
      },
      {
        id: "quadriceps",
        name: "Quadriceps",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 291,
    note: "Six named superficial muscle groups; the rest are drawn plain and unnamed.",
  },
  {
    id: "organs",
    name: "Organs",
    nameDe: "Organe",
    request: "organs of the human body",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 1.8,
    viewBox: [-321, -21, 640, 521],
    title: "Major organs of the human body",
    description:
      "The human head and trunk from the front, with the major organs where they lie: the brain in the head; the lungs either side of the chest with the heart between them, a little to the body's left; under them the liver on the body's right and the stomach on its left; the coiled small intestine in the middle of the abdomen, framed by the large intestine; the bladder low in the pelvis; and the kidneys at the back of the abdomen, their outlines dashed where the gut lies in front of them. Each organ is named. Not to scale.",
    parts: [
      {
        id: "kidneys",
        name: "Kidneys",
        context: false,
      },
      {
        id: "small-intestine",
        name: "Small intestine",
        context: false,
      },
      {
        id: "large-intestine",
        name: "Large intestine",
        context: false,
      },
      {
        id: "stomach",
        name: "Stomach",
        context: false,
      },
      {
        id: "liver",
        name: "Liver",
        context: false,
      },
      {
        id: "bladder",
        name: "Bladder",
        context: false,
      },
      {
        id: "lungs",
        name: "Lungs",
        context: false,
      },
      {
        id: "heart",
        name: "Heart",
        context: false,
      },
      {
        id: "brain",
        name: "Brain",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 428,
    note: "Head and trunk only.",
  },
  {
    id: "circulatory",
    name: "Blood vessels",
    nameDe: "Blutgefäße",
    request: "the circulatory system",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 1.5,
    viewBox: [-325, -21, 640, 556],
    title: "Human circulatory system",
    description:
      "The human circulatory system on a front view of the body, from the head to mid-thigh: the heart between the lungs, with the liver, kidneys and intestines pale behind the main arteries and veins. Vessels carrying oxygenated blood are filled in the accent, those carrying deoxygenated blood in grey, as the key below says; the heart's left side is in the accent and its right side grey. The body's right is on the reader's left. Named: the heart, the lungs and the superior vena cava, pulmonary artery, pulmonary vein, aorta and inferior vena cava. Not to scale; the right pulmonary veins pass behind the heart.",
    parts: [
      {
        id: "lung",
        name: "Lung",
        context: true,
      },
      {
        id: "liver",
        name: "Liver",
        context: true,
      },
      {
        id: "kidney",
        name: "Kidney",
        context: true,
      },
      {
        id: "intestines",
        name: "Intestines",
        context: true,
      },
      {
        id: "aorta",
        name: "Aorta",
        context: false,
      },
      {
        id: "brachiocephalic-artery",
        name: "Brachiocephalic artery",
        context: false,
      },
      {
        id: "carotid-artery",
        name: "Carotid artery",
        context: false,
      },
      {
        id: "subclavian-artery",
        name: "Subclavian artery",
        context: false,
      },
      {
        id: "arm-artery",
        name: "Arm artery",
        context: false,
      },
      {
        id: "renal-artery",
        name: "Renal artery",
        context: false,
      },
      {
        id: "pulmonary-vein",
        name: "Pulmonary vein",
        context: false,
      },
      {
        id: "pulmonary-artery",
        name: "Pulmonary artery",
        context: false,
      },
      {
        id: "superior-vena-cava",
        name: "Superior vena cava",
        context: false,
      },
      {
        id: "inferior-vena-cava",
        name: "Inferior vena cava",
        context: false,
      },
      {
        id: "brachiocephalic-vein",
        name: "Brachiocephalic vein",
        context: false,
      },
      {
        id: "jugular-vein",
        name: "Jugular vein",
        context: false,
      },
      {
        id: "subclavian-vein",
        name: "Subclavian vein",
        context: false,
      },
      {
        id: "arm-vein",
        name: "Arm vein",
        context: false,
      },
      {
        id: "hepatic-vein",
        name: "Hepatic vein",
        context: false,
      },
      {
        id: "renal-vein",
        name: "Renal vein",
        context: false,
      },
      {
        id: "iliac-vein",
        name: "Iliac vein",
        context: false,
      },
      {
        id: "femoral-vein",
        name: "Femoral vein",
        context: false,
      },
      {
        id: "iliac-artery",
        name: "Iliac artery",
        context: false,
      },
      {
        id: "femoral-artery",
        name: "Femoral artery",
        context: false,
      },
      {
        id: "hepatic-artery",
        name: "Hepatic artery",
        context: false,
      },
      {
        id: "mesenteric-artery",
        name: "Mesenteric artery",
        context: false,
      },
      {
        id: "hepatic-portal-vein",
        name: "Hepatic portal vein",
        context: false,
      },
      {
        id: "heart",
        name: "Heart",
        context: false,
      },
    ],
    stackHides: ["lung", "liver", "kidney", "intestines"],
    milliseconds: 254,
    note: "Main arteries and veins from the head to mid-thigh; no vessels below the thigh.",
  },
  {
    id: "nerves",
    name: "Nerves",
    nameDe: "Nerven",
    request: "the nervous system",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 1.1,
    viewBox: [-315, -21, 640, 571],
    title: "Human nervous system",
    description:
      "The human body seen from the front with its nervous system; not to scale. The brain in the head and the spinal cord, which runs down from it inside the backbone, make up the central nervous system (CNS). The nerves that branch from the spinal cord make up the peripheral nervous system (PNS): spinal nerves leave the cord in pairs, those from the neck joining to run down each arm as the radial, median and ulnar nerves, those of the chest running round under the ribs. The cord ends at about the waist, and nerve roots run on below it to the legs, where the sciatic nerve, the largest in the body, runs down the back of each thigh and divides just above the knee. The whole system is picked out.",
    parts: [
      {
        id: "arm-nerves",
        name: "Radial nerve",
        context: false,
      },
      {
        id: "spinal-nerves",
        name: "Spinal nerves",
        context: false,
      },
      {
        id: "leg-nerves",
        name: "Sciatic nerve",
        context: false,
      },
      {
        id: "spinal-cord",
        name: "Spinal cord",
        context: false,
      },
      {
        id: "brain",
        name: "Brain",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 325,
    note: "Schematic: brain, spinal cord and five nerve bundles; not to scale.",
  },
  {
    id: "digestive",
    name: "Digestive",
    nameDe: "Verdauung",
    request: "the digestive system",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 1.8,
    viewBox: [-320, -21, 640, 521],
    title: "Human digestive system",
    description:
      "The human digestive system on a front view of the head and trunk, the head turned to the left to show a section through the mouth and throat. Food passes from the mouth down the oesophagus to the stomach under the diaphragm, then through the duodenum, which curves round the pancreas, and the coiled small intestine, then up, across and down the large intestine, which frames it, to the rectum and the anus. The salivary glands sit by the jaw, the liver on the right under the diaphragm with the gall bladder beneath it, and the pancreas under the stomach. The canal is filled in the accent; the glands are grey. Not to scale.",
    parts: [
      {
        id: "salivary-glands",
        name: "Salivary glands",
        context: false,
      },
      {
        id: "pancreas",
        name: "Pancreas",
        context: false,
      },
      {
        id: "liver",
        name: "Liver",
        context: false,
      },
      {
        id: "gall-bladder",
        name: "Gall bladder",
        context: false,
      },
      {
        id: "mouth",
        name: "Mouth",
        context: false,
      },
      {
        id: "stomach",
        name: "Stomach",
        context: false,
      },
      {
        id: "oesophagus",
        name: "Oesophagus",
        context: false,
      },
      {
        id: "duodenum",
        name: "Duodenum",
        context: false,
      },
      {
        id: "small-intestine",
        name: "Small intestine",
        context: false,
      },
      {
        id: "large-intestine",
        name: "Large intestine",
        context: false,
      },
      {
        id: "rectum",
        name: "Rectum",
        context: false,
      },
      {
        id: "anus",
        name: "Anus",
        context: false,
      },
    ],
    stackHides: ["mouth", "salivary-glands"],
    milliseconds: 1274,
    note: "The head is drawn turned to the side, so the mouth is left out when stacked.",
  },
  {
    id: "respiratory",
    name: "Respiratory",
    nameDe: "Atemwege",
    request: "the respiratory system",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 2.5,
    viewBox: [-305, -21, 640, 472],
    title: "Human respiratory system",
    description:
      "The human respiratory system on a front view of the head and chest, the head turned to the left to show a section through the nose, mouth and throat. Air passes through the nasal cavity or the mouth into the pharynx, then the larynx and the trachea, held open by rings of cartilage, which divides into two bronchi, one into each lung. In the lungs they branch into bronchioles, each ending in a cluster of alveoli. The diaphragm lies under the lungs. The airway is filled in the accent; the lungs and the diaphragm are grey. Not to scale.",
    parts: [
      {
        id: "diaphragm",
        name: "Diaphragm",
        context: false,
      },
      {
        id: "lung",
        name: "Lung",
        context: false,
      },
      {
        id: "nasal-cavity",
        name: "Nasal cavity",
        context: false,
      },
      {
        id: "mouth",
        name: "Mouth",
        context: false,
      },
      {
        id: "larynx",
        name: "Larynx",
        context: false,
      },
      {
        id: "pharynx",
        name: "Pharynx",
        context: false,
      },
      {
        id: "trachea",
        name: "Trachea",
        context: false,
      },
      {
        id: "bronchus",
        name: "Bronchus",
        context: false,
      },
      {
        id: "bronchiole",
        name: "Bronchiole",
        context: false,
      },
      {
        id: "cartilage",
        name: "Rings of cartilage",
        context: false,
      },
      {
        id: "alveoli",
        name: "Alveoli",
        context: false,
      },
    ],
    stackHides: ["nasal-cavity", "mouth", "pharynx"],
    milliseconds: 242,
    note: "The head is drawn turned to the side, so the nose and mouth are left out when stacked.",
  },
  {
    id: "lymphatic",
    name: "Lymphatic",
    nameDe: "Lymphsystem",
    request: "the lymphatic system",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 1.5,
    viewBox: [-312, -21, 640, 513],
    title: "Human lymphatic system",
    description:
      "The human body seen from the front, cut across the thighs, with its lymphatic system; not to scale. Lymph vessels begin in the tissues, where they take up the tissue fluid that is not returned to the blood capillaries, now called lymph, and carry it towards the heart through lymph nodes, which filter it: lymphocytes in the nodes destroy pathogens. The nodes lie in clusters in the neck, the armpits and the groin, and along the vessels in the abdomen. The vessels from the legs and the abdomen meet at the cisterna chyli, the base of the thoracic duct, the largest lymph vessel, which carries the lymph up the chest in front of the backbone and empties it into the blood in the left subclavian vein, where the jugular vein joins it; the lymph from the right arm and the right side of the head and chest drains into the right subclavian vein. The veins are drawn pale. The tonsils, at the back of the throat, the thymus, behind the breastbone, where T lymphocytes mature, and the spleen, under the ribs on the left, which filters the blood, are lymphatic organs too. The whole system is picked out; the veins it drains into are grey.",
    parts: [
      {
        id: "vessels",
        name: "Lymph vessel",
        context: false,
      },
      {
        id: "thoracic-duct",
        name: "Thoracic duct",
        context: false,
      },
      {
        id: "veins",
        name: "Subclavian vein",
        context: true,
      },
      {
        id: "nodes",
        name: "Lymph node",
        context: false,
      },
      {
        id: "thymus",
        name: "Thymus",
        context: false,
      },
      {
        id: "spleen",
        name: "Spleen",
        context: false,
      },
      {
        id: "tonsils",
        name: "Tonsil",
        context: false,
      },
    ],
    stackHides: ["veins"],
    milliseconds: 235,
    note: "Down to mid-thigh; not to scale.",
  },
  {
    id: "urinary",
    name: "Urinary",
    nameDe: "Harnwege",
    request: "the urinary system",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 2,
    viewBox: [-316, -21, 640, 633],
    title: "Human urinary system",
    description:
      "The human body seen from the front, cut across the thighs, with its urinary system; not to scale. The two kidneys lie at the back of the abdomen, either side of the backbone, the right a little lower than the left. Each is supplied with blood by a renal artery from the aorta and drained by a renal vein into the vena cava; the kidneys filter the blood, removing urea, excess water and ions as urine. Urine runs down a ureter from each kidney to the bladder, which stores it until it leaves the body through the urethra. The kidneys, ureters, bladder and urethra are picked out; the blood vessels are grey.",
    parts: [
      {
        id: "renal-arteries",
        name: "Renal artery",
        context: false,
      },
      {
        id: "vena-cava",
        name: "Vena cava",
        context: true,
      },
      {
        id: "aorta",
        name: "Aorta",
        context: true,
      },
      {
        id: "renal-veins",
        name: "Renal vein",
        context: false,
      },
      {
        id: "ureters",
        name: "Ureter",
        context: false,
      },
      {
        id: "kidneys",
        name: "Kidney",
        context: false,
      },
      {
        id: "urethra",
        name: "Urethra",
        context: false,
      },
      {
        id: "bladder",
        name: "Bladder",
        context: false,
      },
    ],
    stackHides: ["aorta", "vena-cava"],
    milliseconds: 366,
    note: "Trunk only; not to scale.",
  },
  {
    id: "endocrine",
    name: "Endocrine",
    nameDe: "Hormondrüsen",
    request: "the male endocrine system",
    reference: null,
    photo: null,
    view: "front",
    stack: true,
    scale: 2,
    viewBox: [-324, -21, 640, 622],
    title: "Human endocrine system",
    description:
      "The human body seen from the front, cut across the thighs, with the glands of its endocrine system and the organs they lie in or on; not to scale. Glands secrete hormones into the blood, which carries them to their target organs. The hypothalamus, at the base of the brain, controls the pituitary gland, which hangs under it: the master gland, whose hormones control other glands. The thyroid gland in the neck secretes thyroxine, which controls the metabolic rate; an adrenal gland on each kidney secretes adrenaline, which prepares the body for fight or flight; the pancreas secretes insulin and glucagon, which control the blood glucose concentration; and the testes secrete testosterone. Each gland is named with its main hormones. Every gland is picked out; the organs they lie in or on are grey.",
    parts: [
      {
        id: "brain",
        name: "Brain",
        context: true,
      },
      {
        id: "trachea",
        name: "Trachea",
        context: true,
      },
      {
        id: "kidneys",
        name: "Kidneys",
        context: true,
      },
      {
        id: "scrotum",
        name: "Scrotum",
        context: true,
      },
      {
        id: "pituitary",
        name: "Pituitary gland (FSH, LH, TSH, ADH)",
        context: false,
      },
      {
        id: "hypothalamus",
        name: "Hypothalamus (releasing hormones)",
        context: false,
      },
      {
        id: "thyroid",
        name: "Thyroid gland (thyroxine)",
        context: false,
      },
      {
        id: "adrenal",
        name: "Adrenal gland (adrenaline)",
        context: false,
      },
      {
        id: "pancreas",
        name: "Pancreas (insulin, glucagon)",
        context: false,
      },
      {
        id: "gonads",
        name: "Testis (testosterone)",
        context: false,
      },
    ],
    stackHides: ["brain", "trachea", "kidneys", "scrotum"],
    milliseconds: 1211,
    note: "The male figure: testes in place of ovaries. Not to scale.",
  },
  {
    id: "muscles-back",
    name: "Muscles, back",
    nameDe: "Muskeln, Rücken",
    request: "the major muscles of the human body from the back",
    reference: null,
    photo: null,
    view: "back",
    stack: false,
    scale: 1,
    viewBox: [-322, -45, 640, 547],
    title: "Major muscles of the body",
    description:
      "The major muscles of the body from the back, drawn on the outline of the body: the trapezius, deltoid, triceps, latissimus dorsi, gluteals, hamstrings and gastrocnemius.",
    parts: [
      {
        id: "latissimus-dorsi",
        name: "Latissimus dorsi",
        context: false,
      },
      {
        id: "triceps",
        name: "Triceps",
        context: false,
      },
      {
        id: "deltoid",
        name: "Deltoid",
        context: false,
      },
      {
        id: "trapezius",
        name: "Trapezius",
        context: false,
      },
      {
        id: "gastrocnemius",
        name: "Gastrocnemius",
        context: false,
      },
      {
        id: "hamstrings",
        name: "Hamstrings",
        context: false,
      },
      {
        id: "gluteals",
        name: "Gluteals",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 250,
    note: "Seen from behind, so it is shown on its own, never stacked.",
  },
  {
    id: "skeleton-photo",
    name: "Skeleton, photo",
    nameDe: "Skelett, Foto",
    request: "the human skeleton, labelled",
    reference: null,
    photo: "skeleton-photo.webp",
    view: "front",
    stack: false,
    scale: null,
    viewBox: [-335, -21, 640, 581],
    title: "Human skeleton",
    description: "A picture of the human skeleton from the front, standing with the palms forward.",
    parts: [
      {
        id: "skull",
        name: "Skull",
        context: false,
      },
      {
        id: "jaw",
        name: "Jaw (mandible)",
        context: false,
      },
      {
        id: "sternum",
        name: "Sternum",
        context: false,
      },
      {
        id: "ribs",
        name: "Ribs",
        context: false,
      },
      {
        id: "vertebral-column",
        name: "Vertebral column",
        context: false,
      },
      {
        id: "pelvis",
        name: "Pelvis",
        context: false,
      },
      {
        id: "femur",
        name: "Femur",
        context: false,
      },
      {
        id: "patella",
        name: "Patella",
        context: false,
      },
      {
        id: "tibia",
        name: "Tibia",
        context: false,
      },
      {
        id: "tarsals",
        name: "Tarsals",
        context: false,
      },
      {
        id: "clavicle",
        name: "Clavicle",
        context: false,
      },
      {
        id: "scapula",
        name: "Scapula",
        context: false,
      },
      {
        id: "humerus",
        name: "Humerus",
        context: false,
      },
      {
        id: "radius",
        name: "Radius",
        context: false,
      },
      {
        id: "ulna",
        name: "Ulna",
        context: false,
      },
      {
        id: "carpals",
        name: "Carpals",
        context: false,
      },
      {
        id: "metacarpals",
        name: "Metacarpals",
        context: false,
      },
      {
        id: "phalanges",
        name: "Phalanges",
        context: false,
      },
      {
        id: "fibula",
        name: "Fibula",
        context: false,
      },
      {
        id: "metatarsals",
        name: "Metatarsals",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 668,
    note: "A generated photo, not a reference image: check bone detail before relying on it.",
  },
  {
    id: "muscles-photo",
    name: "Muscles, photo",
    nameDe: "Muskeln, Foto",
    request: "the muscles of the human body, front view",
    reference: null,
    photo: "muscles-photo.webp",
    view: "front",
    stack: false,
    scale: null,
    viewBox: [-320, -45, 640, 585],
    title: "Major muscles of the body",
    description:
      "A picture of the major muscles of the body from the front: the trapezius, deltoid, pectorals, biceps, abdominals and quadriceps.",
    parts: [
      {
        id: "trapezius",
        name: "Trapezius",
        context: false,
      },
      {
        id: "pectorals",
        name: "Pectorals",
        context: false,
      },
      {
        id: "quadriceps",
        name: "Quadriceps",
        context: false,
      },
      {
        id: "deltoid",
        name: "Deltoid",
        context: false,
      },
      {
        id: "biceps",
        name: "Biceps",
        context: false,
      },
      {
        id: "abdominals",
        name: "Abdominals",
        context: false,
      },
    ],
    stackHides: [],
    milliseconds: 849,
    note: "A generated photo, not a reference image: check muscle detail before relying on it.",
  },
];

export const diagramFigures: DiagramFigure[] = [];
