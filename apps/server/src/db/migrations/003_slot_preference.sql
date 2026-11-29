-- The patient's wishes for the appointment time, and when the report job last started, so a
-- stuck report can be started again without two jobs running at once.
alter table intakes add column slot_preference jsonb;
alter table intakes add column report_started_at timestamptz;
