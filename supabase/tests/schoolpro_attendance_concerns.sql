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

  fn:=pg_get_functiondef('private.schoolpro_evaluate_attendance_concerns()'::regprocedure);
  if position('late_lookback_instructional_days' in fn)=0
     or position('unexplained_absence_lookback_instructional_days' in fn)=0
     or position('status=''late''' in fn)=0
     or position('status=''absent''' in fn)=0
     or position('frequent_absence' in fn)=0
     or position('schoolpro_is_instructional_day' in fn)=0
     or position('nullif(btrim(recent.notes)' in fn)=0
     or position('schoolpro_guardian_links' in fn)=0
     or position('schoolpro_notifications' in fn)=0 then
    raise exception 'Attendance concern evaluator does not apply configured thresholds and notification routing';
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

  if not exists(select 1 from pg_policy where polrelid='public.schoolpro_attendance_concerns'::regclass and polcmd='r')
     or not exists(select 1 from pg_policy where polrelid='public.schoolpro_attendance_concerns'::regclass and polcmd='w') then
    raise exception 'Attendance concern read/update RLS policies are missing';
  end if;

  raise notice 'PASS: attendance concern thresholds, deduplication, role checks, guardian links and audit contracts';
end
$test$;

rollback;
