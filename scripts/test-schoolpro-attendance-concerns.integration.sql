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
create table public.schoolpro_students(id uuid primary key,school_id uuid not null references public.schoolpro_schools(id));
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
create function private.is_active_account() returns boolean language sql stable as $$ select auth.uid() is not null $$;
create function private.is_admin(public.user_role[]) returns boolean language sql stable as $$ select false $$;
create function private.has_school_access(p_school uuid,p_roles public.school_member_role[])
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.schoolpro_members m where m.school_id=p_school
  and m.user_id=auth.uid() and m.status='active' and m.role=any(select unnest(p_roles)::text))
$$;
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
insert into public.schoolpro_members(id,school_id,user_id,role) values
 ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','class_teacher'),
 ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','administrator');
insert into public.schoolpro_classes(id,school_id,form_teacher_id) values
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001');
insert into public.schoolpro_students(id,school_id) values
 ('50000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001'),
 ('50000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001');
insert into public.schoolpro_guardian_links(id,school_id,student_id,guardian_user_id,status) values
 ('60000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','active');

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
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
select '20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-09-01'+n,'late','2026/2027','First Term'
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

-- Four absences with reasons still trigger the separate frequent-absence concern.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,notes,session,term)
select '20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-09-10'+n,'absent','Parent supplied reason','2026/2027','First Term'
from generate_series(0,3) n;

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

-- Two blank-reason absences separately trigger the unexplained-absence concern.
insert into public.schoolpro_attendance(school_id,student_id,class_id,attendance_date,status,session,term)
select '20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',date '2026-09-20'+n,'absent','2026/2027','First Term'
from generate_series(0,1) n;

do $unexplained_assert$
begin
 if not exists(select 1 from public.schoolpro_attendance_concerns
  where student_id='50000000-0000-0000-0000-000000000001' and concern_type='unexplained_absence' and observed_count=2) then
  raise exception 'Unexplained absences did not trigger a separate concern';
 end if;
end
$unexplained_assert$;

-- The assigned Form Master reviews and sends the linked guardian notification.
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

\echo 'PASS: repeated lateness, frequent absence, unexplained absence, staff escalation, guardian review notification and resolution audit.'
