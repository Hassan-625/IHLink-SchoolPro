\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema private;
grant usage on schema auth to public;
create or replace function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant execute on function auth.uid() to public;

create or replace function private.schoolpro_can_issue_transcript(p_school uuid)
returns boolean language sql stable
as $$ select auth.uid()='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid and p_school='11111111-1111-4111-8111-111111111111'::uuid $$;

create table public.schoolpro_classes(
 id uuid primary key, school_id uuid not null, name text not null, arm text, level text, archived_at timestamptz
);
create table public.schoolpro_students(
 id uuid primary key, school_id uuid not null, class_id uuid, status text not null, user_id uuid
);
create table public.schoolpro_enrollment_history(
 id uuid primary key, school_id uuid not null, student_id uuid not null, class_id uuid not null, session text not null, created_at timestamptz not null default now()
);
create table public.schoolpro_results(
 id uuid primary key, school_id uuid not null, student_id uuid not null, subject_id uuid not null,
 term text not null, session text not null, total_score numeric, status text not null, locked boolean not null
);
create table public.schoolpro_subjects(id uuid primary key,school_id uuid not null,name text not null);
create table public.schoolpro_grade_scale(
 id uuid primary key,school_id uuid not null,label text not null,min_score numeric not null,max_score numeric not null,
 remark text,position integer not null,is_active boolean not null
);

\ir ../supabase/migrations/20261206080000_schoolpro_schoolwide_academic_analytics.sql
\ir ../supabase/migrations/20261217200000_schoolpro_academic_analytics_exclude_null_scores.sql

insert into public.schoolpro_classes(id,school_id,name,arm,level) values
 ('22222222-2222-4222-8222-222222222221','11111111-1111-4111-8111-111111111111','Pre-Nursery','A','Nursery'),
 ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','Primary 1','A','Primary'),
 ('33333333-3333-4333-8333-333333333333','22222222-2222-4222-8222-222222222222','Other School Class','A','Primary');

insert into public.schoolpro_students(id,school_id,class_id,status) values
 ('44444444-4444-4444-8444-444444444441','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','active'),
 ('44444444-4444-4444-8444-444444444442','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','active'),
 ('55555555-5555-4555-8555-555555555555','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','active');

insert into public.schoolpro_enrollment_history(id,school_id,student_id,class_id,session) values
 ('66666666-6666-4666-8666-666666666666','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444441','22222222-2222-4222-8222-222222222221','2026/2027');

insert into public.schoolpro_subjects(id,school_id,name) values
 ('77777777-7777-4777-8777-777777777771','11111111-1111-4111-8111-111111111111','Literacy'),
 ('77777777-7777-4777-8777-777777777772','11111111-1111-4111-8111-111111111111','Numeracy'),
 ('77777777-7777-4777-8777-777777777773','11111111-1111-4111-8111-111111111111','Creative Arts'),
 ('77777777-7777-4777-8777-777777777774','11111111-1111-4111-8111-111111111111','Science');

insert into public.schoolpro_grade_scale(id,school_id,label,min_score,max_score,remark,position,is_active) values
 ('88888888-8888-4888-8888-888888888881','11111111-1111-4111-8111-111111111111','A',70,100,'Excellent',1,true),
 ('88888888-8888-4888-8888-888888888882','11111111-1111-4111-8111-111111111111','B',50,69,'Good',2,true),
 ('88888888-8888-4888-8888-888888888883','11111111-1111-4111-8111-111111111111','F',0,49,'Fail',3,true);

insert into public.schoolpro_results(id,school_id,student_id,subject_id,term,session,total_score,status,locked) values
 ('99999999-9999-4999-8999-999999999991','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444441','77777777-7777-4777-8777-777777777771','First Term','2026/2027',80,'published',true),
 ('99999999-9999-4999-8999-999999999992','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444441','77777777-7777-4777-8777-777777777772','First Term','2026/2027',60,'published',true),
 ('99999999-9999-4999-8999-999999999993','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444441','77777777-7777-4777-8777-777777777773','First Term','2026/2027',99,'draft',true),
 ('99999999-9999-4999-8999-999999999994','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444441','77777777-7777-4777-8777-777777777774','First Term','2026/2027',100,'published',false),
 ('99999999-9999-4999-8999-999999999995','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444442','77777777-7777-4777-8777-777777777771','First Term','2026/2027',40,'published',true),
 ('99999999-9999-4999-8999-999999999996','22222222-2222-4222-8222-222222222222','55555555-5555-4555-8555-555555555555','77777777-7777-4777-8777-777777777771','First Term','2026/2027',95,'published',true),
 ('99999999-9999-4999-8999-999999999997','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444442','77777777-7777-4777-8777-777777777772','First Term','2026/2027',null,'published',true);

do $priv$
begin
  if has_function_privilege('authenticated','private.schoolpro_school_academic_analytics(uuid,text,text)','execute') then
    raise exception 'authenticated can execute private analytics function';
  end if;
  if not has_function_privilege('authenticated','public.schoolpro_school_academic_analytics(uuid,text,text)','execute') then
    raise exception 'authenticated cannot execute public wrapper';
  end if;
end;
$priv$;
set request.jwt.claim.sub='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set role authenticated;
do $$
declare report jsonb;
begin
  report:=public.schoolpro_school_academic_analytics('11111111-1111-4111-8111-111111111111','First Term','2026/2027');
  if report #>> '{summary,rosterStudents}' <> '2' then raise exception 'wrong roster denominator: %',report #>> '{summary,rosterStudents}'; end if;
  if report #>> '{summary,assessedStudents}' <> '2' then raise exception 'wrong assessed count'; end if;
  if report #>> '{summary,publishedSubjectRecords}' <> '3' then raise exception 'draft, unlocked or NULL-score rows were counted'; end if;
  if report #>> '{summary,passedStudents}' <> '1' or (report #>> '{summary,passRate}')::numeric <> 50 then raise exception 'wrong grade-scale pass rate'; end if;
  if report #>> '{classes,0,className}' <> 'Pre-Nursery' then raise exception 'historical session class was not respected'; end if;
  if report ? 'student_id' or report::text ilike '%admission_number%' then raise exception 'individual student data leaked'; end if;
end;
$$;
reset role;

set request.jwt.claim.sub='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
set role authenticated;
do $$
begin
  perform public.schoolpro_school_academic_analytics('11111111-1111-4111-8111-111111111111','First Term','2026/2027');
  raise exception 'unauthorized user unexpectedly received school analytics';
exception when raise_exception then
  if sqlerrm not like 'Not authorized to view school-wide academic analytics%' then raise; end if;
end;
$$;
reset role;

select 'PASS: analytics RPC is tenant-, session-, term- and role-scoped; excludes non-official results; respects historical enrolment and configured grade scale; and exposes aggregate-only output.' as result;
