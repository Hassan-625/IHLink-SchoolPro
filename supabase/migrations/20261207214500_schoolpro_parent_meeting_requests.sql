create table if not exists public.schoolpro_parent_meeting_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  parent_user_id uuid not null references auth.users(id) on delete cascade,
  requested_with text not null default 'class_teacher' check (requested_with in ('class_teacher','subject_teacher','school_leadership','counsellor','other')),
  topic text not null,
  message text not null,
  preferred_at timestamptz,
  alternative_at timestamptz,
  status text not null default 'requested' check (status in ('requested','under_review','confirmed','reschedule_requested','declined','completed','cancelled')),
  scheduled_at timestamptz,
  staff_response text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schoolpro_parent_meeting_topic_length check (char_length(trim(topic)) between 4 and 160),
  constraint schoolpro_parent_meeting_message_length check (char_length(trim(message)) between 10 and 4000)
);
create index if not exists schoolpro_parent_meetings_parent_idx on public.schoolpro_parent_meeting_requests(school_id,parent_user_id,created_at desc);
create index if not exists schoolpro_parent_meetings_student_idx on public.schoolpro_parent_meeting_requests(school_id,student_id,status);
alter table public.schoolpro_parent_meeting_requests enable row level security;
grant select, insert, update on public.schoolpro_parent_meeting_requests to authenticated;
create policy "parent meeting linked guardian read" on public.schoolpro_parent_meeting_requests
for select to authenticated using (
  auth.uid() = parent_user_id
  and coalesce(private.is_active_account(),false)
  and exists (select 1 from public.schoolpro_guardian_links g
    where g.school_id = schoolpro_parent_meeting_requests.school_id
      and g.student_id = schoolpro_parent_meeting_requests.student_id
      and g.guardian_user_id = auth.uid() and g.status = 'active')
);
create policy "parent meeting linked guardian create" on public.schoolpro_parent_meeting_requests
for insert to authenticated with check (
  auth.uid() = parent_user_id
  and status = 'requested'
  and scheduled_at is null and staff_response is null and reviewed_by is null and reviewed_at is null
  and coalesce(private.is_active_account(),false)
  and exists (select 1 from public.schoolpro_guardian_links g
    where g.school_id = schoolpro_parent_meeting_requests.school_id
      and g.student_id = schoolpro_parent_meeting_requests.student_id
      and g.guardian_user_id = auth.uid() and g.status = 'active')
);
create policy "school staff manage parent meetings" on public.schoolpro_parent_meeting_requests
for all to authenticated using (
  coalesce(private.is_active_account(),false)
  and private.schoolpro_module_allowed(school_id,'parents')
) with check (
  coalesce(private.is_active_account(),false)
  and private.schoolpro_module_allowed(school_id,'parents')
);
