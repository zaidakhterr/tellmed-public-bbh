import assert from "node:assert/strict";
import { test } from "node:test";
import { describe, offerFor, offerLine, preferenceSchema, withChange } from "./preference.ts";
import { type DoctorSlot, freeSlots, localDate } from "./slots.ts";

const berlin = "Europe/Berlin";

// Monday 2 Feb 2026, 06:30 in Berlin (winter, UTC+1).
const mondayMorning = new Date("2026-02-02T05:30:00Z");

const weekdays = [1, 2, 3, 4, 5].map((weekday) => ({
  weekday,
  starts: "08:00:00",
  ends: "16:00:00",
}));

const candidates: DoctorSlot[] = freeSlots({
  hours: weekdays,
  slotMinutes: 60,
  busy: [],
  now: mondayMorning,
  timeZone: berlin,
  days: 21,
}).map((startsAt) => ({ doctorId: "a", startsAt }));

function hourIn(slot: DoctorSlot): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: berlin,
      hour: "numeric",
      hourCycle: "h23",
    }).format(slot.startsAt),
  );
}

test("after 2 p.m. gives only afternoon slots, matched", () => {
  const offer = offerFor(candidates, { earliestHour: 14 }, berlin);

  assert.equal(offer.matched, true);
  assert.equal(offer.slots.length, 5);
  assert.ok(offer.slots.every((slot) => hourIn(slot) >= 14));
});

test("the morning gives only slots that start before noon", () => {
  const offer = offerFor(candidates, { latestHour: 12 }, berlin);

  assert.ok(offer.slots.every((slot) => hourIn(slot) < 12));
});

test("the evening finds nothing and offers the nearest, the latest of the day", () => {
  const offer = offerFor(candidates, { earliestHour: 17 }, berlin);

  assert.equal(offer.matched, false);
  assert.ok(offer.slots.length > 0);
  assert.ok(
    offer.slots.every((slot) => hourIn(slot) >= 14),
    "within an hour of the closest",
  );
});

test("skipped weekdays and a first date are honoured", () => {
  const notMonday = offerFor(candidates, { skipWeekdays: [1] }, berlin);

  assert.ok(notMonday.slots.every((slot) => localDate(slot.startsAt, berlin).day !== 2));

  const nextWeek = offerFor(candidates, { fromDate: "2026-02-09" }, berlin);

  assert.equal(nextWeek.matched, true);
  assert.ok(nextWeek.slots.every((slot) => slot.startsAt >= new Date("2026-02-08T23:00:00Z")));
});

test("more times go past the last slot shown", () => {
  const first = offerFor(candidates, {}, berlin);
  const last = first.slots.at(-1)?.startsAt.toISOString();
  const more = offerFor(candidates, withChange({}, "more", last), berlin);

  assert.ok(last);
  assert.ok(more.slots.every((slot) => slot.startsAt.toISOString() > last));
});

test("the card's controls keep the day rules and swap the hours", () => {
  const start = { earliestHour: 14, skipWeekdays: [1] };

  assert.deepEqual(withChange(start, "morning"), {
    skipWeekdays: [1],
    fromDate: undefined,
    latestHour: 12,
  });
  assert.deepEqual(withChange(start, "any"), {});
});

test("a broken stored preference reads as no preference", () => {
  const broken = preferenceSchema.parse({ earliestHour: "two", fromDate: 3 });

  assert.equal(broken.earliestHour, undefined);
  assert.equal(broken.fromDate, undefined);
  assert.deepEqual(preferenceSchema.parse(null), {});
});

test("the line says what the card shows, in both languages", () => {
  assert.equal(describe({ earliestHour: 14 }, "en"), "after 2 p.m.");
  assert.equal(describe({ earliestHour: 14 }, "de"), "ab 14 Uhr");
  assert.equal(describe({ skipWeekdays: [1, 5] }, "en"), "not on Monday or Friday");
  assert.equal(
    offerLine({ earliestHour: 14 }, { matched: true, count: 5 }, "en"),
    "Here are times after 2 p.m.",
  );
  assert.equal(
    offerLine({ earliestHour: 17 }, { matched: false, count: 3 }, "en"),
    "I couldn't find a free time after 5 p.m. Here are the nearest ones.",
  );
  assert.equal(
    offerLine({ earliestHour: 17 }, { matched: false, count: 3 }, "de"),
    "Ich habe keinen freien Termin ab 17 Uhr gefunden. Hier sind die nächstliegenden.",
  );
});
