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
 status text not null default 'submitted' check(status in ('submitted','submitted_for_approval','approved','rejected','converted')),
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
 constraint schoolpro_event_proposal_converted_event_fk foreign key(school_id,converted_event_id) references public.schoolpro_competition_events(school_id,id) on delete restrict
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
 where id=p_proposal and school_id=p_school and status='submitted';
 if not found then raise exception 'Only a new staff suggestion can be submitted for school approval'; end if;
end $$;
revoke all on function public.schoolpro_game_master_submit_event_proposal(uuid,uuid,text,text,jsonb,jsonb,text,timestamptz,timestamptz) from public,anon;
grant execute on function public.schoolpro_game_master_submit_event_proposal(uuid,uuid,text,text,jsonb,jsonb,text,timestamptz,timestamptz) to authenticated;

create or replace function public.schoolpro_decide_event_proposal(
 p_school uuid,p_proposal uuid,p_approve boolean,p_comment text
) returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null or not private.schoolpro_event_proposal_approver(p_school,p_proposal) then raise exception 'Only the assigned Section Head or an authorised school administrator can approve this event'; end if;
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
  if old.status='submitted' then
   if new.status<>'submitted_for_approval'
    or (to_jsonb(new)-array['status','game_master_notes','final_description','final_rules','final_eligibility','final_judging_guidelines','final_starts_at','final_ends_at','submitted_for_approval_by','submitted_for_approval_at','updated_at'])
       is distinct from (to_jsonb(old)-array['status','game_master_notes','final_description','final_rules','final_eligibility','final_judging_guidelines','final_starts_at','final_ends_at','submitted_for_approval_by','submitted_for_approval_at','updated_at'])
   then raise exception 'Game Master may only prepare and submit the final event proposal; cannot approve it'; end if;
  elsif old.status='approved' then
   if new.status<>'converted' or new.converted_event_id is null
    or (to_jsonb(new)-array['status','converted_event_id','updated_at']) is distinct from (to_jsonb(old)-array['status','converted_event_id','updated_at'])
   then raise exception 'Only an approved proposal may be converted to a competition event'; end if;
  else raise exception 'This proposal is not editable by the Game Master at its current stage'; end if;
 elsif private.schoolpro_event_proposal_approver(old.school_id,old.id) then
  if old.status<>'submitted_for_approval' or new.status not in ('approved','rejected')
    or (to_jsonb(new)-array['status','approval_notes','decided_by','decided_at','updated_at'])
       is distinct from (to_jsonb(old)-array['status','approval_notes','decided_by','decided_at','updated_at'])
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


-- Only an approved proposal can create an official competition event.
drop policy if exists "Games staff manage competitions" on public.schoolpro_competition_events;
create policy "Game Master updates competition events"
 on public.schoolpro_competition_events for update to authenticated
 using (private.has_school_access(school_id,array['game_master'::public.school_member_role]))
 with check (private.has_school_access(school_id,array['game_master'::public.school_member_role]));
create policy "Game Master deletes unused draft competitions"
 on public.schoolpro_competition_events for delete to authenticated
 using (private.has_school_access(school_id,array['game_master'::public.school_member_role])
  and status='draft'
  and not exists(select 1 from public.schoolpro_competition_scores s where s.school_id=schoolpro_competition_events.school_id and s.event_id=schoolpro_competition_events.id)
  and not exists(select 1 from public.schoolpro_competition_result_runs r where r.school_id=schoolpro_competition_events.school_id and r.event_id=schoolpro_competition_events.id));

drop policy if exists "Games staff manage competition criteria" on public.schoolpro_competition_criteria;
create policy "Game Master manages competition criteria"
 on public.schoolpro_competition_criteria for all to authenticated
 using (private.has_school_access(school_id,array['game_master'::public.school_member_role]))
 with check (private.has_school_access(school_id,array['game_master'::public.school_member_role]));
drop policy if exists "Games staff manage competition entries" on public.schoolpro_competition_entries;
create policy "Game Master manages competition entries"
 on public.schoolpro_competition_entries for all to authenticated
 using (private.has_school_access(school_id,array['game_master'::public.school_member_role]))
 with check (private.has_school_access(school_id,array['game_master'::public.school_member_role]));
drop policy if exists "Games staff manage competition judges" on public.schoolpro_competition_judges;
create policy "Game Master manages competition judges"
 on public.schoolpro_competition_judges for all to authenticated
 using (private.has_school_access(school_id,array['game_master'::public.school_member_role]))
 with check (private.has_school_access(school_id,array['game_master'::public.school_member_role]));
drop policy if exists "Games staff manage competition scores" on public.schoolpro_competition_scores;
create policy "Game Master manages competition scores"
 on public.schoolpro_competition_scores for all to authenticated
 using (private.has_school_access(school_id,array['game_master'::public.school_member_role]))
 with check (private.has_school_access(school_id,array['game_master'::public.school_member_role]));

-- Section Heads can decide only proposals explicitly assigned to their active
-- academic section. School-wide/house proposals remain with general school leaders.
create or replace function private.schoolpro_event_proposal_approver(p_school uuid,p_proposal uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select auth.uid() is not null and exists(
  select 1 from public.schoolpro_event_proposals p
  where p.id=p_proposal and p.school_id=p_school and p.proposer_user_id<>auth.uid()
  and (
   private.is_admin(array['super_admin'::public.user_role])
   or private.has_school_access(p_school,array['proprietor'::public.school_member_role])
   or exists(select 1 from public.schoolpro_members m
    where m.school_id=p_school and m.user_id=auth.uid() and m.status='active' and m.employment_status='active'
     and m.role='administrator'
     and lower(regexp_replace(trim(coalesce(m.position_title,'')),'[^a-z]+',' ','g')) not in ('principal','vice principal','head teacher','headmaster','headmistress'))
   or exists(
    select 1 from public.schoolpro_section_leaders sl
    join public.schoolpro_members m on m.id=sl.member_id and m.school_id=sl.school_id
    where sl.school_id=p_school and sl.ended_at is null and m.user_id=auth.uid() and m.status='active' and m.employment_status='active'
     and p.suggested_audience in('section','class')
     and m.role in('head_teacher','vice_principal','administrator')
     and sl.section=case regexp_replace(lower(trim(coalesce(p.suggested_section,''))),'[^a-z]+','_','g')
      when 'nursery' then 'nursery' when 'primary' then 'primary'
      when 'junior_secondary' then 'junior_secondary' when 'senior_secondary' then 'senior_secondary'
      else null end
     and ((sl.section in('nursery','primary') and m.role='head_teacher')
       or (sl.section in('junior_secondary','senior_secondary') and (
        m.role='vice_principal' or (m.role='administrator' and lower(trim(coalesce(m.position_title,'')))='principal')
       )))
   )
  )
 )
$$;
revoke all on function private.schoolpro_event_proposal_approver(uuid,uuid) from public,anon;
grant execute on function private.schoolpro_event_proposal_approver(uuid,uuid) to authenticated;

drop policy if exists "School event proposal scoped read" on public.schoolpro_event_proposals;
create policy "School event proposal scoped read"
 on public.schoolpro_event_proposals for select to authenticated
 using (
  proposer_user_id=(select auth.uid())
  or private.has_school_access(school_id,array['game_master'::public.school_member_role])
  or private.schoolpro_event_proposal_approver(school_id,id)
 );
drop policy if exists "School leaders decide proposed events" on public.schoolpro_event_proposals;
create policy "School leaders decide proposed events"
 on public.schoolpro_event_proposals for update to authenticated
 using (status='submitted_for_approval' and private.schoolpro_event_proposal_approver(school_id,id))
 with check (status in('approved','rejected') and decided_by=(select auth.uid())
  and private.schoolpro_event_proposal_approver(school_id,id));

-- A limited weekly calendar feed lets active school staff see official event
-- times without granting them access to competition rubrics, entries or scores.
create or replace function public.schoolpro_weekly_competition_schedule(
 p_school uuid,p_session text,p_starts_at timestamptz,p_ends_at timestamptz
) returns table(id uuid,title text,event_type text,status text,starts_at timestamptz,ends_at timestamptz)
language sql stable security definer set search_path=''
as $$
 select e.id,e.title,e.event_type,e.status,e.starts_at,e.ends_at
 from public.schoolpro_competition_events e
 where auth.uid() is not null
  and private.schoolpro_operationally_active(p_school)
  and e.school_id=p_school and e.academic_session=trim(coalesce(p_session,''))
  and e.status in('open','scoring','completed')
  and e.starts_at>=p_starts_at and e.starts_at<=p_ends_at
  and exists(select 1 from public.schoolpro_members m
   where m.school_id=p_school and m.user_id=auth.uid()
    and m.status='active' and m.employment_status='active')
 order by e.starts_at,e.title
$$;
revoke all on function public.schoolpro_weekly_competition_schedule(uuid,text,timestamptz,timestamptz) from public,anon;
grant execute on function public.schoolpro_weekly_competition_schedule(uuid,text,timestamptz,timestamptz) to authenticated;
