-- Private student medical profiles and parent-reported sickness cases.
-- Clinical details are staff-only; parents can submit and follow up only on their linked children.

create table if not exists public.schoolpro_student_medical_profiles (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  allergies text,
  disabilities_or_support_needs text,
  recurrent_illnesses text,
  blood_group text,
  emergency_notes text,
  updated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, student_id)
);

create table if not exists public.schoolpro_parent_sickness_reports (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  parent_user_id uuid not null references auth.users(id) on delete cascade,
  reference_code text not null unique default ('SR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  symptoms text not null check (char_length(trim(symptoms)) between 5 and 3000),
  started_on date not null default current_date,
  severity text not null default 'moderate' check (severity in ('mild','moderate','urgent')),
  parent_notes text,
  status text not null default 'submitted' check (status in ('submitted','under_review','school_contacted','resolved','closed')),
  school_response text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  alert_acknowledged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists schoolpro_parent_sickness_school_queue_idx
  on public.schoolpro_parent_sickness_reports(school_id,status,created_at desc);
create index if not exists schoolpro_parent_sickness_parent_idx
  on public.schoolpro_parent_sickness_reports(school_id,parent_user_id,created_at desc);
create index if not exists schoolpro_student_medical_profile_school_idx
  on public.schoolpro_student_medical_profiles(school_id,student_id);

create table if not exists public.schoolpro_sickness_report_audit (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  sickness_report_id uuid not null references public.schoolpro_parent_sickness_reports(id) on delete cascade,
  actor_user_id uuid not null references auth.users(id),
  action text not null check (action in ('submitted','reviewed','status_changed','response_updated','alert_acknowledged')),
  previous_status text,
  new_status text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.schoolpro_student_medical_profiles enable row level security;
alter table public.schoolpro_parent_sickness_reports enable row level security;
alter table public.schoolpro_sickness_report_audit enable row level security;

drop policy if exists "Clinic staff manage private student medical profiles" on public.schoolpro_student_medical_profiles;
create policy "Clinic staff manage private student medical profiles"
on public.schoolpro_student_medical_profiles for all to authenticated
using (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])
)
with check (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])
);

drop policy if exists "Parents read own sickness reports" on public.schoolpro_parent_sickness_reports;
create policy "Parents read own sickness reports"
on public.schoolpro_parent_sickness_reports for select to authenticated
using (
  parent_user_id = auth.uid()
  and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_sickness_reports.school_id
      and g.student_id=schoolpro_parent_sickness_reports.student_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
);

drop policy if exists "Parents submit sickness reports for linked children" on public.schoolpro_parent_sickness_reports;
create policy "Parents submit sickness reports for linked children"
on public.schoolpro_parent_sickness_reports for insert to authenticated
with check (
  parent_user_id=auth.uid()
  and status='submitted' and reviewed_by is null and reviewed_at is null
  and school_response is null and alert_acknowledged_at is null
  and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_sickness_reports.school_id
      and g.student_id=schoolpro_parent_sickness_reports.student_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
);

drop policy if exists "Authorised school staff review sickness reports" on public.schoolpro_parent_sickness_reports;
create policy "Authorised school staff review sickness reports"
on public.schoolpro_parent_sickness_reports for all to authenticated
using (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])
)
with check (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])
);

drop policy if exists "Authorised staff read sickness audit" on public.schoolpro_sickness_report_audit;
create policy "Authorised staff read sickness audit"
on public.schoolpro_sickness_report_audit for select to authenticated
using (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])
);

drop policy if exists "Authorised staff write sickness audit" on public.schoolpro_sickness_report_audit;
create policy "Authorised staff write sickness audit"
on public.schoolpro_sickness_report_audit for insert to authenticated
with check (
  actor_user_id=auth.uid()
  and private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])
);

grant select,insert,update on public.schoolpro_student_medical_profiles to authenticated;
grant select,insert,update on public.schoolpro_parent_sickness_reports to authenticated;
grant select,insert on public.schoolpro_sickness_report_audit to authenticated;

-- The queue itself is the staff alert surface; acknowledgement is recorded for auditability.
