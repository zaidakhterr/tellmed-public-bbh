/**
 * `pnpm db:seed`: the fictional demo clinic `demo`, in English, safe to run again. Rows have
 * fixed ids, so a second run finds its own rows and never touches others: existing rows are kept,
 * while opening hours, staff roles, pins, the completed intakes (facts, report, summary, turns)
 * and the seeded appointments are refreshed (the appointments move to days around the day it
 * runs). A seeded appointment whose slot someone else has booked since is left where it was.
 * On top of the original fifteen, the calendar of a working practice (`seedPlan.ts`, the cases
 * in `seedCases.ts`): from five working days before the run to ten after, 18 to 26 a weekday,
 * thinning out in the second week, about half of the upcoming ones and all past ones with a
 * finished intake. A re-run deletes and writes those again around every other booking.
 * A database seeded before 29 Nov 2026 held a German demo; a re-run brings it to the English one
 * (`seedRules.ts`): the clinic's name and the reception account's name move only while they are
 * exactly what the earlier seed wrote, and the language moves from `de` on that upgrade only.
 * Prints the open intake's id, and with `--links` (or `SEED_PRINT_LINKS=true`) a fresh sign-in
 * link path for each patient: each is a bearer token, so a plain run keeps them out of the log.
 */
import { closeSql, schemaName, type TransactionSql, withSql } from "@tellmed/partners/postgres";
import { createPatientLink, hashPassword } from "../session.ts";
import {
  type Case,
  caseIntake,
  casePins,
  cases,
  type SeedIntake,
  type SeedPatient,
  type SpecialtyKey,
} from "./seedCases.ts";
import {
  assignPatients,
  caseOf,
  hasIntake,
  type PlanDoctor,
  planAppointments,
  planDays,
  seedPools,
  type Taken,
} from "./seedPlan.ts";
import {
  clinicOnReseed,
  clinicSeed,
  earlierReceptionName,
  printsLinks,
  receptionName,
  reseeded,
  seedPassword,
} from "./seedRules.ts";

/** Fixed ids, so a second run finds the rows it made the first time. */
function seedId(group: number, n: number): string {
  return `5eed0000-0000-4000-8000-${String(group).padStart(4, "0")}${String(n).padStart(8, "0")}`;
}

const clinicId = seedId(1, 1);
const generalId = seedId(2, 1);
const everyDayDoctorId = seedId(3, 1);
const staffEmail = "staff@demo.tellmed.example";
const appointmentMinutes = 20;

const specialties = [
  { id: generalId, key: "general", en: "General practice", de: "Allgemeinmedizin" },
  { id: seedId(2, 2), key: "orthopaedics", en: "Orthopaedics", de: "Orthopädie" },
  { id: seedId(2, 3), key: "cardiology", en: "Cardiology", de: "Kardiologie" },
];

type Hours = { weekday: number; starts: string; ends: string };

const weekdays: Hours[] = [1, 2, 3, 4, 5].map((weekday) => ({
  weekday,
  starts: "08:00",
  ends: "18:00",
}));

const weekend: Hours[] = [6, 7].map((weekday) => ({ weekday, starts: "09:00", ends: "13:00" }));
const everyDay = [...weekdays, ...weekend];

const kellerId = seedId(3, 2);
const demirId = seedId(3, 3);
const winterId = seedId(3, 4);

/** Id, name, the account's email, specialty, hours. */
const doctorRows: [string, string, string, SpecialtyKey, Hours[]][] = [
  // Works every day, so the weekend demo has free slots.
  [everyDayDoctorId, "Dr. Miriam Brandt", "brandt@demo.tellmed.example", "general", everyDay],
  [kellerId, "Dr. Jonas Keller", "keller@demo.tellmed.example", "general", weekdays],
  [demirId, "Dr. Aylin Demir", "demir@demo.tellmed.example", "orthopaedics", weekdays],
  [winterId, "Dr. Paul Winter", "winter@demo.tellmed.example", "cardiology", weekdays],
];

const doctors = doctorRows.map(([id, name, email, specialty, hours]) => ({
  id,
  name,
  email,
  specialty,
  hours,
}));

/** The accounts besides the doctors': reception (the original demo login) and one admin. */
const staffAccounts = [
  {
    id: seedId(7, 1),
    email: staffEmail,
    name: receptionName,
    earlierName: earlierReceptionName,
    role: "reception",
  },
  {
    id: seedId(7, 2),
    email: "admin@demo.tellmed.example",
    name: "Katrin Vogel",
    earlierName: "Katrin Vogel",
    role: "admin",
  },
];

// Numbers from the range Germany keeps for fiction (030 23125 xxx).
const patients = [
  { id: seedId(4, 1), phone: "+493023125001", name: "Lena Fischer", born: "1988-04-12" },
  { id: seedId(4, 2), phone: "+493023125002", name: "Tobias Wagner", born: "1975-09-30" },
  { id: seedId(4, 3), phone: "+493023125003", name: "Sara Yilmaz", born: "1996-01-21" },
];

/** Patients who only fill the calendar; they get no sign-in link. */
const calendarPatients = [
  { id: seedId(4, 11), phone: "+493023125011", name: "Mehmet Arslan", born: "1969-03-14" },
  { id: seedId(4, 12), phone: "+493023125012", name: "Hannah Becker", born: "1991-07-08" },
  { id: seedId(4, 13), phone: "+493023125013", name: "Felix Hoffmann", born: "1983-11-02" },
  { id: seedId(4, 14), phone: "+493023125014", name: "Emilia Schulz", born: "2001-05-19" },
  { id: seedId(4, 15), phone: "+493023125015", name: "Karl Neumann", born: "1948-02-27" },
  { id: seedId(4, 16), phone: "+493023125016", name: "Julia Krüger", born: "1979-12-05" },
  { id: seedId(4, 17), phone: "+493023125017", name: "Yusuf Kaya", born: "1987-08-22" },
  { id: seedId(4, 18), phone: "+493023125018", name: "Leonie Braun", born: "1994-06-30" },
];

const completedIntakes = [
  {
    id: seedId(5, 1),
    patientId: seedId(4, 1),
    specialtyId: generalId,
    summary: "Sharp pain in the right knee for three days, since jogging, severity 6/10.",
    facts: { complaint: "Right knee pain", onset: "3 days ago", severity: 6 },
    report: {
      main_complaint: "Pain in the right knee",
      onset_and_course: "Started three days ago after jogging, unchanged since",
      character: "Stabbing, worse when climbing stairs",
      severity: 6,
      better_or_worse_with: "Better at rest and with cooling, worse when climbing stairs",
      other_symptoms: "Slight swelling, no fever",
      history: "No previous knee problems",
      medications: "Ibuprofen 400 mg as needed",
      allergies: "None known",
      red_flags_mentioned: "None",
      patient_quotes: ["It stabs when I go up the stairs."],
    },
    turns: [
      "Hello, what brings you in today?",
      "My right knee has been hurting for three days, since I went jogging.",
      "How would you describe the pain, and how strong is it from 0 to 10?",
      "It stabs when I go up the stairs. About a six.",
      "Okay. Please show me the spot on the body picture.",
      "Here, at the front of the knee, a little to the inside.",
    ],
    pins: [
      {
        id: seedId(6, 1),
        view: "front",
        x: 0.4,
        y: 0.73,
        part: "right-patella",
        layer: "skeleton",
        note: "Inner side, front",
      },
      {
        id: seedId(6, 2),
        view: "front",
        x: 0.4,
        y: 0.68,
        part: "right-vastus-medialis",
        layer: "muscles",
        note: "Above the knee",
      },
    ],
  },
  {
    id: seedId(5, 2),
    patientId: seedId(4, 2),
    specialtyId: generalId,
    summary: "Headaches every afternoon for a week, with a tense neck, severity 4/10.",
    facts: { complaint: "Headache", onset: "a week ago", severity: 4 },
    report: {
      main_complaint: "Headache and neck tension",
      onset_and_course: "For about a week, every afternoon",
      character: "Pressing, pulling from the neck to the forehead",
      severity: 4,
      better_or_worse_with: "Better after walks, worse after long hours at the screen",
      other_symptoms: "Tiredness",
      history: "Occasional tension headaches",
      medications: "None",
      allergies: "Penicillin",
      red_flags_mentioned: "None",
      patient_quotes: ["After working at the computer it really presses."],
    },
    turns: [
      "Hello, what brings you in today?",
      "I've had a headache every afternoon for a week.",
      "Where exactly do you feel the pain?",
      "In my neck and then up to my forehead. After working at the computer it really presses.",
    ],
    pins: [
      {
        id: seedId(6, 3),
        view: "back",
        x: 0.55,
        y: 0.14,
        part: "right-descending-part-of-trapezius",
        layer: "muscles-back",
        note: "Tense",
      },
      {
        id: seedId(6, 4),
        view: "front",
        x: 0.5,
        y: 0.06,
        part: "frontal-bone",
        layer: "skeleton",
        note: "Forehead",
      },
    ],
  },
  {
    id: seedId(5, 11),
    patientId: seedId(4, 11),
    specialtyId: generalId,
    summary: "Dry cough for ten days, worse at night, no fever, severity 3/10.",
    facts: { complaint: "Cough", onset: "10 days ago", severity: 3 },
    report: {
      main_complaint: "Dry cough",
      onset_and_course: "For about ten days, worse at night",
      character: "Dry, tickly cough",
      severity: 3,
      better_or_worse_with: "Better with warm tea, worse when lying down",
      other_symptoms: "Slight burning behind the breastbone when coughing",
      history: "Non-smoker",
      medications: "None",
      allergies: "None known",
      red_flags_mentioned: "None",
      patient_quotes: ["At night my coughing almost wakes me up."],
    },
    turns: [
      "Good day, what brings you in today?",
      "I've been coughing for ten days, mostly at night.",
      "Do you have a fever, or are you coughing anything up?",
      "No, no fever. At night my coughing almost wakes me up.",
    ],
    pins: [
      {
        id: seedId(6, 11),
        view: "front",
        x: 0.5,
        y: 0.235,
        part: "body-of-sternum",
        layer: "skeleton",
        note: "Burns when coughing",
      },
    ],
  },
  {
    id: seedId(5, 12),
    patientId: seedId(4, 15),
    specialtyId: seedId(2, 3),
    summary: "Occasional skipped heartbeats at rest for two weeks, no chest pain.",
    facts: { complaint: "Skipped heartbeats", onset: "two weeks ago", severity: 2 },
    report: {
      main_complaint: "Skipped heartbeats",
      onset_and_course: "For two weeks, several times a day for a few seconds",
      character: "A brief pause, then a strong beat",
      severity: 2,
      better_or_worse_with: "Worse after coffee, better when moving",
      other_symptoms: "No shortness of breath, no dizziness",
      history: "High blood pressure, well controlled",
      medications: "Ramipril 5 mg in the morning",
      allergies: "None known",
      red_flags_mentioned: "None",
      patient_quotes: ["It feels as if my heart stops for a moment."],
    },
    turns: [
      "Good day, what brings you in today?",
      "For two weeks my heart has been skipping a beat now and then.",
      "Do you have any chest pain or shortness of breath with it?",
      "No. It feels as if my heart stops for a moment.",
    ],
    pins: [
      {
        id: seedId(6, 12),
        view: "front",
        x: 0.6,
        y: 0.235,
        part: "left-sternocostal-part-of-pectoralis-major",
        layer: "muscles",
        note: "Left side of the chest",
      },
    ],
  },
  {
    id: seedId(5, 13),
    patientId: seedId(4, 14),
    specialtyId: generalId,
    summary: "Sore throat when swallowing and a mild fever for three days, severity 5/10.",
    facts: { complaint: "Sore throat", onset: "3 days ago", severity: 5 },
    report: {
      main_complaint: "Sore throat when swallowing",
      onset_and_course: "For three days, slowly getting worse",
      character: "Scratchy, burning when swallowing",
      severity: 5,
      better_or_worse_with: "Better with throat lozenges, worse in the morning",
      other_symptoms: "Temperature up to 38.2 °C, tired",
      history: "None",
      medications: "Paracetamol 500 mg as needed",
      allergies: "Pollen",
      red_flags_mentioned: "None",
      patient_quotes: ["Swallowing really hurts."],
    },
    turns: [
      "Hello, what brings you in today?",
      "I've had a sore throat and a bit of a fever for three days.",
      "How strong is the pain from 0 to 10?",
      "About a five. Swallowing really hurts.",
    ],
    pins: [
      {
        id: seedId(6, 13),
        view: "front",
        x: 0.5,
        y: 0.13,
        part: "fourth-cervical-vertebra",
        layer: "skeleton",
        note: "Throat, when swallowing",
      },
    ],
  },
  {
    id: seedId(5, 14),
    patientId: seedId(4, 17),
    specialtyId: seedId(2, 2),
    summary: "Lower back pain for a week since moving house, severity 7/10.",
    facts: { complaint: "Back pain", onset: "a week ago", severity: 7 },
    report: {
      main_complaint: "Lower back pain",
      onset_and_course: "For a week, after heavy lifting while moving house",
      character: "Dragging, stabbing when bending over",
      severity: 7,
      better_or_worse_with: "Better with heat, worse after sitting for a long time",
      other_symptoms: "No numbness in the legs",
      history: "Similar complaints three years ago",
      medications: "Ibuprofen 600 mg twice a day",
      allergies: "None known",
      red_flags_mentioned: "None",
      patient_quotes: ["When I bend over it really shoots in."],
    },
    turns: [
      "Good day, what brings you in today?",
      "My lower back has been hurting since I moved house.",
      "Does the pain spread into your legs, or are they numb?",
      "No, only in my back. When I bend over it really shoots in.",
    ],
    pins: [
      {
        id: seedId(6, 14),
        view: "back",
        x: 0.5,
        y: 0.4,
        part: "fourth-lumbar-vertebra",
        layer: "skeleton-back",
        note: "Low, on both sides",
      },
    ],
  },
];

/**
 * The calendar: about fifteen appointments over this week and next, as days from the day the
 * seed runs, at times on the doctors' 20-minute grid. A day the doctor doesn't work (or a time
 * outside their hours) moves on to the next day that fits; Dr. Brandt's times fit her weekend
 * hours, so the seed day and the next always have some.
 */
type SeededAppointment = {
  id: string;
  patientId: string;
  doctorId: string;
  dayOffset: number;
  time: string;
  intakeId?: string;
};

/** Appointment number, patient number, doctor, day offset, time, and the intake number if any. */
const appointmentRows: [number, number, string, number, string, number?][] = [
  // The two original ones (the first seeds gave them no fixed id; they are found by intake).
  [1, 1, everyDayDoctorId, 2, "09:00", 1],
  [2, 2, everyDayDoctorId, 3, "10:00", 2],
  [11, 11, kellerId, -3, "09:20", 11],
  [12, 12, demirId, -2, "11:00"],
  [13, 15, winterId, -1, "14:40", 12],
  [14, 14, everyDayDoctorId, 0, "10:20", 13],
  [15, 13, everyDayDoctorId, 1, "11:40"],
  [16, 16, kellerId, 2, "08:40"],
  [17, 17, demirId, 2, "15:00", 14],
  [18, 18, winterId, 3, "13:20"],
  [19, 12, kellerId, 4, "09:40"],
  [20, 11, demirId, 5, "16:20"],
  [21, 13, winterId, 6, "10:00"],
  [22, 16, everyDayDoctorId, 8, "12:00"],
  [23, 15, kellerId, 9, "17:00"],
];

const seededAppointments: SeededAppointment[] = appointmentRows.map(
  ([n, patient, doctorId, dayOffset, time, intake]) => ({
    id: seedId(9, n),
    patientId: seedId(4, patient),
    doctorId,
    dayOffset,
    time,
    intakeId: intake === undefined ? undefined : seedId(5, intake),
  }),
);

const openIntakeId = seedId(5, 3);
const openPatient = { id: seedId(4, 3), name: "Sara Yilmaz" };

/** Whether this database still holds the earlier, German seed: its seeded intakes are German. */
async function holdsGermanSeed(sql: TransactionSql): Promise<boolean> {
  const ids = completedIntakes.map((i) => i.id);

  const german = await sql`
    select 1 from intakes where id = any(${ids}::uuid[]) and language = 'de' limit 1
  `;

  return german.length > 0;
}

async function seedClinic(sql: TransactionSql, upgrading: boolean): Promise<void> {
  await sql`
    insert into clinics (id, slug, name, timezone, language, phone)
    values (${clinicId}, 'demo', ${clinicSeed.name}, 'Europe/Berlin', ${clinicSeed.language},
            '+493023125000')
    on conflict do nothing
  `;

  // An admin's name and language stay; the earlier seed's German ones move (seedRules.ts).
  const [current] = await sql<{ name: string; language: string }[]>`
    select name, language from clinics where id = ${clinicId}
  `;

  if (current) {
    const next = clinicOnReseed(current, upgrading);

    if (next.name !== current.name || next.language !== current.language) {
      await sql`
        update clinics set name = ${next.name}, language = ${next.language} where id = ${clinicId}
      `;
      console.log(
        `clinic demo: ${JSON.stringify(current)} -> ${JSON.stringify(next)} (the earlier seed's)`,
      );
    }
  }

  for (const s of specialties) {
    await sql`
      insert into specialties (id, clinic_id, key, name_en, name_de)
      values (${s.id}, ${clinicId}, ${s.key}, ${s.en}, ${s.de})
      on conflict do nothing
    `;
  }

  for (const [index, d] of doctors.entries()) {
    const specialty = specialties.find((s) => s.key === d.specialty);

    await sql`
      insert into doctors (id, clinic_id, name) values (${d.id}, ${clinicId}, ${d.name})
      on conflict do nothing
    `;
    await sql`
      insert into doctor_specialties (doctor_id, specialty_id) values (${d.id}, ${specialty?.id ?? null})
      on conflict do nothing
    `;

    // A re-run updates the hours, so a change here reaches a database seeded before.
    for (const h of d.hours) {
      await sql`
        insert into doctor_hours (id, doctor_id, weekday, starts, ends)
        values (${seedId(8, index * 10 + h.weekday)}, ${d.id}, ${h.weekday}, ${h.starts}, ${h.ends})
        on conflict (id) do update set starts = excluded.starts, ends = excluded.ends
      `;
    }
  }

  await seedStaff(sql);
}

/**
 * Reception, an admin and one account per doctor, all with the demo password. A re-run sets
 * the role and doctor again but keeps the password an account already has; a name moves only
 * from exactly what the earlier seed wrote ("Empfang Lindenpark" becomes "Lindenpark Reception").
 */
async function seedStaff(sql: TransactionSql): Promise<void> {
  const chosen = seedPassword(process.env.SEED_STAFF_PASSWORD, process.env.NODE_ENV);

  if (!chosen.ok) throw new Error(chosen.error);

  const passwordHash = await hashPassword(chosen.password);

  const accounts = [
    ...staffAccounts.map((a) => ({ ...a, doctorId: null })),
    ...doctors.map((d, index) => ({
      id: seedId(7, 11 + index),
      email: d.email,
      name: d.name,
      earlierName: d.name,
      role: "doctor",
      doctorId: d.id,
    })),
  ];

  const ids = accounts.map((a) => a.id);

  const stored = await sql<{ id: string; name: string }[]>`
    select id::text, name from staff where id = any(${ids}::uuid[])
  `;

  for (const a of accounts) {
    const current = stored.find((s) => s.id === a.id)?.name;
    const name = current === undefined ? a.name : reseeded(current, a.earlierName, a.name);

    await sql`
      insert into staff (id, clinic_id, email, password_hash, name, role, doctor_id)
      values (${a.id}, ${clinicId}, ${a.email}, ${passwordHash}, ${name}, ${a.role}, ${a.doctorId})
      on conflict (id) do update set name = excluded.name, role = excluded.role,
        doctor_id = excluded.doctor_id
    `;
  }
}

async function seedPatients(sql: TransactionSql): Promise<void> {
  const patientIds = [...patients, ...calendarPatients].map((p) => p.id);

  for (const p of [...patients, ...calendarPatients]) {
    await sql`
      insert into patients (id, clinic_id, phone, name, date_of_birth, language)
      values (${p.id}, ${clinicId}, ${p.phone}, ${p.name}, ${p.born}, 'en')
      on conflict do nothing
    `;
  }

  // The earlier seed made its patients German.
  await sql`update patients set language = 'en' where id = any(${patientIds}::uuid[]) and language = 'de'`;

  for (const i of completedIntakes) {
    // A re-run writes the seeded intake again (an earlier seed's was German); status, specialty
    // and the time it was completed stay.
    await sql`
      insert into intakes (id, clinic_id, patient_id, status, language, facts, report, summary,
                           specialty_id, completed_at)
      values (${i.id}, ${clinicId}, ${i.patientId}, 'completed', 'en', ${sql.json(i.facts)},
              ${sql.json(i.report)}, ${i.summary}, ${i.specialtyId}, now())
      on conflict (id) do update set language = excluded.language, facts = excluded.facts,
        report = excluded.report, summary = excluded.summary
      where intakes.clinic_id = excluded.clinic_id
    `;

    // Turns have no fixed id: when they differ from the seed's, they are replaced in order
    // (read by id), agent first.
    const stored = await sql<{ text: string }[]>`
      select text from intake_turns where intake_id = ${i.id} order by id
    `;

    if (stored.map((t) => t.text).join("\n") !== i.turns.join("\n")) {
      await sql`delete from intake_turns where intake_id = ${i.id}`;

      for (const [index, text] of i.turns.entries()) {
        const role = index % 2 === 0 ? "agent" : "patient";

        await sql`insert into intake_turns (intake_id, role, text) values (${i.id}, ${role}, ${text})`;
      }
    }

    // Positions and part ids are on the v2 body (f13-diagram/v2, BodyParts3D's pose): each pin
    // sits on the structure it names there. Re-running the seed moves only these seeded rows.
    for (const pin of i.pins) {
      await sql`
        insert into intake_pins (id, intake_id, view, x, y, part_id, layer, note)
        values (${pin.id}, ${i.id}, ${pin.view}, ${pin.x}, ${pin.y}, ${pin.part}, ${pin.layer}, ${pin.note})
        on conflict (id) do update set view = excluded.view, x = excluded.x, y = excluded.y,
          part_id = excluded.part_id, layer = excluded.layer, note = excluded.note
      `;
    }
  }

  await sql`
    insert into intakes (id, clinic_id, patient_id, language)
    values (${openIntakeId}, ${clinicId}, ${openPatient.id}, 'en')
    on conflict do nothing
  `;

  // The earlier seed's open intake was German; once someone has talked in it, it is theirs.
  await sql`
    update intakes set language = 'en'
    where id = ${openIntakeId} and status = 'open' and language = 'de'
      and not exists (select 1 from intake_turns where intake_id = ${openIntakeId})
  `;

  const [today] = await sql<{ day: string }[]>`
    select to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD') as day
  `;

  for (const a of seededAppointments) await placeAppointment(sql, a, today?.day ?? "");
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** `YYYY-MM-DD` plus `days`, and its weekday (1 Monday to 7 Sunday). */
type SeedDay = { day: string; weekday: number };

function addDays(day: string, days: number): SeedDay {
  const date = new Date(`${day}T00:00:00Z`);

  date.setUTCDate(date.getUTCDate() + days);

  return { day: date.toISOString().slice(0, 10), weekday: date.getUTCDay() || 7 };
}

/** The first day from `dayOffset` on where the doctor works at `time`. */
function seedDay(a: SeededAppointment, today: string): string {
  const hours = doctors.find((d) => d.id === a.doctorId)?.hours ?? [];
  const at = minutesOf(a.time);

  for (let extra = 0; extra < 14; extra++) {
    const { day, weekday } = addDays(today, a.dayOffset + extra);

    const fits = hours.some(
      (h) =>
        h.weekday === weekday &&
        minutesOf(h.starts) <= at &&
        at + appointmentMinutes <= minutesOf(h.ends),
    );

    if (fits) return day;
  }

  return addDays(today, a.dayOffset).day;
}

/**
 * Puts a seeded appointment on its day (in the clinic's zone), moving it there on a re-run. A
 * slot someone else has booked in the meantime is theirs: the seeded one then stays as it was.
 */
async function placeAppointment(
  sql: TransactionSql,
  a: SeededAppointment,
  today: string,
): Promise<void> {
  const [slot] = await sql<{ startsAt: Date }[]>`
    select (${seedDay(a, today)}::date + ${a.time}::time) at time zone 'Europe/Berlin' as "startsAt"
  `;

  const startsAt = slot?.startsAt ?? new Date();
  const endsAt = new Date(startsAt.getTime() + appointmentMinutes * 60 * 1000);
  const intakeId = a.intakeId ?? null;

  const clash = await sql`
    select 1 from appointments
    where doctor_id = ${a.doctorId} and starts_at < ${endsAt} and ends_at > ${startsAt}
      and id <> ${a.id}
      and (${intakeId}::uuid is null or intake_id is distinct from ${intakeId}::uuid)
  `;

  if (clash.length > 0) {
    console.log(`appointment ${a.id} left as it was: its new slot is taken`);

    return;
  }

  // The first seeds gave the two original appointments no fixed id: they are found by intake.
  const moved = await sql`
    update appointments set doctor_id = ${a.doctorId}, starts_at = ${startsAt}, ends_at = ${endsAt}
    where clinic_id = ${clinicId}
      and (id = ${a.id} or (${intakeId}::uuid is not null and intake_id = ${intakeId}::uuid))
  `;

  if (moved.count === 0) {
    await sql`
      insert into appointments (id, clinic_id, intake_id, patient_id, doctor_id, starts_at, ends_at)
      values (${a.id}, ${clinicId}, ${intakeId}, ${a.patientId}, ${a.doctorId}, ${startsAt}, ${endsAt})
    `;
  }
}

/** Numbers in id groups 5 (intake) and 9 (appointment) from here on are the generated calendar's. */
const generatedFrom = 100_000;
const generatedTo = 10_000_000;

/** The original appointment 12 (Hannah Becker, two days ago) had no intake; the past has one. */
const pastWithoutIntake = {
  appointment: seedId(9, 12),
  intake: seedId(5, 15),
  case: "runner-knee",
};

type IntakeRow = {
  id: string;
  patient_id: string;
  specialty_id: string;
  facts: SeedIntake["facts"];
  report: SeedIntake["report"];
  summary: string;
  starts_at: string;
};

type TurnRow = { intake_id: string; role: string; text: string; place: number };

type PinRow = {
  id: string;
  intake_id: string;
  view: string;
  x: number;
  y: number;
  part_id: string;
  layer: string;
  note: string;
};

/** The generated patients: written in one statement, then checked to be there. */
async function seedPoolPatients(sql: TransactionSql, all: readonly SeedPatient[]): Promise<void> {
  const rows = all.map((p) => ({
    id: seedId(4, p.n),
    phone: p.phone,
    name: p.name,
    born: p.born,
    height_cm: p.heightCm,
    weight_kg: p.weightKg,
  }));

  const clash = await sql<{ phone: string }[]>`
    select phone from patients
    where clinic_id = ${clinicId} and phone = any(${rows.map((r) => r.phone)})
      and id <> all(${rows.map((r) => r.id)}::uuid[])
  `;

  if (clash.length > 0) {
    throw new Error(
      `seed: ${clash.length} seeded phone numbers belong to other patients; nothing written`,
    );
  }

  await sql`
    insert into patients (id, clinic_id, phone, name, date_of_birth, height_cm, weight_kg, language)
    select r.id, ${clinicId}, r.phone, r.name, r.born, r.height_cm, r.weight_kg, 'en'
    from jsonb_to_recordset(${sql.json(rows)}::jsonb)
      as r(id uuid, phone text, name text, born date, height_cm int, weight_kg numeric)
    on conflict (id) do update set name = excluded.name, date_of_birth = excluded.date_of_birth,
      height_cm = excluded.height_cm, weight_kg = excluded.weight_kg
    where patients.clinic_id = excluded.clinic_id
  `;
}

/** Each seeded doctor's taken stretches in the plan's days, the generated rows left out. */
async function takenSlots(sql: TransactionSql, first: string, last: string): Promise<Taken[]> {
  return await sql<Taken[]>`
    select doctor_id::text as "doctorId",
           to_char(starts_at at time zone 'Europe/Berlin', 'YYYY-MM-DD') as day,
           (extract(hour from starts_at at time zone 'Europe/Berlin') * 60
             + extract(minute from starts_at at time zone 'Europe/Berlin'))::int as "from",
           (extract(epoch from ends_at - starts_at) / 60)::int
             + (extract(hour from starts_at at time zone 'Europe/Berlin') * 60
             + extract(minute from starts_at at time zone 'Europe/Berlin'))::int as "to"
    from appointments
    where doctor_id = any(${doctors.map((d) => d.id)}::uuid[])
      and starts_at >= (${first}::date at time zone 'Europe/Berlin')
      and starts_at < ((${last}::date + 1) at time zone 'Europe/Berlin')
      and not (id >= ${seedId(9, generatedFrom)}::uuid and id < ${seedId(9, generatedTo)}::uuid)
  `;
}

function caseByKey(key: string): Case {
  // SAFETY: the keys named here are in the table (seedPlan.test.ts checks every case).
  return cases.find((c) => c.key === key) as Case;
}

/**
 * The generated appointments go first, before the original fifteen move: yesterday's calendar
 * must not hold the slots those move to. `seedCalendar` writes them again.
 */
async function clearCalendar(sql: TransactionSql): Promise<void> {
  await sql`
    delete from appointments
    where clinic_id = ${clinicId}
      and id >= ${seedId(9, generatedFrom)}::uuid and id < ${seedId(9, generatedTo)}::uuid
  `;
}

/**
 * The working practice's calendar on top of the original rows: the generated appointments are
 * written again (around every other booking, the original fifteen included), with
 * their intakes, turns and pins; a generated intake no appointment uses any more goes.
 */
async function seedCalendar(sql: TransactionSql, today: string): Promise<number> {
  const pools = seedPools();
  const all = [...pools.general, ...pools.orthopaedics, ...pools.cardiology];

  await seedPoolPatients(sql, all);

  const days = planDays(today);

  const planDoctors: PlanDoctor[] = doctors.map((d) => ({
    id: d.id,
    specialty: d.specialty,
    hours: d.hours,
  }));

  const taken = await takenSlots(sql, days[0]?.day ?? today, days.at(-1)?.day ?? today);
  const planned = planAppointments(today, planDoctors, taken);
  const visits = assignPatients(planned, planDoctors, pools);
  const specialtyId = new Map(specialties.map((s) => [s.key, s.id]));

  const intakes: IntakeRow[] = [];
  const turns: TurnRow[] = [];
  const pins: PinRow[] = [];

  const appointments: {
    id: string;
    intake_id: string | null;
    patient_id: string;
    doctor_id: string;
    day: string;
    minutes: number;
  }[] = [];

  const addIntake = (
    id: string,
    n: number,
    c: Case,
    patient: SeedPatient,
    visit: number,
    startsAt: string,
  ) => {
    const intake = caseIntake(c, patient, {
      variant: n,
      firstVisit: visit === 0,
      clinicName: clinicSeed.name,
    });

    intakes.push({
      id,
      patient_id: seedId(4, patient.n),
      specialty_id: specialtyId.get(c.specialty) ?? generalId,
      facts: intake.facts,
      report: intake.report,
      summary: intake.summary,
      starts_at: startsAt,
    });

    for (const [index, text] of intake.turns.entries()) {
      turns.push({
        intake_id: id,
        role: index % 2 === 0 ? "agent" : "patient",
        text,
        place: turns.length,
      });
    }

    for (const [index, pin] of casePins(c).entries()) {
      pins.push({
        id: seedId(6, n * 10 + index),
        intake_id: id,
        view: pin.view,
        x: pin.x,
        y: pin.y,
        part_id: pin.part,
        layer: pin.layer,
        note: pin.note,
      });
    }
  };

  for (const a of planned) {
    const v = visits.get(a.n);

    if (!v) continue;

    // A returning patient comes with another complaint.
    const c = caseOf(v, pools) ?? caseByKey("cold");
    const withIntake = hasIntake(a, today);
    const intakeId = withIntake ? seedId(5, a.n) : null;

    if (intakeId) addIntake(intakeId, a.n, c, v.patient, v.visit, a.day);

    appointments.push({
      id: seedId(9, a.n),
      intake_id: intakeId,
      patient_id: seedId(4, v.patient.n),
      doctor_id: a.doctorId,
      day: a.day,
      minutes: a.minutes,
    });
  }

  // The original appointment in the past without an intake gets one (Hannah Becker's knee).
  const hannah = calendarPatients.find((p) => p.id === seedId(4, 12));

  if (hannah) {
    const patient: SeedPatient = {
      n: 12,
      name: hannah.name,
      phone: hannah.phone,
      born: hannah.born,
      band: "adult",
      heightCm: null,
      weightKg: null,
    };

    addIntake(pastWithoutIntake.intake, 15, caseByKey(pastWithoutIntake.case), patient, 1, today);
  }

  const intakeIds = intakes.map((i) => i.id);

  // Completed some days before the appointment, never in the future.
  await sql`
    insert into intakes (id, clinic_id, patient_id, status, language, facts, report, summary,
                         specialty_id, completed_at)
    select r.id, ${clinicId}, r.patient_id, 'completed', 'en', r.facts, r.report, r.summary,
           r.specialty_id, least(now(), (r.starts_at::date - 3) at time zone 'Europe/Berlin' + interval '18 hours')
    from jsonb_to_recordset(${sql.json(intakes)}::jsonb)
      as r(id uuid, patient_id uuid, specialty_id uuid, facts jsonb, report jsonb, summary text,
           starts_at text)
    on conflict (id) do update set patient_id = excluded.patient_id, status = excluded.status,
      language = excluded.language, facts = excluded.facts, report = excluded.report,
      summary = excluded.summary, specialty_id = excluded.specialty_id,
      completed_at = excluded.completed_at
    where intakes.clinic_id = excluded.clinic_id
  `;

  await sql`delete from intake_turns where intake_id = any(${intakeIds}::uuid[])`;
  await sql`
    insert into intake_turns (intake_id, role, text)
    select r.intake_id, r.role, r.text
    from jsonb_to_recordset(${sql.json(turns)}::jsonb)
      as r(intake_id uuid, role text, text text, place int)
    order by r.place
  `;

  await sql`delete from intake_pins where intake_id = any(${intakeIds}::uuid[])`;
  await sql`
    insert into intake_pins (id, intake_id, view, x, y, part_id, layer, note)
    select r.id, r.intake_id, r.view, r.x, r.y, r.part_id, r.layer, r.note
    from jsonb_to_recordset(${sql.json(pins)}::jsonb)
      as r(id uuid, intake_id uuid, view text, x float8, y float8, part_id text, layer text, note text)
  `;

  await sql`
    insert into appointments (id, clinic_id, intake_id, patient_id, doctor_id, starts_at, ends_at)
    select r.id, ${clinicId}, r.intake_id, r.patient_id, r.doctor_id,
           (r.day + make_interval(mins => r.minutes)) at time zone 'Europe/Berlin',
           (r.day + make_interval(mins => r.minutes + ${appointmentMinutes})) at time zone 'Europe/Berlin'
    from jsonb_to_recordset(${sql.json(appointments)}::jsonb)
      as r(id uuid, intake_id uuid, patient_id uuid, doctor_id uuid, day date, minutes int)
  `;

  await sql`
    update appointments set intake_id = ${pastWithoutIntake.intake}
    where id = ${pastWithoutIntake.appointment} and intake_id is null
      and exists (select 1 from intakes where id = ${pastWithoutIntake.intake})
  `;

  // A generated intake that no appointment uses any more (its slot was taken meanwhile).
  await sql`
    delete from intakes i
    where i.clinic_id = ${clinicId}
      and i.id >= ${seedId(5, generatedFrom)}::uuid and i.id < ${seedId(5, generatedTo)}::uuid
      and i.id <> all(${intakeIds}::uuid[])
      and not exists (select 1 from appointments a where a.intake_id = i.id)
  `;

  return appointments.length;
}

if (import.meta.main) {
  await withSql((sql) =>
    sql.begin(async (tx) => {
      await seedClinic(tx, await holdsGermanSeed(tx));
      await clearCalendar(tx);
      await seedPatients(tx);

      const [today] = await tx<{ day: string }[]>`
        select to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD') as day
      `;

      const count = await seedCalendar(tx, today?.day ?? "");

      console.log(`calendar: ${count} generated appointments around ${today?.day}`);
    }),
  );

  console.log(
    `schema ${schemaName()}: clinic demo seeded; staff logins ${staffEmail} (reception), ` +
      `${staffAccounts[1]?.email} (admin) and one per doctor (${doctors.map((d) => d.email).join(", ")})`,
  );

  const asked = process.argv.includes("--links") || process.env.SEED_PRINT_LINKS === "true";

  if (printsLinks(asked, process.env.NODE_ENV)) {
    for (const p of patients) {
      // A developer may use these links long after the seed ran: 24 hours, not the texted 30 minutes.
      console.log(`${p.name}: /api/patient/link/${await createPatientLink(p.id, 24 * 60)}`);
    }
  } else {
    console.log(
      "sign-in links: run `pnpm db:seed -- --links` (or SEED_PRINT_LINKS=true) to print them",
    );
  }

  console.log(`open intake (${openPatient.name}): ${openIntakeId}`);
  await closeSql();
}
