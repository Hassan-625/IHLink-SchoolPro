alter table public.schoolpro_calendar_events
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz,
  add column if not exists location text,
  add column if not exists meeting_mode text not null default 'in_person',
  add column if not exists meeting_url text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'schoolpro_calendar_events_meeting_mode_check'
      and conrelid = 'public.schoolpro_calendar_events'::regclass
  ) then
    alter table public.schoolpro_calendar_events
      add constraint schoolpro_calendar_events_meeting_mode_check
      check (meeting_mode in ('in_person', 'virtual', 'hybrid'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'schoolpro_calendar_events_time_order_check'
      and conrelid = 'public.schoolpro_calendar_events'::regclass
  ) then
    alter table public.schoolpro_calendar_events
      add constraint schoolpro_calendar_events_time_order_check
      check (starts_at is null or ends_at is null or ends_at > starts_at);
  end if;
end $$;

create index if not exists schoolpro_calendar_events_session_start_idx
  on public.schoolpro_calendar_events (school_id, session, starts_at)
  where starts_at is not null;
