-- School-scoped remedial learning plans and session progress records.
create table if not exists public.schoolpro_remedial_enrolments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  academic_session text not null,
  learning_areas text[] not null default '{}',
  identified_gaps text not null check (char_length(trim(identified_gaps)) between 3 and 3000),
  baseline_notes text,
  target_outcomes text,
  assigned_staff_id uuid references auth.users(id),
  status text not null default 'active' check (status in ('active','paused','completed','withdrawn')),
  review_notes text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (school_id, student_id, academic_session)
);
create table if not exists public.schoolpro_remedial_sessions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  enrolment_id uuid not null references public.schoolpro_remedial_enrolments(id) on delete cascade,
  session_date date not null default current_date,
  learning_area text not null,
  activity text not null check (char_length(trim(activity)) between 3 and 2000),
  observation text,
  progress_rating text not null default 'developing' check (progress_rating in ('needs_support','developing','improving','achieved')),
  next_steps text,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists schoolpro_remedial_enrolment_school_session_idx on public.schoolpro_remedial_enrolments(school_id,academic_session,status);
create index if not exists schoolpro_remedial_sessions_enrolment_date_idx on public.schoolpro_remedial_sessions(enrolment_id,session_date desc);
alter table public.schoolpro_remedial_enrolments enable row level security;
alter table public.schoolpro_remedial_sessions enable row level security;
drop policy if exists "Authorised staff manage remedial enrolments" on public.schoolpro_remedial_enrolments;
create policy "Authorised staff manage remedial enrolments" on public.schoolpro_remedial_enrolments for all to authenticated
using (private.schoolpro_operationally_active(school_id) and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','teacher','class_teacher']::public.school_member_role[]))
with check (private.schoolpro_operationally_active(school_id) and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','teacher','class_teacher']::public.school_member_role[]));
drop policy if exists "Authorised staff manage remedial session records" on public.schoolpro_remedial_sessions;
create policy "Authorised staff manage remedial session records" on public.schoolpro_remedial_sessions for all to authenticated
using (private.schoolpro_operationally_active(school_id) and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','teacher','class_teacher']::public.school_member_role[]))
with check (private.schoolpro_operationally_active(school_id) and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','teacher','class_teacher']::public.school_member_role[]));
grant select,insert,update,delete on public.schoolpro_remedial_enrolments to authenticated;
grant select,insert,update,delete on public.schoolpro_remedial_sessions to authenticated;
