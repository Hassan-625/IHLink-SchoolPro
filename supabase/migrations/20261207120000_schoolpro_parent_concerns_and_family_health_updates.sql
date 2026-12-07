-- Parent-submitted concerns and explicitly published family health updates.
-- These tables are separate from staff-only discipline and clinical records.

create table if not exists public.schoolpro_parent_concerns (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  parent_user_id uuid not null references auth.users(id) on delete cascade,
  reference_code text not null unique default ('PC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  category text not null check (category in ('academic','attendance','bullying','safety','behaviour','wellbeing','transport','other')),
  subject text not null check (char_length(trim(subject)) between 4 and 160),
  description text not null check (char_length(trim(description)) between 10 and 5000),
  status text not null default 'submitted' check (status in ('submitted','under_review','action_required','resolved','closed')),
  assigned_to uuid,
  staff_summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists schoolpro_parent_concerns_parent_idx
  on public.schoolpro_parent_concerns(school_id,parent_user_id,created_at desc);
create index if not exists schoolpro_parent_concerns_student_idx
  on public.schoolpro_parent_concerns(school_id,student_id,created_at desc);

create table if not exists public.schoolpro_parent_concern_updates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  concern_id uuid not null references public.schoolpro_parent_concerns(id) on delete cascade,
  author_user_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (char_length(trim(message)) between 1 and 4000),
  parent_visible boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists schoolpro_parent_concern_updates_thread_idx
  on public.schoolpro_parent_concern_updates(concern_id,created_at);

create table if not exists public.schoolpro_family_health_updates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 3 and 160),
  parent_safe_summary text not null check (char_length(trim(parent_safe_summary)) between 5 and 4000),
  action_required text,
  follow_up_at timestamptz,
  published boolean not null default false,
  published_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not published or published_at is not null)
);
create index if not exists schoolpro_family_health_updates_parent_idx
  on public.schoolpro_family_health_updates(school_id,student_id,published,published_at desc);

alter table public.schoolpro_parent_concerns enable row level security;
alter table public.schoolpro_parent_concern_updates enable row level security;
alter table public.schoolpro_family_health_updates enable row level security;

drop policy if exists "Parents read own submitted concerns" on public.schoolpro_parent_concerns;
create policy "Parents read own submitted concerns" on public.schoolpro_parent_concerns
for select to authenticated using (
  parent_user_id = auth.uid()
  and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id = schoolpro_parent_concerns.school_id
      and g.student_id = schoolpro_parent_concerns.student_id
      and g.guardian_user_id = auth.uid() and g.status = 'active'
  )
);

drop policy if exists "Parents submit concerns for linked children" on public.schoolpro_parent_concerns;
create policy "Parents submit concerns for linked children" on public.schoolpro_parent_concerns
for insert to authenticated with check (
  parent_user_id = auth.uid()
  and status = 'submitted'
  and assigned_to is null and staff_summary is null and resolved_at is null
  and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id = schoolpro_parent_concerns.school_id
      and g.student_id = schoolpro_parent_concerns.student_id
      and g.guardian_user_id = auth.uid() and g.status = 'active'
  )
);

drop policy if exists "Authorised staff manage parent concerns" on public.schoolpro_parent_concerns;
create policy "Authorised staff manage parent concerns" on public.schoolpro_parent_concerns
for all to authenticated using (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array[
    'proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master','nurse'
  ]::public.school_member_role[])
) with check (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array[
    'proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master','nurse'
  ]::public.school_member_role[])
);

drop policy if exists "Parents read visible concern updates" on public.schoolpro_parent_concern_updates;
create policy "Parents read visible concern updates" on public.schoolpro_parent_concern_updates
for select to authenticated using (
  parent_visible
  and coalesce(private.is_active_account(),false)
  and exists (
    select 1 from public.schoolpro_parent_concerns c
    join public.schoolpro_guardian_links g on g.school_id=c.school_id and g.student_id=c.student_id
    where c.id=schoolpro_parent_concern_updates.concern_id
      and c.school_id=schoolpro_parent_concern_updates.school_id
      and c.parent_user_id=auth.uid()
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
);

drop policy if exists "Parents add messages to own concerns" on public.schoolpro_parent_concern_updates;
create policy "Parents add messages to own concerns" on public.schoolpro_parent_concern_updates
for insert to authenticated with check (
  author_user_id=auth.uid() and parent_visible
  and exists (
    select 1 from public.schoolpro_parent_concerns c
    join public.schoolpro_guardian_links g on g.school_id=c.school_id and g.student_id=c.student_id
    where c.id=schoolpro_parent_concern_updates.concern_id
      and c.school_id=schoolpro_parent_concern_updates.school_id
      and c.parent_user_id=auth.uid()
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
);

drop policy if exists "Authorised staff manage concern updates" on public.schoolpro_parent_concern_updates;
create policy "Authorised staff manage concern updates" on public.schoolpro_parent_concern_updates
for all to authenticated using (
  private.has_school_access(school_id,array[
    'proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master','nurse'
  ]::public.school_member_role[])
) with check (
  private.has_school_access(school_id,array[
    'proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master','nurse'
  ]::public.school_member_role[])
);

drop policy if exists "Families read published health updates" on public.schoolpro_family_health_updates;
create policy "Families read published health updates" on public.schoolpro_family_health_updates
for select to authenticated using (
  published and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_family_health_updates.school_id
      and g.student_id=schoolpro_family_health_updates.student_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
);

drop policy if exists "Clinic staff manage family health updates" on public.schoolpro_family_health_updates;
create policy "Clinic staff manage family health updates" on public.schoolpro_family_health_updates
for all to authenticated using (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array[
    'proprietor','administrator','nurse','counsellor'
  ]::public.school_member_role[])
) with check (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array[
    'proprietor','administrator','nurse','counsellor'
  ]::public.school_member_role[])
);

grant select,insert,update on public.schoolpro_parent_concerns to authenticated;
grant select,insert on public.schoolpro_parent_concern_updates to authenticated;
grant select,insert,update on public.schoolpro_family_health_updates to authenticated;
