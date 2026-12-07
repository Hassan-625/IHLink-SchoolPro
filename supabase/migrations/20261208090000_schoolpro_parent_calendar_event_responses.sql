create table if not exists public.schoolpro_parent_calendar_responses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  event_id uuid not null references public.schoolpro_calendar_events(id) on delete cascade,
  guardian_user_id uuid not null references auth.users(id) on delete cascade,
  response text not null check (response in ('attending','not_attending')),
  responded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (school_id,event_id,guardian_user_id)
);

create index if not exists schoolpro_parent_calendar_responses_event_idx
  on public.schoolpro_parent_calendar_responses(school_id,event_id,response);

alter table public.schoolpro_parent_calendar_responses enable row level security;
revoke all on public.schoolpro_parent_calendar_responses from anon, authenticated;
grant select on public.schoolpro_parent_calendar_responses to authenticated;
grant insert (school_id,event_id,guardian_user_id,response) on public.schoolpro_parent_calendar_responses to authenticated;
grant update (response,responded_at) on public.schoolpro_parent_calendar_responses to authenticated;

create policy "parents read own calendar event responses"
on public.schoolpro_parent_calendar_responses
for select to authenticated
using (
  guardian_user_id=auth.uid()
  and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_calendar_responses.school_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
);

create policy "parents respond to linked family calendar events"
on public.schoolpro_parent_calendar_responses
for insert to authenticated
with check (
  guardian_user_id=auth.uid()
  and response in ('attending','not_attending')
  and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_calendar_responses.school_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
  and exists (
    select 1 from public.schoolpro_calendar_events e
    where e.id=schoolpro_parent_calendar_responses.event_id
      and e.school_id=schoolpro_parent_calendar_responses.school_id
      and (
        e.class_id is null
        or private.schoolpro_family_class_read(e.school_id,e.class_id,e.session)
      )
  )
);

create policy "parents update own calendar event responses"
on public.schoolpro_parent_calendar_responses
for update to authenticated
using (
  guardian_user_id=auth.uid()
  and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_calendar_responses.school_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
  and exists (
    select 1 from public.schoolpro_calendar_events e
    where e.id=schoolpro_parent_calendar_responses.event_id
      and e.school_id=schoolpro_parent_calendar_responses.school_id
      and (
        e.class_id is null
        or private.schoolpro_family_class_read(e.school_id,e.class_id,e.session)
      )
  )
)
with check (
  guardian_user_id=auth.uid()
  and response in ('attending','not_attending')
  and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_calendar_responses.school_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
  and exists (
    select 1 from public.schoolpro_calendar_events e
    where e.id=schoolpro_parent_calendar_responses.event_id
      and e.school_id=schoolpro_parent_calendar_responses.school_id
      and (
        e.class_id is null
        or private.schoolpro_family_class_read(e.school_id,e.class_id,e.session)
      )
  )
);
