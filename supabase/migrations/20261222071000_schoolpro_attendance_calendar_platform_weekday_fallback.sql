-- When no timetable or school-specific weekly pattern exists, use the platform Monday-Friday default.
-- An explicitly started but incomplete seven-day configuration remains an error.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_old := $old$
      v_source:='configured_weekdays';
    end if;
  end if;

  if v_source='configured_weekdays' and not exists(
    select 1 from public.schoolpro_instructional_calendar_settings s
    where s.school_id=p_school and s.session=p_session and s.is_configured
  ) then
    raise exception 'Configure the weekly instructional pattern or add a class/school timetable before calculating attendance';
  end if;
  if v_source='configured_weekdays' and
     (select count(*) from public.schoolpro_instructional_weekdays w
      where w.school_id=p_school and w.session=p_session)<>7 then
    raise exception 'The configured weekly instructional pattern must define all seven weekdays';
  end if;
$old$;
  v_new := $new$
      if not exists(
        select 1 from public.schoolpro_instructional_calendar_settings s
        where s.school_id=p_school and s.session=p_session and s.is_configured
      ) and not exists(
        select 1 from public.schoolpro_instructional_weekdays w
        where w.school_id=p_school and w.session=p_session
      ) then
        v_source:='platform_default_weekdays';
      else
        v_source:='configured_weekdays';
        if not exists(
          select 1 from public.schoolpro_instructional_calendar_settings s
          where s.school_id=p_school and s.session=p_session and s.is_configured
        ) then
          raise exception 'Configure all seven weekdays or add a class/school timetable before calculating attendance';
        end if;
        if (select count(*) from public.schoolpro_instructional_weekdays w
            where w.school_id=p_school and w.session=p_session)<>7 then
          raise exception 'The configured weekly instructional pattern must define all seven weekdays';
        end if;
      end if;
    end if;
  end if;
$new$;

  v_definition := pg_get_functiondef(
    'public.schoolpro_attendance_calendar_summary(uuid,text,text,uuid,uuid,date,date)'::regprocedure
  );
  if position(v_old in v_definition)=0 then
    raise exception 'Expected attendance calendar guard was not found; migration stopped safely';
  end if;
  execute replace(v_definition,v_old,v_new);

  v_old := $old$
        v_source:='configured_weekdays';
        if not exists(select 1 from public.schoolpro_instructional_calendar_settings s
          where s.school_id=p_school and s.session=p_session and s.is_configured)
          or (select count(*) from public.schoolpro_instructional_weekdays w
              where w.school_id=p_school and w.session=p_session)<>7 then
          raise exception 'Configure the weekly instructional pattern or add a class/school timetable before calculating attendance';
        end if;
$old$;
  v_new := $new$
        if not exists(select 1 from public.schoolpro_instructional_calendar_settings s
          where s.school_id=p_school and s.session=p_session and s.is_configured)
          and not exists(select 1 from public.schoolpro_instructional_weekdays w
            where w.school_id=p_school and w.session=p_session) then
          v_source:='platform_default_weekdays';
        else
          v_source:='configured_weekdays';
          if not exists(select 1 from public.schoolpro_instructional_calendar_settings s
            where s.school_id=p_school and s.session=p_session and s.is_configured) then
            raise exception 'Configure all seven weekdays or add a class/school timetable before calculating attendance';
          end if;
          if (select count(*) from public.schoolpro_instructional_weekdays w
              where w.school_id=p_school and w.session=p_session)<>7 then
            raise exception 'The configured weekly instructional pattern must define all seven weekdays';
          end if;
        end if;
      end if;
    end if;
$new$;
  v_definition := pg_get_functiondef(
    'public.schoolpro_attendance_class_calendar_summary(uuid,text,uuid,uuid[],date,date)'::regprocedure
  );
  if position(v_old in v_definition)=0 then
    raise exception 'Expected class attendance calendar guard was not found; migration stopped safely';
  end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;
