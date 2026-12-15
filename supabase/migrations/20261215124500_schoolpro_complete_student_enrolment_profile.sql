-- Extend student enrolment records with optional family, contact and prior-school details.
alter table public.schoolpro_students
  add column if not exists admission_date date,
  add column if not exists residential_address text,
  add column if not exists city text,
  add column if not exists state_of_origin text,
  add column if not exists local_government_area text,
  add column if not exists nationality text,
  add column if not exists emergency_contact_name text,
  add column if not exists emergency_contact_relationship text,
  add column if not exists emergency_contact_phone text,
  add column if not exists second_guardian_name text,
  add column if not exists second_guardian_relationship text,
  add column if not exists second_guardian_phone text,
  add column if not exists second_guardian_email text,
  add column if not exists previous_class text,
  add column if not exists previous_school_address text,
  add column if not exists last_academic_session text;

comment on column public.schoolpro_students.admission_date is 'Date the student was admitted into this school.';
comment on column public.schoolpro_students.residential_address is 'Student residential address supplied during enrolment.';
comment on column public.schoolpro_students.emergency_contact_name is 'Alternative emergency contact, separate from the primary guardian.';
comment on column public.schoolpro_students.second_guardian_name is 'Optional second parent or guardian contact.';
