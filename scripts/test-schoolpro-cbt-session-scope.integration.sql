\set ON_ERROR_STOP on
begin;

create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema private;
create type public.user_role as enum ('super_admin','user');

create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create function private.is_active_account() returns boolean language sql stable as $$ select auth.uid() is not null $$;
create function private.is_admin(p_roles public.user_role[]) returns boolean language sql stable as $$ select false $$;
create function private.schoolpro_operationally_active(p_school uuid) returns boolean language sql stable as $$ select p_school is not null $$;
create function private.schoolpro_module_allowed(p_school uuid,p_module text) returns boolean language sql stable as $$ select p_school is not null and p_module='cbt' $$;
create function private.schoolpro_valid_session(p_session text) returns boolean language sql immutable as $$
  select p_session ~ '^[0-9]{4}/[0-9]{4}$'
     and split_part(p_session,'/',2)::integer=split_part(p_session,'/',1)::integer+1
$$;
create function public.schoolpro_can_manage_cbt(p_school uuid) returns boolean language sql stable as $$
  select auth.uid()='00000000-0000-0000-0000-000000000005'::uuid
$$;
create function public.schoolpro_can_author_cbt(p_school uuid) returns boolean language sql stable security definer as $$ select public.schoolpro_can_manage_cbt(p_school) $$;
create function public.mark_schoolpro_cbt_theory(p_attempt uuid,p_question uuid,p_marks numeric,p_feedback text default null) returns jsonb language sql stable security definer as $$ select '{}'::jsonb $$;
grant usage on schema auth,private to authenticated;
grant execute on all functions in schema auth,private to authenticated;
grant execute on function public.schoolpro_can_manage_cbt(uuid) to authenticated;

create table public.schoolpro_classes(id uuid primary key,school_id uuid not null,archived_at timestamptz,level text,form_teacher_id uuid);
create table public.schoolpro_schools(id uuid primary key,owner_id uuid);
create table public.schoolpro_section_leaders(id uuid primary key default gen_random_uuid(),school_id uuid not null,member_id uuid not null,section text not null,ended_at timestamptz);
create table public.schoolpro_subjects(id uuid primary key,school_id uuid not null);
create table public.schoolpro_members(id uuid primary key,school_id uuid not null,user_id uuid not null,status text not null,role text not null,position_title text);
create table public.schoolpro_subject_assignments(
  id uuid primary key,school_id uuid not null,class_id uuid not null,subject_id uuid not null,
  teacher_member_id uuid not null,session text not null,ended_at timestamptz
);
create table public.schoolpro_cbt_tests(
  id uuid primary key,school_id uuid not null,title text not null,subject_id uuid,class_id uuid,session text,
  duration_minutes integer,total_marks numeric,status text not null,created_by uuid not null,
  instructions text,opens_at timestamptz,closes_at timestamptz,randomize_questions boolean,
  randomize_options boolean,attempts_allowed integer,test_type text,created_at timestamptz default now()
);
create table public.schoolpro_question_bank(
  id uuid primary key,school_id uuid not null,subject_id uuid,class_id uuid,
  question_type text not null,question_text text not null,options jsonb,correct_answer text,session text,
  marks numeric not null,explanation text,created_by uuid not null,created_at timestamptz default now()
);
create table public.schoolpro_cbt_test_questions(id uuid primary key default gen_random_uuid(),test_id uuid not null,question_id uuid not null,position integer);
create table public.schoolpro_students(id uuid primary key,school_id uuid not null,user_id uuid not null,class_id uuid,status text,transferred_out_at timestamptz);
create table public.schoolpro_cbt_eligibility(id uuid primary key default gen_random_uuid(),school_id uuid not null,test_id uuid not null,student_id uuid,class_id uuid,eligible boolean not null,assigned_by uuid);
create table public.schoolpro_cbt_attempts(id uuid primary key,test_id uuid not null,student_id uuid not null,started_at timestamptz default now(),score numeric default 0);
create table public.schoolpro_cbt_answers(
  id uuid primary key,attempt_id uuid not null,question_id uuid not null,answer text,
  marks_awarded numeric,feedback text,marked_by uuid,marked_at timestamptz,is_correct boolean
);
create function private.schoolpro_member_leads_class(p_school uuid,p_class uuid) returns boolean
language sql stable security definer set search_path=''
as $$
 select exists(
  select 1 from public.schoolpro_classes c
  join public.schoolpro_section_leaders sl on sl.school_id=c.school_id and sl.section=c.level and sl.ended_at is null
  join public.schoolpro_members m on m.id=sl.member_id and m.school_id=sl.school_id
  where c.id=p_class and c.school_id=p_school and c.archived_at is null
    and m.user_id=auth.uid() and m.status='active'
    and m.role in ('head_teacher','vice_principal','administrator')
 )
$$;

alter table public.schoolpro_cbt_tests enable row level security;
alter table public.schoolpro_question_bank enable row level security;
alter table public.schoolpro_cbt_test_questions enable row level security;
alter table public.schoolpro_cbt_eligibility enable row level security;
alter table public.schoolpro_cbt_attempts enable row level security;
alter table public.schoolpro_cbt_answers enable row level security;

-- Existing policies deliberately include the broad paths the migration must remove.
create policy "C0 CBT plan read" on public.schoolpro_cbt_tests for select to authenticated using (private.schoolpro_module_allowed(school_id,'cbt'));
create policy "cbt authors create drafts" on public.schoolpro_cbt_tests for insert to authenticated with check (public.schoolpro_can_manage_cbt(school_id));
create policy "cbt authors delete drafts" on public.schoolpro_cbt_tests for delete to authenticated using (public.schoolpro_can_manage_cbt(school_id));
create policy "cbt authors edit drafts" on public.schoolpro_cbt_tests for update to authenticated using (public.schoolpro_can_manage_cbt(school_id)) with check (public.schoolpro_can_manage_cbt(school_id));
create policy "cbt authors read tests" on public.schoolpro_cbt_tests for select to authenticated using (public.schoolpro_can_manage_cbt(school_id));
create policy "cbt managers manage tests" on public.schoolpro_cbt_tests for all to authenticated using (public.schoolpro_can_manage_cbt(school_id)) with check (public.schoolpro_can_manage_cbt(school_id));
create policy "question bank authorized read" on public.schoolpro_question_bank for select to authenticated using (public.schoolpro_can_manage_cbt(school_id));
create policy "school question manage" on public.schoolpro_question_bank for all to authenticated using (public.schoolpro_can_manage_cbt(school_id)) with check (public.schoolpro_can_manage_cbt(school_id));
create policy "schoolpro_plan_access" on public.schoolpro_question_bank for all to authenticated using (private.schoolpro_module_allowed(school_id,'cbt')) with check (private.schoolpro_module_allowed(school_id,'cbt'));
create policy "test question authorized read" on public.schoolpro_cbt_test_questions for select to authenticated using (true);
create policy "test question authors write" on public.schoolpro_cbt_test_questions for all to authenticated using (true) with check (true);
create policy "cbt eligibility managers" on public.schoolpro_cbt_eligibility for all to authenticated using (public.schoolpro_can_manage_cbt(school_id)) with check (public.schoolpro_can_manage_cbt(school_id));
create policy "cbt eligibility students read own" on public.schoolpro_cbt_eligibility for select to authenticated using (student_id in (select id from public.schoolpro_students where user_id=auth.uid()));
create policy "cbt attempt staff read" on public.schoolpro_cbt_attempts for select to authenticated using (exists(select 1 from public.schoolpro_cbt_tests t where t.id=test_id and public.schoolpro_can_manage_cbt(t.school_id)));
create policy "cbt attempt student read own" on public.schoolpro_cbt_attempts for select to authenticated using (exists(select 1 from public.schoolpro_students s where s.id=student_id and s.user_id=auth.uid()));
create policy "schoolpro_plan_attempts" on public.schoolpro_cbt_attempts for all to authenticated using (true) with check (true);
create policy "cbt answer staff read" on public.schoolpro_cbt_answers for select to authenticated using (exists(select 1 from public.schoolpro_cbt_attempts a join public.schoolpro_cbt_tests t on t.id=a.test_id where a.id=attempt_id and public.schoolpro_can_manage_cbt(t.school_id)));
create policy "cbt answer student read own" on public.schoolpro_cbt_answers for select to authenticated using (exists(select 1 from public.schoolpro_cbt_attempts a join public.schoolpro_students s on s.id=a.student_id where a.id=attempt_id and s.user_id=auth.uid()));
create policy "schoolpro_plan_answers" on public.schoolpro_cbt_answers for all to authenticated using (true) with check (true);

grant select,insert,update,delete on all tables in schema public to authenticated;

insert into public.schoolpro_classes(id,school_id,archived_at,level,form_teacher_id) values
 ('10000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',null,'primary','40000000-0000-0000-0000-000000000008'),
 ('10000000-0000-0000-0000-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',null,'senior_secondary',null),
 ('10000000-0000-0000-0000-000000000003','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',null,'junior_secondary',null),
 ('20000000-0000-0000-0000-000000000001','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',null,'primary',null);
insert into public.schoolpro_schools(id,owner_id) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000020'),
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','00000000-0000-0000-0000-000000000021');
insert into public.schoolpro_subjects values
 ('30000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
 ('30000000-0000-0000-0000-000000000002','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.schoolpro_members values
 ('40000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000001','active','teacher',null),
 ('40000000-0000-0000-0000-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000002','active','teacher',null),
 ('40000000-0000-0000-0000-000000000003','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000003','active','teacher',null),
 ('40000000-0000-0000-0000-000000000004','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000004','active','teacher',null),
 ('40000000-0000-0000-0000-000000000005','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','00000000-0000-0000-0000-000000000007','active','teacher',null),
 ('40000000-0000-0000-0000-000000000006','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000009','active','teacher',null),
 ('40000000-0000-0000-0000-000000000007','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000005','active','exam_officer',null),
 ('40000000-0000-0000-0000-000000000008','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000012','active','class_teacher',null),
 ('40000000-0000-0000-0000-000000000009','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000013','active','head_teacher','Head Teacher'),
 ('40000000-0000-0000-0000-000000000010','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000014','active','vice_principal','Vice Principal'),
 ('40000000-0000-0000-0000-000000000011','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000015','active','administrator','Principal');
insert into public.schoolpro_section_leaders(school_id,member_id,section,ended_at) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','40000000-0000-0000-0000-000000000009','primary',null),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','40000000-0000-0000-0000-000000000010','senior_secondary',null),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','40000000-0000-0000-0000-000000000011','junior_secondary',null);
insert into public.schoolpro_students(id,school_id,user_id,class_id,status,transferred_out_at)
values
 ('80000000-0000-0000-0000-000000000003','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000002','active',null),
 ('80000000-0000-0000-0000-000000000004','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000011','10000000-0000-0000-0000-000000000001','active',null);
insert into public.schoolpro_subject_assignments values
 ('50000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','2026/2027',null),
 ('50000000-0000-0000-0000-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','2025/2026',null),
 ('50000000-0000-0000-0000-000000000003','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003','2026/2027',now()),
 ('50000000-0000-0000-0000-000000000004','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','10000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000004','2026/2027',null),
 ('50000000-0000-0000-0000-000000000005','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000005','2026/2027',null),
 ('50000000-0000-0000-0000-000000000006','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000006','2026/2027',null);

\ir ../supabase/migrations/20261115100000_schoolpro_cbt_session_scoped_authorization.sql
\ir ../supabase/migrations/20261204230000_schoolpro_cbt_section_scoped_management.sql

do $$
begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='schoolpro_question_bank' and policyname='Question bank assigned session access') then
    raise exception 'Question bank scoped policy missing';
  end if;
  if exists(select 1 from pg_policies where schemaname='public' and tablename='schoolpro_question_bank' and policyname='schoolpro_plan_access') then
    raise exception 'Broad question-bank plan policy was not removed';
  end if;
  if exists(select 1 from pg_policies where schemaname='public' and tablename='schoolpro_cbt_attempts' and policyname='schoolpro_plan_attempts') then
    raise exception 'Broad attempt plan policy was not removed';
  end if;
end $$;

-- Verify the old broad public entry points are no longer executable.
do $$
begin
 if has_function_privilege('authenticated','public.schoolpro_can_author_cbt(uuid)','EXECUTE') then raise exception 'FAIL: legacy authorizer remains executable'; end if;
 if has_function_privilege('authenticated','public.mark_schoolpro_cbt_theory(uuid,uuid,numeric,text)','EXECUTE') then raise exception 'FAIL: legacy theory RPC remains executable'; end if;
end $$;

-- Seed an additional class test under Exam Officer authority.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
insert into public.schoolpro_cbt_tests(id,school_id,title,class_id,subject_id,session,status,created_by)
values('60000000-0000-0000-0000-000000000009','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Secondary test','10000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001','2026/2027','draft',auth.uid());
insert into public.schoolpro_question_bank(id,school_id,subject_id,class_id,session,question_type,question_text,marks,created_by)
values('70000000-0000-0000-0000-000000000009','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','2026/2027','theory','Secondary question',5,auth.uid());
insert into public.schoolpro_cbt_tests(id,school_id,title,class_id,subject_id,session,status,created_by)
values('60000000-0000-0000-0000-000000000013','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Junior Secondary test','10000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000001','2026/2027','draft',auth.uid());
reset role;

-- Assigned teacher can create only a draft in the exact active allocation.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
insert into public.schoolpro_cbt_tests(id,school_id,title,class_id,subject_id,session,status,created_by)
values('60000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Assigned test','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','2026/2027','draft','00000000-0000-0000-0000-000000000001');
do $$
begin
  begin
    insert into public.schoolpro_cbt_tests(id,school_id,title,class_id,subject_id,session,status,created_by)
    values('60000000-0000-0000-0000-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Wrong session','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','2025/2026','draft',auth.uid());
    raise exception 'FAIL: wrong-session test was accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.schoolpro_cbt_tests(id,school_id,title,class_id,subject_id,session,status,created_by)
    values('60000000-0000-0000-0000-000000000005','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Wrong subject','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','2026/2027','draft',auth.uid());
    raise exception 'FAIL: wrong-subject test was accepted';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.schoolpro_question_bank(id,school_id,subject_id,class_id,session,question_type,question_text,marks,created_by)
values('70000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2026/2027','theory','Explain the topic',5,auth.uid());
do $$
begin
  begin
    insert into public.schoolpro_question_bank(id,school_id,subject_id,class_id,session,question_type,question_text,marks,created_by)
    values('70000000-0000-0000-0000-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2025/2026','theory','Stale allocation',5,auth.uid());
    raise exception 'FAIL: wrong-session question was accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.schoolpro_question_bank(id,school_id,subject_id,class_id,session,question_type,question_text,marks,created_by)
    values('70000000-0000-0000-0000-000000000003','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','2026/2027','theory','Wrong class',5,auth.uid());
    raise exception 'FAIL: wrong-class question was accepted';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.schoolpro_cbt_test_questions(test_id,question_id,position)
values('60000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1);
insert into public.schoolpro_cbt_eligibility(school_id,test_id,student_id,class_id,eligible,assigned_by)
values('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','60000000-0000-0000-0000-000000000001',null,'10000000-0000-0000-0000-000000000001',true,auth.uid());
insert into public.schoolpro_cbt_eligibility(school_id,test_id,student_id,class_id,eligible,assigned_by)
values('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','60000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000004',null,true,auth.uid());
do $$
begin
  begin
    insert into public.schoolpro_cbt_eligibility(school_id,test_id,student_id,class_id,eligible,assigned_by)
    values('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','60000000-0000-0000-0000-000000000001',null,'10000000-0000-0000-0000-000000000002',true,auth.uid());
    raise exception 'FAIL: teacher assigned eligibility to a different class';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.schoolpro_cbt_eligibility(school_id,test_id,student_id,class_id,eligible,assigned_by)
    values('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','60000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000003',null,true,auth.uid());
    raise exception 'FAIL: teacher assigned an out-of-class student';
  exception when insufficient_privilege then null; end;
end $$;
do $$
begin
  begin
    update public.schoolpro_cbt_tests set status='published' where id='60000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: assigned author published own test';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Head Teacher can manage only the appointed primary section.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000013',true);
do $$
begin
 if private.schoolpro_cbt_management_access('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') then raise exception 'FAIL: Head Teacher received school-wide CBT management'; end if;
 if (select count(*) from public.schoolpro_cbt_tests where id='60000000-0000-0000-0000-000000000001')<>1 then raise exception 'FAIL: Head Teacher cannot read own section'; end if;
 if (select count(*) from public.schoolpro_cbt_tests where id='60000000-0000-0000-0000-000000000009')<>0 then raise exception 'FAIL: Head Teacher read another section'; end if;
 update public.schoolpro_cbt_tests set title='Primary section reviewed' where id='60000000-0000-0000-0000-000000000001';
 if not found then raise exception 'FAIL: Head Teacher cannot manage own section'; end if;
 update public.schoolpro_cbt_tests set title='Unauthorized edit' where id='60000000-0000-0000-0000-000000000009';
 if found then raise exception 'FAIL: Head Teacher updated another section'; end if;
 insert into public.schoolpro_question_bank(id,school_id,subject_id,class_id,session,question_type,question_text,marks,created_by)
 values('70000000-0000-0000-0000-000000000010','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2026/2027','theory','Primary leader question',5,auth.uid());
 begin
  insert into public.schoolpro_question_bank(id,school_id,subject_id,class_id,session,question_type,question_text,marks,created_by)
  values('70000000-0000-0000-0000-000000000011','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','2026/2027','theory','Wrong section',5,auth.uid());
  raise exception 'FAIL: Head Teacher inserted another section question';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Vice Principal can manage only the appointed senior-secondary section.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000014',true);
do $$
begin
 if (select count(*) from public.schoolpro_cbt_tests where id='60000000-0000-0000-0000-000000000009')<>1 then raise exception 'FAIL: Vice Principal cannot read appointed section'; end if;
 if (select count(*) from public.schoolpro_cbt_tests where id='60000000-0000-0000-0000-000000000001')<>0 then raise exception 'FAIL: Vice Principal read unassigned section'; end if;
 update public.schoolpro_cbt_tests set title='Vice Principal reviewed' where id='60000000-0000-0000-0000-000000000009';
 if not found then raise exception 'FAIL: Vice Principal cannot manage appointed section'; end if;
end $$;
reset role;

-- Principal authority is section-scoped, not school-wide.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000015',true);
do $$
begin
 if private.schoolpro_cbt_management_access('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') then
   raise exception 'FAIL: Principal received school-wide CBT management';
 end if;
 if (select count(*) from public.schoolpro_cbt_tests where id='60000000-0000-0000-0000-000000000013')<>1 then raise exception 'FAIL: Principal cannot read appointed junior-secondary section'; end if;
 if (select count(*) from public.schoolpro_cbt_tests where id='60000000-0000-0000-0000-000000000009')<>0 then raise exception 'FAIL: Principal read unassigned senior-secondary class'; end if;
end $$;
reset role;

-- Form Master has own-class test read only, not authoring or question-bank writes.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000012',true);
do $$
begin
 if (select count(*) from public.schoolpro_cbt_tests where id='60000000-0000-0000-0000-000000000001')<>1 then raise exception 'FAIL: Form Master cannot read own class'; end if;
 if (select count(*) from public.schoolpro_cbt_tests where id='60000000-0000-0000-0000-000000000009')<>0 then raise exception 'FAIL: Form Master read another class'; end if;
 begin
  insert into public.schoolpro_cbt_tests(id,school_id,title,class_id,subject_id,session,status,created_by)
  values('60000000-0000-0000-0000-000000000010','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Form Master write','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','2026/2027','draft',auth.uid());
  raise exception 'FAIL: Form Master created a test';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.schoolpro_question_bank(id,school_id,subject_id,class_id,session,question_type,question_text,marks,created_by)
  values('70000000-0000-0000-0000-000000000012','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2026/2027','theory','Form Master write',5,auth.uid());
  raise exception 'FAIL: Form Master created a question';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

-- A teacher allocated only in another school cannot create a test in this school.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000007',true);
do $$
begin
  begin
    insert into public.schoolpro_cbt_tests(id,school_id,title,class_id,subject_id,session,status,created_by)
    values('60000000-0000-0000-0000-000000000006','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Cross-school test','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','2026/2027','draft',auth.uid());
    raise exception 'FAIL: cross-school teacher created test';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Unassigned, stale-session and ended-allocation teachers cannot read or write the scope.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$
begin
  if exists(select 1 from public.schoolpro_cbt_tests where id='60000000-0000-0000-0000-000000000001') then
    raise exception 'FAIL: wrong-session teacher read a CBT test';
  end if;
  begin
    insert into public.schoolpro_cbt_tests(id,school_id,title,class_id,subject_id,session,status,created_by)
    values('60000000-0000-0000-0000-000000000003','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Stale session','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','2026/2027','draft',auth.uid());
    raise exception 'FAIL: stale-session teacher created test';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$
begin
  begin
    insert into public.schoolpro_cbt_tests(id,school_id,title,class_id,subject_id,session,status,created_by)
    values('60000000-0000-0000-0000-000000000004','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Ended allocation','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','2026/2027','draft',auth.uid());
    raise exception 'FAIL: ended allocation teacher created test';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Management retains school-wide control, including publishing a draft.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $$
begin
  begin
    insert into public.schoolpro_cbt_tests(id,school_id,title,class_id,subject_id,session,status,created_by)
    values('60000000-0000-0000-0000-000000000008','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Invalid session','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','2026/2028','draft',auth.uid());
    raise exception 'FAIL: manager created CBT with invalid session';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.schoolpro_question_bank(id,school_id,subject_id,class_id,session,question_type,question_text,marks,created_by)
    values('70000000-0000-0000-0000-000000000008','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2026/2028','theory','Invalid session question',5,auth.uid());
    raise exception 'FAIL: manager created question with invalid session';
  exception when insufficient_privilege then null; end;
end $$;
update public.schoolpro_cbt_tests set status='published' where id='60000000-0000-0000-0000-000000000001';
reset role;

-- Student self-read policies remain after removal of the broad plan ALL policies.
insert into public.schoolpro_students values
 ('80000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000001','active',null),
 ('80000000-0000-0000-0000-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000001','active',null);
insert into public.schoolpro_cbt_attempts(id,test_id,student_id) values
 ('90000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000001'),
 ('90000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000002');
insert into public.schoolpro_cbt_answers(id,attempt_id,question_id,answer) values
 ('a0000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','My answer'),
 ('a0000000-0000-0000-0000-000000000002','90000000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000001','Other answer');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
begin
  if (select count(*) from public.schoolpro_cbt_attempts)<>2 then
    raise exception 'FAIL: assigned teacher cannot read attempts for the allocated test';
  end if;
  if (select count(*) from public.schoolpro_cbt_answers)<>2 then
    raise exception 'FAIL: assigned teacher cannot read answers for the allocated test';
  end if;
end $$;
select public.mark_schoolpro_theory_answer('a0000000-0000-0000-0000-000000000001',3,'Reviewed by assigned subject teacher');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$
begin
  if (select count(*) from public.schoolpro_cbt_attempts)<>0 then
    raise exception 'FAIL: unassigned teacher can read CBT attempts';
  end if;
  begin
    perform public.mark_schoolpro_theory_answer('a0000000-0000-0000-0000-000000000001',3,'Unauthorized');
    raise exception 'FAIL: unassigned teacher marked a theory answer';
  exception when raise_exception then
    if sqlerrm='FAIL: unassigned teacher marked a theory answer' then raise; end if;
    if sqlerrm<>'Not authorized to mark this test' then raise; end if;
  end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
do $$
begin
  if (select count(*) from public.schoolpro_cbt_attempts)<>1 then
    raise exception 'FAIL: student attempt self-read boundary changed';
  end if;
  if (select count(*) from public.schoolpro_cbt_answers)<>1 then
    raise exception 'FAIL: student answer self-read boundary changed';
  end if;
end $$;
reset role;

rollback;
