/** One intake conversation: what the screen shows, a patient turn, the finish. */
import { withSql } from "@tellmed/partners/postgres";
import { intakeOf, savePreference } from "../booking/db.ts";
import { type OfferedSlot, offerOf } from "../booking/offer.ts";
import { describe, offerLine, type Preference, preferenceSchema } from "../booking/preference.ts";
import { basicsChanged, checkBasics, mergeBasics, type OnFile, onFile } from "./basics.ts";
import { bodyMapOf, withBodyMap } from "./bodyMap.ts";
import { type Action, type Facts, type Language, mergeFacts } from "./facts.ts";
import {
  allQuestions,
  bodyMapSkipped,
  earlyLine,
  type FlowState,
  greeting,
  lines,
  type PartialTurn,
  provisionalLine,
  settle,
  takeBack,
} from "./flow.ts";
import { type Busy, settled } from "./inflight.ts";
import { type LimitRefusal, limitLines, mayContinue, refuseTurn } from "./limits.ts";
import { errorClass, knownKey } from "./logSafe.ts";
import { confirmMarked } from "./marks.ts";
import {
  extractPreference,
  modelSeesEmergency,
  nextReply,
  type PreferenceAnswer,
  type Specialty,
  type Turn,
} from "./model.ts";
import { mentionsEmergency } from "./phrases.ts";
import {
  addTurn,
  findIntake,
  greetOnce,
  type IntakeRow,
  listSpecialties,
  listTurns,
  markCount,
  markEmergency,
  ownsIntake,
  saveBasics,
  saveFacts,
  setLanguage,
  setSpecialty,
} from "./queries.ts";
import { closeAndReport } from "./report.ts";
import { type IntakeStatus, isOpen, nextStage, standingAction } from "./stage.ts";
import { exclusive } from "./turnLock.ts";

export type IntakeView = {
  id: string;
  status: IntakeStatus;
  language: Language;
  turns: Turn[];
  facts: Facts;
  action: Action;
};

export type TurnResult = { say: string; facts: Facts; action: Action };

/**
 * A turn that did not run: `busy` (the intake's turn before it is still going
 * after the wait limit, here or on another instance), or over a limit of
 * `limits.ts`, with the line the patient is told. Nothing was saved.
 */
export type Refused = Busy | { refused: LimitRefusal; say: string };

/**
 * What a streamed turn hears along the way: `started` once the intake is known
 * to be the patient's, `text` with the whole provisional line each time it
 * grows or changes. The returned result is the authority; nothing here is saved.
 */
export type TurnEvents = { started?: () => void; text?: (line: string) => void };

/** The intake as the screen shows it; an empty one gets the greeting first. */
export async function viewIntake(
  patientId: string,
  intakeId: string,
  language?: Language,
): Promise<IntakeView | undefined> {
  // A turn still being saved (its stream was dropped) shows up complete.
  await settled(intakeId);

  const intake = await findIntake(patientId, intakeId);

  if (!intake) return undefined;

  let turns = await listTurns(intakeId);
  let spoken = intake.language;

  if (turns.length === 0 && isOpen(intake.stage)) {
    spoken = language ?? intake.language;

    if (spoken !== intake.language) await setLanguage(intakeId, spoken);
    await greetOnce(intakeId, greeting(spoken, intake.clinicName));
    turns = await listTurns(intakeId);
  }

  return {
    id: intake.id,
    status: intake.status,
    language: spoken,
    turns,
    facts: intake.facts,
    action: standingAction[intake.stage],
  };
}

export type TurnInput = {
  text: string;
  language?: Language;
  marked?: boolean;
  continues?: boolean;
};

/**
 * Continuations accepted per intake since its last new patient turn, in this
 * process (`mayContinue`). Bounded: the oldest entry goes first.
 */
const continuations = new Map<string, number>();

function countContinued(intakeId: string, parts: number | undefined) {
  continuations.delete(intakeId);

  if (parts === undefined) return;

  continuations.set(intakeId, parts);

  if (continuations.size > 10_000)
    continuations.delete(continuations.keys().next().value ?? intakeId);
}

/** The lines `mayContinue` never takes back. */
const keptLines: readonly string[] = Object.values(lines.offer);

/**
 * The patient kept talking after their turn was sent: append `text` to their
 * last turn and drop the agent's replies after it, which were never said.
 * Returns the whole turn and the replies dropped. When `mayContinue` says no
 * (too many parts, an old reply, the offer), the words are a new turn instead.
 */
async function continueTurn(
  intakeId: string,
  text: string,
): Promise<{ said: string; dropped: string[] }> {
  const parts = continuations.get(intakeId) ?? 0;

  const result = await withSql((sql) =>
    sql.begin(async (tx) => {
      const [last] = await tx<{ id: string; text: string }[]>`
        select id, text from intake_turns
        where intake_id = ${intakeId} and role = 'patient'
        order by id desc limit 1`;

      const replies = last
        ? await tx<{ text: string; at: Date }[]>`
            select text, created_at as at from intake_turns
            where intake_id = ${intakeId} and id > ${last.id} order by id`
        : [];

      const honoured = mayContinue({
        parts,
        replies: replies.map((reply) => ({ text: reply.text, at: reply.at.getTime() })),
        kept: keptLines,
        now: Date.now(),
      });

      if (!last || !honoured) {
        await tx`insert into intake_turns (intake_id, role, text) values (${intakeId}, 'patient', ${text})`;

        return { said: text, dropped: [], honoured: false };
      }

      const said = `${last.text} ${text}`;

      const dropped = await tx<{ text: string }[]>`
        delete from intake_turns where intake_id = ${intakeId} and id > ${last.id} returning text`;

      await tx`update intake_turns set text = ${said} where id = ${last.id}`;

      return { said, dropped: dropped.map((row) => row.text), honoured: true };
    }),
  );

  countContinued(intakeId, result.honoured ? parts + 1 : undefined);

  return { said: result.said, dropped: result.dropped };
}

/** Today's date in the clinic's zone, `YYYY-MM-DD`. */
function dateIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
}

/** Today in the clinic's zone, as the scheduling prompt reads it ("Saturday 2026-11-28"). */
function todayIn(timeZone: string): string {
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "long" }).format(
    new Date(),
  );

  return `${weekday} ${dateIn(timeZone)}`;
}

function shownLine(slot: OfferedSlot, timeZone: string): string {
  const at = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(slot.startsAt));

  return `${at} with ${slot.doctorName}`;
}

function hourOrUndefined(hour: number, low: number, high: number): number | undefined {
  return Number.isInteger(hour) && hour >= low && hour <= high ? hour : undefined;
}

/**
 * The model's flat answer as a stored preference; anything out of range is dropped. "Later"
 * goes past the times shown only when the hours stay as they were and the message names no time:
 * "anything after 2?" or "I'm not free before 2" is about the time of day, not a wish to skip
 * the days on screen.
 */
function preferenceFrom(
  answer: PreferenceAnswer,
  current: Preference,
  lastShown?: string,
): Preference {
  const skip = answer.skip_weekdays
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7);

  const earliestHour = hourOrUndefined(answer.earliest_hour, 0, 23);
  const latestHour = hourOrUndefined(answer.latest_hour, 1, 24);
  const sameHours = earliestHour === current.earliestHour && latestHour === current.latestHour;
  const namesTime = answer.names_time.trim().toLowerCase() === "yes";
  const later = answer.later.trim().toLowerCase() === "yes" && sameHours && !namesTime;

  return preferenceSchema.parse({
    earliestHour,
    latestHour,
    skipWeekdays: skip.length > 0 ? skip : undefined,
    fromDate: answer.from_date.trim() || undefined,
    after: later ? lastShown : undefined,
  });
}

/**
 * A turn after the times are offered: scheduling only, no intake question.
 * The patient's wish becomes a stored preference, the card reloads with what
 * it finds, and the line says exactly what is now shown.
 */
async function schedulingTurn({
  patientId,
  language,
  turns,
  intake: { id: intakeId },
}: OpenTurn): Promise<Scheduled> {
  const pick = lines.pickOrAsk[language];
  const intake = await intakeOf(intakeId, patientId);

  if (!intake) return { say: pick, action: "none" };

  const shown = await offerOf(intake);

  try {
    const answer = await extractPreference({
      turns,
      current: describe(intake.preference, "en") || "none",
      today: todayIn(intake.timeZone),
      shown: shown.slots.map((slot) => shownLine(slot, intake.timeZone)),
    });

    if (answer.wants_other_times.trim().toLowerCase() !== "yes")
      return { say: pick, action: "none" };

    const preference = preferenceFrom(answer, intake.preference, shown.slots.at(-1)?.startsAt);

    // The same wish again: say what is on the card, without reloading it.
    if (JSON.stringify(preference) === JSON.stringify(intake.preference)) {
      const found = { matched: shown.matched, count: shown.slots.length };
      const say = describe(preference, language) ? offerLine(preference, found, language) : pick;

      return { say, action: "none" };
    }

    await savePreference(intakeId, preference);

    const offer = await offerOf(intake, preference);

    const found = { matched: offer.matched, count: offer.slots.length };

    return { say: offerLine(preference, found, language), action: "offer_slots" };
  } catch (error) {
    console.error(
      `intake ${intakeId} time preference failed: ${errorClass(error instanceof Error ? error : undefined)}`,
    );

    return { say: pick, action: "none" };
  }
}

/**
 * Save the patient's turn, run both emergency checks alongside the reply,
 * and save the agent's answer. `marked` says the patient pressed Done on the
 * body picture. Before the offer the agent asks the intake questions; after
 * it, the turn is about the appointment time only.
 */
export async function takeTurn(
  patientId: string,
  intakeId: string,
  input: TurnInput,
  events: TurnEvents = {},
): Promise<TurnResult | Refused | undefined> {
  // The owner first: another patient's id never enters the intake's queue or lock.
  if (!(await ownsIntake(patientId, intakeId))) return undefined;

  return exclusive(intakeId, () => runTurn(patientId, intakeId, input, events));
}

/** What the model's `asking` may name; anything else is logged as "other". */
const askableKeys: readonly string[] = [...allQuestions, "follow_up", "none"];

/** A turn of an open intake: everything the reply is made from. */
type OpenTurn = {
  patientId: string;
  intake: IntakeRow;
  language: Language;
  turns: readonly Turn[];
  /** The facts with this turn's Done and take-back applied; saved only with a question's reply. */
  facts: Facts;
};

type Scheduled = { say: string; action: Action };

type Draft = { answer: Awaited<ReturnType<typeof nextReply>>; specialties: Specialty[] };

/**
 * A turn's path, by the intake's stage: a closed intake answers its standing
 * action and takes nothing; an open one saves the patient's words, then drafts
 * the reply (scheduling once the times are offered, else the question that is
 * due) while both emergency checks run, and an emergency drops the draft.
 */
async function runTurn(
  patientId: string,
  intakeId: string,
  input: TurnInput,
  events: TurnEvents,
): Promise<TurnResult | Refused | undefined> {
  const intake = await findIntake(patientId, intakeId);

  if (!intake) return undefined;

  const { stage } = intake;
  const language = input.language ?? intake.language;

  // Over a limit: refused before any model call, and before the stream starts.
  const refused =
    isOpen(stage) &&
    refuseTurn({
      text: input.text,
      continues: input.continues ? intake.lastPatientChars : undefined,
      patientTurns: intake.patientTurns,
    });

  if (refused) {
    console.warn(`intake ${intakeId} turn refused: ${refused} (${intake.patientTurns} turns)`);

    return { refused, say: limitLines[refused][language] };
  }

  events.started?.();

  if (!isOpen(stage)) return { say: "", facts: intake.facts, action: standingAction[stage] };

  if (language !== intake.language) await setLanguage(intakeId, language);
  let said = input.text;
  let known = intake.facts;

  if (input.continues) {
    const continued = await continueTurn(intakeId, input.text);

    said = continued.said;
    // What the reply taken back asked was never heard: it is due again.
    known = takeBack(known, continued.dropped, stage === "offered");
  } else {
    countContinued(intakeId, undefined);
    await addTurn(intakeId, "patient", input.text);
  }

  const turns = await listTurns(intakeId);

  // Done counts only when the body picture really has a mark (`marks.ts`); no query without it.
  const marked = await confirmMarked(input.marked, {
    count: () => markCount(intakeId),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });

  const facts = marked ? withBodyMap(known, "mark") : known;
  const turn: OpenTurn = { patientId, intake, language, turns, facts };
  // An emergency the phrase list already sees shows nothing before the 112 line.
  const urgent = mentionsEmergency(said);

  switch (stage) {
    case "offered":
      return unlessEmergency(turn, urgent, schedulingTurn(turn), async (scheduled) => {
        await addTurn(intakeId, "agent", scheduled.say);

        return { say: scheduled.say, facts, action: scheduled.action };
      });
    case "asking":
      return unlessEmergency(
        turn,
        urgent,
        draftReply(turn, urgent ? undefined : events.text),
        (draft) => saveReply(turn, draft),
      );
  }
}

/**
 * The draft is started before the checks and dropped if either fires: the
 * phrase list (`urgent`) or the model's yes/no. Only then is the intake an
 * emergency; otherwise `save` writes the reply.
 */
async function unlessEmergency<Drafted>(
  { intake, language, turns, facts }: OpenTurn,
  urgent: boolean,
  draft: Promise<Drafted>,
  save: (drafted: Drafted) => Promise<TurnResult>,
): Promise<TurnResult> {
  // A rejected draft must not go unhandled while the checks run.
  draft.catch(() => {});

  if (!urgent && !(await modelSeesEmergency(turns))) return save(await draft);

  // Only an open intake without an appointment becomes an emergency; a booking that got there
  // first keeps its appointment and the intake stays completed. The patient hears the 112 line
  // either way.
  if (!(await markEmergency(intake.id))) {
    console.warn(`intake ${intake.id} emergency after it was closed: stays closed`);
  }

  await addTurn(intake.id, "agent", lines.emergency[language]);

  return { say: lines.emergency[language], facts, action: "emergency" };
}

/**
 * The model's next line before the times; nothing is written, so an emergency
 * can still drop it. With `text` (a streamed turn) a line is shown early, but
 * only one that will most likely stand, and each new line is passed on once.
 */
async function draftReply(turn: OpenTurn, text?: (line: string) => void): Promise<Draft> {
  const { intake, language, turns, facts } = turn;
  let last = "";

  const send = (line: string | undefined) => {
    if (!line || line === last) return;
    last = line;
    text?.(line);
  };

  const early = text ? earlyLine(flowState(turn, facts, [], onFile(intake.basics))) : undefined;

  if (early && "line" in early) send(early.line);

  const watch =
    early && "expect" in early
      ? (partial: PartialTurn) => send(provisionalLine(partial, early, language))
      : undefined;

  const specialties = await listSpecialties(intake.clinicId, language);

  const answer = await nextReply(
    {
      language,
      clinic: intake.clinicName,
      turns,
      facts,
      specialties,
      onFile: onFile(intake.basics),
    },
    watch,
  );

  return { answer, specialties };
}

function flowState(
  { language, turns }: OpenTurn,
  facts: Facts,
  specialties: readonly string[],
  basics: OnFile,
): FlowState {
  const patientTurns = turns.filter((turn) => turn.role === "patient").length;

  return { language, facts, patientTurns, specialties, onFile: basics };
}

/**
 * The drafted line, for `takeTurn` and the second close of the body picture:
 * its basics checked and saved to the patient row, then settled by the flow's
 * rules and saved with the facts.
 */
async function saveReply(turn: OpenTurn, { answer, specialties }: Draft): Promise<TurnResult> {
  const { patientId, intake } = turn;
  const checked = checkBasics(answer.basics, dateIn(intake.timeZone));
  const basics = mergeBasics(intake.basics, checked.basics);

  if (basicsChanged(intake.basics, basics)) await saveBasics(patientId, basics);

  const merged = mergeFacts(turn.facts, answer.facts);
  // An age is kept only while the row has no date of birth; it is never turned into one.
  const age = basics.dateOfBirth ? undefined : (checked.age ?? merged.age);
  const keys = specialties.map((each) => each.key);
  const settled = settle(answer, flowState(turn, { ...merged, age }, keys, onFile(basics)));

  await saveFacts(intake.id, settled.facts);

  if (settled.line) {
    // How often the model's own question is kept (the fixed line is the fallback).
    const key = settled.facts.asked?.at(-1);

    console.info(
      `intake ${intake.id} question ${key}: ${settled.line} (model asked ${knownKey(answer.asking, askableKeys)})`,
    );
  }

  if (settled.specialty) await setSpecialty(intake.id, intake.clinicId, settled.specialty);
  await addTurn(intake.id, "agent", settled.say);

  return { say: settled.say, facts: settled.facts, action: settled.action };
}

/**
 * The patient closed the body picture without a pin. The first time the
 * agent asks once more in one short line; after that it counts as "can't
 * show it", and the conversation goes on without the picture.
 */
export async function skipBodyMap(
  patientId: string,
  intakeId: string,
  language?: Language,
): Promise<TurnResult | Busy | undefined> {
  if (!(await ownsIntake(patientId, intakeId))) return undefined;

  return exclusive(intakeId, () => runBodySkipped(patientId, intakeId, language));
}

async function runBodySkipped(
  patientId: string,
  intakeId: string,
  language?: Language,
): Promise<TurnResult | undefined> {
  const intake = await findIntake(patientId, intakeId);

  if (!intake) return undefined;

  const spoken = language ?? intake.language;

  if (intake.stage !== "asking") {
    return { say: "", facts: intake.facts, action: standingAction[intake.stage] };
  }

  const again = bodyMapSkipped(intake.facts, spoken);

  if (again) {
    await saveFacts(intakeId, again.facts);
    await addTurn(intakeId, "agent", again.say);

    return { say: again.say, facts: again.facts, action: again.action };
  }

  if (bodyMapOf(intake.facts) !== "reasked") {
    return { say: "", facts: intake.facts, action: "none" };
  }

  // The second close without a pin: carry on as if they said they can't show it.
  const turn: OpenTurn = {
    patientId,
    intake,
    language: spoken,
    turns: await listTurns(intakeId),
    facts: withBodyMap(intake.facts, "give_up"),
  };

  return saveReply(turn, await draftReply(turn));
}

/**
 * The patient's own finish: close the intake at once; the report follows after
 * the response. It waits for a turn still being saved, so the report reads the
 * whole conversation and no reply lands after the close.
 */
export async function finishIntake(patientId: string, intakeId: string): Promise<boolean | Busy> {
  if (!(await ownsIntake(patientId, intakeId))) return false;

  return exclusive(intakeId, () => runFinish(patientId, intakeId));
}

async function runFinish(patientId: string, intakeId: string): Promise<boolean> {
  const intake = await findIntake(patientId, intakeId);

  if (!intake) return false;

  // An emergency is never closed, and a written report is kept.
  if (nextStage(intake.stage, "close") === undefined || intake.hasReport) return true;

  await closeAndReport(intakeId);

  return true;
}
