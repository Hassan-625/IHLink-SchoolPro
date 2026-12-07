alter table public.schoolpro_calendar_events
  add column if not exists rsvp_deadline timestamptz;

comment on column public.schoolpro_calendar_events.rsvp_deadline is
  'Optional cutoff timestamp after which parent/guardian RSVP responses are rejected.';

create or replace function private.schoolpro_enforce_parent_calendar_rsvp_deadline()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  cutoff timestamptz;
begin
  select e.rsvp_deadline
    into cutoff
  from public.schoolpro_calendar_events e
  where e.id = new.event_id
    and e.school_id = new.school_id;

  if cutoff is not null and now() >= cutoff then
    raise exception 'The RSVP deadline for this event has passed'
      using errcode = '22023';
  end if;

  return new;
end;
$function$;

revoke all on function private.schoolpro_enforce_parent_calendar_rsvp_deadline() from public, anon, authenticated;

drop trigger if exists schoolpro_enforce_parent_calendar_rsvp_deadline
  on public.schoolpro_parent_calendar_responses;

create trigger schoolpro_enforce_parent_calendar_rsvp_deadline
  before insert or update of response
  on public.schoolpro_parent_calendar_responses
  for each row
  execute function private.schoolpro_enforce_parent_calendar_rsvp_deadline();
