/**
 * Regions of the shared body frame, and the words that name them. The body
 * picture opens zoomed on the region the patient talked about, and the clinic
 * sees which region the marks are in. Plain keyword matching, no model call.
 *
 * Coordinates are 0 to 1 across the frame (`atlasFrame`), as pins are.
 *
 * Mirroring: the front view shows the patient facing us (the organs layer puts
 * the liver, on the body's right, left of centre), so the patient's RIGHT is on
 * the viewer's LEFT (x below 0.5). The back view shows the patient from behind,
 * so there the patient's right is on the viewer's right. The sided boxes below
 * are written for the front view; `regionBox` flips x for the back view.
 */

export type View = "front" | "back";

export type Box = { x: number; y: number; width: number; height: number };

type Side = "right" | "left" | "both";

const centralIds = [
  "head",
  "neck-shoulders",
  "chest",
  "upper-back",
  "abdomen",
  "lower-back",
  "pelvis-hips",
] as const;

type Central = (typeof centralIds)[number];

/** The view each central region is seen in, and its box (symmetric, so the same from behind). */
const central: Record<Central, { view: View; box: Box }> = {
  head: { view: "front", box: { x: 0.34, y: 0, width: 0.32, height: 0.15 } },
  "neck-shoulders": { view: "front", box: { x: 0.15, y: 0.09, width: 0.7, height: 0.18 } },
  chest: { view: "front", box: { x: 0.25, y: 0.17, width: 0.5, height: 0.2 } },
  "upper-back": { view: "back", box: { x: 0.2, y: 0.11, width: 0.6, height: 0.25 } },
  abdomen: { view: "front", box: { x: 0.3, y: 0.31, width: 0.4, height: 0.18 } },
  "lower-back": { view: "back", box: { x: 0.27, y: 0.33, width: 0.46, height: 0.21 } },
  "pelvis-hips": { view: "front", box: { x: 0.24, y: 0.43, width: 0.52, height: 0.19 } },
};

const limbIds = ["arm", "hand", "thigh", "knee", "lower-leg", "foot"] as const;

type Limb = (typeof limbIds)[number];

/**
 * The patient's RIGHT limb in the front view, so on the viewer's left. Fitted to the v2 body
 * (BodyParts3D's pose, f13-diagram/v2): its surface regions' boxes with a little room. The
 * arms sit closer and higher than on v1, so the arm and hand boxes moved; the legs barely did.
 */
const rightLimb: Record<Limb, Box> = {
  arm: { x: 0.09, y: 0.19, width: 0.22, height: 0.3 },
  hand: { x: 0.02, y: 0.46, width: 0.2, height: 0.14 },
  thigh: { x: 0.26, y: 0.47, width: 0.24, height: 0.23 },
  knee: { x: 0.3, y: 0.68, width: 0.18, height: 0.11 },
  "lower-leg": { x: 0.29, y: 0.76, width: 0.19, height: 0.19 },
  foot: { x: 0.23, y: 0.92, width: 0.25, height: 0.08 },
};

export type RegionId = Central | `${Limb}-${Side}`;

function mirror(box: Box): Box {
  return { ...box, x: Math.round((1 - box.x - box.width) * 1000) / 1000 };
}

/** Every region with the view it is seen in and its box in the front view. */
const regions = new Map<RegionId, { view: View; front: Box }>();

for (const id of centralIds) regions.set(id, { view: central[id].view, front: central[id].box });

for (const limb of limbIds) {
  const box = rightLimb[limb];

  regions.set(`${limb}-right`, { view: "front", front: box });
  regions.set(`${limb}-left`, { view: "front", front: mirror(box) });
  regions.set(`${limb}-both`, { view: "front", front: { ...box, width: 1 - box.x * 2 } });
}

/** Every region id, for the names on the web side. */
export const regionIds: RegionId[] = [...regions.keys()];

const centralSet = new Set<string>(centralIds);

function isCentral(id: string): id is Central {
  return centralSet.has(id);
}

/**
 * The region's rectangle in one view. From behind, the viewer's left and
 * right swap, so the front box is mirrored.
 */
export function regionBox(id: RegionId, view: View): Box {
  const region = regions.get(id);

  if (!region) throw new Error(`unknown region ${id}`);

  return view === "front" ? region.front : mirror(region.front);
}

export type Focus = { region: RegionId; view: View; box: Box };

// Letters on either side of a word decide whether it stands alone. `stem`
// matches the start of a word (German compounds: "Knieschmerzen"), `word` a
// whole word, `inside` anywhere in a word ("Unterbauch", "Hinterkopf").
const stem = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})`, "u");
const word = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, "u");
const inside = (words: string) => new RegExp(`(?:${words})`, "u");

type Entry = { region: Central | Limb; words: RegExp[] };

/**
 * First entry that matches wins, so the specific ones come first: "lower back"
 * before "back", "Kreuzband" (a knee ligament) before "Kreuz", "Steißbein"
 * before any leg word. A plain "back" or "Rücken" means the lower back.
 */
const table: Entry[] = [
  {
    region: "lower-back",
    words: [
      word("lower back|low back|lumbar|tailbone|coccyx|sciatica"),
      stem("lumba|kreuz(?!band)|lenden|ischias|steiß|steiss"),
      inside("unter(?:e|er|en) rücken|unter(?:e|er|en) ruecken"),
    ],
  },
  {
    region: "upper-back",
    words: [
      word("upper back|shoulder blades?|between (?:my |the )?shoulders"),
      stem("schulterblatt|brustwirbel"),
      inside("ober(?:e|er|en) rücken|ober(?:e|er|en) ruecken"),
    ],
  },
  { region: "knee", words: [stem("knee|knie|kreuzband|patell|menisc|menisk")] },
  {
    region: "hand",
    words: [stem("hand|wrist|finger|thumb|palm|knuckle|daumen"), word("handgelenk")],
  },
  {
    region: "foot",
    words: [stem("foot|feet|ankle|toe|heel|fuß|fuss|füß|füss|knöchel|sprunggelenk|zeh|ferse")],
  },
  {
    region: "lower-leg",
    words: [stem("shin|calf|calves|lower leg|schienbein|wade|unterschenkel|achill")],
  },
  { region: "thigh", words: [stem("thigh|hamstring|quadri|oberschenkel")] },
  {
    region: "arm",
    words: [
      word("arms?|arme|armen"),
      stem(
        "elbow|forearm|upper arm|biceps|triceps|ellbogen|ellenbogen|unterarm|oberarm|armschmerz",
      ),
    ],
  },
  {
    region: "neck-shoulders",
    words: [
      stem(
        "neck|nack|shoulder|schulter|nape|cervical|halswirbel|whiplash|collarbone|schlüsselbein",
      ),
      word("hals|throat"),
    ],
  },
  {
    region: "head",
    words: [
      stem(
        "head|migrain|migrän|forehead|stirn|skull|jaw|kiefer|schläfe|gesicht|sinus|tooth|teeth|zahn|zähn",
      ),
      word("face|ears?|eyes?|nose|temples?|ohr|ohren|auge|augen|nase"),
      inside("kopf"),
    ],
  },
  {
    region: "chest",
    words: [stem("chest|breast|ribs?(?!\\p{L})|sternum|heart|brust|rippe|herz|thora|lung")],
  },
  {
    region: "abdomen",
    words: [
      stem("stomach|belly|abdom|tummy|navel|appendi|liver|magen|nabel|leber|blinddarm"),
      word("gut"),
      inside("bauch|darm"),
    ],
  },
  {
    region: "pelvis-hips",
    words: [
      word("hips?|po"),
      stem("pelvi|groin|buttock|glute|hüft|hueft|becken|leiste|gesäß|gesäss|bladder|blase"),
    ],
  },
  { region: "lower-back", words: [word("back"), stem("rücken|ruecken")] },
];

/** Words that put the place on the back of the body. */
const behind = [
  word("back of|behind|calf|calves|po|wade|waden"),
  stem("buttock|glute|hamstring|rückseite|hinten|hinterkopf|kniekehle|gesäß|gesäss|achill"),
];

const right = word("right|rechts|rechte|rechter|rechten|rechtem|rechtes");
const left = word("left|links|linke|linker|linken|linkem|linkes");
const bothSides = word("both|beide|beiden|beidseitig|beidseits");

/** "right now" and "all right" name no side. */
function sideWords(text: string) {
  return text.replace(/(?<!\p{L})(?:right (?:now|away)|all right)(?!\p{L})/gu, " ");
}

function sideOf(text: string): Side {
  const cleaned = sideWords(text);
  const isRight = right.test(cleaned);
  const isLeft = left.test(cleaned);

  if (bothSides.test(cleaned) || isRight === isLeft) return "both";

  return isRight ? "right" : "left";
}

function matches(text: string, patterns: RegExp[]) {
  return patterns.some((pattern) => pattern.test(text));
}

/**
 * The region the patient's words point at, or undefined. The location is read
 * before the complaint, and the side and "back of" come only from the text
 * that named the place. A limb word without a side zooms to both limbs.
 */
export function focusFor(facts: { location?: string; complaint?: string }): Focus | undefined {
  for (const field of [facts.location, facts.complaint]) {
    const text = field?.toLowerCase().trim();

    if (!text) continue;

    const entry = table.find((each) => matches(text, each.words));

    if (!entry) continue;

    if (isCentral(entry.region)) {
      const region = entry.region;
      const view = regions.get(region)?.view === "back" || matches(text, behind) ? "back" : "front";

      return { region, view, box: regionBox(region, view) };
    }

    const region: RegionId = `${entry.region}-${sideOf(text)}`;
    const view = matches(text, behind) ? "back" : "front";

    return { region, view, box: regionBox(region, view) };
  }

  return undefined;
}

function contains(box: Box, x: number, y: number) {
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
}

/**
 * The region most of the marks on one view fall in, for the clinic's label.
 * Limbs count per side, so a circle round the right knee names the right knee;
 * on a tie the smaller region wins. Undefined when no point is in any region.
 */
export function regionOf(view: View, points: readonly { x: number; y: number }[]) {
  // The chest and belly are hidden from behind, and the back from the front.
  const hidden: RegionId[] = view === "back" ? ["chest", "abdomen"] : ["upper-back", "lower-back"];
  const candidates = regionIds.filter((id) => !id.endsWith("-both") && !hidden.includes(id));
  let best: { region: RegionId; hits: number; area: number } | undefined;

  for (const region of candidates) {
    const box = regionBox(region, view);
    let hits = 0;

    for (const point of points) if (contains(box, point.x, point.y)) hits += 1;

    const area = box.width * box.height;

    if (hits > 0 && (!best || hits > best.hits || (hits === best.hits && area < best.area))) {
      best = { region, hits, area };
    }
  }

  return best?.region;
}
