-- A patient's browser session, apart from the texted link: opening a link that is still good
-- starts one. Only the SHA-256 of the session token is stored. `last_seen_at` is written when
-- the session starts and each time a use renews it (at most once a day), not on every request.
create table patient_sessions (
  token_hash text primary key,
  patient_id uuid not null references patients (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index patient_sessions_patient on patient_sessions (patient_id);
