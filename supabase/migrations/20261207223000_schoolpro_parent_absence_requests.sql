create table if not exists public.schoolpro_parent_absence_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  parent_user_id uuid not null references auth.users(id) on delete cascade,
  request_type text not null check (request_type in ('absence_report','planned_leave')),
  start_date date not null,
  end_date date not null,
  reason text not null,
  status text not null default 'submitted' check (status in ('submitted','under_review','acknowledged','approved','declined','cancelled')),
  staff_response text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schoolpro_parent_absence_date_order check (end_date >= start_date),
  constraint schoolpro_parent_absence_reason_length check (char_length(trim(reason)) between 8 and 3000)
);
create index if not exists schoolpro_parent_absence_parent_idx on public.schoolpro_parent_absence_requests(school_id,parent_user_id,created_at desc);
create index if not exists schoolpro_parent_absence_student_idx on public.schoolpro_parent_absence_requests(school_id,student_id,start_date desc);
alter table public.schoolpro_parent_absence_requests enable row level security;
grant select,insert,update on public.schoolpro_parent_absence_requests to authenticated;
create policy "parent absence linked guardian read" on public.schoolpro_parent_absence_requests
for select to authenticated using (
  auth.uid() = parent_user_id
  and coalesce(private.is_active_account(),false)
  and exists (select 1 from public.schoolpro_guardian_links g
    where g.school_id = schoolpro_parent_absence_requests.school_id
      and g.student_id = schoolpro_parent_absence_requests.student_id
      and g.guardian_user_id = auth.uid() and g.status = 'active')
);
create policy "parent absence linked guardian create" on public.schoolpro_parent_absence_requests
for insert to authenticated with check (
  auth.uid() = parent_user_id
  and status = 'submitted' and staff_response is null
  and reviewed_by is null and reviewed_at is null
  and coalesce(private.is_active_account(),false)
  and exists (select 1 from public.schoolpro_guardian_links g
    where g.school_id = schoolpro_parent_absence_requests.school_id
      and g.student_id = schoolpro_parent_absence_requests.student_id
      and g.guardian_user_id = auth.uid() and g.status = 'active')
);
create policy "attendance staff read parent absence" on public.schoolpro_parent_absence_requests
for select to authenticated using (
  coalesce(private.is_active_account(),false)
  and private.schoolpro_module_allowed(school_id,'attendance')
);
create policy "attendance staff update parent absence" on public.schoolpro_parent_absence_requests
for update to authenticated using (
  coalesce(private.is_active_account(),false)
  and private.schoolpro_module_allowed(school_id,'attendance')
) with check (
  coalesce(private.is_active_account(),false)
  and private.schoolpro_module_allowed(school_id,'attendance')
);
