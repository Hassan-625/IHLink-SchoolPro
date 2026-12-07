-- Explicitly published, parent-safe student behaviour updates.
create table if not exists public.schoolpro_family_behaviour_updates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  source_discipline_record_id uuid references public.schoolpro_discipline_records(id) on delete set null,
  title text not null check (char_length(trim(title)) between 3 and 160),
  category text not null default 'behaviour' check (category in ('positive','behaviour','support','follow_up','other')),
  parent_safe_summary text not null check (char_length(trim(parent_safe_summary)) between 5 and 4000),
  support_action text,
  follow_up_at date,
  published boolean not null default false,
  published_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not published or published_at is not null)
);
create index if not exists schoolpro_family_behaviour_parent_idx
 on public.schoolpro_family_behaviour_updates(school_id,student_id,published,published_at desc);
alter table public.schoolpro_family_behaviour_updates enable row level security;
drop policy if exists "Families read published behaviour updates" on public.schoolpro_family_behaviour_updates;
create policy "Families read published behaviour updates"
 on public.schoolpro_family_behaviour_updates for select to authenticated using (
  published and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
   select 1 from public.schoolpro_guardian_links g
   where g.school_id=schoolpro_family_behaviour_updates.school_id
    and g.student_id=schoolpro_family_behaviour_updates.student_id
    and g.guardian_user_id=auth.uid() and g.status='active'
  )
 );
drop policy if exists "Discipline staff read family behaviour updates" on public.schoolpro_family_behaviour_updates;
create policy "Discipline staff read family behaviour updates"
 on public.schoolpro_family_behaviour_updates for select to authenticated using (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array[
   'proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master'
  ]::public.school_member_role[])
 );
drop policy if exists "Discipline staff create family behaviour updates" on public.schoolpro_family_behaviour_updates;
create policy "Discipline staff create family behaviour updates"
 on public.schoolpro_family_behaviour_updates for insert to authenticated with check (
  created_by=auth.uid()
  and private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array[
   'proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master'
  ]::public.school_member_role[])
 );
drop policy if exists "Discipline staff update family behaviour updates" on public.schoolpro_family_behaviour_updates;
create policy "Discipline staff update family behaviour updates"
 on public.schoolpro_family_behaviour_updates for update to authenticated using (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array[
   'proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master'
  ]::public.school_member_role[])
 ) with check (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array[
   'proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master'
  ]::public.school_member_role[])
 );
grant select,insert,update on public.schoolpro_family_behaviour_updates to authenticated;