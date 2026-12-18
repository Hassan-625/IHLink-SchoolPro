begin;

alter table public.schoolpro_admissions
  add column if not exists middle_name text;

commit;
