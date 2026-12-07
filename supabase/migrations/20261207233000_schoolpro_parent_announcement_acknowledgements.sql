create table if not exists public.schoolpro_parent_announcement_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  announcement_id uuid not null references public.schoolpro_announcements(id) on delete cascade,
  guardian_user_id uuid not null references auth.users(id) on delete cascade,
  acknowledged_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(school_id,announcement_id,guardian_user_id)
);
create index if not exists schoolpro_parent_announcement_ack_school_idx
  on public.schoolpro_parent_announcement_acknowledgements(school_id,announcement_id,acknowledged_at desc);

alter table public.schoolpro_parent_announcement_acknowledgements enable row level security;
grant select,insert on public.schoolpro_parent_announcement_acknowledgements to authenticated;

create policy "parent read own announcement acknowledgements"
on public.schoolpro_parent_announcement_acknowledgements
for select to authenticated
using (
  guardian_user_id=auth.uid()
  and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_announcement_acknowledgements.school_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
);

create policy "parent acknowledge published family announcements"
on public.schoolpro_parent_announcement_acknowledgements
for insert to authenticated
with check (
  guardian_user_id=auth.uid()
  and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1
    from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_announcement_acknowledgements.school_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
  and exists (
    select 1
    from public.schoolpro_announcements a
    where a.id=schoolpro_parent_announcement_acknowledgements.announcement_id
      and a.school_id=schoolpro_parent_announcement_acknowledgements.school_id
      and a.published is true
      and lower(trim(coalesce(a.audience,''))) in (
        'all','everyone','parents','parent','parent/guardian','parent/guardians',
        'parents/guardians','parent_guardians','parents & guardians',
        'students and parents','students & parents','families'
      )
  )
);

create policy "school announcement managers read family acknowledgements"
on public.schoolpro_parent_announcement_acknowledgements
for select to authenticated
using (
  coalesce(private.is_active_account(),false)
  and private.schoolpro_module_allowed(school_id,'announcements')
);
