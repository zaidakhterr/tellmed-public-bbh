/**
 * What the demo clinic's patients come in with: a table of cases, the spots they mark on the
 * v2 body, and how a case becomes an intake (transcript, report, summary, facts). Pure data and
 * pure functions, so `seed.ts` stays short and the content is tested without a database.
 * Everything here is fictional and in English.
 */

export type SpecialtyKey = "general" | "orthopaedics" | "cardiology";

export type AgeBand = "child" | "adult" | "senior";

/** A spot on the v2 body: its layer, the part it sits on and where (0 to 1 on the frame). */
type Spot = { view: "front" | "back"; layer: string; part: string; x: number; y: number };

/**
 * Points inside each part, read from the v2 SVGs in headless Chromium: the pin's centre and the
 * ring `partsUnder` probes all fall in that part, in the body's outline, with the part on top.
 */
const spots = {
  "frontal-bone": { view: "front", layer: "skeleton", part: "frontal-bone", x: 0.499, y: 0.037 },
  "right-temporal-bone": {
    view: "front",
    layer: "skeleton",
    part: "right-temporal-bone",
    x: 0.412,
    y: 0.071,
  },
  "left-temporal-bone": {
    view: "front",
    layer: "skeleton",
    part: "left-temporal-bone",
    x: 0.581,
    y: 0.074,
  },
  "right-maxilla": { view: "front", layer: "skeleton", part: "right-maxilla", x: 0.467, y: 0.084 },
  "right-zygomatic-bone": {
    view: "front",
    layer: "skeleton",
    part: "right-zygomatic-bone",
    x: 0.433,
    y: 0.078,
  },
  mandible: { view: "front", layer: "skeleton", part: "mandible", x: 0.499, y: 0.116 },
  manubrium: { view: "front", layer: "skeleton", part: "manubrium", x: 0.5, y: 0.196 },
  "body-of-sternum": {
    view: "front",
    layer: "skeleton",
    part: "body-of-sternum",
    x: 0.5,
    y: 0.236,
  },
  "left-fifth-rib": {
    view: "front",
    layer: "skeleton",
    part: "left-fifth-rib",
    x: 0.634,
    y: 0.224,
  },
  "right-eighth-rib": {
    view: "front",
    layer: "skeleton",
    part: "right-eighth-rib",
    x: 0.342,
    y: 0.292,
  },
  "left-eighth-rib": {
    view: "front",
    layer: "skeleton",
    part: "left-eighth-rib",
    x: 0.657,
    y: 0.293,
  },
  "third-lumbar-vertebra": {
    view: "front",
    layer: "skeleton",
    part: "third-lumbar-vertebra",
    x: 0.499,
    y: 0.379,
  },
  "right-hip-bone": {
    view: "front",
    layer: "skeleton",
    part: "right-hip-bone",
    x: 0.398,
    y: 0.457,
  },
  "left-hip-bone": { view: "front", layer: "skeleton", part: "left-hip-bone", x: 0.602, y: 0.457 },
  "right-femur": { view: "front", layer: "skeleton", part: "right-femur", x: 0.374, y: 0.606 },
  "right-radius": { view: "front", layer: "skeleton", part: "right-radius", x: 0.155, y: 0.419 },
  "left-radius": { view: "front", layer: "skeleton", part: "left-radius", x: 0.846, y: 0.419 },
  "right-clavicle": {
    view: "front",
    layer: "skeleton",
    part: "right-clavicle",
    x: 0.391,
    y: 0.179,
  },
  "right-patella": { view: "front", layer: "skeleton", part: "right-patella", x: 0.387, y: 0.733 },
  "left-patella": { view: "front", layer: "skeleton", part: "left-patella", x: 0.612, y: 0.733 },
  "right-tibia": { view: "front", layer: "skeleton", part: "right-tibia", x: 0.4, y: 0.848 },
  "right-talus": { view: "front", layer: "skeleton", part: "right-talus", x: 0.407, y: 0.96 },
  "left-talus": { view: "front", layer: "skeleton", part: "left-talus", x: 0.593, y: 0.959 },
  "right-first-metatarsal-bone": {
    view: "front",
    layer: "skeleton",
    part: "right-first-metatarsal-bone",
    x: 0.377,
    y: 0.98,
  },
  "right-proximal-phalanx-of-index-finger": {
    view: "front",
    layer: "skeleton",
    part: "right-proximal-phalanx-of-index-finger",
    x: 0.096,
    y: 0.545,
  },
  "left-sternocostal-part-of-pectoralis-major": {
    view: "front",
    layer: "muscles",
    part: "left-sternocostal-part-of-pectoralis-major",
    x: 0.626,
    y: 0.238,
  },
  "right-acromial-part-of-deltoid": {
    view: "front",
    layer: "muscles",
    part: "right-acromial-part-of-deltoid",
    x: 0.215,
    y: 0.208,
  },
  "left-acromial-part-of-deltoid": {
    view: "front",
    layer: "muscles",
    part: "left-acromial-part-of-deltoid",
    x: 0.782,
    y: 0.206,
  },
  "right-sternocleidomastoid": {
    view: "front",
    layer: "muscles",
    part: "right-sternocleidomastoid",
    x: 0.428,
    y: 0.099,
  },
  "right-brachioradialis": {
    view: "front",
    layer: "muscles",
    part: "right-brachioradialis",
    x: 0.148,
    y: 0.403,
  },
  "right-flexor-carpi-radialis": {
    view: "front",
    layer: "muscles",
    part: "right-flexor-carpi-radialis",
    x: 0.19,
    y: 0.416,
  },
  "left-flexor-carpi-radialis": {
    view: "front",
    layer: "muscles",
    part: "left-flexor-carpi-radialis",
    x: 0.81,
    y: 0.415,
  },
  "right-adductor-longus": {
    view: "front",
    layer: "muscles",
    part: "right-adductor-longus",
    x: 0.438,
    y: 0.543,
  },
  "left-vastus-lateralis": {
    view: "front",
    layer: "muscles",
    part: "left-vastus-lateralis",
    x: 0.674,
    y: 0.651,
  },
  "right-tibialis-anterior": {
    view: "front",
    layer: "muscles",
    part: "right-tibialis-anterior",
    x: 0.371,
    y: 0.868,
  },
  "fourth-lumbar-vertebra": {
    view: "back",
    layer: "skeleton-back",
    part: "fourth-lumbar-vertebra",
    x: 0.501,
    y: 0.395,
  },
  "fifth-lumbar-vertebra": {
    view: "back",
    layer: "skeleton-back",
    part: "fifth-lumbar-vertebra",
    x: 0.501,
    y: 0.412,
  },
  sacrum: { view: "back", layer: "skeleton-back", part: "sacrum", x: 0.501, y: 0.458 },
  "seventh-cervical-vertebra": {
    view: "back",
    layer: "skeleton-back",
    part: "seventh-cervical-vertebra",
    x: 0.501,
    y: 0.154,
  },
  "eighth-thoracic-vertebra": {
    view: "back",
    layer: "skeleton-back",
    part: "eighth-thoracic-vertebra",
    x: 0.499,
    y: 0.271,
  },
  "occipital-bone": {
    view: "back",
    layer: "skeleton-back",
    part: "occipital-bone",
    x: 0.501,
    y: 0.064,
  },
  "right-scapula": {
    view: "back",
    layer: "skeleton-back",
    part: "right-scapula",
    x: 0.655,
    y: 0.218,
  },
  "right-calcaneus": {
    view: "back",
    layer: "skeleton-back",
    part: "right-calcaneus",
    x: 0.601,
    y: 0.98,
  },
  "left-calcaneus": {
    view: "back",
    layer: "skeleton-back",
    part: "left-calcaneus",
    x: 0.399,
    y: 0.98,
  },
  "right-ninth-rib": {
    view: "back",
    layer: "skeleton-back",
    part: "right-ninth-rib",
    x: 0.613,
    y: 0.298,
  },
  "left-descending-part-of-trapezius": {
    view: "back",
    layer: "muscles-back",
    part: "left-descending-part-of-trapezius",
    x: 0.449,
    y: 0.125,
  },
  "right-descending-part-of-trapezius": {
    view: "back",
    layer: "muscles-back",
    part: "right-descending-part-of-trapezius",
    x: 0.55,
    y: 0.125,
  },
  "right-iliocostalis-lumborum": {
    view: "back",
    layer: "muscles-back",
    part: "right-iliocostalis-lumborum",
    x: 0.578,
    y: 0.368,
  },
  "left-iliocostalis-lumborum": {
    view: "back",
    layer: "muscles-back",
    part: "left-iliocostalis-lumborum",
    x: 0.421,
    y: 0.368,
  },
  "right-gluteus-maximus": {
    view: "back",
    layer: "muscles-back",
    part: "right-gluteus-maximus",
    x: 0.599,
    y: 0.485,
  },
  "right-long-head-of-biceps-femoris": {
    view: "back",
    layer: "muscles-back",
    part: "right-long-head-of-biceps-femoris",
    x: 0.626,
    y: 0.642,
  },
  "right-calcaneal-tendon": {
    view: "back",
    layer: "muscles-back",
    part: "right-calcaneal-tendon",
    x: 0.588,
    y: 0.927,
  },
  "left-calcaneal-tendon": {
    view: "back",
    layer: "muscles-back",
    part: "left-calcaneal-tendon",
    x: 0.412,
    y: 0.927,
  },
  "right-infraspinatus-muscle": {
    view: "back",
    layer: "muscles-back",
    part: "right-infraspinatus-muscle",
    x: 0.649,
    y: 0.225,
  },
  "right-medial-head-of-gastrocnemius": {
    view: "back",
    layer: "muscles-back",
    part: "right-medial-head-of-gastrocnemius",
    x: 0.564,
    y: 0.792,
  },
} satisfies Record<string, Spot>;

/** The spots a case may name. */
export type SpotKey = keyof typeof spots;

/** One answer as the patient said it and as the report words it. */
type Said = { said: string; report: string };

export type Case = {
  key: string;
  specialty: SpecialtyKey;
  ages: readonly AgeBand[];
  /** The patient's first words, also the first quote. */
  says: string;
  complaint: string;
  summary: string;
  onset: Said;
  character: Said;
  severity: number;
  better: Said;
  other: Said;
  history: string;
  medications: string;
  allergies: string;
  redFlags: string;
  pins: readonly (readonly [SpotKey, string])[];
};

/** Shortens the table: `said | report` for one answer. */
function s(said: string, report: string): Said {
  return { said, report };
}

export const cases: readonly Case[] = [
  {
    key: "cold",
    specialty: "general",
    ages: ["adult", "senior"],
    says: "I've had a blocked nose and a cough for four days.",
    complaint: "Common cold with cough",
    summary: "Blocked nose, sore throat and a cough for four days, no high fever, severity 3/10.",
    onset: s("Since Thursday, it's slowly getting a bit better.", "Four days, slowly improving"),
    character: s(
      "Scratchy throat, and the cough is a bit wet.",
      "Scratchy throat, productive cough",
    ),
    severity: 3,
    better: s(
      "Hot tea helps, lying flat makes the cough worse.",
      "Better with warm drinks, worse lying down",
    ),
    other: s("A slight temperature the first day, 37.8.", "Temperature 37.8 °C on the first day"),
    history: "None relevant",
    medications: "Nasal spray",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["manubrium", "Throat and upper chest"],
      ["right-maxilla", "Blocked nose"],
    ],
  },
  {
    key: "flu",
    specialty: "general",
    ages: ["adult"],
    says: "I've had a high fever and aching limbs since yesterday.",
    complaint: "Fever and aching limbs",
    summary: "Fever up to 39.4 °C with aching limbs and headache since yesterday, severity 6/10.",
    onset: s("It started yesterday afternoon, very suddenly.", "Sudden onset yesterday afternoon"),
    character: s("Everything aches, my head throbs.", "Generalised aching, throbbing headache"),
    severity: 6,
    better: s("Paracetamol helps for a few hours.", "Better for a few hours with paracetamol"),
    other: s("Chills last night, 39.4 this morning.", "Chills; temperature 39.4 °C this morning"),
    history: "Flu vaccination not this year",
    medications: "Paracetamol 500 mg up to three times a day",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["frontal-bone", "Headache"],
      ["right-descending-part-of-trapezius", "Aching shoulders"],
    ],
  },
  {
    key: "migraine",
    specialty: "general",
    ages: ["adult"],
    says: "I get these bad headaches on one side, with flickering lights before.",
    complaint: "One-sided headache with visual aura",
    summary: "Recurring one-sided throbbing headaches with aura, twice this month, severity 9/10.",
    onset: s(
      "Twice this month, each time most of a day.",
      "Two attacks this month, each lasting most of a day",
    ),
    character: s(
      "It throbs behind my left eye and light hurts.",
      "Throbbing, left-sided, with light sensitivity",
    ),
    severity: 9,
    better: s(
      "A dark room and sleep help, moving makes it worse.",
      "Better in a dark room, worse with activity",
    ),
    other: s("I feel sick with it, and once I threw up.", "Nausea, vomited once"),
    history: "Mother has migraine",
    medications: "Ibuprofen 400 mg during attacks",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["left-temporal-bone", "Left side, behind the eye"],
      ["frontal-bone", "Forehead"],
    ],
  },
  {
    key: "rash",
    specialty: "general",
    ages: ["child", "adult", "senior"],
    says: "I have an itchy red rash on my forearms.",
    complaint: "Itchy rash on both forearms",
    summary:
      "Itchy red rash on both forearms for a week after a new washing powder, severity 2/10.",
    onset: s(
      "About a week, since we changed washing powder.",
      "One week, since a new washing powder",
    ),
    character: s(
      "Small red bumps, it itches a lot at night.",
      "Small red papules, itching worst at night",
    ),
    severity: 2,
    better: s("Cold water helps, wool makes it worse.", "Better with cool water, worse with wool"),
    other: s("No fever, nothing else.", "No fever, no other symptoms"),
    history: "Eczema as a child",
    medications: "None",
    allergies: "Nickel",
    redFlags: "None",
    pins: [
      ["right-flexor-carpi-radialis", "Inner forearm, right"],
      ["left-flexor-carpi-radialis", "Inner forearm, left"],
    ],
  },
  {
    key: "stomach",
    specialty: "general",
    ages: ["adult", "senior"],
    says: "My stomach has been hurting after meals for two weeks.",
    complaint: "Upper abdominal pain after meals",
    summary: "Burning upper abdominal pain after meals for two weeks, severity 5/10.",
    onset: s("Two weeks, it's getting more frequent.", "Two weeks, becoming more frequent"),
    character: s(
      "A burning pressure under my ribs.",
      "Burning pressure below the left costal arch",
    ),
    severity: 5,
    better: s("Worse after coffee or a big meal.", "Worse after coffee and large meals"),
    other: s("Sometimes I feel full very quickly.", "Early satiety"),
    history: "None relevant",
    medications: "Ibuprofen for back pain now and then",
    allergies: "None known",
    redFlags: "None",
    pins: [["left-eighth-rib", "Upper belly, under the ribs"]],
  },
  {
    key: "appendix",
    specialty: "general",
    ages: ["child", "adult"],
    says: "I've had pain low on the right of my belly since this morning.",
    complaint: "Right lower abdominal pain",
    summary:
      "Right lower abdominal pain since this morning with mild fever and nausea, severity 7/10.",
    onset: s(
      "It started around my belly button last night and moved down.",
      "Started periumbilical last night, moved to the right lower abdomen",
    ),
    character: s(
      "Sharp, especially when I walk or cough.",
      "Sharp, worse with walking and coughing",
    ),
    severity: 7,
    better: s(
      "Lying still with my knees up helps a bit.",
      "Slightly better lying still with knees drawn up",
    ),
    other: s("I feel sick and have 38.1.", "Nausea, temperature 38.1 °C"),
    history: "None",
    medications: "None",
    allergies: "None known",
    redFlags: "Fever with localised abdominal pain",
    pins: [
      ["right-hip-bone", "Low on the right of the belly"],
      ["third-lumbar-vertebra", "Around the belly button, where it started"],
    ],
  },
  {
    key: "bladder",
    specialty: "general",
    ages: ["adult", "senior"],
    says: "It burns when I pass water, and I have to go all the time.",
    complaint: "Burning on passing urine",
    summary: "Burning on passing urine and frequent urge for two days, no fever, severity 4/10.",
    onset: s("Two days now.", "Two days"),
    character: s(
      "It burns at the end, and only a little comes.",
      "Burning at the end of voiding, small amounts",
    ),
    severity: 4,
    better: s("Drinking a lot helps a bit.", "Slightly better with plenty of fluids"),
    other: s(
      "A dull ache in my right side at the back since today.",
      "Dull right flank ache since today",
    ),
    history: "One bladder infection last year",
    medications: "None",
    allergies: "Sulfonamides",
    redFlags: "Flank pain",
    pins: [["right-ninth-rib", "Right side, at the back"]],
  },
  {
    key: "checkup",
    specialty: "general",
    ages: ["adult", "senior"],
    says: "I'd like a general check-up, I haven't had one in years.",
    complaint: "General health check",
    summary: "Routine health check requested, mild morning headaches at times, severity 1/10.",
    onset: s("Nothing new, the last check-up was five years ago.", "Last check-up five years ago"),
    character: s(
      "Now and then a mild headache in the morning.",
      "Occasional mild morning headache",
    ),
    severity: 1,
    better: s("It goes away after breakfast.", "Resolves after breakfast"),
    other: s("I'd like my cholesterol checked too.", "Asks for a cholesterol check"),
    history: "Father had a heart attack at 62",
    medications: "None",
    allergies: "None known",
    redFlags: "None",
    pins: [["frontal-bone", "Mild morning headache"]],
  },
  {
    key: "tired",
    specialty: "general",
    ages: ["adult", "senior"],
    says: "I've been exhausted for weeks and I've lost weight without trying.",
    complaint: "Tiredness and weight loss",
    summary: "Tiredness for six weeks and 5 kg weight loss without dieting, severity 4/10.",
    onset: s("About six weeks, and I've lost five kilos.", "Six weeks; 5 kg weight loss"),
    character: s("I'm tired even after sleeping.", "Unrefreshing sleep, constant fatigue"),
    severity: 4,
    better: s("Nothing really helps.", "Nothing helps"),
    other: s("I sweat at night sometimes.", "Occasional night sweats"),
    history: "None relevant",
    medications: "None",
    allergies: "None known",
    redFlags: "Unintended weight loss of 5 kg, night sweats",
    pins: [["left-eighth-rib", "Feels full quickly"]],
  },
  {
    key: "sinus",
    specialty: "general",
    ages: ["adult"],
    says: "There's pressure behind my cheeks and eyes, for a week now.",
    complaint: "Facial pressure, blocked nose",
    summary: "Pressure over the cheeks and blocked nose for a week after a cold, severity 5/10.",
    onset: s("A week, it started after a cold.", "One week, following a cold"),
    character: s(
      "A heavy pressure, worse when I bend down.",
      "Heavy pressure, worse on bending forward",
    ),
    severity: 5,
    better: s("Steam inhalation helps for a while.", "Briefly better with steam"),
    other: s("Thick yellow mucus.", "Purulent nasal discharge"),
    history: "Sinusitis twice before",
    medications: "Decongestant nasal spray",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["right-maxilla", "Cheek"],
      ["right-zygomatic-bone", "Under the eye"],
    ],
  },
  {
    key: "heartburn",
    specialty: "general",
    ages: ["adult", "senior"],
    says: "I get a burning behind my breastbone, mostly at night.",
    complaint: "Heartburn",
    summary: "Burning behind the breastbone at night for three weeks, severity 4/10.",
    onset: s("Three weeks, almost every night.", "Three weeks, nearly nightly"),
    character: s(
      "It burns and rises up into my throat.",
      "Burning, rising to the throat, sour taste",
    ),
    severity: 4,
    better: s("Worse after late dinners and wine.", "Worse after late meals and alcohol"),
    other: s("No pain when I walk or climb stairs.", "No pain on exertion"),
    history: "Overweight",
    medications: "None",
    allergies: "None known",
    redFlags: "None",
    pins: [["body-of-sternum", "Behind the breastbone"]],
  },
  {
    key: "neck",
    specialty: "general",
    ages: ["adult"],
    says: "My neck is stiff and the pain goes up into the back of my head.",
    complaint: "Neck pain with headache",
    summary: "Stiff neck with pain into the back of the head for five days, severity 5/10.",
    onset: s("Five days, since I started a new desk job.", "Five days, since starting a desk job"),
    character: s("Tight and pulling.", "Tight, pulling"),
    severity: 5,
    better: s("A warm shower helps.", "Better with heat"),
    other: s("No numbness in my arms.", "No arm numbness"),
    history: "None",
    medications: "None",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["left-descending-part-of-trapezius", "Tight neck"],
      ["occipital-bone", "Back of the head"],
    ],
  },
  {
    key: "dizzy",
    specialty: "general",
    ages: ["senior"],
    says: "The room spins when I turn over in bed.",
    complaint: "Spinning dizziness on turning in bed",
    summary: "Brief spinning dizziness when turning in bed for a week, severity 4/10.",
    onset: s("A week, it lasts less than a minute each time.", "One week, episodes under a minute"),
    character: s("Everything spins, then it stops.", "Rotatory vertigo, short episodes"),
    severity: 4,
    better: s(
      "Keeping still helps, turning right sets it off.",
      "Better keeping still, triggered by turning right",
    ),
    other: s("No hearing loss, no headache.", "No hearing loss or headache"),
    history: "High blood pressure",
    medications: "Amlodipine 5 mg",
    allergies: "None known",
    redFlags: "None",
    pins: [["right-temporal-bone", "Right ear side"]],
  },
  {
    key: "earache",
    specialty: "general",
    ages: ["child"],
    says: "My child's right ear has hurt since last night.",
    complaint: "Right ear ache (child)",
    summary:
      "Child with right ear ache and a mild fever since last night after a cold, severity 6/10.",
    onset: s("Since last night, after a cold last week.", "Since last night, following a cold"),
    character: s(
      "It hurts deep inside, and touching the ear makes it worse.",
      "Deep ear pain, tender to touch",
    ),
    severity: 6,
    better: s("The pain syrup helped a bit.", "Partly better with paracetamol syrup"),
    other: s("38.3 this morning, and not eating well.", "Temperature 38.3 °C, eating poorly"),
    history: "Two ear infections last winter",
    medications: "Paracetamol syrup",
    allergies: "None known",
    redFlags: "None",
    pins: [["right-temporal-bone", "Right ear"]],
  },
  {
    key: "child-throat",
    specialty: "general",
    ages: ["child"],
    says: "My child has a sore throat and a fever since yesterday.",
    complaint: "Sore throat and fever (child)",
    summary:
      "Child with sore throat, swollen glands and fever up to 39 °C since yesterday, severity 5/10.",
    onset: s("Since yesterday morning.", "Since yesterday morning"),
    character: s(
      "Swallowing hurts, and the neck glands are swollen.",
      "Painful swallowing, swollen neck glands",
    ),
    severity: 5,
    better: s("Cold drinks and ice cream help.", "Better with cold drinks"),
    other: s("Up to 39 degrees, a tummy ache too.", "Temperature up to 39 °C, abdominal pain"),
    history: "None",
    medications: "Ibuprofen syrup",
    allergies: "Penicillin",
    redFlags: "None",
    pins: [
      ["mandible", "Under the jaw, swollen"],
      ["right-sternocleidomastoid", "Side of the neck"],
    ],
  },
  {
    key: "child-tummy",
    specialty: "general",
    ages: ["child"],
    says: "My child keeps having tummy aches, mostly in the mornings.",
    complaint: "Recurring tummy ache (child)",
    summary:
      "Child with recurring morning tummy aches for three weeks, no vomiting, severity 3/10.",
    onset: s("Three weeks, almost every school day.", "Three weeks, mostly on school days"),
    character: s("A cramp around the belly button.", "Cramping, periumbilical"),
    severity: 3,
    better: s("It goes away by lunch.", "Resolves by midday"),
    other: s("No vomiting, normal stools.", "No vomiting, normal stools"),
    history: "None",
    medications: "None",
    allergies: "None known",
    redFlags: "None",
    pins: [["third-lumbar-vertebra", "Around the belly button"]],
  },
  {
    key: "child-wrist",
    specialty: "general",
    ages: ["child"],
    says: "My child fell off a scooter and the wrist hurts.",
    complaint: "Wrist pain after a fall (child)",
    summary:
      "Child with right wrist pain and swelling after a fall from a scooter yesterday, severity 5/10.",
    onset: s(
      "Yesterday afternoon, landing on the hand.",
      "Fall on the outstretched hand yesterday",
    ),
    character: s("It hurts to move, and it's a bit swollen.", "Painful movement, mild swelling"),
    severity: 5,
    better: s("Cooling helps.", "Better with cooling"),
    other: s("The fingers move fine.", "Fingers move normally"),
    history: "None",
    medications: "Ibuprofen syrup",
    allergies: "None known",
    redFlags: "None",
    pins: [["right-radius", "Wrist, thumb side"]],
  },
  {
    key: "child-cough",
    specialty: "general",
    ages: ["child"],
    says: "My child has a cough that won't go away, worse at night.",
    complaint: "Night-time cough (child)",
    summary:
      "Child with a dry cough for two weeks, worse at night and after playing, severity 3/10.",
    onset: s("Two weeks, after a cold.", "Two weeks, after a cold"),
    character: s(
      "Dry, sometimes with a whistle when breathing out.",
      "Dry cough, occasional wheeze",
    ),
    severity: 3,
    better: s("Worse after running around outside.", "Worse after exercise in cold air"),
    other: s("No fever any more.", "No fever"),
    history: "Hay fever",
    medications: "None",
    allergies: "Grass pollen",
    redFlags: "None",
    pins: [["body-of-sternum", "Chest"]],
  },
  {
    key: "ankle",
    specialty: "orthopaedics",
    ages: ["child", "adult"],
    says: "I twisted my right ankle playing football two days ago.",
    complaint: "Sprained right ankle",
    summary:
      "Twisted right ankle playing football two days ago, swollen, can walk with pain, severity 6/10.",
    onset: s(
      "Two days ago, I rolled over the outside of my foot.",
      "Two days ago, inversion injury",
    ),
    character: s(
      "Swollen on the outside, it stabs when I step.",
      "Lateral swelling, stabbing pain on weight bearing",
    ),
    severity: 6,
    better: s("Ice and keeping it up help.", "Better with ice and elevation"),
    other: s("A bruise is coming out.", "Bruising"),
    history: "Sprained the same ankle two years ago",
    medications: "Ibuprofen 400 mg",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["right-talus", "Outer ankle, swollen"],
      ["right-calcaneal-tendon", "Back of the ankle"],
    ],
  },
  {
    key: "runner-knee",
    specialty: "orthopaedics",
    ages: ["adult"],
    says: "My left knee hurts after running, on the outside.",
    complaint: "Left knee pain after running",
    summary: "Pain on the outside of the left knee after runs for three weeks, severity 5/10.",
    onset: s(
      "Three weeks, since I started training for a half marathon.",
      "Three weeks, since increasing running distance",
    ),
    character: s("A sharp sting after about five kilometres.", "Sharp, lateral, after about 5 km"),
    severity: 5,
    better: s("Rest helps, downhill is the worst.", "Better with rest, worse running downhill"),
    other: s("No swelling, no locking.", "No swelling or locking"),
    history: "None",
    medications: "None",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["left-patella", "Knee, outer side"],
      ["left-vastus-lateralis", "Outer thigh above the knee"],
    ],
  },
  {
    key: "low-back",
    specialty: "orthopaedics",
    ages: ["adult", "senior"],
    says: "My lower back has been hurting since I lifted a heavy box.",
    complaint: "Acute low back pain",
    summary:
      "Low back pain since lifting a heavy box four days ago, no leg symptoms, severity 7/10.",
    onset: s("Four days ago, it went when I lifted the box.", "Four days, after lifting"),
    character: s("A stabbing pain when I bend or get up.", "Stabbing on bending and rising"),
    severity: 7,
    better: s("Heat and walking a bit help.", "Better with heat and gentle walking"),
    other: s("No numbness in my legs.", "No leg numbness"),
    history: "Similar episode three years ago",
    medications: "Ibuprofen 600 mg twice a day",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["fourth-lumbar-vertebra", "Low back, centre"],
      ["right-iliocostalis-lumborum", "Right of the spine"],
    ],
  },
  {
    key: "sciatica",
    specialty: "orthopaedics",
    ages: ["adult", "senior"],
    says: "The pain goes from my lower back down the back of my right leg.",
    complaint: "Back pain radiating into the right leg",
    summary:
      "Low back pain radiating down the back of the right leg for ten days, tingling, severity 8/10.",
    onset: s("Ten days, it's not getting better.", "Ten days, not improving"),
    character: s(
      "Burning down the leg, and the foot tingles.",
      "Burning radiation to the foot, tingling",
    ),
    severity: 8,
    better: s(
      "Lying on my side helps, sitting makes it worse.",
      "Better lying on the side, worse sitting",
    ),
    other: s("No problems with the bladder.", "No bladder or bowel problems"),
    history: "Desk work",
    medications: "Ibuprofen 400 mg",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["fifth-lumbar-vertebra", "Lower back"],
      ["right-gluteus-maximus", "Right buttock"],
      ["right-long-head-of-biceps-femoris", "Back of the thigh"],
    ],
  },
  {
    key: "shoulder",
    specialty: "orthopaedics",
    ages: ["adult", "senior"],
    says: "My right shoulder hurts when I lift my arm above my head.",
    complaint: "Right shoulder pain on lifting the arm",
    summary:
      "Right shoulder pain on lifting the arm overhead for a month, worse at night, severity 5/10.",
    onset: s("About a month, after painting the ceiling.", "One month, after overhead work"),
    character: s("A catch at the top of the shoulder.", "Painful arc, top of the shoulder"),
    severity: 5,
    better: s(
      "Lying on that side at night is the worst.",
      "Worse lying on the right side at night",
    ),
    other: s("No weakness in the hand.", "No hand weakness"),
    history: "None",
    medications: "Diclofenac gel",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["right-acromial-part-of-deltoid", "Top of the shoulder"],
      ["right-infraspinatus-muscle", "Behind the shoulder"],
    ],
  },
  {
    key: "elbow",
    specialty: "orthopaedics",
    ages: ["adult"],
    says: "The outside of my right forearm hurts when I grip things.",
    complaint: "Right forearm pain on gripping",
    summary: "Pain on the outer right forearm when gripping for six weeks, severity 4/10.",
    onset: s("Six weeks, I play a lot of tennis.", "Six weeks, plays tennis"),
    character: s("It pulls when I hold a cup.", "Pulling pain on gripping"),
    severity: 4,
    better: s(
      "Rest helps, the computer mouse makes it worse.",
      "Better with rest, worse using a mouse",
    ),
    other: s("No numbness.", "No numbness"),
    history: "None",
    medications: "None",
    allergies: "None known",
    redFlags: "None",
    pins: [["right-brachioradialis", "Outer forearm below the elbow"]],
  },
  {
    key: "hip",
    specialty: "orthopaedics",
    ages: ["senior"],
    says: "My right hip hurts when I walk, and it's stiff in the morning.",
    complaint: "Right hip pain on walking",
    summary:
      "Right hip and groin pain on walking with morning stiffness for months, severity 6/10.",
    onset: s("For months, slowly worse this autumn.", "Months, worse this autumn"),
    character: s("A deep ache in the groin.", "Deep ache in the groin"),
    severity: 6,
    better: s(
      "Worse after long walks, better after warming up.",
      "Worse after long walks, eases once warmed up",
    ),
    other: s("Putting on socks is hard.", "Difficulty putting on socks"),
    history: "Knee arthritis",
    medications: "Paracetamol 1 g as needed",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["right-hip-bone", "Hip"],
      ["right-adductor-longus", "Groin"],
    ],
  },
  {
    key: "heel",
    specialty: "orthopaedics",
    ages: ["adult", "senior"],
    says: "My heel hurts badly with the first steps in the morning.",
    complaint: "Heel pain on first steps",
    summary:
      "Pain under the right heel on the first steps in the morning for two months, severity 5/10.",
    onset: s("Two months.", "Two months"),
    character: s("Like stepping on a stone.", "Like stepping on a stone"),
    severity: 5,
    better: s("Gets better after walking a bit.", "Better after a few minutes of walking"),
    other: s("No swelling.", "No swelling"),
    history: "Works standing",
    medications: "None",
    allergies: "None known",
    redFlags: "None",
    pins: [["right-calcaneus", "Under the heel"]],
  },
  {
    key: "back-night",
    specialty: "orthopaedics",
    ages: ["senior"],
    says: "My back hurts in the middle, and it wakes me up at night.",
    complaint: "Mid-back pain at night",
    summary: "Mid-back pain for three weeks that wakes the patient at night, severity 6/10.",
    onset: s("Three weeks, no fall or injury.", "Three weeks, no trauma"),
    character: s("A deep, constant ache.", "Deep, constant ache"),
    severity: 6,
    better: s("Lying down doesn't help.", "Not relieved by rest"),
    other: s("I've lost a little weight.", "Some weight loss"),
    history: "Osteoporosis",
    medications: "Vitamin D, alendronate weekly",
    allergies: "None known",
    redFlags: "Night pain not relieved by rest, weight loss",
    pins: [["eighth-thoracic-vertebra", "Middle of the back"]],
  },
  {
    key: "shin",
    specialty: "orthopaedics",
    ages: ["child", "adult"],
    says: "The front of my right shin hurts after sport.",
    complaint: "Shin pain after sport",
    summary: "Pain along the front of the right shin after sport for two weeks, severity 4/10.",
    onset: s(
      "Two weeks, since football training started again.",
      "Two weeks, since training restarted",
    ),
    character: s("A dull ache along the bone.", "Dull ache along the tibia"),
    severity: 4,
    better: s("Rest helps.", "Better with rest"),
    other: s("No swelling.", "No swelling"),
    history: "None",
    medications: "None",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["right-tibia", "Front of the shin"],
      ["right-tibialis-anterior", "Outer shin"],
    ],
  },
  {
    key: "breathless",
    specialty: "cardiology",
    ages: ["adult", "senior"],
    says: "I get out of breath on the stairs, more than I used to.",
    complaint: "Shortness of breath on stairs",
    summary:
      "Shortness of breath on two flights of stairs for two months with chest tightness, severity 5/10.",
    onset: s("Two months, getting worse.", "Two months, progressive"),
    character: s("My chest feels tight after two floors.", "Chest tightness after two flights"),
    severity: 5,
    better: s("It goes after a minute of rest.", "Resolves within a minute of rest"),
    other: s("My ankles swell in the evening.", "Evening ankle swelling"),
    history: "High blood pressure, ex-smoker",
    medications: "Ramipril 5 mg",
    allergies: "None known",
    redFlags: "Chest tightness on exertion",
    pins: [
      ["body-of-sternum", "Tight chest"],
      ["left-fifth-rib", "Left chest"],
    ],
  },
  {
    key: "palpitations",
    specialty: "cardiology",
    ages: ["adult"],
    says: "My heart races sometimes for no reason.",
    complaint: "Episodes of a racing heart",
    summary: "Episodes of a fast, regular heartbeat lasting minutes for a month, severity 3/10.",
    onset: s("A month, two or three times a week.", "One month, two to three times a week"),
    character: s("Fast and regular, then it stops suddenly.", "Fast, regular, sudden end"),
    severity: 3,
    better: s(
      "Holding my breath and pressing sometimes stops it.",
      "Sometimes stopped by straining",
    ),
    other: s("No fainting.", "No syncope"),
    history: "None",
    medications: "None",
    allergies: "None known",
    redFlags: "None",
    pins: [["left-sternocostal-part-of-pectoralis-major", "Left chest"]],
  },
  {
    key: "blood-pressure",
    specialty: "cardiology",
    ages: ["adult", "senior"],
    says: "My blood pressure at home is often over 160.",
    complaint: "High home blood pressure readings",
    summary:
      "Home blood pressure often above 160/95 for a month, morning headaches, severity 2/10.",
    onset: s("A month of readings, I wrote them down.", "One month of home readings, logged"),
    character: s("No pain, just a dull head in the morning.", "Dull morning headache"),
    severity: 2,
    better: s("It's lower after walking.", "Lower after walking"),
    other: s("Nothing else.", "No other symptoms"),
    history: "Type 2 diabetes",
    medications: "Metformin 1000 mg twice a day",
    allergies: "None known",
    redFlags: "None",
    pins: [["occipital-bone", "Back of the head, mornings"]],
  },
  {
    key: "ankles",
    specialty: "cardiology",
    ages: ["senior"],
    says: "Both my ankles swell up in the evening.",
    complaint: "Swollen ankles in the evening",
    summary:
      "Both ankles swollen by the evening for three weeks, short of breath lying flat, severity 3/10.",
    onset: s("Three weeks.", "Three weeks"),
    character: s("Tight shoes, the sock leaves a mark.", "Pitting swelling"),
    severity: 3,
    better: s(
      "Better in the morning, worse after standing.",
      "Better in the morning, worse after standing",
    ),
    other: s("I need two pillows to breathe at night.", "Needs two pillows at night"),
    history: "Heart attack eight years ago",
    medications: "Bisoprolol 2.5 mg, aspirin 100 mg",
    allergies: "None known",
    redFlags: "Shortness of breath lying flat",
    pins: [
      ["right-talus", "Right ankle"],
      ["left-talus", "Left ankle"],
    ],
  },
  {
    key: "chest-pressure",
    specialty: "cardiology",
    ages: ["adult", "senior"],
    says: "I get a pressure in my chest when I walk in the cold.",
    complaint: "Chest pressure on exertion in the cold",
    summary:
      "Chest pressure on brisk walking in the cold for three weeks, eases at rest, severity 6/10.",
    onset: s("Three weeks, always when I hurry.", "Three weeks, on exertion"),
    character: s(
      "A heavy pressure that goes into my left arm.",
      "Heavy pressure radiating to the left arm",
    ),
    severity: 6,
    better: s("It goes after a few minutes standing still.", "Eases within minutes at rest"),
    other: s("Never at rest.", "No pain at rest"),
    history: "High cholesterol, smoker",
    medications: "Atorvastatin 20 mg",
    allergies: "None known",
    redFlags: "Exertional chest pressure radiating to the left arm",
    pins: [
      ["body-of-sternum", "Middle of the chest"],
      ["left-acromial-part-of-deltoid", "Into the left arm"],
    ],
  },
  {
    key: "faint",
    specialty: "cardiology",
    ages: ["senior"],
    says: "I nearly fainted twice when I stood up quickly.",
    complaint: "Light-headedness on standing",
    summary: "Two near-faints on standing up quickly in the last week, severity 4/10.",
    onset: s("Twice in the last week.", "Twice in the last week"),
    character: s("Everything goes grey for a moment.", "Greying of vision, brief"),
    severity: 4,
    better: s("Sitting down quickly helps.", "Better on sitting down"),
    other: s("I've been drinking less in this cold weather.", "Reduced fluid intake"),
    history: "High blood pressure, new tablet a month ago",
    medications: "Amlodipine 10 mg, hydrochlorothiazide 12.5 mg",
    allergies: "None known",
    redFlags: "None",
    pins: [["frontal-bone", "Light-headed"]],
  },
  {
    key: "hand-numb",
    specialty: "orthopaedics",
    ages: ["adult", "senior"],
    says: "My right index finger goes numb at night.",
    complaint: "Numb fingers at night",
    summary: "Numb right thumb and index finger at night for a month, severity 3/10.",
    onset: s("A month, it wakes me up.", "One month, waking at night"),
    character: s(
      "Pins and needles in the thumb and index finger.",
      "Tingling, thumb and index finger",
    ),
    severity: 3,
    better: s("Shaking the hand helps.", "Better shaking the hand"),
    other: s("Sometimes I drop things.", "Occasionally drops things"),
    history: "Hypothyroidism",
    medications: "Levothyroxine 75 µg",
    allergies: "None known",
    redFlags: "None",
    pins: [
      ["right-proximal-phalanx-of-index-finger", "Index finger"],
      ["right-radius", "Wrist"],
    ],
  },
];

/** A pin of a seeded intake, as `intake_pins` stores it. */
export type CasePin = Spot & { note: string };

export function casePins(c: Case): CasePin[] {
  return c.pins.map(([key, note]) => ({ ...spots[key], note }));
}

/** Whether a pin key names a spot the table knows (for the tests). */
export function knownSpot(key: string): boolean {
  return key in spots;
}

/** A patient of the demo clinic, as the seed writes the row. */
export type SeedPatient = {
  /** Number in the seed's id group 4. */
  n: number;
  name: string;
  phone: string;
  born: string;
  band: AgeBand;
  heightCm: number | null;
  weightKg: number | null;
};

/** The questions of an intake in the app's order (`questionOrder` in `intake/flow.ts`). */
type Question =
  | "onset"
  | "character"
  | "severity"
  | "better"
  | "other"
  | "medications"
  | "allergies"
  | "name"
  | "date_of_birth"
  | "height_weight";

/** Which medical questions a seeded conversation covered, by variant (the patient said more). */
const variants: readonly (readonly Question[])[] = [
  ["onset", "severity", "medications", "allergies"],
  ["onset", "character", "severity", "better"],
  ["onset", "severity"],
  ["onset", "character", "severity", "medications"],
  ["onset", "character", "severity", "better", "other"],
];

/** At most this many question and answer pairs, the complaint and the body picture included. */
const maxPairs = 6;

const agentLine: Record<Question, string> = {
  onset: "Since when have you had it, and has it changed?",
  character: "How does it feel, for example sharp, dull or burning?",
  severity: "How strong is it, from 0 to 10?",
  better: "Does anything make it better or worse?",
  other: "Have you noticed anything else?",
  medications: "Do you take any medicines?",
  allergies: "Do you have any allergies?",
  name: "Just a few details for your file. What is your full name?",
  date_of_birth: "What is your date of birth?",
  height_weight: "How tall are you, and how much do you weigh?",
};

const bodyLine =
  "Could you show me on the body picture where it is? Tap the spot, then press Done.";

const markedLine = "I marked the spot.";
const offerLine = "Thank you, that's all my questions. Here are some times you could come in.";

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function spokenDate(born: string): string {
  const [year, month, day] = born.split("-");

  return `${Number(day)} ${months[Number(month) - 1]} ${year}`;
}

function medicinesSaid(medications: string): string {
  return medications === "None" ? "No, none." : `${medications}.`;
}

function allergiesSaid(allergies: string): string {
  return allergies === "None known"
    ? "None that I know of."
    : `Yes, to ${allergies.toLowerCase()}.`;
}

function answer(q: Question, c: Case, p: SeedPatient): string {
  switch (q) {
    case "onset":
      return c.onset.said;
    case "character":
      return c.character.said;
    case "severity":
      return `About a ${c.severity}.`;
    case "better":
      return c.better.said;
    case "other":
      return c.other.said;
    case "medications":
      return medicinesSaid(c.medications);
    case "allergies":
      return allergiesSaid(c.allergies);
    case "name":
      return p.band === "child" ? `It's for my child, ${p.name}.` : `${p.name}.`;
    case "date_of_birth":
      return spokenDate(p.born);
    case "height_weight":
      return `${((p.heightCm ?? 0) / 100).toFixed(2)} metres and ${p.weightKg ?? 0} kilos.`;
  }
}

/** An agent line opens three ways (an "Okay.", straight to the question), never with thanks. */
function opened(line: string, index: number): string {
  return index % 3 === 1 ? `Okay. ${line}` : line;
}

/** A report with the seeded report keys (AGENTS.md), as the report job writes them. */
export type SeedReport = {
  main_complaint: string;
  onset_and_course: string;
  character: string;
  severity: number;
  better_or_worse_with: string;
  other_symptoms: string;
  history: string;
  medications: string;
  allergies: string;
  red_flags_mentioned: string;
  patient_quotes: string[];
};

export type SeedIntake = {
  turns: string[];
  facts: { complaint: string; onset: string; severity: number };
  report: SeedReport;
  summary: string;
};

/**
 * The intake a case gives this patient: the greeting, the complaint, the body picture, the
 * questions of its variant and, on a first visit, the basics for the file, then the offer line;
 * 7 to 13 turns, agent first. The report holds what was asked; the rest is "Not mentioned".
 */
export function caseIntake(
  c: Case,
  p: SeedPatient,
  { variant, firstVisit, clinicName }: { variant: number; firstVisit: boolean; clinicName: string },
): SeedIntake {
  const medical = variants[variant % variants.length] ?? [];

  const basics: Question[] =
    p.band === "child" ? ["name", "date_of_birth"] : ["name", "date_of_birth", "height_weight"];

  const asked = [...medical, ...(firstVisit ? basics : [])].slice(0, maxPairs - 2);

  const turns = [
    `Hello, I'm Tilda, the assistant at ${clinicName}. What brings you in today?`,
    c.says,
    bodyLine,
    markedLine,
  ];

  for (const [index, q] of asked.entries())
    turns.push(opened(agentLine[q], index), answer(q, c, p));

  turns.push(offerLine);

  const heard = new Set<Question>(asked);
  const field = (q: Question, value: string) => (heard.has(q) ? value : "Not mentioned");
  const quotes = heard.has("character") ? [c.says, c.character.said] : [c.says];

  return {
    turns,
    facts: { complaint: c.complaint, onset: c.onset.report, severity: c.severity },
    report: {
      main_complaint: c.complaint,
      onset_and_course: field("onset", c.onset.report),
      character: field("character", c.character.report),
      severity: c.severity,
      better_or_worse_with: field("better", c.better.report),
      other_symptoms: field("other", c.other.report),
      history: c.history,
      medications: field("medications", c.medications),
      allergies: field("allergies", c.allergies),
      red_flags_mentioned: c.redFlags,
      patient_quotes: quotes,
    },
    summary: c.summary,
  };
}

/** The cases a patient of this specialty and age may come in with. */
export function casesFor(specialty: SpecialtyKey, band: AgeBand): Case[] {
  return cases.filter((c) => c.specialty === specialty && c.ages.includes(band));
}
