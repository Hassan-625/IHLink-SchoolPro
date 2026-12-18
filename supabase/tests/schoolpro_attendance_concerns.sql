-- Attendance concern configuration, escalation, guardian delivery and audit contracts.
-- Run after ordered migrations on a disposable local Supabase database.
begin;

do $test$
declare
  t text;
  fn text;
begin
  foreach t in array array[
    'schoolpro_attendance_concern_settings',
    'schoolpro_attendance_concerns',
    'schoolpro_attendance_concern_events'
  ] loop
    if to_regclass('public.'||t) is null then
      raise exception 'Attendance concern table % is missing',t;
    end if;
    if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then
      raise exception 'RLS is not enabled on %',t;
    end if;
    if has_table_privilege('anon','public.'||t,'SELECT')
       or has_table_privilege('anon','public.'||t,'INSERT')
       or has_table_privilege('anon','public.'||t,'UPDATE')
       or has_table_privilege('anon','public.'||t,'DELETE') then
      raise exception 'Anonymous access remains on %',t;
    end if;
  end loop;

  if not exists(select 1 from pg_indexes where schemaname='public'
    and indexname='schoolpro_attendance_concerns_active_key'
    and indexdef like '%WHERE (status <> ''resolved''::text)%') then
    raise exception 'One active concern per student/session/term/type uniqueness is missing';
  end if;

  if not exists(select 1 from pg_trigger where tgrelid='public.schoolpro_attendance'::regclass
    and tgname='schoolpro_attendance_evaluate_concerns' and not tgisinternal) then
    raise exception 'Attendance concern evaluator trigger is missing';
  end if;

  fn:=pg_get_functiondef('public.schoolpro_attendance_calendar_summary(uuid,text,text,uuid,uuid,date,date)'::regprocedure);
  if position('eligible_dates date[]' in fn)=0
     or position('array_agg(d.day::date order by d.day)' in fn)=0
     or position('schoolpro_enrollment_history' in fn)=0 then
    raise exception 'Calendar summary must return the exact eligible instructional dates for reports';
  end if;

  if not exists(select 1 from pg_policies where schemaname='public'
    and tablename='schoolpro_timetable_entries'
    and policyname='C0 schoolwide timetable read for active staff'
    and qual like '%class_id IS NULL%') then
    raise exception 'Active Form Masters must be able to read schoolwide timetable rows';
  end if;

  if not exists(select 1 from pg_policies where schemaname='public'
    and tablename='schoolpro_calendar_events'
    and policyname='C0 calendar events owner and platform admin read'
    and qual like '%private.is_admin%') then
    raise exception 'Platform Super Admins and school owners must be able to read dated calendar events';
  end if;

  fn:=pg_get_functiondef('public.schoolpro_attendance_class_calendar_summary(uuid,text,uuid,uuid[],date,date)'::regprocedure);
  if position('v_calendar_cache' in fn)=0
     or position('v_term_open_dates' in fn)=0
     or position('eligible_dates:=v_open_dates' in fn)=0 then
    raise exception 'Class calendar summaries must cache class dates once and reuse them across the roster';
  end if;

  fn:=pg_get_functiondef('private.schoolpro_enforce_instructional_attendance_day()'::regprocedure);
  if position('schoolpro_is_instructional_day' in fn)=0
     or position('term_start_date' in fn)=0
     or position('admission_date' in fn)=0
     or position('transferred_out_at' in fn)=0
     or position('schoolpro_enrollment_history' in fn)=0
     or position('non-instructional school day' in fn)=0 then
    raise exception 'Daily attendance validation must use the same timetable and calendar exception rules as term summaries';
  end if;

  fn:=pg_get_functiondef('private.schoolpro_evaluate_attendance_concerns()'::regprocedure);
  if position('late_lookback_instructional_days' in fn)=0
     or position('unexplained_absence_lookback_instructional_days' in fn)=0
     or position('status=''late''' in fn)=0
     or position('status=''absent''' in fn)=0
     or position('frequent_absence' in fn)=0
     or position('schoolpro_is_instructional_day' in fn)=0
     or position('nullif(btrim(a.notes)' in fn)=0
     or position('schoolpro_guardian_links' in fn)=0
     or position('schoolpro_notifications' in fn)=0
     or position('attendance_reconciled' in fn)=0
     or position('Automatically closed after an attendance correction' in fn)=0 then
    raise exception 'Attendance concern evaluator does not apply configured thresholds and notification routing';
  end if;

  if not exists(select 1 from pg_policies where schemaname='public'
    and tablename='schoolpro_attendance_concern_events'
    and policyname='Attendance concern events assigned staff read'
    and qual like '%schoolpro_can_read_attendance_concern_events%') then
    raise exception 'Internal attendance concern events are not restricted by the staff-only policy';
  end if;

  fn:=pg_get_functiondef('private.schoolpro_can_read_attendance_concern_row(uuid,uuid,uuid,boolean)'::regprocedure);
  if position('p_parent_notified' in fn)=0
     or position('guardian_user_id' in fn)=0 then
    raise exception 'Guardian concern visibility must depend on parent notification after review';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public'
    and tablename='schoolpro_attendance_concerns'
    and policyname='Attendance concerns assigned staff and linked guardians read'
    and qual like '%schoolpro_can_read_attendance_concern_row%') then
    raise exception 'Attendance concern RLS must use post-notification guardian visibility';
  end if;

  fn:=pg_get_functiondef('private.schoolpro_can_read_attendance_concern_settings(uuid)'::regprocedure);
  if position('form_teacher_id' in fn)=0 or position('guardian_user_id' in fn)>0 then
    raise exception 'Concern thresholds must be readable by assigned Form Masters but not guardians';
  end if;

  fn:=pg_get_functiondef('private.schoolpro_can_read_attendance_concern_events(uuid,uuid)'::regprocedure);
  if position('form_teacher_id' in fn)=0 or position('discipline_master' in fn)=0
     or position('guardian_user_id' in fn)>0 then
    raise exception 'Concern audit events must be visible to assigned staff and school authorities, never guardians';
  end if;

  fn:=pg_get_functiondef('public.schoolpro_review_attendance_concern(uuid,text)'::regprocedure);
  if position('school_review_completed' in fn)=0 or position('review_note' in fn)=0
     or position('form_teacher_id' in fn)=0 then
    raise exception 'School review must be authorized, noted and auditable before parent notification';
  end if;

  fn:=pg_get_functiondef('public.schoolpro_notify_attendance_concern_guardians(uuid)'::regprocedure);
  if position('auth.uid()' in fn)=0 or position('guardian_user_id' in fn)=0
     or position('after_review' in fn)=0 or position('under_review' in fn)=0 then
    raise exception 'Guardian notification RPC must verify reviewer access and log after-review delivery';
  end if;

  fn:=pg_get_functiondef('public.schoolpro_resolve_attendance_concern(uuid,text)'::regprocedure);
  if position('resolution_note' in fn)=0 or position('proprietor' in fn)=0
     or position('administrator' in fn)=0 then
    raise exception 'Concern resolution must require a note and school-leader authorization';
  end if;

  foreach t in array array['schoolpro_attendance_period_summaries','schoolpro_attendance_period_summary_events'] loop
    if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then
      raise exception 'RLS is not enabled on %',t;
    end if;
    if has_table_privilege('authenticated','public.'||t,'INSERT')
       or has_table_privilege('authenticated','public.'||t,'UPDATE')
       or has_table_privilege('authenticated','public.'||t,'DELETE') then
      raise exception 'Cumulative attendance tables must be read-only through direct client access: %',t;
    end if;
  end loop;

  fn:=pg_get_functiondef('public.schoolpro_save_instructional_weekdays(uuid,text,smallint[])'::regprocedure);
  if position('schoolpro_can_manage_instructional_calendar' in fn)=0
     or position('generate_series(1,7)' in fn)=0
     or position('is_configured' in fn)=0 then
    raise exception 'Weekly instructional pattern must be administrator-controlled and save all seven weekdays';
  end if;

  fn:=pg_get_functiondef('private.schoolpro_result_access(uuid,text,text)'::regprocedure);
  if position('schoolpro_attendance_calendar_summary' in fn)=0
     or position('schoolpro_attendance_period_summaries' in fn)=0
     or position('schoolpro_enrollment_history' in fn)=0
     or position('present_days+v_summary.late_days' in fn)=0
     or position('class_days' in fn)>0
     or position('coalesce(excused_days,0)' in fn)>0 then
    raise exception 'Result release must use calendar-derived days and cumulative attendance without subtracting excused days';
  end if;

  fn:=pg_get_functiondef('public.schoolpro_save_attendance_period_summary(uuid,uuid,uuid,text,text,integer,integer,integer,integer,text)'::regprocedure);
  if position('schoolpro_attendance_calendar_summary' in fn)=0
     or position('calendar-derived' in fn)=0
     or position('schoolpro_attendance' in fn)=0
     or position('correction_note' in fn)=0 then
    raise exception 'Form Master cumulative submission must derive open days, reject daily overlap and audit corrections';
  end if;

  fn:=pg_get_functiondef('private.schoolpro_enforce_no_attendance_summary_overlap()'::regprocedure);
  if position('schoolpro_attendance_period_summaries' in fn)=0
     or position('attendance_date' in fn)=0 then
    raise exception 'Daily attendance must reject overlap with active cumulative summaries';
  end if;

  if not exists(select 1 from pg_policy where polrelid='public.schoolpro_attendance_concerns'::regclass and polcmd='r')
     or not exists(select 1 from pg_policy where polrelid='public.schoolpro_attendance_concerns'::regclass and polcmd='w') then
    raise exception 'Attendance concern read/update RLS policies are missing';
  end if;

  raise notice 'PASS: attendance concern thresholds, deduplication, role checks, guardian links and audit contracts';
end
$test$;

rollback;
