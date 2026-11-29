/**
 * Where `pnpm db:seed` puts the demo clinic's calendar, and who comes. Pure, so the rules are
 * tested without a database: from the day it runs, the generator fills five working days before
 * it to ten after (and Dr. Brandt's weekends between), each doctor's day from a fixed pattern,
 * so a re-run on the same day gives the same calendar and a later run the same one moved on.
 * Mornings are busier, nothing starts in the lunch gap, one doctor has a lighter day, the second
 * week thins out, and a slot that is already taken (an earlier seeded row, a real booking) is
 * placed around.
 */
import {
  type AgeBand,
  type Case,
  casesFor,
  type SeedPatient,
  type SpecialtyKey,
} from "./seedCases.ts";

export type PlanHours = { weekday: number; starts: string; ends: string };

export type PlanDoctor = { id: string; specialty: SpecialtyKey; hours: readonly PlanHours[] };

/** A taken stretch of a doctor's day: local date, minutes from midnight. */
export type Taken = { doctorId: string; day: string; from: number; to: number };

export type Planned = {
  /** Number in the seed's id group 9 (appointment) and 5 (its intake); fixed by day and slot. */
  n: number;
  doctorId: string;
  day: string;
  minutes: number;
};

export const slotMinutes = 20;
export const workdaysBefore = 5;
export const workdaysAfter = 10;

/** No appointment starts from 12:20 to 13:40 on a weekday: the lunch gap. */
const lunch = { from: 12 * 60 + 20, to: 13 * 60 + 40 };

/** How full an upcoming working day is, the first one after the seed's day first. */
const ahead = [1, 1, 1, 1, 0.95, 0.6, 0.45, 0.35, 0.25, 0.2];

/** A full weekday's appointments for the whole clinic: at least, at most. */
export const fullDay = { min: 18, max: 26 };

/** A weekday's appointments for one doctor on a full day, and on their lighter day. */
const busyDoctor = [4, 5, 5, 5, 6, 7];
const lightDoctor = [3, 4];

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export type PlanDay = {
  day: string;
  weekday: number;
  /** Working days from the seed's day: negative before, 0 the day itself when a weekday. */
  workday: number;
};

/** `YYYY-MM-DD` plus `days`, and its weekday (1 Monday to 7 Sunday). */
export function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);

  date.setUTCDate(date.getUTCDate() + days);

  return { day: date.toISOString().slice(0, 10), weekday: date.getUTCDay() || 7 };
}

/**
 * Every day from five working days before `today` to ten after; a weekend day counts as the
 * working day before it (it is filled only for doctors who work then).
 */
export function planDays(today: string): PlanDay[] {
  const before: PlanDay[] = [];
  let count = 0;

  for (let offset = -1; count < workdaysBefore; offset--) {
    const { day, weekday } = addDays(today, offset);

    if (weekday <= 5) count++;
    before.unshift({ day, weekday, workday: -count });
  }

  // A weekend day before the first working day is not in the plan.
  while ((before[0]?.weekday ?? 1) > 5) before.shift();

  const self = addDays(today, 0);
  const after: PlanDay[] = [{ ...self, workday: 0 }];

  count = 0;

  for (let offset = 1; count < workdaysAfter; offset++) {
    const { day, weekday } = addDays(today, offset);

    if (weekday <= 5) count++;
    after.push({ day, weekday, workday: count });
  }

  return [...before, ...after];
}

/** A small seeded generator (mulberry32): the same key gives the same numbers on every run. */
function generator(key: number): () => number {
  let state = key >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], random: () => number): T {
  // SAFETY: the index is below the length, and callers pass non-empty lists.
  return items[Math.floor(random() * items.length)] as T;
}

/**
 * How many appointments each doctor has on a day, the doctors in `doctors` order. A weekday
 * gives every working doctor 4 to 7 and one (in turn) a lighter 3 or 4, at least `fullDay.min`
 * in all; a later working day is thinned by `ahead`; a weekend day gives 2 or 3.
 */
export function dayCounts(day: PlanDay, doctors: readonly PlanDoctor[]): number[] {
  const random = generator(9001 + day.workday * 31 + day.weekday);
  const works = doctors.map((d) => d.hours.some((h) => h.weekday === day.weekday));

  if (day.weekday > 5) return works.map((on) => (on ? 2 + Math.floor(random() * 2) : 0));

  const lighter = (((day.workday % doctors.length) + doctors.length) % doctors.length) | 0;

  const counts = works.map((on, index) => {
    if (!on) return 0;

    return pick(index === lighter ? lightDoctor : busyDoctor, random);
  });

  // A full day has at least `fullDay.min`: the quietest busy doctor takes one more.
  while (counts.reduce((sum, c) => sum + c, 0) < fullDay.min) {
    let quietest = -1;

    for (const [index, c] of counts.entries()) {
      if (index === lighter || !works[index]) continue;

      if (quietest < 0 || c < (counts[quietest] ?? 0)) quietest = index;
    }

    if (quietest < 0) break;
    counts[quietest] = (counts[quietest] ?? 0) + 1;
  }

  const thinning = day.workday > 0 ? (ahead[day.workday - 1] ?? 0.25) : 1;

  return counts.map((c) => (c === 0 ? 0 : Math.max(1, Math.round(c * thinning))));
}

/** The 20-minute starts of a doctor's day that the seed may use, with how likely each is. */
function candidates(
  hours: readonly PlanHours[],
  weekday: number,
): { at: number; weight: number }[] {
  const out: { at: number; weight: number }[] = [];

  for (const h of hours) {
    if (h.weekday !== weekday) continue;

    for (let at = minutesOf(h.starts); at + slotMinutes <= minutesOf(h.ends); at += slotMinutes) {
      if (weekday <= 5 && at >= lunch.from && at < lunch.to) continue;
      // Mornings are busiest, the last hour quietest.
      out.push({ at, weight: at < 12 * 60 ? 3 : at < 16 * 60 + 40 ? 1.6 : 1 });
    }
  }

  return out;
}

const overlaps = (t: Taken, from: number) => t.from < from + slotMinutes && t.to > from;

/**
 * The seed's appointments: per doctor and day the count `dayCounts` names, less what is already
 * taken that day, on free starts drawn by weight (so a few land back to back). Taken stretches
 * are never used. Ordered by day, doctor and time; `n` is fixed by the day's place in the plan,
 * the doctor and the slot's order.
 */
export function planAppointments(
  today: string,
  doctors: readonly PlanDoctor[],
  taken: readonly Taken[],
): Planned[] {
  const planned: Planned[] = [];

  for (const [dayIndex, day] of planDays(today).entries()) {
    const counts = dayCounts(day, doctors);

    for (const [doctorIndex, doctor] of doctors.entries()) {
      const busy = taken.filter((t) => t.doctorId === doctor.id && t.day === day.day);

      const free = candidates(doctor.hours, day.weekday).filter(
        (slot) => !busy.some((t) => overlaps(t, slot.at)),
      );

      const want = Math.max(0, (counts[doctorIndex] ?? 0) - busy.length);
      const random = generator(17 + dayIndex * 97 + doctorIndex * 13 + day.workday * 7919);
      const chosen: number[] = [];

      while (chosen.length < want && free.length > 0) {
        const total = free.reduce((sum, slot) => sum + slot.weight, 0);
        let roll = random() * total;
        let index = 0;

        while (index < free.length - 1 && roll >= (free[index]?.weight ?? 0)) {
          roll -= free[index]?.weight ?? 0;
          index++;
        }

        const [slot] = free.splice(index, 1);

        if (slot) chosen.push(slot.at);
      }

      chosen.sort((a, b) => a - b);

      for (const [slotIndex, minutes] of chosen.entries()) {
        planned.push({
          n: 100_000 + dayIndex * 200 + doctorIndex * 40 + slotIndex,
          doctorId: doctor.id,
          day: day.day,
          minutes,
        });
      }
    }
  }

  return planned;
}

/** The patients who fill the calendar, by the specialty they see. */
export type Pools = Record<SpecialtyKey, readonly SeedPatient[]>;

export type Visit = { patient: SeedPatient; visit: number; specialty: SpecialtyKey };

/**
 * Who comes to each planned appointment: the patients of the doctor's specialty in turn, in time
 * order, so a returning patient's visits lie about a week or more apart; `visit` counts from 0.
 */
export function assignPatients(
  planned: readonly Planned[],
  doctors: readonly PlanDoctor[],
  pools: Pools,
): Map<number, Visit> {
  const specialtyOf = new Map(doctors.map((d) => [d.id, d.specialty]));
  const seen = new Map<SpecialtyKey, number>();
  const visits = new Map<number, Visit>();

  const ordered = planned.toSorted(
    (a, b) => a.day.localeCompare(b.day) || a.minutes - b.minutes || a.n - b.n,
  );

  for (const a of ordered) {
    const specialty = specialtyOf.get(a.doctorId) ?? "general";
    const pool = pools[specialty];
    const index = seen.get(specialty) ?? 0;
    const patient = pool[index % pool.length];

    seen.set(specialty, index + 1);

    if (patient) visits.set(a.n, { patient, visit: Math.floor(index / pool.length), specialty });
  }

  return visits;
}

/**
 * The case a visit comes with: the patients of one specialty and age take that group's cases
 * in turn (so a group's first visits differ), and a return visit moves three cases on.
 */
export function caseOf(v: Visit, pools: Pools): Case | undefined {
  const options = casesFor(v.specialty, v.patient.band);
  let position = 0;

  for (const p of pools[v.specialty]) {
    if (p.n === v.patient.n) break;

    if (p.band === v.patient.band) position++;
  }

  return options[(position + v.visit * 3) % options.length];
}

/**
 * Whether a planned appointment comes with a finished intake: every one up to the seed's day
 * (the past is documented), and about half of the later ones; the rest were booked by phone.
 */
export function hasIntake(a: Planned, today: string): boolean {
  if (a.day <= today) return true;

  return (a.n * 7 + Number(a.day.slice(8, 10))) % 2 === 0;
}

// The patients: Berlin names, German and from elsewhere, built from fixed lists so the seed
// holds 140 people without 140 literals. All fictional.
const firstNames: Record<AgeBand, readonly string[]> = {
  child: [
    "Mia",
    "Noah",
    "Emil",
    "Lina",
    "Ben",
    "Elif",
    "Leon",
    "Mila",
    "Finn",
    "Matteo",
    "Zeynep",
    "Oskar",
    "Ida",
    "Amir",
    "Frieda",
  ],
  adult: [
    "Anna",
    "Lukas",
    "Fatma",
    "Daniel",
    "Sophie",
    "Marco",
    "Nina",
    "Ahmet",
    "Laura",
    "Jan",
    "Olga",
    "Tim",
    "Priya",
    "Stefan",
    "Chiara",
    "Murat",
    "Sarah",
    "Piotr",
    "Katharina",
    "David",
    "Ines",
    "Kemal",
    "Julian",
    "Amira",
    "Florian",
    "Agnieszka",
    "Moritz",
    "Leyla",
    "Sebastian",
    "Tanja",
    "Omar",
    "Mareike",
    "Tomás",
    "Hanna",
    "Raphael",
    "Svetlana",
  ],
  senior: [
    "Gisela",
    "Horst",
    "Ursula",
    "Dieter",
    "Renate",
    "Wolfgang",
    "Hildegard",
    "Manfred",
    "Ingrid",
    "Günter",
    "Elfriede",
    "Klaus",
    "Brigitte",
    "Rolf",
    "Zofia",
    "Hüseyin",
    "Marianne",
    "Gerhard",
    "Edith",
    "Dragan",
    "Waltraud",
    "Heinz",
  ],
};

const surnames = [
  "Schneider",
  "Meyer",
  "Weber",
  "Schmidt",
  "Öztürk",
  "Nowak",
  "Kowalski",
  "Richter",
  "Wolf",
  "Schäfer",
  "Koch",
  "Bauer",
  "Klein",
  "Zimmermann",
  "Lehmann",
  "Krause",
  "Hartmann",
  "Lange",
  "Werner",
  "Schmitz",
  "Çelik",
  "Şahin",
  "Rossi",
  "Nguyen",
  "Popescu",
  "Petrović",
  "Aydın",
  "Haddad",
  "Jansen",
  "Peters",
  "Möller",
  "Schulte",
  "Friedrich",
  "König",
  "Albrecht",
  "Berger",
  "Kühn",
  "Pohl",
  "Engel",
  "Horn",
  "Sommer",
  "Haas",
  "Graf",
  "Jung",
  "Hahn",
  "Garcia",
  "Novak",
  "Lindqvist",
  "O'Brien",
  "Mendes",
  "Tran",
  "Khan",
  "Yıldız",
  "Ferreira",
  "Dąbrowski",
  "Morel",
];

/** How many patients of each age each specialty's pool holds. */
const poolBands: Record<SpecialtyKey, Record<AgeBand, number>> = {
  general: { child: 16, adult: 38, senior: 18 },
  orthopaedics: { child: 4, adult: 18, senior: 12 },
  cardiology: { child: 0, adult: 14, senior: 20 },
};

/** The first patient number of the generated ones (group 4); 1 to 18 are the original seed's. */
export const firstPatient = 100;

/**
 * The generated patients, pool by pool: names from the lists, a birth date by age (children
 * 4 to 13, adults 22 to 64, people 66 to 90), height and weight for adults, and a phone from
 * the range Germany keeps for fiction (030 23125 100 on), one number per patient.
 */
export function seedPools(): Pools {
  const pools: Pools = { general: [], orthopaedics: [], cardiology: [] };
  const all: SeedPatient[] = [];

  const used = new Map<AgeBand, number>([
    ["child", 0],
    ["adult", 0],
    ["senior", 0],
  ]);

  for (const specialty of ["general", "orthopaedics", "cardiology"] as const) {
    const pool: SeedPatient[] = [];
    const bands = poolBands[specialty];
    // Interleave the ages, so each stretch of the calendar has young and old.
    const order: AgeBand[] = [];
    const left = { ...bands };

    while (left.child + left.adult + left.senior > 0) {
      for (const band of ["adult", "senior", "child", "adult"] as const) {
        if (left[band] > 0) {
          order.push(band);
          left[band]--;
        }
      }
    }

    for (const band of order) {
      const k = used.get(band) ?? 0;
      const i = all.length;
      const n = firstPatient + i;
      const first = firstNames[band][k % firstNames[band].length] ?? "Alex";
      const last = surnames[(i * 23 + 5) % surnames.length] ?? "Weber";
      const month = String(1 + ((k * 5 + i) % 12)).padStart(2, "0");
      const day = String(1 + ((k * 11 + i * 3) % 28)).padStart(2, "0");

      const year =
        band === "child"
          ? 2013 + ((k * 3) % 10)
          : band === "adult"
            ? 1962 + ((k * 7) % 43)
            : 1936 + ((k * 5) % 25);

      const heightCm = band === "child" ? null : 156 + ((k * 7 + i) % 36);
      const weightKg = heightCm === null ? null : heightCm - 100 + ((k * 11 + i) % 25) - 8;

      used.set(band, k + 1);

      const patient: SeedPatient = {
        n,
        name: `${first} ${last}`,
        phone: `+493023125${String(n).padStart(3, "0")}`,
        born: `${year}-${month}-${day}`,
        band,
        heightCm,
        weightKg,
      };

      pool.push(patient);
      all.push(patient);
    }

    pools[specialty] = pool;
  }

  return pools;
}
