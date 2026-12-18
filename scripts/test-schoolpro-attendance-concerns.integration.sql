-- Disposable PostgreSQL integration test for attendance concern escalation.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema private;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create type public.school_member_role as enum ('proprietor','administrator','vice_principal','head_teacher','discipline_master','teacher','class_teacher');
create type public.user_role as enum ('super_admin');
create table public.schoolpro_schools(id uuid primary key,owner_id uuid);
create table public.schoolpro_students(
 id uuid primary key,school_id uuid not null references public.schoolpro_schools(id),class_id uuid,
 admission_date date,transferred_out_at timestamptz
);
create table public.schoolpro_finance_settings(
 school_id uuid primary key,block_results_for_attendance boolean not null default false,
 minimum_attendance_percent numeric,block_results_when_owing boolean not null default false,allowed_outstanding numeric
);
create table public.schoolpro_invoices(
 id uuid primary key default gen_random_uuid(),school_id uuid,student_id uuid,amount_due numeric,amount_paid numeric,
 result_hold boolean,term text,session text,status text
);
create table public.schoolpro_result_access_overrides(
 id uuid primary key default gen_random_uuid(),school_id uuid,student_id uuid,term text,session text,allowed boolean
);
create table public.schoolpro_result_term_settings(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,session text not null,term text not null,
 term_start_date date,term_end_date date
);
create table public.schoolpro_instructional_calendar_settings(
 school_id uuid not null,session text not null,is_configured boolean not null default false,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 created_by uuid,updated_by uuid,primary key(school_id,session)
);
create table public.schoolpro_instructional_weekdays(
 school_id uuid not null,session text not null,iso_weekday smallint not null,is_instructional boolean not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 created_by uuid,updated_by uuid,primary key(school_id,session,iso_weekday)
);
create table public.schoolpro_instructional_calendar_exceptions(
 school_id uuid not null,session text not null,calendar_date date not null,exception_type text not null,
 primary key(school_id,session,calendar_date)
);
create table public.schoolpro_timetable_entries(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,session text,class_id uuid,weekday smallint not null
);
create table public.schoolpro_calendar_events(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,session text,class_id uuid,
 event_date date not null,end_date date,attendance_impact text not null default 'ordinary'
);
create table public.schoolpro_members(id uuid primary key,school_id uuid not null references public.schoolpro_schools(id),user_id uuid not null,role text not null,status text not null default 'active');
create table public.schoolpro_classes(id uuid primary key,school_id uuid not null references public.schoolpro_schools(id),form_teacher_id uuid references public.schoolpro_members(id),archived_at timestamptz);
create table public.schoolpro_guardian_links(id uuid primary key default gen_random_uuid(),school_id uuid not null,student_id uuid not null,guardian_user_id uuid not null,status text not null default 'active');
create table public.schoolpro_notifications(
 id uuid primary key default gen_random_uuid(),school_id uuid,user_id uuid not null,title text not null,message text not null,
 kind text not null default 'info',href text,read_at timestamptz,created_at timestamptz not null default now(),event_key text
);
create unique index schoolpro_notifications_publication_event_uidx
 on public.schoolpro_notifications(school_id,user_id,event_key) where event_key is not null;
create table public.schoolpro_attendance(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,student_id uuid not null,class_id uuid not null,
 attendance_date date not null,status text not null,notes text,session text,term text
);
create function private.is_active_account() returns boolean language sql stable as $ select auth.uid() is not null $;
create function private.schoolpro_can_read_student(p_student uuid) returns boolean language sql stable as $ select true $;
create function private.is_admin(public.user_role[]) returns boolean language sql stable as $$ select false $$;
create function private.has_school_access(p_school uuid,p_roles public.school_member_role[])
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.schoolpro_members m where m.school_id=p_school
  and m.user_id=auth.uid() and m.status='active' and m.role=any(select unnest(p_roles)::text))
$$;
create function private.schoolpro_valid_session(p_session text)
returns boolean language sql stable as $$
 select p_session ~ '^[0-9]{4}/[0-9]{4}$'
$$;
create function private.schoolpro_can_manage_instructional_calendar(p_school uuid)
returns boolean language sql stable as $$
 select private.has_school_access(p_school,array['proprietor','administrator']::public.school_member_role[])
$$;
grant select,insert,update,delete on all tables in schema public to authenticated;
grant execute on all functions in schema private to authenticated;
\ir ../supabase/migrations/20261218060411_schoolpro_attendance_concerns.sql

insert into auth.users(id) values
 ('10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002'),
 ('10000000-0000-0000-0000-000000000003'),
 ('10000000-0000-0000-0000-000000000004');
insert into public.schoolpro_schools(id,owner_id) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
insert into public.schoolpro_finance_settings(school_id,block_results_for_attendance,minimum_attendance_percent,block_results_when_owing,allowed_outstanding)
values('20000000-0000-0000-0000-000000000001',true,75,false,0);

insert into public.schoolpro_members(id,school_id,user_id,role) values
 ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','class_teacher'),
 ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','administrator');
insert into public.schoolpro_classes(id,school_id,form_teacher_id) values
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001'),
 ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001'),
 ('40000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001');
insert into public.schoolpro_students(id,school_id,class_id) values
 ('50000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001'),
 ('50000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002'),
 ('50000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002'),
 ('50000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003');
insert into public.schoolpro_result_term_settings(school_id,session,term,term_start_date,term_end_date)
values('20000000-0000-0000-0000-000000000001','2026/2027','First Term',date '2026-09-07',date '2026-12-21');
insert into public.schoolpro_result_term_settings(school_id,session,term,term_start_date,term_end_date)
values('20000000-0000-0000-0000-000000000001','2026/2027','Second Term',date '2027-01-04',date '2027-01-08');
insert into public.schoolpro_instructional_calendar_settings(school_id,session,is_configured)
values('20000000-0000-0000-0000-000000000001','2026/2027',true);
insert into public.schoolpro_instructional_weekdays(school_id,session,iso_weekday,is_instructional)
select '20000000-0000-0000-0000-000000000001','2026/2027',d,d<=5 from generate_series(1,7) d;
insert into public.schoolpro_instructional_calendar_exceptions(school_id,session,calendar_date,exception_type)
values
 ('20000000-0000-0000-0000-000000000001','2026/2027',date '2026-10-01','public_holiday'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',date '2026-10-02','emergency_closure');
insert into public.schoolpro_timetable_entries(school_id,session,class_id,weekday)
select '20000000-0000-0000-0000-000000000001','2026/2027','40000000-0000-0000-0000-000000000001',d
from unnest(array[2,3,4]::smallint[]) d;
insert into public.schoolpro_calendar_events(school_id,session,class_id,event_date,end_date,attendance_impact)
values
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-09-24',null,'ordinary'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-09-27',null,'ordinary'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-10-01',null,'make_up_instructional_day'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-09-30',null,'school_closure'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-09-20',null,'make_up_instructional_day'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-09-26',null,'instructional_activity');
update public.schoolpro_students
set admission_date=date '2026-09-14',transferred_out_at='2026-10-06 12:00:00+01'
where id='50000000-0000-0000-0000-000000000001';
update public.schoolpro_students
set admission_date=date '2026-09-14',transferred_out_at='2026-10-06 12:00:00+01'
where id='50000000-0000-0000-0000-000000000002';
update public.schoolpro_students
set admission_date=date '2026-09-14',transferred_out_at=null
where id='50000000-0000-0000-0000-000000000003';
update public.schoolpro_students
set admission_date=date '2026-09-14',transferred_out_at='2026-10-06 12:00:00+01'
where id='50000000-0000-0000-0000-000000000004';

do $calendar_denominator_assert$
declare v record;
begin
 select * into v from public.schoolpro_attendance_calendar_summary(
  '20000000-0000-0000-0000-000000000001','2026/2027','First Term',
  '40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',null,null
 );
 if v.open_days<>10 or v.calendar_source<>'class_timetable' then
  raise exception 'Class timetable denominator expected 10 days; got %, source %',v.open_days,v.calendar_source;
 end if;
 if v.period_start<>date '2026-09-07' or v.period_end<>date '2026-12-21'
    or v.enrollment_start<>date '2026-09-14' or v.enrollment_end<>date '2026-10-06' then
  raise exception 'Term and student enrollment boundaries were not returned correctly: %',row_to_json(v);
 end if;

 select * into v from public.schoolpro_attendance_calendar_summary(
  '20000000-0000-0000-0000-000000000001','2026/2027','First Term',
  '40000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000002',null,null
 );
 if v.open_days<>16 or v.calendar_source<>'configured_weekdays' then
  raise exception 'Configured-weekday fallback expected 16 days; got %, source %',v.open_days,v.calendar_source;
 end if;
  if (select prosecdef from pg_proc where oid='public.schoolpro_attendance_calendar_summary(uuid,text,text,uuid,uuid,date,date)'::regprocedure)
     or (select prosecdef from pg_proc where oid='private.schoolpro_is_instructional_day(uuid,text,uuid,date)'::regprocedure) then
    raise exception 'Calendar calculation functions must remain SECURITY INVOKER';
  end if;
  if not has_function_privilege('authenticated','private.schoolpro_is_instructional_day(uuid,text,uuid,date)','EXECUTE')
     or has_function_privilege('anon','private.schoolpro_is_instructional_day(uuid,text,uuid,date)','EXECUTE') then
    raise exception 'Private instructional-day helper grants are not correctly scoped';
  end if;

  if not has_function_privilege('authenticated',
      'public.schoolpro_attendance_calendar_summary(uuid,text,text,uuid,uuid,date,date)','EXECUTE')
     or has_function_privilege('anon',
      'public.schoolpro_attendance_calendar_summary(uuid,text,text,uuid,uuid,date,date)','EXECUTE')
     or not has_function_privilege('authenticated',
      'public.schoolpro_attendance_class_calendar_summary(uuid,text,uuid,uuid[],date,date)','EXECUTE')
     or has_function_privilege('anon',
      'public.schoolpro_attendance_class_calendar_summary(uuid,text,uuid,uuid[],date,date)','EXECUTE') then
    raise exception 'Attendance calendar RPC grants are not correctly scoped';
  end if;

  select * into v from public.schoolpro_attendance_class_calendar_summary(
   '20000000-0000-0000-0000-000000000001','2026/2027',
   '40000000-0000-0000-0000-000000000001',
   array['50000000-0000-0000-0000-000000000001'::uuid],
   date '2026-09-07',date '2027-01-08'
  );
  if v.open_days<>10 or v.calendar_source<>'class_timetable' then
    raise exception 'Batch summary must exclude dates after transfer; got %, source %',v.open_days,v.calendar_source;
  end if;

  select * into v from public.schoolpro_attendance_class_calendar_summary(
   '20000000-0000-0000-0000-000000000001','2026/2027',
   '40000000-0000-0000-0000-000000000002',
   array['50000000-0000-0000-0000-000000000003'::uuid],
   date '2026-09-07',date '2027-01-08'
  );
  if v.open_days<>75 or v.calendar_source<>'configured_weekdays' then
    raise exception 'Batch summary must add instructional days across terms; got %, source %',v.open_days,v.calendar_source;
  end if;
end
$calendar_denominator_assert$;

-- Only a proprietor/administrator can configure the seven-day weekly fallback.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $weekday_authorization_assert$
begin
 begin
  perform public.schoolpro_save_instructional_weekdays(
   '20000000-0000-0000-0000-000000000001','2026/2027',array[1,2,3,4,5]::smallint[]
  );
  raise exception 'ASSERT: Form Master bypassed calendar administrator permission';
 exception when others then
  if sqlerrm like 'ASSERT:%' then raise; end if;
  if position('Only the proprietor or school administrator' in sqlerrm)=0 then raise; end if;
 end;
end
$weekday_authorization_assert$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
select public.schoolpro_save_instructional_weekdays(
 '20000000-0000-0000-0000-000000000001','2026/2027',array[1,2,3,4,5]::smallint[]
);
do $weekday_save_assert$
begin
 if (select count(*) from public.schoolpro_instructional_weekdays
     where school_id='20000000-0000-0000-0000-000000000001' and session='2026/2027')<>7
    or (select count(*) from public.schoolpro_instructional_weekdays
        where school_id='20000000-0000-0000-0000-000000000001' and session='2026/2027' and is_instructional)<>5
    or not exists(select 1 from public.schoolpro_instructional_calendar_settings
        where school_id='20000000-0000-0000-0000-000000000001' and session='2026/2027'
          and is_configured and updated_by='10000000-0000-0000-0000-000000000003') then
  raise exception 'Weekly instructional weekday configuration was not saved atomically';
 end if;
end
$weekday_save_assert$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);

insert into public.schoolpro_guardian_links(id,school_id,student_id,guardian_user_id,status) values
 ('60000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','active'),
 ('60000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004','active');

do $assert_defaults$
begin
 if not exists(select 1 from public.schoolpro_attendance_concern_settings
  where school_id='20000000-0000-0000-0000-000000000001'
    and late_threshold=3 and late_lookback_instructional_days=10
    and absence_threshold=4 and absence_lookback_instructional_days=10
    and unexplained_absence_threshold=2 and unexplained_absence_lookback_instructional_days=10
    and guardian_notification_mode='after_review') then
  raise exception 'Default attendance concern settings were not seeded';
 end if;
end
$assert_defaults$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
-- The assigned Form Master can save final cumulative counts for a student with no daily rows.
select public.schoolpro_save_attendance_period_summary(
 '20000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000002',
 '50000000-0000-0000-0000-000000000002',
 '2026/2027','First Term',10,1,3,2,null
) as cumulative_summary_id;

do $cumulative_summary_assert$
declare v record;
begin
 select * into v from public.schoolpro_attendance_period_summaries
 where student_id='50000000-0000-0000-0000-000000000002' and term='First Term';
 if v.open_days<>16 or v.present_days+v.late_days+v.absent_days+v.excused_days<>16
    or v.attendance_percentage<>68.75 or v.punctuality_percentage<>90.91
    or v.status<>'submitted' or v.revision<>1 then
  raise exception 'Cumulative summary did not reconcile or calculate percentages: %',row_to_json(v);
 end if;
end
$cumulative_summary_assert$;

-- Family result access must use the submitted summary percentage (68.75% initially).
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
do $result_access_before_correction$
declare v record;
begin
 select * into v from private.schoolpro_result_access(
  '50000000-0000-0000-0000-000000000002','First Term','2026/2027'
 );
 if v.allowed is distinct from false then
  raise exception 'Result access should be blocked below the configured 75 percent threshold';
 end if;
end
$result_access_before_correction$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);

do $correction_gate_assert$
begin
 begin
  perform public.schoolpro_save_attendance_period_summary(
   '20000000-0000-0000-0000-000000000001',
   '40000000-0000-0000-0000-000000000002',
   '50000000-0000-0000-0000-000000000002',
   '2026/2027','First Term',11,1,2,2,null
  );
  raise exception 'ASSERT: submitted summary correction bypassed the required note';
 exception when others then
  if sqlerrm like 'ASSERT:%' then raise; end if;
  if position('A correction note is required' in sqlerrm)=0 then raise; end if;
 end;
end
$correction_gate_assert$;

select public.schoolpro_save_attendance_period_summary(
 '20000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000002',
 '50000000-0000-0000-0000-000000000002',
 '2026/2027','First Term',11,1,2,2,'Corrected after Form Master verified the signed register.'
);

do $cumulative_correction_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_period_summaries
  where student_id='50000000-0000-0000-0000-000000000002' and term='First Term'
    and revision=2 and attendance_percentage=75.00 and punctuality_percentage=91.67
    and correction_note is not null) then
  raise exception 'Cumulative summary correction was not recorded with derived percentages';
 end if;
 if (select count(*) from public.schoolpro_attendance_period_summary_events
     where event_type in ('submitted','corrected'))<>2 then
  raise exception 'Cumulative summary submission/correction audit history is incomplete';
 end if;
end
$cumulative_correction_assert$;

-- The corrected 75% cumulative summary satisfies the configured result-release threshold.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
do $result_access_after_correction$
declare v record;
begin
 select * into v from private.schoolpro_result_access(
  '50000000-0000-0000-0000-000000000002','First Term','2026/2027'
 );
 if v.allowed is distinct from true then
  raise exception 'Result access should be allowed at the configured 75 percent threshold: %',row_to_json(v);
 end if;
end
$result_access_after_correction$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);

-- A later emergency calendar correction invalidates the submitted denominator until Form Master reconciliation.
insert into public.schoolpro_instructional_calendar_exceptions(school_id,session,calendar_date,exception_type)
values('20000000-0000-0000-0000-000000000001','2026/2027',date '2026-10-05','school_holiday');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
do $calendar_change_blocks_result$
declare v record;
begin
 select * into v from private.schoolpro_result_access(
  '50000000-0000-0000-0000-000000000002','First Term','2026/2027'
 );
 if v.allowed is distinct from false or position('calendar changed' in coalesce(v.reason,''))=0 then
  raise exception 'Result release must stop when the calendar invalidates a submitted cumulative summary: %',row_to_json(v);
 end if;
end
$calendar_change_blocks_result$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.schoolpro_save_attendance_period_summary(
 '20000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000002',
 '50000000-0000-0000-0000-000000000002',
 '2026/2027','First Term',11,1,1,2,'Reconciled after the school added an additional holiday to the calendar.'
);

do $calendar_change_reconciled$
begin
 if not exists(select 1 from public.schoolpro_attendance_period_summaries
  where student_id='50000000-0000-0000-0000-000000000002' and term='First Term'
    and revision=3 and open_days=15 and attendance_percentage=80.00) then
  raise exception 'Cumulative summary was not reconciled to the revised calendar';
 end if;
 if (select count(*) from public.schoolpro_attendance_period_summary_events
     where event_type in ('submitted','corrected'))<>3 then
  raise exception 'Calendar-driven cumulative correction audit event is missing';
 end if;
end
$calendar_change_reconciled$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
do $result_access_after_calendar_reconciliation$
declare v record;
begin
 select * into v from private.schoolpro_result_access(
  '50000000-0000-0000-0000-000000000002','First Term','2026/2027'
 );
 if v.allowed is distinct from true then
  raise exception 'Result access should resume after calendar and cumulative totals reconcile: %',row_to_json(v);
 end if;
end
$result_access_after_calendar_reconciliation$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);

do $daily_summary_overlap_assert$
begin
 begin
  insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
  values('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002',
   '40000000-0000-0000-0000-000000000002',date '2026-09-15','present','2026/2027','First Term');
  raise exception 'ASSERT: daily attendance overlapped a cumulative summary';
 exception when others then
  if sqlerrm like 'ASSERT:%' then raise; end if;
  if position('Daily attendance cannot overlap' in sqlerrm)=0 then raise; end if;
 end;
end
$daily_summary_overlap_assert$;

-- Legacy/non-instructional attendance rows must not consume an instructional-day lookback slot.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
values('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-09-13','late','2026/2027','First Term');
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
select '20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-09-15'+n,'late','2026/2027','First Term'
from generate_series(0,2) n;

do $late_assert$
declare cid uuid;
begin
 select id into cid from public.schoolpro_attendance_concerns
 where student_id='50000000-0000-0000-0000-000000000001' and concern_type='repeated_lateness';
 if cid is null then raise exception 'Three late records did not create a concern'; end if;
 if (select observed_count from public.schoolpro_attendance_concerns where id=cid)<>3 then
  raise exception 'Repeated-lateness count was not recorded';
 end if;
 if (select count(*) from public.schoolpro_notifications
     where user_id in ('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003')
       and kind='attendance_concern')<3 then
  raise exception 'Form Master and school authorities were not notified';
 end if;
 if exists(select 1 from public.schoolpro_notifications where user_id='10000000-0000-0000-0000-000000000004' and kind='attendance_concern') then
  raise exception 'Guardian was notified before school review in after_review mode';
 end if;
end
$late_assert$;

-- A reasoned absence on a non-instructional weekday must not enter the lookback.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,notes,session,term)
values('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-09-25','absent','Parent supplied reason','2026/2027','First Term');

-- Four absences with reasons on instructional days still trigger the separate frequent-absence concern.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,notes,session,term)
select '20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',d,'absent','Parent supplied reason','2026/2027','First Term'
from (values(date '2026-09-22'),(date '2026-09-23'),(date '2026-09-24'),(date '2026-09-29')) as dates(d);

do $frequent_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001' and concern_type='frequent_absence' and observed_count=4) then
  raise exception 'Frequent absences with reasons did not trigger a concern';
 end if;
 if exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001' and concern_type='unexplained_absence') then
  raise exception 'Absences with recorded reasons were misclassified as unexplained';
 end if;
end
$frequent_assert$;

-- A blank-reason absence on an emergency closure is excluded from the instructional-day lookback.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
values('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-10-02','absent','2026/2027','First Term');

-- Two blank-reason absences on instructional days separately trigger the unexplained-absence concern.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
select '20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',d,'absent','2026/2027','First Term'
from (values(date '2026-09-26'),(date '2026-10-06')) as dates(d);

do $unexplained_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001' and concern_type='unexplained_absence' and observed_count=2) then
  raise exception 'Unexplained absences did not trigger a separate concern';
 end if;
end
$unexplained_assert$;

-- Parent notification is blocked until the Form Master records the school review.
do $review_gate_assert$
begin
 begin
  perform public.schoolpro_notify_attendance_concern_guardians(id)
  from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001' and concern_type='repeated_lateness';
  raise exception 'ASSERT: guardian notification bypassed the school review step';
 exception when others then
  if sqlerrm like 'ASSERT:%' then raise; end if;
  if position('Complete and record the school review' in sqlerrm)=0 then raise; end if;
 end;
end
$review_gate_assert$;

select public.schoolpro_review_attendance_concern(id,'Form Master checked the dated register and contacted the class teacher.')
from public.schoolpro_attendance_concerns
where student_id='50000000-0000-0000-0000-000000000001' and concern_type='repeated_lateness';

do $review_audit_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001'
    and concern_type='repeated_lateness' and status='under_review'
    and reviewed_at is not null and reviewed_by='10000000-0000-0000-0000-000000000002'
    and review_note is not null) then
  raise exception 'School review was not recorded before parent escalation';
 end if;
 if not exists(select 1 from public.schoolpro_attendance_concern_events
  where event_type='school_review_completed') then
  raise exception 'School review audit event is missing';
 end if;
end
$review_audit_assert$;

-- The reviewed concern may now notify the linked guardian.
select public.schoolpro_notify_attendance_concern_guardians(id)
from public.schoolpro_attendance_concerns
where student_id='50000000-0000-0000-0000-000000000001' and concern_type='repeated_lateness';

do $guardian_assert$
begin
 if not exists(select 1 from public.schoolpro_notifications
  where user_id='10000000-0000-0000-0000-000000000004' and kind='attendance_concern') then
  raise exception 'Guardian notification was not sent after review';
 end if;
 if not exists(select 1 from public.schoolpro_attendance_concern_events
  where event_type='guardian_notification_sent' and details->>'mode'='after_review') then
  raise exception 'Guardian notification audit event is missing';
 end if;
end
$guardian_assert$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
select public.schoolpro_resolve_attendance_concern(id,'School meeting held; attendance plan agreed.')
from public.schoolpro_attendance_concerns
where student_id='50000000-0000-0000-0000-000000000001' and concern_type='repeated_lateness';

do $resolution_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001'
    and concern_type='repeated_lateness' and status='resolved' and resolution_note is not null) then
  raise exception 'Attendance concern was not resolved with an audit note';
 end if;
 if not exists(select 1 from public.schoolpro_attendance_concern_events where event_type='resolved') then
  raise exception 'Concern resolution audit event is missing';
 end if;
end
$resolution_assert$;

\echo 'PASS: calendar-based concern lookbacks, cumulative Form Master entry/correction, derived percentages, daily/summary exclusion, timetable/calendar rules, review gate, guardian escalation and audit.'

$;
create function private.schoolpro_can_manage_instructional_calendar(p_school uuid)
returns boolean language sql stable as $
 select private.has_school_access(p_school,array['proprietor','administrator']::public.school_member_role[])
$;
grant usage on schema public,private,auth to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;
grant execute on all functions in schema private to authenticated;
\ir ../supabase/migrations/20261218060411_schoolpro_attendance_concerns.sql

insert into auth.users(id) values
 ('10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002'),
 ('10000000-0000-0000-0000-000000000003'),
 ('10000000-0000-0000-0000-000000000004');
insert into public.schoolpro_schools(id,owner_id) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
insert into public.schoolpro_finance_settings(school_id,block_results_for_attendance,minimum_attendance_percent,block_results_when_owing,allowed_outstanding)
values('20000000-0000-0000-0000-000000000001',true,75,false,0);

insert into public.schoolpro_members(id,school_id,user_id,role) values
 ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','class_teacher'),
 ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','administrator');
insert into public.schoolpro_classes(id,school_id,form_teacher_id) values
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001'),
 ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001'),
 ('40000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001');
insert into public.schoolpro_students(id,school_id,class_id) values
 ('50000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001'),
 ('50000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002'),
 ('50000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002'),
 ('50000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003');
insert into public.schoolpro_result_term_settings(school_id,session,term,term_start_date,term_end_date)
values('20000000-0000-0000-0000-000000000001','2026/2027','First Term',date '2026-09-07',date '2026-12-21');
insert into public.schoolpro_result_term_settings(school_id,session,term,term_start_date,term_end_date)
values('20000000-0000-0000-0000-000000000001','2026/2027','Second Term',date '2027-01-04',date '2027-01-08');
insert into public.schoolpro_instructional_calendar_settings(school_id,session,is_configured)
values('20000000-0000-0000-0000-000000000001','2026/2027',true);
insert into public.schoolpro_instructional_weekdays(school_id,session,iso_weekday,is_instructional)
select '20000000-0000-0000-0000-000000000001','2026/2027',d,d<=5 from generate_series(1,7) d;
insert into public.schoolpro_instructional_calendar_exceptions(school_id,session,calendar_date,exception_type)
values
 ('20000000-0000-0000-0000-000000000001','2026/2027',date '2026-10-01','public_holiday'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',date '2026-10-02','emergency_closure');
insert into public.schoolpro_timetable_entries(school_id,session,class_id,weekday)
select '20000000-0000-0000-0000-000000000001','2026/2027','40000000-0000-0000-0000-000000000001',d
from unnest(array[2,3,4]::smallint[]) d;
insert into public.schoolpro_calendar_events(school_id,session,class_id,event_date,end_date,attendance_impact)
values
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-09-24',null,'ordinary'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-09-27',null,'ordinary'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-10-01',null,'make_up_instructional_day'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-09-30',null,'school_closure'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-09-20',null,'make_up_instructional_day'),
 ('20000000-0000-0000-0000-000000000001','2026/2027',null,date '2026-09-26',null,'instructional_activity');
update public.schoolpro_students
set admission_date=date '2026-09-14',transferred_out_at='2026-10-06 12:00:00+01'
where id='50000000-0000-0000-0000-000000000001';
update public.schoolpro_students
set admission_date=date '2026-09-14',transferred_out_at='2026-10-06 12:00:00+01'
where id='50000000-0000-0000-0000-000000000002';
update public.schoolpro_students
set admission_date=date '2026-09-14',transferred_out_at=null
where id='50000000-0000-0000-0000-000000000003';
update public.schoolpro_students
set admission_date=date '2026-09-14',transferred_out_at='2026-10-06 12:00:00+01'
where id='50000000-0000-0000-0000-000000000004';

do $calendar_denominator_assert$
declare v record;
begin
 select * into v from public.schoolpro_attendance_calendar_summary(
  '20000000-0000-0000-0000-000000000001','2026/2027','First Term',
  '40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',null,null
 );
 if v.open_days<>10 or v.calendar_source<>'class_timetable' then
  raise exception 'Class timetable denominator expected 10 days; got %, source %',v.open_days,v.calendar_source;
 end if;
 if v.period_start<>date '2026-09-07' or v.period_end<>date '2026-12-21'
    or v.enrollment_start<>date '2026-09-14' or v.enrollment_end<>date '2026-10-06' then
  raise exception 'Term and student enrollment boundaries were not returned correctly: %',row_to_json(v);
 end if;

 select * into v from public.schoolpro_attendance_calendar_summary(
  '20000000-0000-0000-0000-000000000001','2026/2027','First Term',
  '40000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000002',null,null
 );
 if v.open_days<>16 or v.calendar_source<>'configured_weekdays' then
  raise exception 'Configured-weekday fallback expected 16 days; got %, source %',v.open_days,v.calendar_source;
 end if;
  if (select prosecdef from pg_proc where oid='public.schoolpro_attendance_calendar_summary(uuid,text,text,uuid,uuid,date,date)'::regprocedure)
     or (select prosecdef from pg_proc where oid='private.schoolpro_is_instructional_day(uuid,text,uuid,date)'::regprocedure) then
    raise exception 'Calendar calculation functions must remain SECURITY INVOKER';
  end if;
  if not has_function_privilege('authenticated','private.schoolpro_is_instructional_day(uuid,text,uuid,date)','EXECUTE')
     or has_function_privilege('anon','private.schoolpro_is_instructional_day(uuid,text,uuid,date)','EXECUTE') then
    raise exception 'Private instructional-day helper grants are not correctly scoped';
  end if;

  if not has_function_privilege('authenticated',
      'public.schoolpro_attendance_calendar_summary(uuid,text,text,uuid,uuid,date,date)','EXECUTE')
     or has_function_privilege('anon',
      'public.schoolpro_attendance_calendar_summary(uuid,text,text,uuid,uuid,date,date)','EXECUTE')
     or not has_function_privilege('authenticated',
      'public.schoolpro_attendance_class_calendar_summary(uuid,text,uuid,uuid[],date,date)','EXECUTE')
     or has_function_privilege('anon',
      'public.schoolpro_attendance_class_calendar_summary(uuid,text,uuid,uuid[],date,date)','EXECUTE') then
    raise exception 'Attendance calendar RPC grants are not correctly scoped';
  end if;

  select * into v from public.schoolpro_attendance_class_calendar_summary(
   '20000000-0000-0000-0000-000000000001','2026/2027',
   '40000000-0000-0000-0000-000000000001',
   array['50000000-0000-0000-0000-000000000001'::uuid],
   date '2026-09-07',date '2027-01-08'
  );
  if v.open_days<>10 or v.calendar_source<>'class_timetable' then
    raise exception 'Batch summary must exclude dates after transfer; got %, source %',v.open_days,v.calendar_source;
  end if;

  select * into v from public.schoolpro_attendance_class_calendar_summary(
   '20000000-0000-0000-0000-000000000001','2026/2027',
   '40000000-0000-0000-0000-000000000002',
   array['50000000-0000-0000-0000-000000000003'::uuid],
   date '2026-09-07',date '2027-01-08'
  );
  if v.open_days<>75 or v.calendar_source<>'configured_weekdays' then
    raise exception 'Batch summary must add instructional days across terms; got %, source %',v.open_days,v.calendar_source;
  end if;
end
$calendar_denominator_assert$;

-- Only a proprietor/administrator can configure the seven-day weekly fallback.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $weekday_authorization_assert$
begin
 begin
  perform public.schoolpro_save_instructional_weekdays(
   '20000000-0000-0000-0000-000000000001','2026/2027',array[1,2,3,4,5]::smallint[]
  );
  raise exception 'ASSERT: Form Master bypassed calendar administrator permission';
 exception when others then
  if sqlerrm like 'ASSERT:%' then raise; end if;
  if position('Only the proprietor or school administrator' in sqlerrm)=0 then raise; end if;
 end;
end
$weekday_authorization_assert$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
select public.schoolpro_save_instructional_weekdays(
 '20000000-0000-0000-0000-000000000001','2026/2027',array[1,2,3,4,5]::smallint[]
);
do $weekday_save_assert$
begin
 if (select count(*) from public.schoolpro_instructional_weekdays
     where school_id='20000000-0000-0000-0000-000000000001' and session='2026/2027')<>7
    or (select count(*) from public.schoolpro_instructional_weekdays
        where school_id='20000000-0000-0000-0000-000000000001' and session='2026/2027' and is_instructional)<>5
    or not exists(select 1 from public.schoolpro_instructional_calendar_settings
        where school_id='20000000-0000-0000-0000-000000000001' and session='2026/2027'
          and is_configured and updated_by='10000000-0000-0000-0000-000000000003') then
  raise exception 'Weekly instructional weekday configuration was not saved atomically';
 end if;
end
$weekday_save_assert$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);

insert into public.schoolpro_guardian_links(id,school_id,student_id,guardian_user_id,status) values
 ('60000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','active'),
 ('60000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004','active');

do $assert_defaults$
begin
 if not exists(select 1 from public.schoolpro_attendance_concern_settings
  where school_id='20000000-0000-0000-0000-000000000001'
    and late_threshold=3 and late_lookback_instructional_days=10
    and absence_threshold=4 and absence_lookback_instructional_days=10
    and unexplained_absence_threshold=2 and unexplained_absence_lookback_instructional_days=10
    and guardian_notification_mode='after_review') then
  raise exception 'Default attendance concern settings were not seeded';
 end if;
end
$assert_defaults$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
-- The assigned Form Master can save final cumulative counts for a student with no daily rows.
select public.schoolpro_save_attendance_period_summary(
 '20000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000002',
 '50000000-0000-0000-0000-000000000002',
 '2026/2027','First Term',10,1,3,2,null
) as cumulative_summary_id;

do $cumulative_summary_assert$
declare v record;
begin
 select * into v from public.schoolpro_attendance_period_summaries
 where student_id='50000000-0000-0000-0000-000000000002' and term='First Term';
 if v.open_days<>16 or v.present_days+v.late_days+v.absent_days+v.excused_days<>16
    or v.attendance_percentage<>68.75 or v.punctuality_percentage<>90.91
    or v.status<>'submitted' or v.revision<>1 then
  raise exception 'Cumulative summary did not reconcile or calculate percentages: %',row_to_json(v);
 end if;
end
$cumulative_summary_assert$;

-- Family result access must use the submitted summary percentage (68.75% initially).
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
do $result_access_before_correction$
declare v record;
begin
 select * into v from private.schoolpro_result_access(
  '50000000-0000-0000-0000-000000000002','First Term','2026/2027'
 );
 if v.allowed is distinct from false then
  raise exception 'Result access should be blocked below the configured 75 percent threshold';
 end if;
end
$result_access_before_correction$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);

do $correction_gate_assert$
begin
 begin
  perform public.schoolpro_save_attendance_period_summary(
   '20000000-0000-0000-0000-000000000001',
   '40000000-0000-0000-0000-000000000002',
   '50000000-0000-0000-0000-000000000002',
   '2026/2027','First Term',11,1,2,2,null
  );
  raise exception 'ASSERT: submitted summary correction bypassed the required note';
 exception when others then
  if sqlerrm like 'ASSERT:%' then raise; end if;
  if position('A correction note is required' in sqlerrm)=0 then raise; end if;
 end;
end
$correction_gate_assert$;

select public.schoolpro_save_attendance_period_summary(
 '20000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000002',
 '50000000-0000-0000-0000-000000000002',
 '2026/2027','First Term',11,1,2,2,'Corrected after Form Master verified the signed register.'
);

do $cumulative_correction_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_period_summaries
  where student_id='50000000-0000-0000-0000-000000000002' and term='First Term'
    and revision=2 and attendance_percentage=75.00 and punctuality_percentage=91.67
    and correction_note is not null) then
  raise exception 'Cumulative summary correction was not recorded with derived percentages';
 end if;
 if (select count(*) from public.schoolpro_attendance_period_summary_events
     where event_type in ('submitted','corrected'))<>2 then
  raise exception 'Cumulative summary submission/correction audit history is incomplete';
 end if;
end
$cumulative_correction_assert$;

-- The corrected 75% cumulative summary satisfies the configured result-release threshold.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
do $result_access_after_correction$
declare v record;
begin
 select * into v from private.schoolpro_result_access(
  '50000000-0000-0000-0000-000000000002','First Term','2026/2027'
 );
 if v.allowed is distinct from true then
  raise exception 'Result access should be allowed at the configured 75 percent threshold: %',row_to_json(v);
 end if;
end
$result_access_after_correction$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);

-- A later emergency calendar correction invalidates the submitted denominator until Form Master reconciliation.
insert into public.schoolpro_instructional_calendar_exceptions(school_id,session,calendar_date,exception_type)
values('20000000-0000-0000-0000-000000000001','2026/2027',date '2026-10-05','school_holiday');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
do $calendar_change_blocks_result$
declare v record;
begin
 select * into v from private.schoolpro_result_access(
  '50000000-0000-0000-0000-000000000002','First Term','2026/2027'
 );
 if v.allowed is distinct from false or position('calendar changed' in coalesce(v.reason,''))=0 then
  raise exception 'Result release must stop when the calendar invalidates a submitted cumulative summary: %',row_to_json(v);
 end if;
end
$calendar_change_blocks_result$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.schoolpro_save_attendance_period_summary(
 '20000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000002',
 '50000000-0000-0000-0000-000000000002',
 '2026/2027','First Term',11,1,1,2,'Reconciled after the school added an additional holiday to the calendar.'
);

do $calendar_change_reconciled$
begin
 if not exists(select 1 from public.schoolpro_attendance_period_summaries
  where student_id='50000000-0000-0000-0000-000000000002' and term='First Term'
    and revision=3 and open_days=15 and attendance_percentage=80.00) then
  raise exception 'Cumulative summary was not reconciled to the revised calendar';
 end if;
 if (select count(*) from public.schoolpro_attendance_period_summary_events
     where event_type in ('submitted','corrected'))<>3 then
  raise exception 'Calendar-driven cumulative correction audit event is missing';
 end if;
end
$calendar_change_reconciled$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
do $result_access_after_calendar_reconciliation$
declare v record;
begin
 select * into v from private.schoolpro_result_access(
  '50000000-0000-0000-0000-000000000002','First Term','2026/2027'
 );
 if v.allowed is distinct from true then
  raise exception 'Result access should resume after calendar and cumulative totals reconcile: %',row_to_json(v);
 end if;
end
$result_access_after_calendar_reconciliation$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);

do $daily_summary_overlap_assert$
begin
 begin
  insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
  values('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002',
   '40000000-0000-0000-0000-000000000002',date '2026-09-15','present','2026/2027','First Term');
  raise exception 'ASSERT: daily attendance overlapped a cumulative summary';
 exception when others then
  if sqlerrm like 'ASSERT:%' then raise; end if;
  if position('Daily attendance cannot overlap' in sqlerrm)=0 then raise; end if;
 end;
end
$daily_summary_overlap_assert$;

-- Legacy/non-instructional attendance rows must not consume an instructional-day lookback slot.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
values('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-09-13','late','2026/2027','First Term');
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
select '20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-09-15'+n,'late','2026/2027','First Term'
from generate_series(0,2) n;

do $late_assert$
declare cid uuid;
begin
 select id into cid from public.schoolpro_attendance_concerns
 where student_id='50000000-0000-0000-0000-000000000001' and concern_type='repeated_lateness';
 if cid is null then raise exception 'Three late records did not create a concern'; end if;
 if (select observed_count from public.schoolpro_attendance_concerns where id=cid)<>3 then
  raise exception 'Repeated-lateness count was not recorded';
 end if;
 if (select count(*) from public.schoolpro_notifications
     where user_id in ('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003')
       and kind='attendance_concern')<3 then
  raise exception 'Form Master and school authorities were not notified';
 end if;
 if exists(select 1 from public.schoolpro_notifications where user_id='10000000-0000-0000-0000-000000000004' and kind='attendance_concern') then
  raise exception 'Guardian was notified before school review in after_review mode';
 end if;
end
$late_assert$;

-- A reasoned absence on a non-instructional weekday must not enter the lookback.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,notes,session,term)
values('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-09-25','absent','Parent supplied reason','2026/2027','First Term');

-- Four absences with reasons on instructional days still trigger the separate frequent-absence concern.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,notes,session,term)
select '20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',d,'absent','Parent supplied reason','2026/2027','First Term'
from (values(date '2026-09-22'),(date '2026-09-23'),(date '2026-09-24'),(date '2026-09-29')) as dates(d);

do $frequent_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001' and concern_type='frequent_absence' and observed_count=4) then
  raise exception 'Frequent absences with reasons did not trigger a concern';
 end if;
 if exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001' and concern_type='unexplained_absence') then
  raise exception 'Absences with recorded reasons were misclassified as unexplained';
 end if;
end
$frequent_assert$;

-- A blank-reason absence on an emergency closure is excluded from the instructional-day lookback.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
values('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-10-02','absent','2026/2027','First Term');

-- Two blank-reason absences on instructional days separately trigger the unexplained-absence concern.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
select '20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',d,'absent','2026/2027','First Term'
from (values(date '2026-09-26'),(date '2026-10-06')) as dates(d);

do $unexplained_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001' and concern_type='unexplained_absence' and observed_count=2) then
  raise exception 'Unexplained absences did not trigger a separate concern';
 end if;
end
$unexplained_assert$;

-- Parent notification is blocked until the Form Master records the school review.
do $review_gate_assert$
begin
 begin
  perform public.schoolpro_notify_attendance_concern_guardians(id)
  from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001' and concern_type='repeated_lateness';
  raise exception 'ASSERT: guardian notification bypassed the school review step';
 exception when others then
  if sqlerrm like 'ASSERT:%' then raise; end if;
  if position('Complete and record the school review' in sqlerrm)=0 then raise; end if;
 end;
end
$review_gate_assert$;

select public.schoolpro_review_attendance_concern(id,'Form Master checked the dated register and contacted the class teacher.')
from public.schoolpro_attendance_concerns
where student_id='50000000-0000-0000-0000-000000000001' and concern_type='repeated_lateness';

do $review_audit_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001'
    and concern_type='repeated_lateness' and status='under_review'
    and reviewed_at is not null and reviewed_by='10000000-0000-0000-0000-000000000002'
    and review_note is not null) then
  raise exception 'School review was not recorded before parent escalation';
 end if;
 if not exists(select 1 from public.schoolpro_attendance_concern_events
  where event_type='school_review_completed') then
  raise exception 'School review audit event is missing';
 end if;
end
$review_audit_assert$;

-- The reviewed concern may now notify the linked guardian.
select public.schoolpro_notify_attendance_concern_guardians(id)
from public.schoolpro_attendance_concerns
where student_id='50000000-0000-0000-0000-000000000001' and concern_type='repeated_lateness';

do $guardian_assert$
begin
 if not exists(select 1 from public.schoolpro_notifications
  where user_id='10000000-0000-0000-0000-000000000004' and kind='attendance_concern') then
  raise exception 'Guardian notification was not sent after review';
 end if;
 if not exists(select 1 from public.schoolpro_attendance_concern_events
  where event_type='guardian_notification_sent' and details->>'mode'='after_review') then
  raise exception 'Guardian notification audit event is missing';
 end if;
end
$guardian_assert$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
select public.schoolpro_resolve_attendance_concern(id,'School meeting held; attendance plan agreed.')
from public.schoolpro_attendance_concerns
where student_id='50000000-0000-0000-0000-000000000001' and concern_type='repeated_lateness';

do $resolution_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001'
    and concern_type='repeated_lateness' and status='resolved' and resolution_note is not null) then
  raise exception 'Attendance concern was not resolved with an audit note';
 end if;
 if not exists(select 1 from public.schoolpro_attendance_concern_events where event_type='resolved') then
  raise exception 'Concern resolution audit event is missing';
 end if;
end
$resolution_assert$;

\echo 'PASS: calendar-based concern lookbacks, cumulative Form Master entry/correction, derived percentages, daily/summary exclusion, timetable/calendar rules, review gate, guardian escalation and audit.'
