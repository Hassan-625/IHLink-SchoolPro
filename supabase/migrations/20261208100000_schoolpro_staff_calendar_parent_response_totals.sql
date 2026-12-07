create or replace function private.schoolpro_calendar_parent_response_totals(
  p_school_id uuid,
  p_session text
)
returns table (
  event_id uuid,
  attending bigint,
  not_attending bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null
     or not coalesce(private.is_active_account(), false)
     or not private.schoolpro_operationally_active(p_school_id)
     or not private.schoolpro_module_allowed(p_school_id, 'calendar') then
    raise exception 'Calendar permission required';
  end if;

  return query
  select
    r.event_id,
    count(*) filter (where r.response = 'attending') as attending,
    count(*) filter (where r.response = 'not_attending') as not_attending
  from public.schoolpro_parent_calendar_responses r
  join public.schoolpro_calendar_events e
    on e.id = r.event_id
   and e.school_id = r.school_id
  where r.school_id = p_school_id
    and e.session = p_session
  group by r.event_id;
end;
$function$;

revoke all on function private.schoolpro_calendar_parent_response_totals(uuid, text) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.schoolpro_calendar_parent_response_totals(uuid, text) to authenticated;

create or replace function public.schoolpro_calendar_parent_response_totals(
  p_school_id uuid,
  p_session text
)
returns table (
  event_id uuid,
  attending bigint,
  not_attending bigint
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select *
  from private.schoolpro_calendar_parent_response_totals(p_school_id, p_session);
$function$;

revoke all on function public.schoolpro_calendar_parent_response_totals(uuid, text) from public, anon;
grant execute on function public.schoolpro_calendar_parent_response_totals(uuid, text) to authenticated;
