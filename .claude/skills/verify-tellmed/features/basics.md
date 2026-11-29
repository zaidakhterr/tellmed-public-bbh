# Patient basics

A new patient is asked, after the medical questions and before the times, for their full name,
their date of birth, and their height and weight (one question), with one short bridge ("Just a
few details for your file."). The answers are saved on the patient row, so the same patient's next
intake asks none of them. A stated age is kept as an age, never turned into a date.

## Sub-features

- basics-asked: the three questions come after the medicines and allergies, before the times
- basics-saved: name, date of birth, height and weight on the `patients` row
- basics-returning: a second intake of the same patient asks none of them

## How to get to it (user POV)

`/c/demo`, phone number, the shown link, Start, then answer the agent. Later, start again from
`/c/demo` with the same phone.

## Driving it with verify.ts

Preconditions: a ready run; Gemini configured; Vonage not configured (the drive posts a made-up
phone number and refuses to run when a text could go out).

- `verify.ts drive basics` (and `--lang de`): a new patient answers by topic (`converse`,
  variant 0: "Anna Weber", 12 March 1990, 1.80 m and 78 kg); the row must read exactly that. The
  first intake is finished through `/api/intake/:id/finish`, `POST /api/patient/intake` opens a
  second one, and its conversation must reach the times with no basics question and no basics key
  in `facts.asked`. Shots `first-offered`, `second-offered`.
- The `conversation` drive's run 3 answers the date of birth with only an age ("I'm 34") and the
  height and weight in feet and pounds (English): no date of birth is stored, `facts.age` is `34`.

## Gotchas

- Questions are classified by `topicOf` on the sentences that ask (every one with a `?`), so
  an echo of the last answer ("No allergies, okay.") doesn't count as asking it.
- About 20 model turns per language.
