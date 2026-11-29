// Hand-authored part of the atlas: the tree, names, ontology ids and the files.
// scripts/build-atlas.ts adds the measured parts (boxes, anchors, zoom ranges)
// and writes public/atlas/manifest.json.

export type Level = "body" | "system" | "group" | "part" | "sub-part";

export type TreeNode = {
  id: string;
  parent: string | null;
  level: Level;
  en: string;
  de: string;
  /** FMA id found by exact label search on EBI OLS (fma), with the label searched. */
  fma?: { id: string; label: string; match: "exact" | "broader" };
  placeholder?: boolean;
  /** Drawn only from this zoom (log2 px per frame unit); default: always. */
  drawFrom?: number;
  /** Label from this zoom; default from the rules in build-atlas.ts. null: never labelled. */
  labelFrom?: number | null;
  labelTo?: number | null;
  priority?: number;
  alsoIn?: string[];
};

const f = (id: string, label: string, match: "exact" | "broader" = "exact") => ({
  id: `FMA:${id}`,
  label,
  match,
});

export const tree: TreeNode[] = [
  { id: "body", parent: null, level: "body", en: "Body", de: "Körper", labelFrom: null },

  // Skeleton
  { id: "skeleton", parent: null, level: "system", en: "Skeleton", de: "Skelett", fma: f("23881", "Skeletal system") },
  { id: "axial-skeleton", parent: "skeleton", level: "group", en: "Axial skeleton", de: "Achsenskelett" },
  { id: "skull", parent: "axial-skeleton", level: "part", en: "Skull", de: "Schädel", fma: f("46565", "Skull") },
  { id: "mandible", parent: "axial-skeleton", level: "part", en: "Mandible (jaw)", de: "Unterkiefer", fma: f("52748", "Mandible") },
  { id: "vertebral-column", parent: "axial-skeleton", level: "part", en: "Vertebral column", de: "Wirbelsäule", fma: f("13478", "Vertebral column") },
  { id: "ribs", parent: "axial-skeleton", level: "part", en: "Ribs", de: "Rippen", fma: f("71331", "Set of ribs") },
  { id: "costal-cartilage", parent: "axial-skeleton", level: "part", en: "Costal cartilage", de: "Rippenknorpel", fma: f("7591", "Costal cartilage"), drawFrom: 1.0 },
  { id: "sternum", parent: "axial-skeleton", level: "part", en: "Sternum", de: "Brustbein", fma: f("7485", "Sternum") },
  { id: "upper-limb-bones", parent: "skeleton", level: "group", en: "Bones of the upper limb", de: "Knochen der oberen Extremität" },
  { id: "clavicle", parent: "upper-limb-bones", level: "part", en: "Clavicle", de: "Schlüsselbein", fma: f("13321", "Clavicle") },
  { id: "scapula", parent: "upper-limb-bones", level: "part", en: "Scapula", de: "Schulterblatt", fma: f("13394", "Scapula") },
  { id: "humerus", parent: "upper-limb-bones", level: "part", en: "Humerus", de: "Oberarmknochen", fma: f("13303", "Humerus") },
  { id: "radius", parent: "upper-limb-bones", level: "part", en: "Radius", de: "Speiche", fma: f("23463", "Radius") },
  { id: "ulna", parent: "upper-limb-bones", level: "part", en: "Ulna", de: "Elle", fma: f("23466", "Ulna") },
  { id: "carpals", parent: "upper-limb-bones", level: "part", en: "Carpal bones", de: "Handwurzelknochen", fma: f("71335", "Set of carpal bones") },
  { id: "metacarpals", parent: "upper-limb-bones", level: "part", en: "Metacarpal bones", de: "Mittelhandknochen", fma: f("71336", "Set of metacarpal bones") },
  { id: "phalanges-of-hand", parent: "upper-limb-bones", level: "part", en: "Phalanges of the hand", de: "Fingerknochen", fma: f("71337", "Set of phalanges of hand") },
  { id: "lower-limb-bones", parent: "skeleton", level: "group", en: "Bones of the lower limb", de: "Knochen der unteren Extremität" },
  { id: "pelvis", parent: "lower-limb-bones", level: "part", en: "Pelvis", de: "Becken", fma: f("16580", "Bony pelvis") },
  { id: "femur", parent: "lower-limb-bones", level: "part", en: "Femur", de: "Oberschenkelknochen", fma: f("9611", "Femur") },
  { id: "patella", parent: "lower-limb-bones", level: "part", en: "Patella", de: "Kniescheibe", fma: f("24485", "Patella") },
  { id: "knee-joint", parent: "lower-limb-bones", level: "part", en: "Knee joint", de: "Kniegelenk", fma: f("35175", "Knee joint"), labelFrom: 2.0, labelTo: 2.6 },
  { id: "tibia", parent: "lower-limb-bones", level: "part", en: "Tibia", de: "Schienbein", fma: f("24476", "Tibia") },
  { id: "fibula", parent: "lower-limb-bones", level: "part", en: "Fibula", de: "Wadenbein", fma: f("24479", "Fibula") },
  { id: "tarsals", parent: "lower-limb-bones", level: "part", en: "Tarsal bones", de: "Fußwurzelknochen", fma: f("71339", "Set of tarsal bones") },
  { id: "metatarsals", parent: "lower-limb-bones", level: "part", en: "Metatarsal bones", de: "Mittelfußknochen", fma: f("71340", "Set of metatarsal bones") },
  { id: "phalanges-of-foot", parent: "lower-limb-bones", level: "part", en: "Phalanges of the foot", de: "Zehenknochen", fma: f("78512", "Set of phalanges of foot") },

  // PLACEHOLDER sub-parts of the right knee: drawn roughly by hand, not anatomy.
  { id: "lateral-femoral-condyle", parent: "femur", level: "sub-part", en: "Lateral femoral condyle", de: "Äußerer Femurkondylus", placeholder: true },
  { id: "medial-femoral-condyle", parent: "femur", level: "sub-part", en: "Medial femoral condyle", de: "Innerer Femurkondylus", placeholder: true },
  { id: "lateral-tibial-condyle", parent: "tibia", level: "sub-part", en: "Lateral tibial condyle", de: "Äußerer Tibiakondylus", placeholder: true },
  { id: "medial-tibial-condyle", parent: "tibia", level: "sub-part", en: "Medial tibial condyle", de: "Innerer Tibiakondylus", placeholder: true },
  { id: "tibial-tuberosity", parent: "tibia", level: "sub-part", en: "Tibial tuberosity", de: "Schienbeinrauigkeit", placeholder: true },
  { id: "head-of-fibula", parent: "fibula", level: "sub-part", en: "Head of fibula", de: "Wadenbeinköpfchen", placeholder: true },
  { id: "medial-meniscus", parent: "knee-joint", level: "sub-part", en: "Medial meniscus", de: "Innenmeniskus", placeholder: true },
  { id: "lateral-meniscus", parent: "knee-joint", level: "sub-part", en: "Lateral meniscus", de: "Außenmeniskus", placeholder: true },
  { id: "anterior-cruciate-ligament", parent: "knee-joint", level: "sub-part", en: "Anterior cruciate ligament", de: "Vorderes Kreuzband", placeholder: true },
  { id: "posterior-cruciate-ligament", parent: "knee-joint", level: "sub-part", en: "Posterior cruciate ligament", de: "Hinteres Kreuzband", placeholder: true },
  { id: "medial-collateral-ligament", parent: "knee-joint", level: "sub-part", en: "Medial collateral ligament", de: "Innenband", placeholder: true },
  { id: "lateral-collateral-ligament", parent: "knee-joint", level: "sub-part", en: "Lateral collateral ligament", de: "Außenband", placeholder: true },
  { id: "patellar-ligament", parent: "knee-joint", level: "sub-part", en: "Patellar ligament", de: "Kniescheibenband", placeholder: true },

  // Muscles
  { id: "muscles", parent: null, level: "system", en: "Muscles", de: "Muskeln" },
  { id: "trunk-muscles", parent: "muscles", level: "group", en: "Muscles of the trunk", de: "Rumpfmuskeln" },
  { id: "pectorals", parent: "trunk-muscles", level: "part", en: "Pectorals", de: "Brustmuskeln", fma: f("9627", "Pectoralis major", "broader") },
  { id: "abdominals", parent: "trunk-muscles", level: "part", en: "Abdominals", de: "Bauchmuskeln", fma: f("9620", "Muscle of abdomen") },
  { id: "trapezius", parent: "trunk-muscles", level: "part", en: "Trapezius", de: "Trapezmuskel", fma: f("9626", "Trapezius") },
  { id: "latissimus-dorsi", parent: "trunk-muscles", level: "part", en: "Latissimus dorsi", de: "Breiter Rückenmuskel", fma: f("13357", "Latissimus dorsi") },
  { id: "upper-limb-muscles", parent: "muscles", level: "group", en: "Muscles of the upper limb", de: "Armmuskeln" },
  { id: "deltoid", parent: "upper-limb-muscles", level: "part", en: "Deltoid", de: "Deltamuskel", fma: f("32521", "Deltoid") },
  { id: "biceps", parent: "upper-limb-muscles", level: "part", en: "Biceps", de: "Bizeps", fma: f("37670", "Biceps brachii") },
  { id: "triceps", parent: "upper-limb-muscles", level: "part", en: "Triceps", de: "Trizeps", fma: f("37688", "Triceps brachii") },
  { id: "lower-limb-muscles", parent: "muscles", level: "group", en: "Muscles of the lower limb", de: "Beinmuskeln" },
  { id: "gluteals", parent: "lower-limb-muscles", level: "part", en: "Gluteals", de: "Gesäßmuskeln", fma: f("22314", "Gluteus maximus", "broader") },
  { id: "quadriceps", parent: "lower-limb-muscles", level: "part", en: "Quadriceps", de: "Quadrizeps", fma: f("22428", "Quadriceps femoris") },
  { id: "hamstrings", parent: "lower-limb-muscles", level: "part", en: "Hamstrings", de: "Ischiokrurale Muskeln" },
  { id: "gastrocnemius", parent: "lower-limb-muscles", level: "part", en: "Gastrocnemius", de: "Zwillingswadenmuskel", fma: f("22541", "Gastrocnemius") },

  // Organs
  { id: "organs", parent: null, level: "system", en: "Organs", de: "Organe" },
  { id: "thoracic-organs", parent: "organs", level: "group", en: "Chest", de: "Brustkorb" },
  { id: "lungs", parent: "thoracic-organs", level: "part", en: "Lungs", de: "Lungen", fma: f("7195", "Lung") },
  { id: "heart", parent: "thoracic-organs", level: "part", en: "Heart", de: "Herz", fma: f("7088", "Heart"), alsoIn: ["vessels"] },
  { id: "abdominal-organs", parent: "organs", level: "group", en: "Abdomen", de: "Bauch" },
  { id: "liver", parent: "abdominal-organs", level: "part", en: "Liver", de: "Leber", fma: f("7197", "Liver") },
  { id: "stomach", parent: "abdominal-organs", level: "part", en: "Stomach", de: "Magen", fma: f("7148", "Stomach") },
  { id: "small-intestine", parent: "abdominal-organs", level: "part", en: "Small intestine", de: "Dünndarm", fma: f("7200", "Small intestine") },
  { id: "large-intestine", parent: "abdominal-organs", level: "part", en: "Large intestine", de: "Dickdarm", fma: f("7201", "Large intestine") },
  { id: "kidneys", parent: "abdominal-organs", level: "part", en: "Kidneys", de: "Nieren", fma: f("7203", "Kidney") },
  { id: "pelvic-organs", parent: "organs", level: "group", en: "Pelvis", de: "Becken" },
  { id: "bladder", parent: "pelvic-organs", level: "part", en: "Urinary bladder", de: "Harnblase", fma: f("15900", "Urinary bladder") },

  // Blood vessels (branches drawn from the part level on)
  { id: "vessels", parent: null, level: "system", en: "Blood vessels", de: "Blutgefäße" },
  { id: "arteries", parent: "vessels", level: "group", en: "Arteries", de: "Arterien" },
  { id: "aorta", parent: "arteries", level: "part", en: "Aorta", de: "Aorta", fma: f("3734", "Aorta") },
  { id: "pulmonary-artery", parent: "arteries", level: "part", en: "Pulmonary artery", de: "Lungenarterie", fma: f("8612", "Pulmonary trunk", "broader"), drawFrom: 1.0 },
  { id: "brachiocephalic-artery", parent: "arteries", level: "part", en: "Brachiocephalic artery", de: "Truncus brachiocephalicus", fma: f("3932", "Brachiocephalic artery") },
  { id: "carotid-artery", parent: "arteries", level: "part", en: "Carotid artery", de: "Halsschlagader", fma: f("3939", "Common carotid artery", "broader") },
  { id: "subclavian-artery", parent: "arteries", level: "part", en: "Subclavian artery", de: "Schlüsselbeinarterie", fma: f("3951", "Subclavian artery") },
  { id: "arm-artery", parent: "arteries", level: "part", en: "Arm artery", de: "Armarterie", fma: f("22689", "Brachial artery", "broader") },
  { id: "hepatic-artery", parent: "arteries", level: "part", en: "Hepatic artery", de: "Leberarterie", fma: f("14771", "Common hepatic artery", "broader"), drawFrom: 1.0 },
  { id: "mesenteric-artery", parent: "arteries", level: "part", en: "Mesenteric artery", de: "Gekrösearterie", fma: f("14749", "Superior mesenteric artery", "broader"), drawFrom: 1.0 },
  { id: "renal-artery", parent: "arteries", level: "part", en: "Renal artery", de: "Nierenarterie", fma: f("14751", "Renal artery"), drawFrom: 1.0 },
  { id: "iliac-artery", parent: "arteries", level: "part", en: "Iliac artery", de: "Beckenarterie", fma: f("14764", "Common iliac artery", "broader") },
  { id: "femoral-artery", parent: "arteries", level: "part", en: "Femoral artery", de: "Oberschenkelarterie", fma: f("70248", "Femoral artery") },
  { id: "veins", parent: "vessels", level: "group", en: "Veins", de: "Venen" },
  { id: "superior-vena-cava", parent: "veins", level: "part", en: "Superior vena cava", de: "Obere Hohlvene", fma: f("4720", "Superior vena cava") },
  { id: "inferior-vena-cava", parent: "veins", level: "part", en: "Inferior vena cava", de: "Untere Hohlvene", fma: f("10951", "Inferior vena cava") },
  { id: "pulmonary-vein", parent: "veins", level: "part", en: "Pulmonary vein", de: "Lungenvene", fma: f("66643", "Pulmonary vein"), drawFrom: 1.0 },
  { id: "brachiocephalic-vein", parent: "veins", level: "part", en: "Brachiocephalic vein", de: "Arm-Kopf-Vene", fma: f("4723", "Brachiocephalic vein") },
  { id: "jugular-vein", parent: "veins", level: "part", en: "Jugular vein", de: "Drosselvene", fma: f("4724", "Internal jugular vein", "broader") },
  { id: "subclavian-vein", parent: "veins", level: "part", en: "Subclavian vein", de: "Schlüsselbeinvene", fma: f("4725", "Subclavian vein") },
  { id: "arm-vein", parent: "veins", level: "part", en: "Arm vein", de: "Armvene", fma: f("22934", "Brachial vein", "broader") },
  { id: "hepatic-vein", parent: "veins", level: "part", en: "Hepatic vein", de: "Lebervene", fma: f("14337", "Hepatic vein"), drawFrom: 1.0 },
  { id: "hepatic-portal-vein", parent: "veins", level: "part", en: "Hepatic portal vein", de: "Pfortader", fma: f("50735", "Hepatic portal vein"), drawFrom: 1.0 },
  { id: "renal-vein", parent: "veins", level: "part", en: "Renal vein", de: "Nierenvene", fma: f("14334", "Renal vein"), drawFrom: 1.0 },
  { id: "iliac-vein", parent: "veins", level: "part", en: "Iliac vein", de: "Beckenvene", fma: f("14333", "Common iliac vein", "broader") },
  { id: "femoral-vein", parent: "veins", level: "part", en: "Femoral vein", de: "Oberschenkelvene", fma: f("21185", "Femoral vein") },

  // Nerves
  { id: "nerves", parent: null, level: "system", en: "Nerves", de: "Nerven", fma: f("7157", "Nervous system") },
  { id: "central-nervous-system", parent: "nerves", level: "group", en: "Central nervous system", de: "Zentralnervensystem" },
  { id: "brain", parent: "central-nervous-system", level: "part", en: "Brain", de: "Gehirn", fma: f("50801", "Brain"), alsoIn: ["organs"] },
  { id: "spinal-cord", parent: "central-nervous-system", level: "part", en: "Spinal cord", de: "Rückenmark", fma: f("7647", "Spinal cord") },
  { id: "peripheral-nervous-system", parent: "nerves", level: "group", en: "Peripheral nervous system", de: "Peripheres Nervensystem" },
  { id: "spinal-nerves", parent: "peripheral-nervous-system", level: "part", en: "Spinal nerves", de: "Spinalnerven", fma: f("5858", "Spinal nerve"), drawFrom: 1.0 },
  { id: "arm-nerves", parent: "peripheral-nervous-system", level: "part", en: "Nerves of the arm", de: "Armnerven" },
  { id: "leg-nerves", parent: "peripheral-nervous-system", level: "part", en: "Nerves of the leg", de: "Beinnerven" },
];

/** Espresso's colours rewritten per system so stacked systems stay apart. */
type Recolour = Record<string, string>;

export type LayerFile = {
  id: string;
  source: string;
  system: string;
  view: "front" | "back";
  /** v1 manifest scale: a layer point (x, y) lands at (x / scale, y / scale). */
  scale: number;
  /** data-part id -> node id; null drops it (context, or drawn elsewhere). */
  parts: Record<string, string | null>;
  fill?: Recolour;
  stroke?: Recolour;
  opacity?: number;
};

const bone = { "#ffffff": "#f1ebdd", "#e8e8e8": "#d9cfbb", "#000000": "#8a7f72" };

export const layerFiles: LayerFile[] = [
  {
    id: "body-front", source: "skeleton.svg", system: "body", view: "front", scale: 1,
    parts: { body: "body" },
    fill: { "#ffffff": "#ffffff" }, stroke: { "#000000": "#9aa4ad" },
  },
  {
    id: "body-back", source: "muscles-back.svg", system: "body", view: "back", scale: 1,
    parts: { body: "body" },
    fill: { "#ffffff": "#ffffff" }, stroke: { "#000000": "#9aa4ad" },
  },
  {
    id: "muscles-front", source: "muscles.svg", system: "muscles", view: "front", scale: 1,
    parts: { "other-muscles": "muscles", abdominals: "abdominals", pectorals: "pectorals", trapezius: "trapezius", biceps: "biceps", deltoid: "deltoid", quadriceps: "quadriceps" },
    fill: { "#ffffff": "#f6b7ad", "#f5f5f5": "#fbdcd6", "#000000": "#b4473a" }, stroke: { "#000000": "#b4473a", "#8c8c8c": "#d08a7f" },
  },
  {
    id: "muscles-back", source: "muscles-back.svg", system: "muscles", view: "back", scale: 1,
    parts: { "other-muscles": "muscles", "latissimus-dorsi": "latissimus-dorsi", triceps: "triceps", deltoid: "deltoid", trapezius: "trapezius", gastrocnemius: "gastrocnemius", hamstrings: "hamstrings", gluteals: "gluteals" },
    fill: { "#ffffff": "#f6b7ad", "#f5f5f5": "#fbdcd6", "#000000": "#b4473a" }, stroke: { "#000000": "#b4473a", "#8c8c8c": "#d08a7f" },
  },
  {
    id: "skeleton-front", source: "skeleton.svg", system: "skeleton", view: "front", scale: 1,
    parts: {
      "vertebral-column": "vertebral-column", pelvis: "pelvis", scapula: "scapula", "costal-cartilage": "costal-cartilage", ribs: "ribs",
      sternum: "sternum", clavicle: "clavicle", ulna: "ulna", radius: "radius", humerus: "humerus", carpals: "carpals",
      metacarpals: "metacarpals", phalanges: "phalanges", fibula: "fibula", tibia: "tibia", femur: "femur", patella: "patella",
      tarsals: "tarsals", metatarsals: "metatarsals", jaw: "mandible", skull: "skull",
    },
    fill: bone, stroke: bone,
  },
  {
    id: "organs-front", source: "organs.svg", system: "organs", view: "front", scale: 1.8,
    parts: { kidneys: "kidneys", "small-intestine": "small-intestine", "large-intestine": "large-intestine", stomach: "stomach", liver: "liver", bladder: "bladder", lungs: "lungs", heart: "heart", brain: "brain" },
    fill: { "#ffcf22": "#f8c3a8", "#000000": "#b8603f" }, stroke: { "#ffcf22": "#f8b496", "#8c7213": "#b8603f", "#000000": "#b8603f" },
  },
  {
    id: "vessels-front", source: "circulatory.svg", system: "vessels", view: "front", scale: 1.5,
    parts: {
      lung: null, liver: null, kidney: null, intestines: null, key: null,
      aorta: "aorta", "brachiocephalic-artery": "brachiocephalic-artery", "carotid-artery": "carotid-artery", "subclavian-artery": "subclavian-artery",
      "arm-artery": "arm-artery", "renal-artery": "renal-artery", "pulmonary-vein": "pulmonary-vein", "pulmonary-artery": "pulmonary-artery",
      "superior-vena-cava": "superior-vena-cava", "inferior-vena-cava": "inferior-vena-cava", "brachiocephalic-vein": "brachiocephalic-vein",
      "jugular-vein": "jugular-vein", "subclavian-vein": "subclavian-vein", "arm-vein": "arm-vein", "hepatic-vein": "hepatic-vein",
      "renal-vein": "renal-vein", "iliac-vein": "iliac-vein", "femoral-vein": "femoral-vein", "iliac-artery": "iliac-artery",
      "femoral-artery": "femoral-artery", "hepatic-artery": "hepatic-artery", "mesenteric-artery": "mesenteric-artery",
      "hepatic-portal-vein": "hepatic-portal-vein", heart: "heart",
    },
    fill: { "#ffcf22": "#d43a3a", "#d9d9d9": "#3b74d6", "#000000": "#5b1f1f", "#e8e8e8": "#f3d2d2" },
    stroke: { "#ffcf22": "#d43a3a", "#d9d9d9": "#3b74d6", "#000000": "#4a2a2a", "#8c8c8c": "#9a7f7f" },
  },
  {
    id: "nerves-front", source: "nerves.svg", system: "nerves", view: "front", scale: 1.1,
    parts: { "arm-nerves": "arm-nerves", "spinal-nerves": "spinal-nerves", "leg-nerves": "leg-nerves", "spinal-cord": "spinal-cord", brain: "brain" },
    fill: { "#ffcf22": "#f2cf3a", "#000000": "#7a6512" }, stroke: { "#ffcf22": "#f2cf3a", "#8c7213": "#8c7213", "#000000": "#7a6512", "#8c8c8c": "#a89a5a" },
  },
];

/** Regional drawings: own viewBox, placed on the frame by a rectangle. */
export type RegionFile = {
  id: string;
  source: string;
  system: string;
  view: "front" | "back";
  /** Rectangle on the frame (x, y, w, h) the file's viewBox is fitted into (aspect must match). */
  rect: [number, number, number, number];
  /** Coarse nodes this drawing supersedes inside the rectangle: they fade to an outline. */
  supersedes: string[];
  /** Zoom band over which the coarse layer cross-fades into this drawing. */
  crossfade: [number, number];
  /** Fetch from this zoom when the rectangle is near the screen. */
  loadFrom: number;
  placeholder: boolean;
  /** Body region it covers, patient's side spelled out. */
  region: string;
  note: string;
};
