import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addDays,
  askedMonday,
  isDay,
  lanes,
  mondayOf,
  visibleSpan,
  weekDays,
  weekdayOf,
  zoned,
} from "./week.ts";

test("weeks start on Monday, across months and years", () => {
  assert.equal(mondayOf("2026-11-28"), "2026-11-23");
  assert.equal(mondayOf("2026-11-23"), "2026-11-23");
  assert.equal(mondayOf("2026-11-29"), "2026-11-23");
  assert.equal(mondayOf("2027-01-01"), "2026-12-28");
  assert.equal(weekdayOf("2026-11-29"), 7);
  assert.deepEqual(weekDays("2026-12-28").slice(3, 5), ["2026-12-31", "2027-01-01"]);
  assert.equal(addDays("2026-03-29", 1), "2026-03-30");
});

test("an instant is placed in the clinic's zone, whatever the browser's is", () => {
  // 08:20 UTC is 09:20 in Berlin in winter and 10:20 in summer.
  assert.deepEqual(zoned("2026-11-25T08:20:00Z", "Europe/Berlin"), {
    day: "2026-11-25",
    minutes: 9 * 60 + 20,
  });
  assert.deepEqual(zoned("2026-07-01T08:20:00Z", "Europe/Berlin").minutes, 10 * 60 + 20);
  // Late evening in New York is the next day in Berlin.
  assert.equal(zoned("2026-11-25T23:30:00Z", "Europe/Berlin").day, "2026-11-26");
});

test("the grid spans the shown days' opening hours, widened to whole hours by appointments", () => {
  const hours = [
    { weekday: 1, starts: "08:00", ends: "18:00" },
    { weekday: 6, starts: "09:00", ends: "13:00" },
  ];

  assert.deepEqual(visibleSpan(weekDays("2026-11-23"), hours, []), { start: 480, end: 1080 });
  // Saturday alone: nine to one.
  assert.deepEqual(visibleSpan(["2026-11-28"], hours, []), { start: 540, end: 780 });
  // An appointment at 18:30 to 18:50 widens it to 19:00.
  assert.deepEqual(visibleSpan(["2026-11-23"], hours, [{ start: 1110, end: 1130 }]), {
    start: 480,
    end: 1140,
  });
  // A day with no hours and nothing booked: eight to six.
  assert.deepEqual(visibleSpan(["2026-11-29"], hours, []), { start: 480, end: 1080 });
});

test("overlapping appointments go side by side; others keep the full width", () => {
  const placed = lanes([
    { id: "a", start: 540, end: 560 },
    { id: "b", start: 540, end: 560 },
    { id: "c", start: 550, end: 570 },
    { id: "d", start: 600, end: 620 },
  ]);

  const of = (id: string) => placed.find((p) => p.item.id === id);

  assert.deepEqual([of("a")?.lane, of("b")?.lane, of("c")?.lane], [0, 1, 2]);
  assert.deepEqual([of("a")?.lanes, of("c")?.lanes], [3, 3]);
  assert.deepEqual([of("d")?.lane, of("d")?.lanes], [0, 1]);
});

test("a lane freed in a group is used again", () => {
  const placed = lanes([
    { id: "a", start: 540, end: 560 },
    { id: "b", start: 550, end: 600 },
    { id: "c", start: 560, end: 580 },
  ]);

  assert.deepEqual(
    placed.map((p) => [p.item.id, p.lane, p.lanes]),
    [
      ["a", 0, 2],
      ["b", 1, 2],
      ["c", 0, 2],
    ],
  );
});

test("a ?week= that is not a real date falls back to this week", () => {
  const today = "2026-11-29";

  assert.equal(askedMonday("2026-12-02", today), "2026-11-30");
  assert.equal(askedMonday(null, today), "2026-11-23");

  for (const bad of [
    "",
    "2026-13-45",
    "2026-02-31",
    "2026-00-10",
    "2026-1-5",
    "x",
    "2026-11-29T00",
  ]) {
    assert.equal(askedMonday(bad, today), "2026-11-23", bad);
  }

  // Out of range: the week of 31 Dec 9999 would end in year 10000, which `YYYY-MM-DD` can't hold.
  for (const far of ["9999-12-31", "9999-12-27", "0001-01-01", "1969-12-31", "2101-01-01"]) {
    assert.equal(askedMonday(far, today), "2026-11-23", far);
  }

  assert.equal(askedMonday("1970-01-01", today), "1969-12-29");
  assert.equal(askedMonday("2100-12-31", today), "2100-12-27");

  assert.equal(isDay("2028-02-29"), true);
  assert.equal(isDay("2027-02-29"), false);
});
