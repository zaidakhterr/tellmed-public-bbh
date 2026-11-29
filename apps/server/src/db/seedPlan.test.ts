import assert from "node:assert/strict";
import { test } from "node:test";
import { offerFor } from "../booking/preference.ts";
import { freeSlots, zonedInstant } from "../booking/slots.ts";
import { caseIntake, casePins, cases, casesFor, knownSpot } from "./seedCases.ts";
import {
  assignPatients,
  caseOf,
  dayCounts,
  fullDay,
  hasIntake,
  minutesOf,
  type PlanDoctor,
  type Planned,
  planAppointments,
  planDays,
  seedPools,
  slotMinutes,
} from "./seedPlan.ts";

// The seed's four doctors and their hours (seed.ts).
const weekdays = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, starts: "08:00", ends: "18:00" }));
const weekend = [6, 7].map((weekday) => ({ weekday, starts: "09:00", ends: "13:00" }));

const doctors: PlanDoctor[] = [
  { id: "brandt", specialty: "general", hours: [...weekdays, ...weekend] },
  { id: "keller", specialty: "general", hours: weekdays },
  { id: "demir", specialty: "orthopaedics", hours: weekdays },
  { id: "winter", specialty: "cardiology", hours: weekdays },
];

// A Sunday, a Monday and a Wednesday: the plan must hold whatever day the seed runs.
const runDays = ["2026-11-29", "2026-11-30", "2026-12-02"];

function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
}

function byDoctorDay(planned: readonly Planned[]): Map<string, Planned[]> {
  const groups = new Map<string, Planned[]>();

  for (const a of planned) {
    const key = `${a.doctorId} ${a.day}`;

    groups.set(key, [...(groups.get(key) ?? []), a]);
  }

  return groups;
}

test("the plan covers five working days before the run and ten after", () => {
  for (const today of runDays) {
    const days = planDays(today);
    const working = days.filter((d) => d.weekday <= 5);

    assert.equal(working.filter((d) => d.day < today).length, 5, today);
    assert.equal(working.filter((d) => d.day > today).length, 10, today);
    assert.equal(days[0]?.weekday !== undefined && days[0].weekday <= 5, true, today);
  }
});

test("the same day gives the same calendar, ids included", () => {
  for (const today of runDays) {
    assert.deepEqual(planAppointments(today, doctors, []), planAppointments(today, doctors, []));
  }
});

test("no doctor has two at once, and nothing lies outside the hours or in the lunch gap", () => {
  for (const today of runDays) {
    const planned = planAppointments(today, doctors, []);

    assert.equal(new Set(planned.map((a) => a.n)).size, planned.length, "ids are unique");

    for (const [key, list] of byDoctorDay(planned)) {
      const starts = list.map((a) => a.minutes).toSorted((a, b) => a - b);

      for (const [index, at] of starts.entries()) {
        const next = starts[index + 1];

        if (next !== undefined) assert.ok(next - at >= slotMinutes, `${key} overlaps`);
      }
    }

    for (const a of planned) {
      const weekday = weekdayOf(a.day);
      const doctor = doctors.find((d) => d.id === a.doctorId);
      const open = doctor?.hours.find((h) => h.weekday === weekday);

      assert.ok(open, `${a.doctorId} works on ${a.day}`);
      assert.ok(a.minutes >= minutesOf(open?.starts ?? "00:00"));
      assert.ok(a.minutes + slotMinutes <= minutesOf(open?.ends ?? "00:00"));

      if (weekday <= 5) assert.ok(a.minutes < 12 * 60 + 20 || a.minutes >= 13 * 60 + 40, "lunch");
    }
  }
});

test("a full weekday has 18 to 26, each doctor 3 to 7, the weekend 2 or 3, and week two thins", () => {
  for (const today of runDays) {
    const planned = planAppointments(today, doctors, []);

    for (const day of planDays(today)) {
      const counts = dayCounts(day, doctors);
      const total = counts.reduce((sum, c) => sum + c, 0);
      const placed = planned.filter((a) => a.day === day.day).length;

      assert.equal(placed, total, `${day.day} places what it counts`);

      if (day.weekday > 5) {
        assert.ok(total >= 2 && total <= 3, `${day.day} weekend ${total}`);
      } else if (day.workday <= 4) {
        assert.ok(total >= fullDay.min && total <= fullDay.max, `${day.day} has ${total}`);

        for (const c of counts) assert.ok(c >= 3 && c <= 7, `${day.day} doctor ${c}`);

        // One doctor has a lighter day.
        assert.ok(Math.min(...counts) <= 4, `${day.day} has a lighter doctor`);
      } else if (day.workday >= 7) {
        assert.ok(total < fullDay.min, `${day.day} in week two has ${total}`);
      }
    }

    assert.ok(planned.length >= 200 && planned.length <= 280, `${today}: ${planned.length}`);
  }
});

test("mornings are busier than afternoons", () => {
  const planned = planAppointments(runDays[0] ?? "", doctors, []);
  const morning = planned.filter((a) => a.minutes < 12 * 60).length;

  assert.ok(morning > planned.length - morning, `${morning} of ${planned.length} in the morning`);
});

test("a taken slot is placed around and counts towards the doctor's day", () => {
  const today = "2026-11-29";
  const free = planAppointments(today, doctors, []);
  const first = free.find((a) => a.doctorId === "keller" && a.day === "2026-12-01");

  assert.ok(first);

  const taken = [
    { doctorId: "keller", day: first.day, from: first.minutes, to: first.minutes + 20 },
  ];

  const around = planAppointments(today, doctors, taken);
  const kellerDay = around.filter((a) => a.doctorId === "keller" && a.day === first.day);
  const before = free.filter((a) => a.doctorId === "keller" && a.day === first.day);

  assert.ok(!kellerDay.some((a) => a.minutes === first.minutes), "the taken slot stays free");
  assert.equal(kellerDay.length, before.length - 1, "the booking counts towards the day");
});

test("every specialty still gets five offers starting the next working morning", () => {
  for (const today of runDays) {
    const planned = planAppointments(today, doctors, []);

    const now = zonedInstant(
      {
        year: Number(today.slice(0, 4)),
        month: Number(today.slice(5, 7)),
        day: Number(today.slice(8, 10)),
      },
      7 * 60,
      "Europe/Berlin",
    );

    for (const specialty of ["general", "orthopaedics", "cardiology"] as const) {
      const slots = doctors
        .filter((d) => d.specialty === specialty)
        .flatMap((doctor) => {
          const busy = [];

          for (const a of planned) {
            if (a.doctorId !== doctor.id) continue;

            const date = {
              year: Number(a.day.slice(0, 4)),
              month: Number(a.day.slice(5, 7)),
              day: Number(a.day.slice(8, 10)),
            };

            busy.push({
              startsAt: zonedInstant(date, a.minutes, "Europe/Berlin"),
              endsAt: zonedInstant(date, a.minutes + slotMinutes, "Europe/Berlin"),
            });
          }

          return freeSlots({
            hours: doctor.hours,
            slotMinutes,
            busy,
            now,
            timeZone: "Europe/Berlin",
            days: 21,
          }).map((startsAt) => ({ doctorId: doctor.id, startsAt }));
        });

      const soon = slots.filter((s) => s.startsAt.getTime() < now.getTime() + 3 * 24 * 3600_000);

      assert.equal(offerFor(slots, {}, "Europe/Berlin").slots.length, 5, `${today} ${specialty}`);
      assert.ok(soon.length >= 10, `${today} ${specialty}: ${soon.length} free in three days`);
    }
  }
});

test("patients come in turn: never twice in one week, a return visit with another case", () => {
  const pools = seedPools();

  for (const today of runDays) {
    const planned = planAppointments(today, doctors, []);
    const visits = assignPatients(planned, doctors, pools);
    const days = new Map<number, string[]>();

    assert.equal(visits.size, planned.length);

    for (const a of planned) {
      const v = visits.get(a.n);

      assert.ok(v);
      days.set(v.patient.n, [...(days.get(v.patient.n) ?? []), a.day]);
    }

    for (const [patient, list] of days) {
      const sorted = list.toSorted();

      for (const [index, day] of sorted.entries()) {
        const next = sorted[index + 1];

        if (next === undefined) continue;

        const gap = (Date.parse(next) - Date.parse(day)) / (24 * 3600_000);

        assert.ok(gap >= 7, `patient ${patient} comes back after ${gap} days`);
      }
    }
  }
});

test("every past appointment has an intake, and about half of the upcoming ones", () => {
  for (const today of runDays) {
    const planned = planAppointments(today, doctors, []);
    const past = planned.filter((a) => a.day <= today);
    const upcoming = planned.filter((a) => a.day > today);
    const share = upcoming.filter((a) => hasIntake(a, today)).length / upcoming.length;

    assert.ok(past.every((a) => hasIntake(a, today)));
    assert.ok(share > 0.35 && share < 0.65, `${today}: ${share}`);
  }
});

test("the patients are distinct, on fictional numbers, of every age", () => {
  const all = Object.values(seedPools()).flat();

  assert.equal(new Set(all.map((p) => p.name)).size, all.length, "names");
  assert.equal(new Set(all.map((p) => p.phone)).size, all.length, "phones");

  for (const p of all) {
    assert.match(p.phone, /^\+493023125\d{3}$/);
    assert.ok(!Number.isNaN(Date.parse(p.born)), p.born);
  }

  const years = all.map((p) => Number(p.born.slice(0, 4)));

  assert.ok(Math.max(...years) >= 2020, "young children");
  assert.ok(Math.min(...years) <= 1940, "people over 80");
});

test("every pool's ages have cases, and every case is complete", () => {
  for (const [specialty, pool] of Object.entries(seedPools())) {
    for (const p of pool) {
      assert.ok(
        casesFor(
          specialty === "general"
            ? "general"
            : specialty === "cardiology"
              ? "cardiology"
              : "orthopaedics",
          p.band,
        ).length > 0,
        `${specialty} ${p.band}`,
      );
    }
  }

  const severities = new Set(cases.map((c) => c.severity));

  for (let level = 1; level <= 9; level++) assert.ok(severities.has(level), `severity ${level}`);
  assert.ok(cases.filter((c) => c.redFlags !== "None").length >= 3, "a few red flags");
  assert.equal(new Set(cases.map((c) => c.key)).size, cases.length);

  for (const c of cases) {
    assert.ok(c.pins.length >= 1 && c.pins.length <= 3, c.key);

    for (const [spot] of c.pins) assert.ok(knownSpot(spot), `${c.key} ${spot}`);

    for (const pin of casePins(c)) assert.ok(pin.x > 0 && pin.x < 1 && pin.y > 0 && pin.y < 1);
  }
});

test("a case's intake follows the app's order, agent first, with quotes said in it", () => {
  const patient = seedPools().general[0];

  assert.ok(patient);

  for (const c of cases) {
    for (let variant = 0; variant < 5; variant++) {
      for (const firstVisit of [true, false]) {
        const intake = caseIntake(c, patient, {
          variant,
          firstVisit,
          clinicName: "Lindenpark Clinic",
        });

        assert.ok(intake.turns.length >= 6 && intake.turns.length <= 14, `${intake.turns.length}`);
        assert.ok(intake.turns[0]?.startsWith("Hello, I'm Tilda"));
        assert.equal(intake.turns[1], c.says);
        assert.ok(intake.turns[2]?.includes("body picture"));

        for (const quote of intake.report.patient_quotes) {
          assert.ok(intake.turns.includes(quote), `${c.key}: ${quote}`);
        }

        assert.equal(intake.report.severity, c.severity);
        assert.ok(
          !intake.turns.some((t) => t.startsWith("Thank you") && t !== intake.turns.at(-1)),
        );
      }
    }
  }
});

test("every case comes up, and a group's first visits don't all share one case", () => {
  const pools = seedPools();
  const planned = planAppointments(runDays[0] ?? "", doctors, []);
  const visits = assignPatients(planned, doctors, pools);
  const used = new Set<string>();
  const firstCases = new Map<string, Set<string>>();

  for (const v of visits.values()) {
    const c = caseOf(v, pools);

    assert.ok(c, `${v.specialty} ${v.patient.band} has a case`);
    assert.ok(c.ages.includes(v.patient.band) && c.specialty === v.specialty, c.key);
    used.add(c.key);

    if (v.visit === 0) {
      const group = `${v.specialty} ${v.patient.band}`;

      firstCases.set(group, (firstCases.get(group) ?? new Set()).add(c.key));
    }
  }

  for (const c of cases) assert.ok(used.has(c.key), `${c.key} is used`);

  for (const [group, keys] of firstCases) {
    const size = Object.values(pools)
      .flat()
      .filter((p) => `${p.band}` === group.split(" ")[1]).length;

    if (size > 1) assert.ok(keys.size > 1, `${group} first visits vary`);
  }
});
