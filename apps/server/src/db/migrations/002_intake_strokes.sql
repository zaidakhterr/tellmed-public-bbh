-- Freehand strokes the patient draws on the body picture, saved with the pins.
-- `points` is a JSON array of [x, y] pairs, 0 to 1 on the shared body frame.
create table if not exists intake_strokes (
  id uuid primary key default gen_random_uuid(),
  intake_id uuid not null references intakes (id) on delete cascade,
  view text not null check (view in ('front', 'back')),
  points jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists intake_strokes_intake on intake_strokes (intake_id);
