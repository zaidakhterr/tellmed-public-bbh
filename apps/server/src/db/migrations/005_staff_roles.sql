-- What a staff account is: admin and reception see the whole clinic; a doctor account is tied to
-- one doctor and opens on that doctor's own appointments. Existing accounts become reception.
alter table staff add column role text not null default 'reception'
  check (role in ('admin', 'reception', 'doctor'));
alter table staff add column doctor_id uuid references doctors (id);
alter table staff add constraint staff_doctor_only_for_doctors
  check ((role = 'doctor') = (doctor_id is not null));
