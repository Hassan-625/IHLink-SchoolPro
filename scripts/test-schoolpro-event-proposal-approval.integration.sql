\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema private;
grant usage on schema auth,private to authenticated;
create type public.school_member_role as enum ('teacher','game_master','head_teacher','vice_principal','administrator','proprietor');
create type public.user_role as enum ('super_admin');
create table auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant execute on function auth.uid() to authenticated;
create table public.schoolpro_schools(id uuid primary key);
create table public.schoolpro_members(
 id uuid primary key,school_id uuid not null references public.schoolpro_schools(id),
 user_id uuid not null references auth.users(id),role public.school_member_role not null,position_title text,
 status text not null,employment_status text not null,created_at timestamptz not null default now()
);
create table public.schoolpro_section_leaders(
 school_id uuid not null,member_id uuid not null,section text not null,ended_at timestamptz
);
create or replace function private.is_admin(p_roles public.user_role[])
returns boolean language sql stable as $fn$ select false $fn$;
create or replace function private.has_school_access(p_school uuid,p_roles public.school_member_role[])
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.schoolpro_members m where m.school_id=p_school
  and m.user_id=auth.uid() and m.status='active' and m.employment_status='active' and m.role=any(p_roles))
$$;
create or replace function private.schoolpro_operationally_active(p_school uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.schoolpro_schools s where s.id=p_school) $$;
create table public.schoolpro_competition_events(
 id uuid primary key default gen_random_uuid(),school_id uuid not null references public.schoolpro_schools(id),
 title text not null,event_type text not null,description text,academic_session text,term text,
 rules jsonb not null default '{}'::jsonb,eligibility jsonb not null default '{}'::jsonb,
 judging_guidelines text,status text not null default 'draft',starts_at timestamptz,ends_at timestamptz,
 created_by uuid,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(school_id,id)
);
create table public.schoolpro_competition_criteria(id uuid primary key default gen_random_uuid(),school_id uuid,event_id uuid);
create table public.schoolpro_competition_entries(id uuid primary key default gen_random_uuid(),school_id uuid,event_id uuid);
create table public.schoolpro_competition_judges(id uuid primary key default gen_random_uuid(),school_id uuid,event_id uuid);
create table public.schoolpro_competition_scores(id uuid primary key default gen_random_uuid(),school_id uuid,event_id uuid);
create table public.schoolpro_competition_result_runs(id uuid primary key default gen_random_uuid(),school_id uuid,event_id uuid);
alter table public.schoolpro_competition_events enable row level security;
alter table public.schoolpro_competition_criteria enable row level security;
alter table public.schoolpro_competition_entries enable row level security;
alter table public.schoolpro_competition_judges enable row level security;
alter table public.schoolpro_competition_scores enable row level security;
create policy "Game Masters manage competition entries" on public.schoolpro_competition_entries
 for all to authenticated using (true) with check (true);
grant select,insert,update,delete on public.schoolpro_competition_events to authenticated;
grant select,insert,update,delete on public.schoolpro_competition_criteria,public.schoolpro_competition_entries,public.schoolpro_competition_judges,public.schoolpro_competition_scores to authenticated;

\ir ../supabase/migrations/20261223140358_schoolpro_event_proposal_approval_workflow.sql
\ir ../supabase/migrations/20261223140827_schoolpro_remove_legacy_competition_entry_write_policy.sql

insert into public.schoolpro_schools values('10000000-0000-0000-0000-000000000001');
insert into auth.users values
 ('20000000-0000-0000-0000-000000000001'),
 ('20000000-0000-0000-0000-000000000002'),
 ('20000000-0000-0000-0000-000000000003'),
 ('20000000-0000-0000-0000-000000000004'),
 ('20000000-0000-0000-0000-000000000005');
insert into public.schoolpro_members(id,school_id,user_id,role,position_title,status,employment_status) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001' ,'teacher','Teacher','active','active'),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002' ,'game_master','Game Master','active','active'),
 ('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000003' ,'head_teacher','Head Teacher','active','active'),
 ('30000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000004' ,'administrator','School Administrator','active','active'),
 ('30000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000005','vice_principal','Vice Principal','active','active');
insert into public.schoolpro_section_leaders(school_id,member_id,section,ended_at) values
 ('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000003','primary',null),
 ('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000005','junior_secondary',null);

set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false);
select public.schoolpro_submit_event_proposal(
 '10000000-0000-0000-0000-000000000001','2026/2027','2026-12-21','2026-12-27','2026-12-23',
 '10:00','12:00','Inter-house debate','debate','A structured debate between houses.',
 'Build confidence and critical thinking.','section','primary','','Red House','Main hall','Microphones and judges'
) as proposal_id \gset
select set_config('test.proposal_id', :'proposal_id', false);

do $$
begin
 if (select count(*) from public.schoolpro_event_proposals where id=current_setting('test.proposal_id')::uuid)<>1 then
  raise exception 'Submitting staff must be able to read their own suggestion';
 end if;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',false);
do $$
begin
 begin
  update public.schoolpro_event_proposals set status='approved',decided_by=auth.uid(),decided_at=now() where id=current_setting('test.proposal_id')::uuid;
  raise exception 'TEST FAILURE: Game Master directly approved a proposal';
 exception when raise_exception then
  if sqlerrm='TEST FAILURE: Game Master directly approved a proposal' then raise; end if;
 end;
end $$;
select public.schoolpro_game_master_submit_event_proposal(
 '10000000-0000-0000-0000-000000000001',:'proposal_id','Reviewed by the Game Master.',
 'Final approved event description.','{"rounds":3,"duration_minutes":20}'::jsonb,
 '{"eligible_houses":["Red House","Blue House"],"minimum_team_size":3}'::jsonb,
 'Judges score argument, evidence and delivery.',
 '2026-12-23 10:00:00+01','2026-12-23 12:00:00+01'
);
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000005',false);
do $$
begin
 begin
  perform public.schoolpro_decide_event_proposal('10000000-0000-0000-0000-000000000001',current_setting('test.proposal_id')::uuid,true,'Wrong section');
  raise exception 'TEST FAILURE: Junior Secondary Vice Principal approved a Primary event';
 exception when raise_exception then
  if sqlerrm='TEST FAILURE: Junior Secondary Vice Principal approved a Primary event' then raise; end if;
 end;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000003',false);
do $$
begin
 begin
  update public.schoolpro_event_proposals set title='Tampered title',status='approved',decided_by=auth.uid(),decided_at=now() where id=current_setting('test.proposal_id')::uuid;
  raise exception 'TEST FAILURE: Approver changed the submitted event details';
 exception when raise_exception then
  if sqlerrm='TEST FAILURE: Approver changed the submitted event details' then raise; end if;
 end;
end $$;
select public.schoolpro_decide_event_proposal('10000000-0000-0000-0000-000000000001',:'proposal_id',true,'Approved for the school calendar.');
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000005',false);
do $$
begin
 if (select count(*) from public.schoolpro_event_proposals where id=current_setting('test.proposal_id')::uuid)<>0 then
  raise exception 'Out-of-section staff member can read another section event proposal';
 end if;
 begin
  insert into public.schoolpro_competition_events(school_id,title,event_type)
  values('10000000-0000-0000-0000-000000000001','Unauthorised event','sports');
  raise exception 'TEST FAILURE: Staff directly created a competition event';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',false);
select public.schoolpro_convert_approved_event_proposal('10000000-0000-0000-0000-000000000001',:'proposal_id') as event_id \gset
select set_config('test.event_id', :'event_id', false);
reset role;

do $$
begin
 if (select status from public.schoolpro_event_proposals where id=current_setting('test.proposal_id')::uuid)<>'converted' then
  raise exception 'Approved proposal was not moved to converted status';
 end if;
 if not exists(select 1 from public.schoolpro_competition_events where id=current_setting('test.event_id')::uuid
   and title='Inter-house debate' and status='draft'
   and rules->>'rounds'='3' and eligibility->'eligible_houses' is not null) then
  raise exception 'Converted event did not retain the approved rules and eligibility';
 end if;
end $$;
do $policycheck$
begin
 if exists(select 1 from pg_policies where schemaname='public' and tablename='schoolpro_competition_entries' and policyname='Game Masters manage competition entries') then
  raise exception 'Legacy broad competition-entry write policy remains enabled';
 end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='schoolpro_competition_entries' and policyname='Game Master manages competition entries') then
  raise exception 'Scoped Game Master competition-entry policy is missing';
 end if;
end $policycheck$;
select 'Event proposal, approval and conversion security checks passed.' as result;
