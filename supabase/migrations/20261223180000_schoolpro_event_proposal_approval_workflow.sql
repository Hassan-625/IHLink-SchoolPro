-- Staff event suggestions, Game Master review, school approval and controlled conversion.
create table public.schoolpro_event_proposals (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
 session text not null,
 week_start date not null,
 week_end date not null,
 proposed_date date not null,
 start_time time,
 end_time time,
 title text not null check(char_length(btrim(title)) between 3 and 160),
 event_type text not null check(event_type in ('sports','athletics','debate','quiz','cultural','academic','custom')),
 description text not null default '',
 rationale text not null default '',
 suggested_audience text not null default 'school' check(suggested_audience in ('school','section','class','house','staff','students')),
 suggested_section text not null default '',
 suggested_class text not null default '',
 suggested_house text not null default '',
 suggested_venue text not null default '',
 requested_resources text not null default '',
 proposer_member_id uuid not null references public.schoolpro_members(id) on delete restrict,
 proposer_user_id uuid not null references auth.users(id) on delete restrict,
 status text not null default 'submitted' check(status in ('submitted','returned','submitted_for_approval','approved','rejected','converted')),
 game_master_notes text not null default '',
 final_description text not null default '',
 final_rules jsonb not null default '{}'::jsonb,
 final_eligibility jsonb not null default '{}'::jsonb,
 final_judging_guidelines text not null default '',
 final_starts_at timestamptz,
 final_ends_at timestamptz,
 submitted_for_approval_by uuid references auth.users(id),
 submitted_for_approval_at timestamptz,
 approval_notes text not null default '',
 decided_by uuid references auth.users(id),
 decided_at timestamptz,
 converted_event_id uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint schoolpro_event_proposal_week check(week_end>=week_start and proposed_date between week_start and week_end),
 constraint schoolpro_event_proposal_time check(end_time is null or start_time is null or end_time>start_time),
 constraint schoolpro_event_proposal_final_time check(final_ends_at is null or final_starts_at is null or final_ends_at>=final_starts_at),
 constraint schoolpro_event_proposal_converted_event_fk foreign key(school_id,converted_event_id) references public.schoolpro_competition_events(school_id,id) on delete set null
);
create index schoolpro_event_proposals_week_idx on public.schoolpro_event_proposals(school_id,session,week_start,proposed_date,status);
create index schoolpro_event_proposals_proposer_idx on public.schoolpro_event_proposals(school_id,proposer_user_id,created_at desc);
alter table public.schoolpro_event_proposals enable row level security;
grant select,insert,update on public.schoolpro_event_proposals to authenticated;
create policy "School event proposal scoped read"
 on public.schoolpro_event_proposals for select to authenticated
 using (
  proposer_user_id=(select auth.uid())
  or private.has_school_access(school_id,array['game_master'::public.school_member_role])
  or private.has_school_access(school_id,array[
   'proprietor'::public.school_member_role,'administrator'::public.school_member_role,
   'head_teacher'::public.school_member_role,'vice_principal'::public.school_member_role
  ])
 );
create policy "Staff submit own school event proposals"
 on public.schoolpro_event_proposals for insert to authenticated
 with check (
  proposer_user_id=(select auth.uid())
  and status='submitted'
  and exists(select 1 from public.schoolpro_members m where m.id=proposer_member_id
   and m.school_id=schoolpro_event_proposals.school_id and m.user_id=(select auth.uid())
   and m.status='active' and m.employment_status='active')
  and private.schoolpro_operationally_active(school_id)
 );
create policy "Game Master manages event proposal review"
 on public.schoolpro_event_proposals for update to authenticated
 using (private.has_school_access(school_id,array['game_master'::public.school_member_role]))
 with check (private.has_school_access(school_id,array['game_master'::public.school_member_role]));
create policy "School leaders decide proposed events"
 on public.schoolpro_event_proposals for update to authenticated
 using (
  status='submitted_for_approval'
  and private.has_school_access(school_id,array[
   'proprietor'::public.school_member_role,'administrator'::public.school_member_role,
   'head_teacher'::public.school_member_role,'vice_principal'::public.school_member_role
  ])
 )
 with check (
  status in ('approved','rejected')
  and decided_by=(select auth.uid())
  and private.has_school_access(school_id,array[
   'proprietor'::public.school_member_role,'administrator'::public.school_member_role,
   'head_teacher'::public.school_member_role,'vice_principal'::public.school_member_role
  ])
 );

create or replace function public.schoolpro_submit_event_proposal(
 p_school uuid,p_session text,p_week_start date,p_week_end date,p_proposed_date date,
 p_start_time time,p_end_time time,p_title text,p_event_type text,p_description text,
 p_rationale text,p_audience text,p_section text,p_class text,p_house text,p_venue text,p_resources text
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_member uuid;v_id uuid;
begin
 if auth.uid() is null or not private.schoolpro_operationally_active(p_school) then raise exception 'Active school access required'; end if;
 select id into v_member from public.schoolpro_members
 where school_id=p_school and user_id=auth.uid() and status='active' and employment_status='active'
 order by created_at limit 1;
 if v_member is null then raise exception 'An active staff membership is required to suggest an event'; end if;
 if nullif(btrim(p_title),'') is null or p_week_end<p_week_start or p_proposed_date not between p_week_start and p_week_end
   or (p_start_time is not null and p_end_time is not null and p_end_time<=p_start_time)
 then raise exception 'Enter a valid event title, week and proposed date/time'; end if;
 insert into public.schoolpro_event_proposals(
  school_id,session,week_start,week_end,proposed_date,start_time,end_time,title,event_type,
  description,rationale,suggested_audience,suggested_section,suggested_class,suggested_house,
  suggested_venue,requested_resources,proposer_member_id,proposer_user_id
 ) values(
  p_school,p_session,p_week_start,p_week_end,p_proposed_date,p_start_time,p_end_time,
  btrim(p_title),p_event_type,coalesce(p_description,''),coalesce(p_rationale,''),
  coalesce(p_audience,'school'),coalesce(p_section,''),coalesce(p_class,''),coalesce(p_house,''),
  coalesce(p_venue,''),coalesce(p_resources,''),v_member,auth.uid()
 ) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.schoolpro_submit_event_proposal(uuid,text,date,date,date,time,time,text,text,text,text,text,text,text,text,text,text) from public,anon;
grant execute on function public.schoolpro_submit_event_proposal(uuid,text,date,date,date,time,time,text,text,text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.schoolpro_game_master_submit_event_proposal(
 p_school uuid,p_proposal uuid,p_notes text,p_description text,p_rules jsonb,
 p_eligibility jsonb,p_guidelines text,p_starts_at timestamptz,p_ends_at timestamptz
) returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null or not private.has_school_access(p_school,array['game_master'::public.school_member_role]) then raise exception 'Game Master permission required'; end if;
 update public.schoolpro_event_proposals set status='submitted_for_approval',
  game_master_notes=coalesce(p_notes,''),final_description=coalesce(p_description,''),
  final_rules=coalesce(p_rules,'{}'::jsonb),final_eligibility=coalesce(p_eligibility,'{}'::jsonb),
  final_judging_guidelines=coalesce(p_guidelines,''),final_starts_at=p_starts_at,final_ends_at=p_ends_at,
  submitted_for_approval_by=auth.uid(),submitted_for_approval_at=now(),updated_at=now()
 where id=p_proposal and school_id=p_school and status in ('submitted','returned');
 if not found then raise exception 'Only new or returned suggestions can be submitted for school approval'; end if;
end $$;
revoke all on function public.schoolpro_game_master_submit_event_proposal(uuid,uuid,text,text,jsonb,jsonb,text,timestamptz,timestamptz) from public,anon;
grant execute on function public.schoolpro_game_master_submit_event_proposal(uuid,uuid,text,text,jsonb,jsonb,text,timestamptz,timestamptz) to authenticated;

create or replace function public.schoolpro_decide_event_proposal(
 p_school uuid,p_proposal uuid,p_approve boolean,p_comment text
) returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null or not private.has_school_access(p_school,array[
  'proprietor'::public.school_member_role,'administrator'::public.school_member_role,
  'head_teacher'::public.school_member_role,'vice_principal'::public.school_member_role
 ]) then raise exception 'School Section Head or authorised school administrator approval required'; end if;
 update public.schoolpro_event_proposals set status=case when p_approve then 'approved' else 'rejected' end,
  approval_notes=coalesce(p_comment,''),decided_by=auth.uid(),decided_at=now(),updated_at=now()
 where id=p_proposal and school_id=p_school and status='submitted_for_approval';
 if not found then raise exception 'This proposal is not awaiting school approval'; end if;
end $$;
revoke all on function public.schoolpro_decide_event_proposal(uuid,uuid,boolean,text) from public,anon;
grant execute on function public.schoolpro_decide_event_proposal(uuid,uuid,boolean,text) to authenticated;

create or replace function public.schoolpro_convert_approved_event_proposal(p_school uuid,p_proposal uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v public.schoolpro_event_proposals%rowtype;v_event uuid;
begin
 if auth.uid() is null or not private.has_school_access(p_school,array['game_master'::public.school_member_role]) then raise exception 'Game Master permission required'; end if;
 select * into v from public.schoolpro_event_proposals where id=p_proposal and school_id=p_school and status='approved' for update;
 if not found then raise exception 'Only school-approved event proposals can become competition events'; end if;
 insert into public.schoolpro_competition_events(
  school_id,title,event_type,description,academic_session,rules,eligibility,judging_guidelines,status,starts_at,ends_at,created_by
 ) values(
  p_school,v.title,v.event_type,coalesce(nullif(v.final_description,''),v.description),v.session,
  v.final_rules,v.final_eligibility,v.final_judging_guidelines,'draft',v.final_starts_at,v.final_ends_at,auth.uid()
 ) returning id into v_event;
 update public.schoolpro_event_proposals set status='converted',converted_event_id=v_event,updated_at=now()
 where id=p_proposal and school_id=p_school;
 return v_event;
end $$;
revoke all on function public.schoolpro_convert_approved_event_proposal(uuid,uuid) from public,anon;
grant execute on function public.schoolpro_convert_approved_event_proposal(uuid,uuid) to authenticated;


-- Prevent either reviewer from bypassing the hand-off stages with direct table updates.
create or replace function private.schoolpro_guard_event_proposal_transition()
returns trigger language plpgsql set search_path=''
as $$
begin
 if old.school_id<>new.school_id or old.proposer_user_id<>new.proposer_user_id
   or old.proposer_member_id<>new.proposer_member_id or old.title<>new.title
   or old.event_type<>new.event_type or old.proposed_date<>new.proposed_date
 then raise exception 'Submitted event proposal identity and original suggestion are immutable'; end if;
 if private.has_school_access(old.school_id,array['game_master'::public.school_member_role]) then
  if old.status in ('submitted','returned') and new.status not in ('submitted_for_approval','returned') then
   raise exception 'Game Master must submit proposals for school approval; cannot approve them';
  elsif old.status='approved' and new.status<>'converted' then
   raise exception 'Only an approved proposal may be converted to a competition event';
  elsif old.status not in ('submitted','returned','approved') then
   raise exception 'This proposal is not editable by the Game Master at its current stage';
  end if;
  if new.status='converted' and new.converted_event_id is null then
   raise exception 'Converted proposals must reference the created competition event';
  end if;
 elsif private.has_school_access(old.school_id,array[
  'proprietor'::public.school_member_role,'administrator'::public.school_member_role,
  'head_teacher'::public.school_member_role,'vice_principal'::public.school_member_role
 ]) then
  if old.status<>'submitted_for_approval' or new.status not in ('approved','rejected')
    or new.title<>old.title or new.description<>old.description or new.rationale<>old.rationale
    or new.final_description<>old.final_description or new.final_rules<>old.final_rules
    or new.final_eligibility<>old.final_eligibility or new.final_judging_guidelines<>old.final_judging_guidelines
    or new.final_starts_at is distinct from old.final_starts_at or new.final_ends_at is distinct from old.final_ends_at
    or new.decided_by is distinct from auth.uid() or new.decided_at is null
  then raise exception 'School approvers may only approve or reject a Game Master-submitted proposal'; end if;
 else
  raise exception 'Only the proposer, Game Master or authorised school approver may update a proposal';
 end if;
 return new;
end $$;
revoke all on function private.schoolpro_guard_event_proposal_transition() from public,anon,authenticated;
create trigger schoolpro_event_proposal_transition_guard before update on public.schoolpro_event_proposals
 for each row execute function private.schoolpro_guard_event_proposal_transition();
