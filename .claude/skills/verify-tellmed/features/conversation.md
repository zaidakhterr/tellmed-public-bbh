# Conversation order

The agent asks the intake questions in a fixed order (what, where, since when, how it feels, how
strong, better or worse, anything else, medicines, allergies), each one once, whether or not the
patient answered it. "Where" is skipped once the spot is marked on the body picture. Once per
intake the agent may ask one follow-up of its own instead of the question that is due. The body
picture is asked for early; the times come only when every question was asked and the spot is
marked, or the patient closed the picture without a pin and then said something other than Done.

## Sub-features

- order: the questions come in the fixed order, medicines and allergies before the times, then
  name, date of birth, height and weight (new patients) before the times
- basics: runs 1 and 2 store "Anna Weber", 1990-03-12, 180 cm, 78 kg on the patient row; run 3
  gives only an age ("I'm 34": no date of birth, `facts.age` 34) and, in English, feet and pounds
- once: no question is asked twice, even after an off-topic answer
- body-gate: no times before the body picture is marked or declined

## How to get to it (user POV)

- `/c/demo`, Call, the phone number, the shown link, on into the intake; then answer the agent
  (see [entry](./entry.md)).

## Driving it with verify.ts

Preconditions: a ready run; Gemini configured.

- `verify.ts drive conversation` (and `--lang de`): three new patients each answer by topic
  (`lib/patient.ts` `converse`). Run 1 answers one thing at a time, run 2 several at once, run 3
  dodges the medicines question and closes the body picture with × once.
- Each run's agent lines are classified by their own words (`topicOf`, on the sentence with the
  question mark), not by the engine's record; a topic seen twice fails the run.

- Evidence: `state.json` `runs` holds every agent line, its topic, the stored facts (`asked`,
  `body_map`) and the patient row's basics. Shots `run-<n>-offered`.

## Gotchas

- `topicOf` is a keyword map; a new phrasing from the model can land on the wrong topic. Read the
  lines in `state.json` before believing a failure.
- The model's own follow-up question has no topic of its own: a follow-up worded like a fixed
  question ("Where does it spread to?") can be read as that topic and fail the run as a repeat.
  Check `said` before calling it a product bug.
- The drive checks that medicines and allergies come before the basics and that no topic repeats;
  the full medical order is unit-tested in `apps/server/src/intake/flow.test.ts`.
- About 45 s per language: three runs of eight to fifteen model turns each.
