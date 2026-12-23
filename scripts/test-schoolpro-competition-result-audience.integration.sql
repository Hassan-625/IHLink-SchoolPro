\set ON_ERROR_STOP on
begin;
create extension if not exists pgcrypto;
create role authenticated;
create role anon;
create schema auth;
create schema private;
create table auth.users(id uuid primary key);
create type public.user_role as enum ('super_admin');
create type public.school_member_role as enum ('proprietor','administrator','teacher','class_teacher','game_master');
create or replace function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create table public.schoolpro_schools(id uuid primary key,owner_id uuid);
create table public.schoolpro_members(
 id uuid primary key,school_id uuid not null,user_id uuid not null,role public.school_member_role not null,
 status text not null,employment_status text not null,position_title text
);
create table public.schoolpro_member_responsibilities(
 school_id uuid not null,member_id uuid not null,responsibility text not null,ended_at timestamptz
);
create table public.schoolpro_students(
 id uuid primary key,school_id uuid not null,status text not null,first_name text not null,
 middle_name text,last_name text not null,admission_number text,class_id uuid,class_name text,user_id uuid
);
create table public.schoolpro_classes(
 id uuid primary key,school_id uuid not null,name text not null,arm text,form_teacher_id uuid,
 level text,archived_at timestamptz
);
create table public.schoolpro_houses(id uuid primary key,school_id uuid not null,name text not null,is_active boolean default true);
create table public.schoolpro_house_master_assignments(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,house_id uuid not null,
 member_id uuid not null,assigned_at timestamptz not null default now(),ended_at timestamptz,assigned_by uuid
);
create table public.schoolpro_guardian_links(
 school_id uuid not null,student_id uuid not null,guardian_user_id uuid not null,status text not null
);
create table public.schoolpro_enrollment_history(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,student_id uuid not null,
 class_id uuid,session text,created_at timestamptz default now()
);
create table public.schoolpro_student_house_history(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,student_id uuid not null,
 house_id uuid not null,assigned_at timestamptz default now(),effective_to timestamptz
);
create table public.schoolpro_competition_events(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,title text not null,
 event_type text not null,status text not null,academic_session text,term text,
 judging_guidelines text,starts_at timestamptz,ends_at timestamptz,created_at timestamptz default now(),
 unique(school_id,id)
);
create table public.schoolpro_competition_criteria(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,event_id uuid not null,
 name text not null,max_points numeric not null,weight numeric not null,sort_order integer default 100
);
create table public.schoolpro_competition_entries(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,event_id uuid not null,
 house_id uuid,entry_name text not null,created_at timestamptz default now(),unique(school_id,id)
);
alter table public.schoolpro_competition_entries enable row level security;
grant select,insert,update,delete on public.schoolpro_competition_entries to authenticated;
create table public.schoolpro_competition_judges(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,event_id uuid not null,
 member_id uuid not null,panel_role text not null,ended_at timestamptz
);
create table public.schoolpro_competition_scores(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,event_id uuid not null,
 entry_id uuid not null,criterion_id uuid not null,judge_assignment_id uuid not null,
 points numeric not null,comments text,scored_at timestamptz default now()
);
create table public.schoolpro_competition_result_runs(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,event_id uuid not null,
 version integer not null,status text not null default 'calculated',calculation_method text not null default 'weighted_criterion_average',
 calculated_by uuid not null,calculated_at timestamptz default now(),approved_by uuid,approved_at timestamptz,
 published_by uuid,published_at timestamptz,unique(school_id,id),unique(school_id,event_id,version)
);
create unique index schoolpro_competition_one_published_run_idx
 on public.schoolpro_competition_result_runs(school_id,event_id) where status='published';
create table public.schoolpro_competition_result_entries(
 id uuid primary key default gen_random_uuid(),school_id uuid not null,result_run_id uuid not null,event_id uuid not null,
 entry_id uuid not null,house_id uuid,entry_name text not null,is_complete boolean not null,
 score_percent numeric,result_position integer,criterion_breakdown jsonb not null default '{}'::jsonb,
 unique(result_run_id,entry_id)
);

create or replace function private.is_active_account() returns boolean language sql stable as $$ select auth.uid() is not null $$;
create or replace function private.is_admin(p_roles public.user_role[]) returns boolean language sql stable as $$
 select auth.uid()='90000000-0000-0000-0000-000000000009'::uuid
$$;
create or replace function private.has_school_access(p_school uuid,p_roles public.school_member_role[]) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.schoolpro_members m where m.school_id=p_school and m.user_id=auth.uid() and m.status='active' and m.role=any(p_roles))
$$;
create or replace function private.schoolpro_member_has_responsibility(p_school uuid,p_responsibility text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.schoolpro_members m join public.schoolpro_member_responsibilities r on r.member_id=m.id and r.school_id=m.school_id
  where m.school_id=p_school and m.user_id=auth.uid() and m.status='active' and r.responsibility=p_responsibility and r.ended_at is null)
$$;
create or replace function private.schoolpro_is_school_admin(p_school uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and private.is_active_account() and (
  private.is_admin(array['super_admin'::public.user_role])
  or private.has_school_access(p_school,array['proprietor'::public.school_member_role,'administrator'::public.school_member_role])
  or private.schoolpro_member_has_responsibility(p_school,'school_admin'))
$$;
create or replace function private.schoolpro_member_leads_class(p_school uuid,p_class uuid) returns boolean language sql stable as $$ select false $$;
create or replace function private.schoolpro_operationally_active(p_school uuid) returns boolean language sql stable as $$
 select exists(select 1 from public.schoolpro_schools where id=p_school)
$$;
create or replace function private.schoolpro_module_allowed(p_school uuid,p_permission text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and p_permission='games' and exists(
  select 1 from public.schoolpro_members m where m.school_id=p_school and m.user_id=auth.uid()
   and m.role='game_master' and m.status='active' and m.employment_status='active')
$$;

grant usage on schema public,auth,private to authenticated,anon;
grant execute on function auth.uid() to authenticated,anon;
grant execute on function private.is_active_account() to authenticated;
grant execute on function private.is_admin(public.user_role[]) to authenticated;
grant execute on function private.has_school_access(uuid,public.school_member_role[]) to authenticated;
grant execute on function private.schoolpro_member_has_responsibility(uuid,text) to authenticated;
grant execute on function private.schoolpro_is_school_admin(uuid) to authenticated;
grant execute on function private.schoolpro_member_leads_class(uuid,uuid) to authenticated;
grant execute on function private.schoolpro_operationally_active(uuid) to authenticated;
grant execute on function private.schoolpro_module_allowed(uuid,text) to authenticated;
grant select on public.schoolpro_competition_scores to authenticated;
grant select on public.schoolpro_competition_result_runs,public.schoolpro_competition_result_entries to authenticated;
alter table public.schoolpro_competition_result_runs enable row level security;
alter table public.schoolpro_competition_result_entries enable row level security;
alter table public.schoolpro_competition_scores enable row level security;

\ir ../supabase/migrations/20261223140343_schoolpro_competition_result_audience_scope.sql
\ir ../supabase/migrations/20261223140350_schoolpro_competition_query_portal.sql

insert into auth.users(id) values
 ('90000000-0000-0000-0000-000000000001'),('90000000-0000-0000-0000-000000000002'),
 ('90000000-0000-0000-0000-000000000003'),('90000000-0000-0000-0000-000000000004'),
 ('90000000-0000-0000-0000-000000000005'),('90000000-0000-0000-0000-000000000006'),('90000000-0000-0000-0000-000000000007');
insert into public.schoolpro_schools(id) values('10000000-0000-0000-0000-000000000001');
insert into public.schoolpro_members(id,school_id,user_id,role,status,employment_status) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000001','game_master','active','active'),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000004','class_teacher','active','active'),
 ('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000005','teacher','active','active'),
 ('20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000006','proprietor','active','active'),
 ('20000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000007','teacher','active','active');
insert into public.schoolpro_classes(id,school_id,name,arm,form_teacher_id,level) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Basic 5','A','20000000-0000-0000-0000-000000000002','primary'),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Basic 5','B',null,'primary');
insert into public.schoolpro_students(id,school_id,status,first_name,last_name,class_id,class_name,user_id) values
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','active','Ada','One','30000000-0000-0000-0000-000000000001','Basic 5 A','90000000-0000-0000-0000-000000000003'),
 ('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','active','Ben','Two','30000000-0000-0000-0000-000000000002','Basic 5 B',null);
insert into public.schoolpro_houses(id,school_id,name,is_active) values
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','North House',true);
insert into public.schoolpro_house_master_assignments(id,school_id,house_id,member_id) values
 ('61000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000005');
insert into public.schoolpro_student_house_history(school_id,student_id,house_id) values
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001');
insert into public.schoolpro_guardian_links(school_id,student_id,guardian_user_id,status) values
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000002','active');
insert into public.schoolpro_competition_events(id,school_id,title,event_type,status,academic_session,term) values
 ('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Inter-house quiz','quiz','scoring','2026/2027','First Term');
insert into public.schoolpro_competition_criteria(id,school_id,event_id,name,max_points,weight) values
 ('51000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','Accuracy',100,1);

select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',false);
set role authenticated;
select public.schoolpro_create_competition_entry(
 '10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','Ada Solo',null,'participants',
 array['40000000-0000-0000-0000-000000000001'::uuid]) as entry_one \gset
select public.schoolpro_create_competition_entry(
 '10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','Ben Solo',null,'participants',
 array['40000000-0000-0000-0000-000000000002'::uuid]) as entry_two \gset
select public.schoolpro_create_competition_entry(
 '10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','North House',
 '60000000-0000-0000-0000-000000000001','house',array[]::uuid[]) as entry_house \gset
reset role;

insert into public.schoolpro_competition_scores(school_id,event_id,entry_id,criterion_id,judge_assignment_id,points,comments) values
 ('10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',:'entry_one','51000000-0000-0000-0000-000000000001','52000000-0000-0000-0000-000000000001',88,'Good response'),
 ('10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',:'entry_two','51000000-0000-0000-0000-000000000001','52000000-0000-0000-0000-000000000002',76,'Needs improvement'),
 ('10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',:'entry_house','51000000-0000-0000-0000-000000000001','52000000-0000-0000-0000-000000000003',91,'House result');
update public.schoolpro_competition_events set status='completed'
where id='50000000-0000-0000-0000-000000000001';

select public.schoolpro_calculate_competition_results(
 '10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001') as result_run \gset
select public.schoolpro_approve_competition_results('10000000-0000-0000-0000-000000000001',:'result_run');
select public.schoolpro_publish_competition_results('10000000-0000-0000-0000-000000000001',:'result_run');
set role authenticated;

-- The Game Master can inspect submitted scores and unpublished/published result snapshots.
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',false);
do $$ begin if (select count(*) from public.schoolpro_competition_scores)<>3 then raise exception 'Game Master cannot inspect all submitted scores'; end if; end $$;
do $$ begin if (select count(*) from public.schoolpro_competition_result_runs)<>1 then raise exception 'Game Master cannot inspect result versions'; end if; end $$;
do $$ begin if (select count(*) from public.schoolpro_competition_results_for_viewer('10000000-0000-0000-0000-000000000001',null))<>3 then raise exception 'Game Master viewer scope should include all published entries'; end if; end $$;

-- Parent and student can see only the published result for their own linked/student record.
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000002',false);
do $$ begin if (select count(*) from public.schoolpro_competition_results_for_viewer('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001'))<>1 then raise exception 'Parent cannot see the linked child published result'; end if; end $$;
do $$ begin if (select count(*) from public.schoolpro_competition_result_runs)<>0 then raise exception 'Parent can directly read unpublished result snapshots'; end if; end $$;
do $$ begin
 begin
  perform 1 from public.schoolpro_competition_results_for_viewer('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002');
  raise exception 'Parent was allowed to request an unlinked student result';
 exception when others then
  if sqlerrm='Parent was allowed to request an unlinked student result' then raise; end if;
 end;
end $$;

select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000003',false);
do $$ begin if (select count(*) from public.schoolpro_competition_results_for_viewer('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001'))<>1 then raise exception 'Student cannot see their own published event result'; end if; end $$;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000007',false);
do $$ begin
 if (select count(*) from public.schoolpro_competition_results_for_viewer('10000000-0000-0000-0000-000000000001',null))<>1
 then raise exception 'House Master cannot see results for their assigned house'; end if;
end $$;
do $$ begin
 if (select count(*) from public.schoolpro_competition_result_runs)<>0
 then raise exception 'House Master can directly read result snapshots'; end if;
end $$;


-- Form Masters and House Masters can submit scoped requests; only the Game Master sees the full inbox and responds.
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000004',false);
select public.schoolpro_submit_competition_query(
 '10000000-0000-0000-0000-000000000001','class','30000000-0000-0000-0000-000000000001',null,
 'Inter-house quiz','complaint','Missing class score','Please review the published score for our class.'
) as class_request \gset
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000007',false);
select public.schoolpro_submit_competition_query(
 '10000000-0000-0000-0000-000000000001','house',null,'60000000-0000-0000-0000-000000000001',
 'Inter-house quiz','correction_request','House result correction','Please verify the house total.'
) as house_request \gset
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',false);
do $$ begin if (select count(*) from public.schoolpro_competition_queries_for_viewer('10000000-0000-0000-0000-000000000001'))<>2 then raise exception 'Game Master cannot see the complete Games requests inbox'; end if; end $$;
select public.schoolpro_respond_competition_query('10000000-0000-0000-0000-000000000001',:'class_request','responded','The score has been checked and the published record is correct.');
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000004',false);
do $$ begin
 if (select count(*) from public.schoolpro_competition_queries_for_viewer('10000000-0000-0000-0000-000000000001') where status='responded')<>1
 then raise exception 'Form Master cannot track the Game Master response'; end if;
end $$;
do $$ begin
 if (select count(*) from public.schoolpro_competition_queries_for_viewer('10000000-0000-0000-0000-000000000001'))<>1
 then raise exception 'Form Master can see another staff member request'; end if;
end $$;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000007',false);
do $$ begin
 if (select count(*) from public.schoolpro_competition_queries_for_viewer('10000000-0000-0000-0000-000000000001'))<>1
 then raise exception 'House Master cannot track their own house request'; end if;
end $$;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000005',false);
do $$ begin
 begin
  perform public.schoolpro_submit_competition_query(
   '10000000-0000-0000-0000-000000000001','class','30000000-0000-0000-0000-000000000002',null,
   'Inter-house quiz','query','Unauthorized','Should be blocked.');
  raise exception 'Unassigned teacher was allowed to raise a class request';
 exception when others then
  if sqlerrm='Unassigned teacher was allowed to raise a class request' then raise; end if;
 end;
end $$;

-- Form Master sees only entries for students in the class assigned to that Form Master.
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000004',false);
do $$ begin if (select count(*) from public.schoolpro_competition_results_for_viewer('10000000-0000-0000-0000-000000000001',null))<>1 then raise exception 'Form Master can see results outside or not inside their assigned class'; end if; end $$;
do $$ begin if (select count(*) from public.schoolpro_competition_result_entries)<>0 then raise exception 'Form Master can directly read result snapshots outside the scoped viewer'; end if; end $$;

-- An unrelated teacher sees no event results; management sees all published results read-only.
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000005',false);
do $$ begin if (select count(*) from public.schoolpro_competition_results_for_viewer('10000000-0000-0000-0000-000000000001',null))<>0 then raise exception 'Unrelated teacher can read event results'; end if; end $$;
do $$ declare changed integer; begin
 update public.schoolpro_competition_entries set result_audience='house'
 where school_id='10000000-0000-0000-0000-000000000001' and entry_name='Ada Solo';
 get diagnostics changed = row_count;
 if changed<>0 then raise exception 'Unassigned teacher changed participant visibility'; end if;
end $$;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000006',false);
do $$ begin if (select count(*) from public.schoolpro_competition_results_for_viewer('10000000-0000-0000-0000-000000000001',null))<>3 then raise exception 'School management cannot view all published event results'; end if; end $$;
do $$ begin
 begin
  update public.schoolpro_competition_result_runs set status='calculated';
  raise exception 'School management was allowed to edit a result snapshot';
 exception when insufficient_privilege then null;
 end;
end $$;

-- Changing a participant list withdraws the old publication until a fresh version is published.
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',false);
select public.schoolpro_set_competition_entry_students(
 '10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',:'entry_one',
 array['40000000-0000-0000-0000-000000000001'::uuid]);
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000002',false);
do $$ begin
 if (select count(*) from public.schoolpro_competition_results_for_viewer('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001'))<>0
 then raise exception 'Old publication remained visible after participant access changed'; end if;
end $$;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',false);
select public.schoolpro_calculate_competition_results(
 '10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001') as result_run_two \gset
select public.schoolpro_approve_competition_results('10000000-0000-0000-0000-000000000001',:'result_run_two');
select public.schoolpro_publish_competition_results('10000000-0000-0000-0000-000000000001',:'result_run_two');
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000002',false);
do $$ begin
 if (select count(*) from public.schoolpro_competition_results_for_viewer('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001'))<>1
 then raise exception 'Republished participant result is not visible to the linked parent'; end if;
end $$;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',false);
select public.schoolpro_calculate_competition_results(
 '10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000005',false);
do $test$ declare v_run uuid; begin
 begin
  select id into v_run from public.schoolpro_competition_result_runs
   where school_id='10000000-0000-0000-0000-000000000001'
     and event_id='50000000-0000-0000-0000-000000000001'
     and status='calculated' order by version desc limit 1;
  perform public.schoolpro_approve_competition_results('10000000-0000-0000-0000-000000000001',v_run);
  raise exception 'Unassigned teacher was allowed to approve a Games result';
 exception when others then
  if sqlerrm='Unassigned teacher was allowed to approve a Games result' then raise; end if;
 end;
end $test$;

rollback;
