-- Global SchoolPro baseline: Monday-Friday are instructional days unless a
-- school has saved its own complete seven-day pattern or timetable.
-- Timetable precedence and dated exceptions remain unchanged.
create or replace function private.schoolpro_is_instructional_day(
  p_school uuid,p_session text,p_class uuid,p_day date
) returns boolean
language plpgsql stable set search_path=''
as $function$
declare
  v_exception_type text;
  v_weekday_count integer;
begin
  select x.exception_type into v_exception_type
  from public.schoolpro_instructional_calendar_exceptions x
  where x.school_id=p_school and x.session=p_session and x.calendar_date=p_day;
  if found then return v_exception_type='make_up_instructional'; end if;

  if exists(select 1 from public.schoolpro_calendar_events e
    where e.school_id=p_school and (e.session=p_session or e.session is null)
      and (e.class_id=p_class or e.class_id is null)
      and e.event_date<=p_day and coalesce(e.end_date,e.event_date)>=p_day
      and e.attendance_impact='school_closure') then
    return false;
  end if;

  if exists(select 1 from public.schoolpro_calendar_events e
    where e.school_id=p_school and (e.session=p_session or e.session is null)
      and (e.class_id=p_class or e.class_id is null)
      and e.event_date<=p_day and coalesce(e.end_date,e.event_date)>=p_day
      and e.attendance_impact in ('instructional_activity','make_up_instructional_day')) then
    return true;
  end if;

  if exists(select 1 from public.schoolpro_timetable_entries t
    where t.school_id=p_school and t.session=p_session and t.class_id=p_class) then
    return exists(select 1 from public.schoolpro_timetable_entries t
      where t.school_id=p_school and t.session=p_session and t.class_id=p_class
        and t.weekday=extract(isodow from p_day)::smallint);
  end if;

  if exists(select 1 from public.schoolpro_timetable_entries t
    where t.school_id=p_school and t.session=p_session and t.class_id is null) then
    return exists(select 1 from public.schoolpro_timetable_entries t
      where t.school_id=p_school and t.session=p_session and t.class_id is null
        and t.weekday=extract(isodow from p_day)::smallint);
  end if;

  select count(*)::integer into v_weekday_count
  from public.schoolpro_instructional_weekdays w
  where w.school_id=p_school and w.session=p_session;

  if v_weekday_count=0 then
    -- No school-specific pattern has been saved: inherit the platform default.
    return extract(isodow from p_day)::integer between 1 and 5;
  end if;

  if v_weekday_count<>7 or not exists(
    select 1 from public.schoolpro_instructional_calendar_settings s
    where s.school_id=p_school and s.session=p_session and s.is_configured
  ) then
    raise exception 'The saved weekly instructional pattern is incomplete; an administrator must complete all seven weekdays';
  end if;

  return exists(select 1 from public.schoolpro_instructional_weekdays w
    where w.school_id=p_school and w.session=p_session
      and w.iso_weekday=extract(isodow from p_day)::smallint and w.is_instructional);
end;
$function$;

revoke all on function private.schoolpro_is_instructional_day(uuid,text,uuid,date) from public,anon,authenticated;
grant execute on function private.schoolpro_is_instructional_day(uuid,text,uuid,date) to authenticated;
