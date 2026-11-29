-- The patient's height and weight for the file, asked once with name and date of birth and kept
-- on the patient row, so a returning patient isn't asked again.
alter table patients add column height_cm integer;
alter table patients add column weight_kg numeric(5, 1);
