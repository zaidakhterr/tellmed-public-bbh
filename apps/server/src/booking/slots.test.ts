import assert from "node:assert/strict";
import { test } from "node:test";
import { freeSlots, minutesOf, spreadOffer, zonedInstant } from "./slots.ts";

const berlin = "Europe/Berlin";

const weekdays = [1, 2, 3, 4, 5].map((weekday) => ({
  weekday,
  starts: "08:00:00",
  ends: "10:00:00",
}));

// Monday 2 Feb 2026, 06:30 in Berlin (winter, UTC+1).
const mondayMorning = new Date("2026-02-02T05:30:00Z");

function iso(dates: readonly Date[]): string[] {
  return dates.map((d) => d.toISOString());
}

test("times parse with or without seconds", () => {
  assert.equal(minutesOf("08:30"), 510);
  assert.equal(minutesOf("16:00:00"), 960);
});

test("08:00 in Berlin is 07:00 UTC in winter and 06:00 UTC in summer", () => {
  assert.equal(
    zonedInstant({ year: 2026, month: 2, day: 2 }, 480, berlin).toISOString(),
    "2026-02-02T07:00:00.000Z",
  );
  assert.equal(
    zonedInstant({ year: 2026, month: 7, day: 6 }, 480, berlin).toISOString(),
    "2026-07-06T06:00:00.000Z",
  );
});

test("slots fill the opening hours on the doctor's grid", () => {
  const slots = freeSlots({
    hours: weekdays,
    slotMinutes: 30,
    busy: [],
    now: mondayMorning,
    timeZone: berlin,
    days: 1,
  });

  assert.deepEqual(iso(slots), [
    "2026-02-02T07:00:00.000Z",
    "2026-02-02T07:30:00.000Z",
    "2026-02-02T08:00:00.000Z",
    "2026-02-02T08:30:00.000Z",
  ]);
});

test("slots start from the next full hour", () => {
  // Friday 08:10 Berlin: the next full hour is 09:00, and Saturday is off.
  const now = new Date("2026-02-06T07:10:00Z");

  const slots = freeSlots({
    hours: weekdays,
    slotMinutes: 30,
    busy: [],
    now,
    timeZone: berlin,
    days: 1,
  });

  assert.deepEqual(iso(slots), ["2026-02-06T08:00:00.000Z", "2026-02-06T08:30:00.000Z"]);
});

test("an existing appointment takes every slot it overlaps", () => {
  const busy = [
    { startsAt: new Date("2026-02-02T07:20:00Z"), endsAt: new Date("2026-02-02T07:40:00Z") },
  ];

  const slots = freeSlots({
    hours: weekdays,
    slotMinutes: 30,
    busy,
    now: mondayMorning,
    timeZone: berlin,
    days: 1,
  });

  assert.deepEqual(iso(slots), ["2026-02-02T08:00:00.000Z", "2026-02-02T08:30:00.000Z"]);
});

test("a day the doctor doesn't work has no slots", () => {
  // Saturday 7 Feb and Sunday 8 Feb are off; Monday 9 Feb opens again.
  const saturday = new Date("2026-02-07T05:00:00Z");

  const slots = freeSlots({
    hours: weekdays,
    slotMinutes: 60,
    busy: [],
    now: saturday,
    timeZone: berlin,
    days: 3,
  });

  assert.deepEqual(iso(slots), ["2026-02-09T07:00:00.000Z", "2026-02-09T08:00:00.000Z"]);
});

test("the clinic's time zone decides the wall clock", () => {
  const slots = freeSlots({
    hours: [{ weekday: 1, starts: "08:00", ends: "09:00" }],
    slotMinutes: 60,
    busy: [],
    now: new Date("2026-02-02T00:00:00Z"),
    timeZone: "America/New_York",
    days: 1,
  });

  assert.deepEqual(iso(slots), ["2026-02-02T13:00:00.000Z"]);
});

test("the offer spreads over days and doctors", () => {
  const every = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    starts: "08:00",
    ends: "16:00",
  }));

  const candidates = ["a", "b"].flatMap((doctorId) =>
    freeSlots({
      hours: every,
      slotMinutes: 20,
      busy: [],
      now: mondayMorning,
      timeZone: berlin,
    }).map((startsAt) => ({
      doctorId,
      startsAt,
    })),
  );

  const offer = spreadOffer(candidates, berlin);
  const days = new Set(offer.map((s) => s.startsAt.toISOString().slice(0, 10)));

  assert.equal(offer.length, 5);
  assert.equal(days.size, 5);
  assert.deepEqual(new Set(offer.map((s) => s.doctorId)), new Set(["a", "b"]));
});

test("the hour the clocks skip has no slots (last Sunday of March in Berlin)", () => {
  // Sunday 29 March 2026: at 02:00 the clocks jump to 03:00.
  const sunday = [{ weekday: 7, starts: "01:00:00", ends: "04:00:00" }];

  const slots = freeSlots({
    hours: sunday,
    slotMinutes: 20,
    busy: [],
    now: new Date("2026-03-28T23:00:00Z"),
    timeZone: berlin,
    days: 1,
  });

  // 01:00 and 01:20 (CET), then 03:00, 03:20 and 03:40 (CEST); 01:40 would end at a 02:00 that
  // doesn't exist, and 02:00 to 02:40 don't exist at all.
  assert.deepEqual(iso(slots), [
    "2026-03-29T00:00:00.000Z",
    "2026-03-29T00:20:00.000Z",
    "2026-03-29T01:00:00.000Z",
    "2026-03-29T01:20:00.000Z",
    "2026-03-29T01:40:00.000Z",
  ]);
});
