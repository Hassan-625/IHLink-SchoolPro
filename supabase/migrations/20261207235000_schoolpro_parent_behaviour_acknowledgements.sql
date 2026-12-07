create table if not exists public.schoolpro_family_behaviour_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  behaviour_update_id uuid not null references public.schoolpro_family_behaviour_updates(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  guardian_user_id uuid not null references auth.users(id) on delete cascade,
  acknowledged_at timestamptz not null default now(),
  constraint schoolpro_family_behaviour_ack_unique unique (behaviour_update_id, guardian_user_id)
);

create index if not exists schoolpro_family_behaviour_ack_school_update_idx
  on public.schoolpro_family_behaviour_acknowledgements(school_id, behaviour_update_id);
create index if not exists schoolpro_family_behaviour_ack_guardian_idx
  on public.schoolpro_family_behaviour_acknowledgements(guardian_user_id, school_id);

alter table public.schoolpro_family_behaviour_acknowledgements enable row level security;
revoke all on table public.schoolpro_family_behaviour_acknowledgements from anon, authenticated;
grant select, insert on table public.schoolpro_family_behaviour_acknowledgements to authenticated;

drop policy if exists "Families read their behaviour acknowledgements" on public.schoolpro_family_behaviour_acknowledgements;
create policy "Families read their behaviour acknowledgements"
  on public.schoolpro_family_behaviour_acknowledgements for select to authenticated
  using (
    guardian_user_id = (select auth.uid())
    and private.is_active_account()
    and private.schoolpro_operationally_active(school_id)
    and exists (
      select 1 from public.schoolpro_guardian_links g
      where g.school_id = schoolpro_family_behaviour_acknowledgements.school_id
        and g.student_id = schoolpro_family_behaviour_acknowledgements.student_id
        and g.guardian_user_id = (select auth.uid())
        and g.status = 'active'
    )
  );

drop policy if exists "Families acknowledge published behaviour updates" on public.schoolpro_family_behaviour_acknowledgements;
create policy "Families acknowledge published behaviour updates"
  on public.schoolpro_family_behaviour_acknowledgements for insert to authenticated
  with check (
    guardian_user_id = (select auth.uid())
    and private.is_active_account()
    and private.schoolpro_operationally_active(school_id)
    and exists (
      select 1 from public.schoolpro_guardian_links g
      where g.school_id = schoolpro_family_behaviour_acknowledgements.school_id
        and g.student_id = schoolpro_family_behaviour_acknowledgements.student_id
        and g.guardian_user_id = (select auth.uid())
        and g.status = 'active'
    )
    and exists (
      select 1 from public.schoolpro_family_behaviour_updates u
      where u.id = schoolpro_family_behaviour_acknowledgements.behaviour_update_id
        and u.school_id = schoolpro_family_behaviour_acknowledgements.school_id
        and u.student_id = schoolpro_family_behaviour_acknowledgements.student_id
        and u.published = true
    )
  );

drop policy if exists "Behaviour staff read family acknowledgements" on public.schoolpro_family_behaviour_acknowledgements;
create policy "Behaviour staff read family acknowledgements"
  on public.schoolpro_family_behaviour_acknowledgements for select to authenticated
  using (
    private.schoolpro_operationally_active(school_id)
    and private.has_school_access(school_id,array[
      'proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master'
    ]::public.school_member_role[])
  );