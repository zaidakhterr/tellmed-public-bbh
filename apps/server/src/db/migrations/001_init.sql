create table clinics (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  timezone text not null default 'Europe/Berlin',
  language text not null default 'de',
  phone text,
  created_at timestamptz not null default now()
);

create table staff (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics (id),
  email text not null unique,
  password_hash text not null,
  name text not null,
  created_at timestamptz not null default now()
);

create table staff_sessions (
  token_hash text primary key,
  staff_id uuid not null references staff (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table specialties (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics (id),
  key text not null,
  name_en text not null,
  name_de text not null,
  created_at timestamptz not null default now(),
  unique (clinic_id, key)
);

create table doctors (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics (id),
  name text not null,
  slot_minutes integer not null default 20,
  created_at timestamptz not null default now()
);

create table doctor_specialties (
  doctor_id uuid not null references doctors (id) on delete cascade,
  specialty_id uuid not null references specialties (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (doctor_id, specialty_id)
);

create table doctor_hours (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  starts time not null,
  ends time not null,
  created_at timestamptz not null default now()
);

create table patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics (id),
  phone text not null,
  name text,
  date_of_birth date,
  language text,
  created_at timestamptz not null default now(),
  unique (clinic_id, phone)
);

create table patient_links (
  token_hash text primary key,
  patient_id uuid not null references patients (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table intakes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics (id),
  patient_id uuid not null references patients (id),
  status text not null default 'open' check (status in ('open', 'completed', 'emergency')),
  language text,
  facts jsonb not null default '{}',
  report jsonb,
  summary text,
  specialty_id uuid references specialties (id),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table intake_turns (
  id bigint generated always as identity primary key,
  intake_id uuid not null references intakes (id) on delete cascade,
  role text not null check (role in ('patient', 'agent')),
  text text not null,
  created_at timestamptz not null default now()
);

create table intake_pins (
  id uuid primary key default gen_random_uuid(),
  intake_id uuid not null references intakes (id) on delete cascade,
  view text not null check (view in ('front', 'back')),
  x real not null check (x between 0 and 1),
  y real not null check (y between 0 and 1),
  part_id text,
  layer text,
  note text,
  created_at timestamptz not null default now()
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics (id),
  intake_id uuid references intakes (id),
  patient_id uuid not null references patients (id),
  doctor_id uuid not null references doctors (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked',
  created_at timestamptz not null default now(),
  unique (doctor_id, starts_at)
);

create index intake_turns_intake on intake_turns (intake_id, id);
create index intake_pins_intake on intake_pins (intake_id);
create index appointments_clinic_starts on appointments (clinic_id, starts_at);
