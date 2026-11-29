-- An appointment, an intake and a doctor account can only point at rows of their own clinic.
-- Composite foreign keys on (id, clinic_id) make a cross-clinic link impossible in the database
-- itself; the clinic portal's joins name the clinic as well (clinic/appointments.ts). Additive:
-- each unique constraint is on a primary key plus one column, so existing rows already pass it,
-- and the old single-column foreign keys stay. A null intake_id or doctor_id is not checked.
alter table patients add constraint patients_id_clinic unique (id, clinic_id);
alter table doctors add constraint doctors_id_clinic unique (id, clinic_id);
alter table intakes add constraint intakes_id_clinic unique (id, clinic_id);
alter table intakes add constraint intakes_id_patient unique (id, patient_id);

alter table intakes add constraint intakes_patient_same_clinic
  foreign key (patient_id, clinic_id) references patients (id, clinic_id);
alter table appointments add constraint appointments_patient_same_clinic
  foreign key (patient_id, clinic_id) references patients (id, clinic_id);
alter table appointments add constraint appointments_doctor_same_clinic
  foreign key (doctor_id, clinic_id) references doctors (id, clinic_id);
alter table appointments add constraint appointments_intake_same_clinic
  foreign key (intake_id, clinic_id) references intakes (id, clinic_id);
alter table appointments add constraint appointments_intake_same_patient
  foreign key (intake_id, patient_id) references intakes (id, patient_id);
alter table staff add constraint staff_doctor_same_clinic
  foreign key (doctor_id, clinic_id) references doctors (id, clinic_id);
