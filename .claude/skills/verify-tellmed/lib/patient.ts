// The patient's own path, shared by the entry, intake and journey drives: Call on /c/demo, a fresh
// phone number, the shown link (which goes on into the intake), and typed turns that wait for the
// agent's reply.
import { continueSignIn, type DriveContext } from "./browser.ts";

export const copy = {
  en: {
    send: "Text me a link",
    call: "Call TellMed",
    startTalking: "Start talking",
    answer: "Type your answer…",
    submit: "Send",
    done: "Done",
    bodyOpen: "Show on body",
    mine: "Your appointments",
    finished: "Thank you. Your answers are with the practice.",
  },
  de: {
    send: "Link per SMS senden",
    call: "TellMed anrufen",
    startTalking: "Sprechen starten",
    answer: "Ihre Antwort…",
    submit: "Senden",
    done: "Fertig",
    bodyOpen: "Am Körper zeigen",
    mine: "Ihre Termine",
    finished: "Vielen Dank. Ihre Angaben liegen der Praxis vor.",
  },
};

/** Typed answers for a knee complaint, in the order a receptionist would ask (the first is the opener). */
export const answers = {
  en: [
    "I have had a sharp pain in my right knee for three days, since I went running.",
    "It is about a 6 out of 10, a sharp stabbing pain at the front of the knee.",
    "It gets worse on stairs and better when I rest and keep the leg up.",
    "I take no medication and I have no allergies.",
    "No other symptoms, and no earlier injuries to the knee.",
    "That is everything, thank you.",
    "Nothing else.",
    "No.",
  ],
  de: [
    "Ich habe seit drei Tagen einen stechenden Schmerz im rechten Knie, seit ich joggen war.",
    "Etwa 6 von 10, ein stechender Schmerz vorne am Knie.",
    "Auf der Treppe wird es schlimmer, in Ruhe und mit hochgelegtem Bein besser.",
    "Ich nehme keine Medikamente und habe keine Allergien.",
    "Keine anderen Beschwerden und keine früheren Verletzungen am Knie.",
    "Das ist alles, danke.",
    "Sonst nichts.",
    "Nein.",
  ],
};

export type Topic =
  | "complaint"
  | "location"
  | "onset"
  | "character"
  | "severity"
  | "better_or_worse"
  | "other_symptoms"
  | "medications"
  | "allergies"
  | "name"
  | "date_of_birth"
  | "height_weight";

/** The basics for the file, asked after the medical questions when the patient row lacks them. */
export const basicTopics = ["name", "date_of_birth", "height_weight"] as const;

/**
 * The sentences that ask: those with a question mark, else the whole line. An agent line may
 * first repeat the patient's answer ("No allergies, okay. What is your full name?"), and that
 * echo must not count as asking it again.
 */
export function questionPart(line: string): string {
  const sentences = line.match(/[^.!?]+[.!?]*/g) ?? [line];
  const asking = sentences.filter((sentence) => sentence.includes("?")).join(" ");

  return (asking || line).trim();
}

/**
 * Which intake question an agent line asks, read from its words alone (not from the engine's
 * own record), so a drive can check that no question comes twice. Undefined for lines that ask
 * none: the greeting, the body picture, the times.
 */
export function topicOf(line: string): Topic | undefined {
  if (/body picture|show on body|körperbild|am körper zeigen/.test(line.toLowerCase())) {
    return undefined;
  }

  const text = questionPart(line).toLowerCase();

  const rules: [Topic, RegExp][] = [
    ["name", /\bname\b|wie heißen sie/],
    ["date_of_birth", /born|birth|geboren|geburt/],
    ["height_weight", /\btall\b|height|weigh|wie groß|wie schwer|größe|gewicht|wiegen/],
    ["allergies", /allerg/],
    ["medications", /medic|medikament|tablet/],
    [
      "severity",
      /0 (to|and|bis) 10|zero to ten|null bis zehn|scale|skala|how strong|wie stark|how bad/,
    ],
    [
      "better_or_worse",
      /better or worse|worse or better|besser oder schlimmer|schlimmer oder besser|makes it (better|worse)|hilft|lindert/,
    ],
    [
      "other_symptoms",
      /anything else|other symptoms|sonst noch|andere beschwerden|weitere beschwerden|aufgefallen|etwas anderes/,
    ],
    ["onset", /since when|how long|when did|seit wann|wie lange|wann hat/],
    ["character", /feel|describe|what kind|anfühl|fühlt|beschreiben|welche art/],
    ["location", /where|wo genau|wo am|wo ist|an welche[mr]? /],
  ];

  return rules.find(([, pattern]) => pattern.test(text))?.[0];
}

/** Topics asked more than once in these agent lines. */
export function repeatedTopics(lines: readonly string[]): Topic[] {
  const seen = new Map<Topic, number>();

  for (const line of lines) {
    const topic = topicOf(line);

    if (topic) seen.set(topic, (seen.get(topic) ?? 0) + 1);
  }

  return [...seen].flatMap(([topic, count]) => (count > 1 ? [topic] : []));
}

/**
 * One answer per question, for a knee complaint. Variant 0 answers one thing at a time; 1
 * answers several at once; 2 dodges the medicines question (the case that made the agent ask
 * it again), so that fact must stay "not mentioned" rather than be asked twice.
 */
export const topicAnswers: Record<"en" | "de", Record<Topic, string[]>> = {
  en: {
    complaint: [
      "My right knee hurts.",
      "My right knee hurts since I went running three days ago, a sharp stabbing pain.",
      "My knee hurts.",
    ],
    location: [
      "The front of my right knee.",
      "Right at the front of the right knee.",
      "The right knee, at the front.",
    ],
    onset: [
      "Since three days ago, after running. It got a little worse.",
      "Three days, since running.",
      "For three days now.",
    ],
    character: ["Sharp and stabbing.", "Sharp, stabbing, about 6 out of 10.", "It stabs."],
    severity: ["About 6 out of 10.", "6 out of 10.", "Maybe a 6."],
    better_or_worse: [
      "Worse on stairs, better when I rest it.",
      "Worse on stairs, better with rest. Nothing else, no medicines, no allergies.",
      "Stairs make it worse; rest helps.",
    ],
    other_symptoms: ["It is a bit swollen, nothing else.", "Nothing else.", "A little swelling."],
    medications: ["I take no medicines.", "No medicines.", "It is a bit swollen too, I think."],
    allergies: ["No allergies.", "No allergies.", "None that I know of."],
    name: ["My name is Anna Weber.", "Anna Weber.", "I'm Mia Schulz."],
    date_of_birth: ["12 March 1990.", "The twelfth of March, nineteen ninety.", "I'm 34."],
    height_weight: [
      "I'm 1.80 metres and 78 kilos.",
      "One eighty, and seventy-eight kilos.",
      "Five foot ten, about 170 pounds.",
    ],
  },
  de: {
    complaint: [
      "Mein rechtes Knie tut weh.",
      "Mein rechtes Knie tut seit drei Tagen weh, seit dem Joggen, ein stechender Schmerz.",
      "Mein Knie tut weh.",
    ],
    location: ["Vorne am rechten Knie.", "Genau vorne am rechten Knie.", "Am rechten Knie, vorne."],
    onset: [
      "Seit drei Tagen, seit dem Joggen. Es ist etwas schlimmer geworden.",
      "Seit drei Tagen, seit dem Joggen.",
      "Seit drei Tagen.",
    ],
    character: ["Stechend.", "Stechend, etwa 6 von 10.", "Es sticht."],
    severity: ["Etwa 6 von 10.", "6 von 10.", "Vielleicht eine 6."],
    better_or_worse: [
      "Auf der Treppe schlimmer, in Ruhe besser.",
      "Auf der Treppe schlimmer, in Ruhe besser. Sonst nichts, keine Medikamente, keine Allergien.",
      "Treppen machen es schlimmer, Ruhe hilft.",
    ],
    other_symptoms: [
      "Es ist etwas geschwollen, sonst nichts.",
      "Sonst nichts.",
      "Etwas geschwollen.",
    ],
    medications: [
      "Ich nehme keine Medikamente.",
      "Keine Medikamente.",
      "Es ist auch etwas geschwollen, glaube ich.",
    ],
    allergies: ["Keine Allergien.", "Keine Allergien.", "Keine, soweit ich weiß."],
    name: ["Ich heiße Anna Weber.", "Anna Weber.", "Mia Schulz."],
    date_of_birth: ["Am 12. März 1990.", "Zwölfter März neunzehnhundertneunzig.", "Ich bin 34."],
    height_weight: [
      "1,80 Meter und 78 Kilo.",
      "Eins achtzig und achtundsiebzig Kilo.",
      "180 Zentimeter, 78 Kilogramm.",
    ],
  },
};

/** What variants 0 and 1 put on the patient row (variant 2 gives only an age). */
export const expectedBasics = {
  name: "Anna Weber",
  dateOfBirth: "1990-03-12",
  heightCm: 180,
  weightKg: 78,
};

/** The patient row's basics, as the drives check them. */
export async function patientBasics(ctx: DriveContext, intakeId: string) {
  const rows = await ctx.query<{
    id: string;
    name: string | null;
    dateOfBirth: string | null;
    heightCm: number | null;
    weightKg: number | null;
  }>(
    `select p.id, p.name, to_char(p.date_of_birth, 'YYYY-MM-DD') as "dateOfBirth",
            p.height_cm as "heightCm", p.weight_kg::float8 as "weightKg"
     from patients p join intakes i on i.patient_id = p.id where i.id = $1`,
    intakeId,
  );

  return rows[0];
}

/** A patient line for a question the agent asked, or a neutral one when it asked none. */
export function answerTo(line: string, language: "en" | "de", variant: number): string {
  const topic = topicOf(line);

  if (!topic) return language === "de" ? "Sonst nichts." : "Nothing else.";

  const options = topicAnswers[language][topic];

  return options[variant % options.length] ?? options[0] ?? "";
}

export function lang(ctx: DriveContext): "en" | "de" {
  return ctx.language === "de" ? "de" : "en";
}

/** A made-up number in a German mobile range, new on every call, so each drive is a new patient. */
export function fakePhone() {
  return `+49155${String(Date.now()).slice(-7)}`;
}

/**
 * Step 1 of the journey: Call on /c/demo, the phone number, the link shown on screen (no SMS).
 * Following the link after Call goes straight on into the intake, which offers "Start talking"
 * (a full page load has no tap behind it, so voice never starts by itself; the drive types).
 * Returns the phone and the intake id from the URL it lands on.
 */
export async function startAsNewPatient(ctx: DriveContext) {
  const { page } = ctx;
  const t = copy[lang(ctx)];
  const health = await ctx.api("/api/health");

  // A made-up number must never get a real text: refuse to run once Vonage has keys.
  if (health.body?.partners?.vonage !== false) {
    throw new Error("Vonage is configured (or /api/health is down): the drive would send an SMS");
  }

  const phone = fakePhone();
  const link = page.locator('a[href^="/api/patient/link/"]');

  ctx.record("phone", phone);
  await ctx.go("/c/demo");
  await page.getByRole("button", { name: t.call, exact: true }).click();
  await page.locator("#phone").fill(phone);
  await ctx.shot("entry-phone");
  await page.getByRole("button", { name: t.send }).click();
  await link.waitFor();
  ctx.record("shownLink", (await link.getAttribute("href"))?.replace(/[^/]+$/, "<token>"));
  await ctx.shot("entry-link");
  await link.click();
  await continueSignIn(page);
  await page.waitForURL("**/c/demo/intake/*", { timeout: 15_000 });
  await page
    .getByRole("button", { name: t.startTalking, exact: true })
    .waitFor({ timeout: 20_000 });
  await ctx.shot("intake-start-talking");

  const intakeId = page.url().split("/").at(-1) ?? "";

  ctx.record("intakeId", intakeId);

  return { phone, intakeId };
}

const agentLines = '[data-testid="turns"] [data-role="agent"]';

/** How many agent bubbles are on screen now. */
export async function agentCount(ctx: DriveContext) {
  return ctx.page.locator(agentLines).count();
}

/**
 * The agent has answered: more agent bubbles than `before` (counted before the action). An agent
 * line can come without a patient turn (the re-ask after a closed body picture), so counting
 * against the patient's bubbles is not enough.
 */
export async function replied(ctx: DriveContext, before: number) {
  await ctx.page.waitForFunction(
    ([selector, count]) => document.querySelectorAll(String(selector)).length > Number(count),
    [agentLines, before],
    { timeout: 40_000 },
  );

  return (await ctx.page.locator(agentLines).last().textContent()) ?? "";
}

/** Type one answer, send it, wait for the agent; returns what the agent said. */
export async function typeTurn(ctx: DriveContext, text: string) {
  const t = copy[lang(ctx)];
  const before = await agentCount(ctx);

  await ctx.page.getByRole("textbox", { name: t.answer }).fill(text);
  await ctx.page.getByRole("button", { name: t.submit }).click();

  return replied(ctx, before);
}

/** The open body-picture sheet: tap the front of the right knee, wait for the save, press Done. */
export async function pinKneeAndDone(ctx: DriveContext, intakeId: string) {
  const { page } = ctx;
  const t = copy[lang(ctx)];
  const sheet = page.locator(`section[data-intake="${intakeId}"]`);
  const pinsBox = sheet.locator("[data-pins-box]");

  await pinsBox.waitFor();
  await page.waitForTimeout(500);
  await ctx.shot("body-asked");

  const box = await pinsBox.boundingBox();

  if (!box) throw new Error("the body picture has no box");
  // The picture opens zoomed on the place the patient named, centred; on the whole body, the
  // right knee seen from the front is left of centre, about 70% down the frame.
  await page.waitForTimeout(700);

  const focus = await sheet.getAttribute("data-focus");
  const [across, down] = focus && focus !== "none" ? [0.5, 0.5] : [0.45, 0.7];

  ctx.record("bodyFocus", focus);

  // A tap off the body drops no pin, and the centre of a picture zoomed on both knees is the gap
  // between the legs: aim at the kneecap itself when it is in view.
  const knee = await sheet.locator('[data-part="right-patella"]').first().boundingBox();
  const kneeX = knee ? knee.x + knee.width / 2 : -1;
  const kneeY = knee ? knee.y + knee.height / 2 : -1;

  const kneeInView =
    kneeX > box.x && kneeX < box.x + box.width && kneeY > box.y && kneeY < box.y + box.height;

  ctx.record("tapTarget", kneeInView ? "right-patella" : "proportional");

  await page.touchscreen.tap(
    kneeInView ? kneeX : box.x + box.width * across,
    kneeInView ? kneeY : box.y + box.height * down,
  );
  await page
    .locator(`section[data-intake="${intakeId}"][data-pin-count="1"][data-pins-state="saved"]`)
    .waitFor({ timeout: 10_000 });
  await ctx.shot("body-pinned");

  const done = page.getByRole("button", { name: t.done });
  const doneBox = await done.boundingBox();

  ctx.record("doneButton", doneBox);
  ctx.expect(Boolean(doneBox && doneBox.y + doneBox.height <= 844), "Done is on screen");

  const before = await agentCount(ctx);

  await done.click();
  await sheet.waitFor({ state: "detached", timeout: 10_000 });

  return replied(ctx, before);
}

/** Close the open body-picture sheet with ×, without a pin; returns what the agent said. */
export async function closeSheetWithoutPin(ctx: DriveContext, intakeId: string) {
  const { page } = ctx;
  const sheet = page.locator(`section[data-intake="${intakeId}"]`);
  await sheet.locator("[data-pins-box]").waitFor();
  await page.waitForTimeout(500);

  const before = await agentCount(ctx);

  await page.locator('[data-slot="sheet-close"]').click();
  await sheet.waitFor({ state: "detached", timeout: 10_000 });

  return replied(ctx, before);
}

/**
 * Answer the agent's questions by topic until the times are offered: pin the knee when the
 * body picture opens (or close it without a pin when `skipBody` says so). Returns every agent
 * line up to and including the offer, and whether a pin was dropped.
 */
export async function converse(
  ctx: DriveContext,
  intakeId: string,
  options: { variant?: number; skipBody?: number; maxTurns?: number } = {},
) {
  const { page } = ctx;
  const language = lang(ctx);
  const variant = options.variant ?? 0;
  const card = page.locator(`[data-intake="${intakeId}"]:not(section)`);
  const sheet = page.locator(`section[data-intake="${intakeId}"]`);
  const agent = page.locator('[data-testid="turns"] [data-role="agent"]');
  const said: string[] = [];
  let skips = options.skipBody ?? 0;
  let pinned = false;

  await agent.first().waitFor({ timeout: 20_000 });

  let last = (await agent.last().textContent()) ?? "";

  said.push(last);
  last = await typeTurn(ctx, topicAnswers[language].complaint[variant % 3] ?? "");
  said.push(last);

  for (let turn = 0; turn < (options.maxTurns ?? 24); turn++) {
    if ((await card.count()) > 0) break;

    if ((await sheet.count()) > 0) {
      if (skips > 0) {
        skips -= 1;
        last = await closeSheetWithoutPin(ctx, intakeId);
      } else {
        last = await pinKneeAndDone(ctx, intakeId);
        pinned = true;
      }
    } else {
      last = await typeTurn(ctx, answerTo(last, language, variant));
    }

    said.push(last);
  }

  return { said, pinned };
}

/** The local hour (clinic zone) of each slot button on the card. */
export async function slotHours(ctx: DriveContext, intakeId: string, timeZone = "Europe/Berlin") {
  const card = ctx.page.locator(`[data-intake="${intakeId}"]:not(section)`);
  const starts = await card
    .locator("[data-starts-at]")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-starts-at") ?? ""));

  return starts.map((iso) => ({
    iso,
    hour: Number(
      new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", hourCycle: "h23" }).format(
        new Date(iso),
      ),
    ),
  }));
}

/** Wait until the card shows slots other than `before` (it reloads after a wish or a chip). */
export async function slotsChanged(ctx: DriveContext, intakeId: string, before: readonly string[]) {
  const card = ctx.page.locator(`[data-intake="${intakeId}"]:not(section)`);

  await card.locator("[data-starts-at]").first().waitFor({ timeout: 20_000 });

  for (let tries = 0; tries < 40; tries++) {
    const now = (await slotHours(ctx, intakeId)).map((slot) => slot.iso);

    if (now.length > 0 && now.join() !== before.join()) return slotHours(ctx, intakeId);
    await ctx.page.waitForTimeout(250);
  }

  throw new Error("the card's slots did not change");
}

/** A patient's wish for other times, typed after the offer. */
export const afternoonWish = {
  en: "I can't come before 2 p.m. Do you have anything after 2?",
  de: "Vor 14 Uhr kann ich nicht. Haben Sie etwas nach 14 Uhr?",
};

/** What the agent says it shows for that wish. */
export const afternoonLine = { en: "after 2 p.m.", de: "ab 14 Uhr" };
