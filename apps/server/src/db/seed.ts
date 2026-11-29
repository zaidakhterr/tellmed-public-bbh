/**
 * `pnpm db:seed`: the fictional demo clinic `demo`, safe to run again. Rows have fixed ids, so a
 * second run finds its own rows and never touches others: existing rows are kept, while opening
 * hours, staff roles, pins and the seeded appointments are refreshed (the appointments move to
 * days around the day it runs). A seeded appointment whose slot someone else has booked since is
 * left where it was. Prints a fresh sign-in link path for each patient and the open intake's id.
 */
import { closeSql, schemaName, type TransactionSql, withSql } from "@tellmed/partners/postgres";
import { createPatientLink, hashPassword } from "../session.ts";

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
const doctorRows: [string, string, string, string, Hours[]][] = [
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
  { id: seedId(7, 1), email: staffEmail, name: "Empfang Lindenpark", role: "reception" },
  { id: seedId(7, 2), email: "admin@demo.tellmed.example", name: "Katrin Vogel", role: "admin" },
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
    summary: "Seit drei Tagen stechende Schmerzen im rechten Knie nach dem Joggen, Stärke 6/10.",
    facts: { complaint: "Knieschmerzen rechts", onset: "vor 3 Tagen", severity: 6 },
    report: {
      main_complaint: "Schmerzen im rechten Knie",
      onset_and_course: "Vor drei Tagen nach dem Joggen begonnen, seitdem gleichbleibend",
      character: "Stechend, beim Treppensteigen stärker",
      severity: 6,
      better_or_worse_with: "Besser in Ruhe und mit Kühlen, schlechter beim Treppensteigen",
      other_symptoms: "Leichte Schwellung, kein Fieber",
      history: "Keine Vorerkrankungen am Knie",
      medications: "Ibuprofen 400 mg bei Bedarf",
      allergies: "Keine bekannt",
      red_flags_mentioned: "Keine",
      patient_quotes: ["Es sticht, wenn ich die Treppe hochgehe."],
    },
    turns: [
      "Hallo, was führt Sie heute zu uns?",
      "Mein rechtes Knie tut seit drei Tagen weh, seit dem Joggen.",
      "Wie würden Sie den Schmerz beschreiben, und wie stark ist er von 0 bis 10?",
      "Es sticht, wenn ich die Treppe hochgehe. So eine Sechs.",
      "Danke. Bitte zeigen Sie mir die Stelle auf dem Körperbild.",
      "Hier, vorne am Knie, etwas innen.",
    ],
    pins: [
      {
        id: seedId(6, 1),
        view: "front",
        x: 0.4,
        y: 0.73,
        part: "right-patella",
        layer: "skeleton",
        note: "Innen, vorne",
      },
      {
        id: seedId(6, 2),
        view: "front",
        x: 0.4,
        y: 0.68,
        part: "right-vastus-medialis",
        layer: "muscles",
        note: "Oberhalb des Knies",
      },
    ],
  },
  {
    id: seedId(5, 2),
    patientId: seedId(4, 2),
    specialtyId: generalId,
    summary: "Seit einer Woche Kopfschmerzen am Nachmittag und Nackenverspannung, Stärke 4/10.",
    facts: { complaint: "Kopfschmerzen", onset: "vor einer Woche", severity: 4 },
    report: {
      main_complaint: "Kopfschmerzen und Nackenverspannung",
      onset_and_course: "Seit etwa einer Woche, jeden Nachmittag",
      character: "Drückend, vom Nacken zur Stirn ziehend",
      severity: 4,
      better_or_worse_with: "Besser nach Spaziergängen, schlechter nach langer Bildschirmarbeit",
      other_symptoms: "Müdigkeit",
      history: "Gelegentlich Spannungskopfschmerz",
      medications: "Keine",
      allergies: "Penicillin",
      red_flags_mentioned: "Keine",
      patient_quotes: ["Nach der Arbeit am Rechner drückt es richtig."],
    },
    turns: [
      "Hallo, was führt Sie heute zu uns?",
      "Ich habe seit einer Woche jeden Nachmittag Kopfschmerzen.",
      "Wo genau spüren Sie den Schmerz?",
      "Im Nacken und dann bis zur Stirn. Nach der Arbeit am Rechner drückt es richtig.",
    ],
    pins: [
      {
        id: seedId(6, 3),
        view: "back",
        x: 0.55,
        y: 0.14,
        part: "right-descending-part-of-trapezius",
        layer: "muscles-back",
        note: "Verspannt",
      },
      {
        id: seedId(6, 4),
        view: "front",
        x: 0.5,
        y: 0.06,
        part: "frontal-bone",
        layer: "skeleton",
        note: "Stirn",
      },
    ],
  },
  {
    id: seedId(5, 11),
    patientId: seedId(4, 11),
    specialtyId: generalId,
    summary: "Seit zehn Tagen trockener Husten, nachts schlimmer, kein Fieber, Stärke 3/10.",
    facts: { complaint: "Husten", onset: "vor 10 Tagen", severity: 3 },
    report: {
      main_complaint: "Trockener Husten",
      onset_and_course: "Seit etwa zehn Tagen, nachts stärker",
      character: "Trocken, Reizhusten",
      severity: 3,
      better_or_worse_with: "Besser mit warmem Tee, schlechter im Liegen",
      other_symptoms: "Leichtes Brennen hinter dem Brustbein beim Husten",
      history: "Nichtraucher",
      medications: "Keine",
      allergies: "Keine bekannt",
      red_flags_mentioned: "Keine",
      patient_quotes: ["Nachts huste ich mich fast wach."],
    },
    turns: [
      "Guten Tag, was führt Sie heute zu uns?",
      "Ich huste seit zehn Tagen, vor allem nachts.",
      "Haben Sie dabei Fieber oder Auswurf?",
      "Nein, kein Fieber. Nachts huste ich mich fast wach.",
    ],
    pins: [
      {
        id: seedId(6, 11),
        view: "front",
        x: 0.5,
        y: 0.235,
        part: "body-of-sternum",
        layer: "skeleton",
        note: "Brennt beim Husten",
      },
    ],
  },
  {
    id: seedId(5, 12),
    patientId: seedId(4, 15),
    specialtyId: seedId(2, 3),
    summary: "Seit zwei Wochen gelegentliches Herzstolpern in Ruhe, keine Brustschmerzen.",
    facts: { complaint: "Herzstolpern", onset: "vor zwei Wochen", severity: 2 },
    report: {
      main_complaint: "Herzstolpern",
      onset_and_course: "Seit zwei Wochen, mehrmals am Tag für einige Sekunden",
      character: "Kurzes Aussetzen, dann ein kräftiger Schlag",
      severity: 2,
      better_or_worse_with: "Schlechter nach Kaffee, besser bei Bewegung",
      other_symptoms: "Keine Atemnot, kein Schwindel",
      history: "Bluthochdruck, gut eingestellt",
      medications: "Ramipril 5 mg morgens",
      allergies: "Keine bekannt",
      red_flags_mentioned: "Keine",
      patient_quotes: ["Es fühlt sich an, als würde das Herz kurz aussetzen."],
    },
    turns: [
      "Guten Tag, was führt Sie heute zu uns?",
      "Mein Herz stolpert seit zwei Wochen ab und zu.",
      "Haben Sie dabei Schmerzen in der Brust oder Atemnot?",
      "Nein. Es fühlt sich an, als würde das Herz kurz aussetzen.",
    ],
    pins: [
      {
        id: seedId(6, 12),
        view: "front",
        x: 0.6,
        y: 0.235,
        part: "left-sternocostal-part-of-pectoralis-major",
        layer: "muscles",
        note: "Links in der Brust",
      },
    ],
  },
  {
    id: seedId(5, 13),
    patientId: seedId(4, 14),
    specialtyId: generalId,
    summary: "Seit drei Tagen Halsschmerzen beim Schlucken und leichtes Fieber, Stärke 5/10.",
    facts: { complaint: "Halsschmerzen", onset: "vor 3 Tagen", severity: 5 },
    report: {
      main_complaint: "Halsschmerzen beim Schlucken",
      onset_and_course: "Seit drei Tagen, langsam stärker",
      character: "Kratzend, brennend beim Schlucken",
      severity: 5,
      better_or_worse_with: "Besser mit Lutschtabletten, schlechter morgens",
      other_symptoms: "Temperatur bis 38,2 °C, müde",
      history: "Keine",
      medications: "Paracetamol 500 mg bei Bedarf",
      allergies: "Pollen",
      red_flags_mentioned: "Keine",
      patient_quotes: ["Schlucken tut richtig weh."],
    },
    turns: [
      "Hallo, was führt Sie heute zu uns?",
      "Ich habe seit drei Tagen Halsschmerzen und etwas Fieber.",
      "Wie stark sind die Schmerzen von 0 bis 10?",
      "Ungefähr eine Fünf. Schlucken tut richtig weh.",
    ],
    pins: [
      {
        id: seedId(6, 13),
        view: "front",
        x: 0.5,
        y: 0.13,
        part: "fourth-cervical-vertebra",
        layer: "skeleton",
        note: "Hals, beim Schlucken",
      },
    ],
  },
  {
    id: seedId(5, 14),
    patientId: seedId(4, 17),
    specialtyId: seedId(2, 2),
    summary: "Seit einer Woche Schmerzen im unteren Rücken nach dem Umzug, Stärke 7/10.",
    facts: { complaint: "Rückenschmerzen", onset: "vor einer Woche", severity: 7 },
    report: {
      main_complaint: "Schmerzen im unteren Rücken",
      onset_and_course: "Seit einer Woche, nach schwerem Heben beim Umzug",
      character: "Ziehend, beim Bücken stechend",
      severity: 7,
      better_or_worse_with: "Besser mit Wärme, schlechter nach langem Sitzen",
      other_symptoms: "Keine Taubheit in den Beinen",
      history: "Vor drei Jahren ähnliche Beschwerden",
      medications: "Ibuprofen 600 mg zweimal täglich",
      allergies: "Keine bekannt",
      red_flags_mentioned: "Keine",
      patient_quotes: ["Beim Bücken schießt es richtig rein."],
    },
    turns: [
      "Guten Tag, was führt Sie heute zu uns?",
      "Mein unterer Rücken tut seit dem Umzug weh.",
      "Strahlt der Schmerz in die Beine aus, oder sind sie taub?",
      "Nein, nur im Rücken. Beim Bücken schießt es richtig rein.",
    ],
    pins: [
      {
        id: seedId(6, 14),
        view: "back",
        x: 0.5,
        y: 0.4,
        part: "fourth-lumbar-vertebra",
        layer: "skeleton-back",
        note: "Unten, beidseits",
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

async function seedClinic(sql: TransactionSql): Promise<void> {
  await sql`
    insert into clinics (id, slug, name, timezone, language, phone)
    values (${clinicId}, 'demo', 'Praxis am Lindenpark', 'Europe/Berlin', 'de', '+493023125000')
    on conflict do nothing
  `;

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
 * the name, role and doctor again but keeps the password an account already has.
 */
async function seedStaff(sql: TransactionSql): Promise<void> {
  const passwordHash = await hashPassword(process.env.SEED_STAFF_PASSWORD || "tellmed-demo");

  const accounts = [
    ...staffAccounts.map((a) => ({ ...a, doctorId: null })),
    ...doctors.map((d, index) => ({
      id: seedId(7, 11 + index),
      email: d.email,
      name: d.name,
      role: "doctor",
      doctorId: d.id,
    })),
  ];

  for (const a of accounts) {
    await sql`
      insert into staff (id, clinic_id, email, password_hash, name, role, doctor_id)
      values (${a.id}, ${clinicId}, ${a.email}, ${passwordHash}, ${a.name}, ${a.role}, ${a.doctorId})
      on conflict (id) do update set name = excluded.name, role = excluded.role,
        doctor_id = excluded.doctor_id
    `;
  }
}

async function seedPatients(sql: TransactionSql): Promise<void> {
  for (const p of [...patients, ...calendarPatients]) {
    await sql`
      insert into patients (id, clinic_id, phone, name, date_of_birth, language)
      values (${p.id}, ${clinicId}, ${p.phone}, ${p.name}, ${p.born}, 'de')
      on conflict do nothing
    `;
  }

  for (const i of completedIntakes) {
    const inserted = await sql`
      insert into intakes (id, clinic_id, patient_id, status, language, facts, report, summary,
                           specialty_id, completed_at)
      values (${i.id}, ${clinicId}, ${i.patientId}, 'completed', 'de', ${sql.json(i.facts)},
              ${sql.json(i.report)}, ${i.summary}, ${i.specialtyId}, now())
      on conflict do nothing
      returning id
    `;

    // Turns have no fixed id: add them only with a new intake.
    if (inserted.length > 0) {
      // Turns alternate, agent first.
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
    values (${openIntakeId}, ${clinicId}, ${openPatient.id}, 'de')
    on conflict do nothing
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

if (import.meta.main) {
  await withSql((sql) =>
    sql.begin(async (tx) => {
      await seedClinic(tx);
      await seedPatients(tx);
    }),
  );

  console.log(
    `schema ${schemaName()}: clinic demo seeded; staff logins ${staffEmail} (reception), ` +
      `${staffAccounts[1]?.email} (admin) and one per doctor (${doctors.map((d) => d.email).join(", ")})`,
  );

  for (const p of patients) {
    console.log(`${p.name}: /api/patient/link/${await createPatientLink(p.id)}`);
  }

  console.log(`open intake (${openPatient.name}): ${openIntakeId}`);
  await closeSql();
}
