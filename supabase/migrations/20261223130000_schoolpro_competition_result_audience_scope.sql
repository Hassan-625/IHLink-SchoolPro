-- Games & Events: strict result publication authority and audience-scoped read access.
alter table public.schoolpro_competition_entries
  add column if not exists result_audience text not null default 'participants';
alter table public.schoolpro_competition_entries
  drop constraint if exists schoolpro_competition_entries_result_audience_check;
alter table public.schoolpro_competition_entries
  add constraint schoolpro_competition_entries_result_audience_check
  check (result_audience in ('participants','house'));

create table if not exists public.schoolpro_competition_entry_students (
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  event_id uuid not null references public.schoolpro_competition_events(id) on delete cascade,
  entry_id uuid not null references public.schoolpro_competition_entries(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  assigned_by uuid not null references auth.users(id),
  assigned_at timestamptz not null default now(),
  primary key (entry_id, student_id),
  foreign key (school_id, event_id) references public.schoolpro_competition_events(school_id, id) on delete cascade
);
alter table public.schoolpro_competition_entry_students
  add constraint schoolpro_competition_entry_students_entry_fk
  foreign key (school_id,entry_id) references public.schoolpro_competition_entries(school_id,id) on delete cascade;
create index if not exists schoolpro_competition_entry_students_student_idx
  on public.schoolpro_competition_entry_students(school_id, student_id, event_id);
alter table public.schoolpro_competition_entry_students enable row level security;
revoke all on public.schoolpro_competition_entry_students from public, anon, authenticated;
grant select on public.schoolpro_competition_entry_students to authenticated;
create policy "Games staff read competition entry participants"
  on public.schoolpro_competition_entry_students for select to authenticated
  using (private.schoolpro_module_allowed(school_id,'games'));

create or replace function private.schoolpro_is_competition_result_manager(p_school uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select auth.uid() is not null and private.is_active_account()
    and private.schoolpro_operationally_active(p_school) and (
    private.is_admin(array['super_admin'::public.user_role])
    or exists(
      select 1 from public.schoolpro_members m
      where m.school_id=p_school and m.user_id=auth.uid()
        and m.role='game_master' and m.status='active'
        and m.employment_status='active'
    )
  )
$$;
revoke all on function private.schoolpro_is_competition_result_manager(uuid) from public, anon;
grant execute on function private.schoolpro_is_competition_result_manager(uuid) to authenticated;

-- Unpublished score sheets and all result snapshots are visible only to the active Game Master.
-- Assigned judges retain access only to their own submitted score rows.
drop policy if exists "Games staff read competition scores" on public.schoolpro_competition_scores;
drop policy if exists "Games staff manage competition scores" on public.schoolpro_competition_scores;
drop policy if exists "Games staff read competition entries" on public.schoolpro_competition_entries;
drop policy if exists "Games staff manage competition entries" on public.schoolpro_competition_entries;
create policy "Game Masters read competition entries"
  on public.schoolpro_competition_entries for select to authenticated
  using (private.schoolpro_is_competition_result_manager(school_id));
create policy "Game Masters manage competition entries"
  on public.schoolpro_competition_entries for all to authenticated
  using (private.schoolpro_is_competition_result_manager(school_id))
  with check (private.schoolpro_is_competition_result_manager(school_id));

create policy "Game Masters read competition scores"
  on public.schoolpro_competition_scores for select to authenticated
  using (private.schoolpro_is_competition_result_manager(school_id));
create policy "Game Masters manage competition scores"
  on public.schoolpro_competition_scores for all to authenticated
  using (private.schoolpro_is_competition_result_manager(school_id))
  with check (private.schoolpro_is_competition_result_manager(school_id));

drop policy if exists "Games staff read competition result runs" on public.schoolpro_competition_result_runs;
drop policy if exists "Games staff read competition result entries" on public.schoolpro_competition_result_entries;
-- Published snapshots are exposed to parents/students/Form Masters/House Masters only
-- through the audience-scoped RPC, never by direct table reads.
drop policy if exists "Assigned judges read published event results" on public.schoolpro_competition_result_runs;
drop policy if exists "Assigned judges read published result entries" on public.schoolpro_competition_result_entries;
create policy "Game Masters read competition result runs"
  on public.schoolpro_competition_result_runs for select to authenticated
  using (private.schoolpro_is_competition_result_manager(school_id));
create policy "Game Masters read competition result entries"
  on public.schoolpro_competition_result_entries for select to authenticated
  using (private.schoolpro_is_competition_result_manager(school_id));

drop policy if exists "Games staff read competition entry participants" on public.schoolpro_competition_entry_students;
create policy "Game Masters read competition entry participants"
  on public.schoolpro_competition_entry_students for select to authenticated
  using (private.schoolpro_is_competition_result_manager(school_id));


create or replace function public.schoolpro_create_competition_entry(
  p_school uuid, p_event uuid, p_entry_name text, p_house uuid default null,
  p_result_audience text default 'participants', p_student_ids uuid[] default '{}'
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_entry uuid; v_count integer; v_valid integer;
begin
  if not private.schoolpro_is_competition_result_manager(p_school) then
    raise exception 'Only the active Game Master can create result entries';
  end if;
  if nullif(btrim(p_entry_name),'') is null or p_result_audience not in ('participants','house') then
    raise exception 'Enter an entry name and valid result audience';
  end if;
  if p_result_audience='house' and p_house is null then
    raise exception 'House-wide result visibility requires a house';
  end if;
  if not exists(select 1 from public.schoolpro_competition_events
    where id=p_event and school_id=p_school and status in ('draft','open','scoring')) then
    raise exception 'Select an active event that has not been completed';
  end if;
  if p_house is not null and not exists(select 1 from public.schoolpro_houses
    where id=p_house and school_id=p_school and is_active) then
    raise exception 'Select an active house from this school';
  end if;
  select count(distinct x) into v_count from unnest(coalesce(p_student_ids,'{}'::uuid[])) x;
  select count(distinct s.id) into v_valid
  from unnest(coalesce(p_student_ids,'{}'::uuid[])) x
  join public.schoolpro_students s on s.id=x and s.school_id=p_school and s.status='active';
  if v_count<>v_valid then raise exception 'Every participant must be an active student in this school'; end if;
  if p_result_audience='participants' and v_count=0 then
    raise exception 'Select at least one student participant, or choose house-wide visibility';
  end if;
  insert into public.schoolpro_competition_entries(school_id,event_id,house_id,entry_name,result_audience)
  values(p_school,p_event,p_house,btrim(p_entry_name),p_result_audience) returning id into v_entry;
  insert into public.schoolpro_competition_entry_students(school_id,event_id,entry_id,student_id,assigned_by)
  select p_school,p_event,v_entry,s.id,auth.uid()
  from public.schoolpro_students s
  where s.school_id=p_school and s.status='active'
    and s.id=any(coalesce(p_student_ids,'{}'::uuid[]));
  return v_entry;
end
$$;
revoke all on function public.schoolpro_create_competition_entry(uuid,uuid,text,uuid,text,uuid[]) from public,anon;
grant execute on function public.schoolpro_create_competition_entry(uuid,uuid,text,uuid,text,uuid[]) to authenticated;

create or replace function public.schoolpro_set_competition_entry_students(
  p_school uuid,p_event uuid,p_entry uuid,p_student_ids uuid[]
) returns void language plpgsql security definer set search_path=''
as $$
declare v_count integer; v_valid integer;
begin
  if not private.schoolpro_is_competition_result_manager(p_school) then
    raise exception 'Only the active Game Master can update result participants';
  end if;
  if not exists(select 1 from public.schoolpro_competition_entries e
    join public.schoolpro_competition_events ev on ev.id=e.event_id and ev.school_id=e.school_id
    where e.id=p_entry and e.event_id=p_event and e.school_id=p_school
      and e.result_audience='participants' and ev.status in ('draft','open','scoring','completed')) then
    raise exception 'Only an active participant-based event entry can be updated';
  end if;
  select count(distinct x) into v_count from unnest(coalesce(p_student_ids,'{}'::uuid[])) x;
  select count(distinct s.id) into v_valid
  from unnest(coalesce(p_student_ids,'{}'::uuid[])) x
  join public.schoolpro_students s on s.id=x and s.school_id=p_school and s.status='active';
  if v_count<>v_valid or v_count=0 then
    raise exception 'Select at least one active student from this school';
  end if;
  -- Changing participant access withdraws any reviewed/published snapshot first.
  -- The Game Master must calculate, approve and publish a fresh version afterwards.
  update public.schoolpro_competition_result_runs
    set status='superseded'
    where school_id=p_school and event_id=p_event
      and status in ('calculated','approved','published');
  delete from public.schoolpro_competition_entry_students
  where school_id=p_school and event_id=p_event and entry_id=p_entry;
  insert into public.schoolpro_competition_entry_students(school_id,event_id,entry_id,student_id,assigned_by)
  select p_school,p_event,p_entry,s.id,auth.uid()
  from public.schoolpro_students s
  where s.school_id=p_school and s.status='active'
    and s.id=any(coalesce(p_student_ids,'{}'::uuid[]));
end
$$;
revoke all on function public.schoolpro_set_competition_entry_students(uuid,uuid,uuid,uuid[]) from public,anon;
grant execute on function public.schoolpro_set_competition_entry_students(uuid,uuid,uuid,uuid[]) to authenticated;

-- This RPC is the only family/student/class-teacher read path for Games results.
-- It returns published snapshots only and scopes each row to the caller's actual relationship.
create or replace function private.schoolpro_competition_results_for_viewer(
  p_school uuid,p_student uuid default null
) returns table (
  event_id uuid,event_title text,event_type text,academic_session text,term text,
  result_run_id uuid,version integer,published_at timestamptz,
  entry_id uuid,entry_name text,house_name text,score_percent numeric,result_position integer,
  student_id uuid,student_name text,class_id uuid,class_name text
) language plpgsql stable security definer set search_path=''
as $$
begin
  if auth.uid() is null or not private.is_active_account()
     or not private.schoolpro_operationally_active(p_school) then
    raise exception 'Active school access is required';
  end if;
  if p_student is not null and not exists(
    select 1 from public.schoolpro_students s
    where s.id=p_student and s.school_id=p_school
      and (s.user_id=auth.uid() or exists(
        select 1 from public.schoolpro_guardian_links g
        where g.school_id=p_school and g.student_id=s.id
          and g.guardian_user_id=auth.uid() and g.status='active'
      ))
  ) then
    raise exception 'You can only view Games results for your own student record or a linked child';
  end if;

  return query
  with participants as (
    select es.entry_id,s.id as student_id,
      concat_ws(' ',s.first_name,s.middle_name,s.last_name) as student_name,
      coalesce((
        select eh.class_id from public.schoolpro_enrollment_history eh
        join public.schoolpro_competition_events ev on ev.id=es.event_id and ev.school_id=es.school_id
        where eh.school_id=s.school_id and eh.student_id=s.id
          and eh.session=ev.academic_session
        order by eh.created_at desc limit 1
      ),s.class_id) as class_id
    from public.schoolpro_competition_entry_students es
    join public.schoolpro_students s on s.id=es.student_id and s.school_id=es.school_id
    where es.school_id=p_school
    union
    select e.id as entry_id,s.id as student_id,
      concat_ws(' ',s.first_name,s.middle_name,s.last_name) as student_name,
      coalesce((
        select eh.class_id from public.schoolpro_enrollment_history eh
        where eh.school_id=s.school_id and eh.student_id=s.id
          and eh.session=ev.academic_session
        order by eh.created_at desc limit 1
      ),s.class_id) as class_id
    from public.schoolpro_competition_entries e
    join public.schoolpro_competition_events ev on ev.id=e.event_id and ev.school_id=e.school_id
    join public.schoolpro_student_house_history hh
      on hh.school_id=e.school_id and hh.house_id=e.house_id
      and (
        ((ev.starts_at is not null or ev.ends_at is not null)
          and hh.assigned_at <= coalesce(ev.ends_at,ev.starts_at)
          and (hh.effective_to is null or hh.effective_to >= coalesce(ev.ends_at,ev.starts_at)))
        or ((ev.starts_at is null and ev.ends_at is null) and hh.effective_to is null)
      )
    join public.schoolpro_students s on s.id=hh.student_id and s.school_id=hh.school_id
    where e.school_id=p_school and e.result_audience='house' and e.house_id is not null
  )
  select ev.id,ev.title,ev.event_type,ev.academic_session,ev.term,
    rr.id,rr.version,rr.published_at,re.entry_id,re.entry_name,h.name,
    re.score_percent,re.result_position,pt.student_id,
    case when p_student is null and (private.schoolpro_is_school_admin(p_school) or private.schoolpro_is_competition_result_manager(p_school))
      then (select string_agg(distinct p.student_name,', ' order by p.student_name)
        from participants p where p.entry_id=re.entry_id)
      else pt.student_name end,
    pt.class_id,
    case when p_student is null and (private.schoolpro_is_school_admin(p_school) or private.schoolpro_is_competition_result_manager(p_school))
      then (select string_agg(distinct concat_ws(' ',c2.name,c2.arm),', ' order by concat_ws(' ',c2.name,c2.arm))
        from participants p join public.schoolpro_classes c2 on c2.id=p.class_id and c2.school_id=p_school
        where p.entry_id=re.entry_id)
      when cl.id is null then null else concat_ws(' ',cl.name,cl.arm) end
  from public.schoolpro_competition_result_runs rr
  join public.schoolpro_competition_events ev
    on ev.id=rr.event_id and ev.school_id=rr.school_id
  join public.schoolpro_competition_result_entries re
    on re.result_run_id=rr.id and re.event_id=ev.id and re.school_id=rr.school_id
  left join public.schoolpro_houses h on h.id=re.house_id and h.school_id=rr.school_id
  left join participants pt on pt.entry_id=re.entry_id
    and not (p_student is null and (private.schoolpro_is_school_admin(p_school) or private.schoolpro_is_competition_result_manager(p_school)))
  left join public.schoolpro_classes cl on cl.id=pt.class_id and cl.school_id=rr.school_id
  where rr.school_id=p_school and rr.status='published'
    and (
      (p_student is not null and pt.student_id=p_student)
      or
      (p_student is null and (
        private.schoolpro_is_school_admin(p_school)
        or private.schoolpro_is_competition_result_manager(p_school)
        or (pt.student_id is not null and (
          private.schoolpro_member_leads_class(p_school,pt.class_id)
          or exists(
            select 1 from public.schoolpro_classes c
            join public.schoolpro_members m on m.id=c.form_teacher_id and m.school_id=c.school_id
            where c.id=pt.class_id and c.school_id=p_school
              and m.user_id=auth.uid() and m.status='active'
              and m.employment_status='active'
              and m.role in ('teacher','class_teacher')
          )
          or (re.house_id is not null and exists(
            select 1 from public.schoolpro_house_master_assignments hma
            join public.schoolpro_members hm on hm.id=hma.member_id and hm.school_id=hma.school_id
            where hma.school_id=p_school and hma.house_id=re.house_id
              and hma.ended_at is null and hm.user_id=auth.uid()
              and hm.status='active' and hm.employment_status='active'
              and hm.role in ('teacher','class_teacher')
              and exists(
                select 1 from public.schoolpro_student_house_history hh
                where hh.school_id=hma.school_id and hh.student_id=pt.student_id
                  and hh.house_id=hma.house_id
                  and (
                    ((ev.starts_at is not null or ev.ends_at is not null)
                      and hh.assigned_at<=coalesce(ev.ends_at,ev.starts_at)
                      and (hh.effective_to is null or hh.effective_to>=coalesce(ev.ends_at,ev.starts_at)))
                    or ((ev.starts_at is null and ev.ends_at is null) and hh.effective_to is null)
                  )
              )
          ))
        ))
      ))
    )
  order by ev.academic_session desc nulls last,ev.created_at desc,re.result_position nulls last,pt.student_name;
end
$$;
revoke all on function private.schoolpro_competition_results_for_viewer(uuid,uuid) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.schoolpro_competition_results_for_viewer(uuid,uuid) to authenticated;

create or replace function public.schoolpro_competition_results_for_viewer(
  p_school uuid,p_student uuid default null
) returns table (
  event_id uuid,event_title text,event_type text,academic_session text,term text,
  result_run_id uuid,version integer,published_at timestamptz,
  entry_id uuid,entry_name text,house_name text,score_percent numeric,result_position integer,
  student_id uuid,student_name text,class_id uuid,class_name text
) language sql stable security invoker set search_path=''
as $viewer$
  select * from private.schoolpro_competition_results_for_viewer(p_school,p_student)
$viewer$;
revoke all on function public.schoolpro_competition_results_for_viewer(uuid,uuid) from public,anon;
grant execute on function public.schoolpro_competition_results_for_viewer(uuid,uuid) to authenticated;

-- Result calculation, approval and publication are reserved for the active Game Master
-- (or platform Super Admin); ordinary module grants cannot confer publication authority.
create or replace function public.schoolpro_calculate_competition_results(p_school uuid,p_event uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_run uuid; v_version integer; v_criteria integer; v_entries integer;
begin
  if not private.schoolpro_is_competition_result_manager(p_school) then
    raise exception 'Only the active Game Master can calculate competition results';
  end if;
  perform 1 from public.schoolpro_competition_events
    where id=p_event and school_id=p_school and status in ('scoring','completed') for update;
  if not found then raise exception 'Complete event scoring before calculating results'; end if;
  select count(*) into v_criteria from public.schoolpro_competition_criteria
    where school_id=p_school and event_id=p_event;
  select count(*) into v_entries from public.schoolpro_competition_entries
    where school_id=p_school and event_id=p_event;
  if v_criteria=0 or v_entries=0 then raise exception 'An event needs at least one rubric criterion and one entry'; end if;
  select coalesce(max(version),0)+1 into v_version
    from public.schoolpro_competition_result_runs where school_id=p_school and event_id=p_event;
  insert into public.schoolpro_competition_result_runs(school_id,event_id,version,calculated_by)
    values(p_school,p_event,v_version,auth.uid()) returning id into v_run;
  with criterion_scores as (
    select s.entry_id,s.criterion_id,avg(s.points)::numeric as average_points,
      c.max_points,c.weight,count(*) as judge_count
    from public.schoolpro_competition_scores s
    join public.schoolpro_competition_criteria c
      on c.id=s.criterion_id and c.school_id=s.school_id and c.event_id=s.event_id
    where s.school_id=p_school and s.event_id=p_event
    group by s.entry_id,s.criterion_id,c.max_points,c.weight
  ), per_entry as (
    select e.id as entry_id,e.house_id,e.entry_name,
      count(cs.criterion_id)=v_criteria as is_complete,
      case when count(cs.criterion_id)=v_criteria
        then round((sum((cs.average_points/cs.max_points)*cs.weight)/sum(cs.weight))*100,2)
        else null end as score_percent,
      coalesce(jsonb_object_agg(c.id::text,jsonb_build_object(
        'criterion_name',c.name,'average_points',round(cs.average_points,2),
        'max_points',c.max_points,'weight',c.weight,'judge_count',cs.judge_count
      )) filter(where cs.criterion_id is not null),'{}'::jsonb) as breakdown
    from public.schoolpro_competition_entries e
    cross join public.schoolpro_competition_criteria c
    left join criterion_scores cs on cs.entry_id=e.id and cs.criterion_id=c.id
    where e.school_id=p_school and e.event_id=p_event and c.school_id=p_school and c.event_id=p_event
    group by e.id,e.house_id,e.entry_name
  ), ranked as (
    select pe.*,case when pe.is_complete then rank() over(order by pe.score_percent desc)::integer else null end as position
    from per_entry pe
  )
  insert into public.schoolpro_competition_result_entries(
    school_id,result_run_id,event_id,entry_id,house_id,entry_name,is_complete,score_percent,result_position,criterion_breakdown
  )
  select p_school,v_run,p_event,entry_id,house_id,entry_name,is_complete,score_percent,position,breakdown from ranked;
  return v_run;
end
$$;
revoke all on function public.schoolpro_calculate_competition_results(uuid,uuid) from public,anon;
grant execute on function public.schoolpro_calculate_competition_results(uuid,uuid) to authenticated;

create or replace function public.schoolpro_approve_competition_results(p_school uuid,p_run uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_event uuid;
begin
  if not private.schoolpro_is_competition_result_manager(p_school) then
    raise exception 'Only the active Game Master can approve competition results';
  end if;
  select event_id into v_event from public.schoolpro_competition_result_runs
    where id=p_run and school_id=p_school and status='calculated' for update;
  if v_event is null then raise exception 'Only a calculated result version can be approved'; end if;
  if exists(select 1 from public.schoolpro_competition_result_entries
    where result_run_id=p_run and school_id=p_school and not is_complete) then
    raise exception 'Every entry must have a score for every rubric criterion before approval';
  end if;
  if not exists(select 1 from public.schoolpro_competition_result_entries
    where result_run_id=p_run and school_id=p_school) then
    raise exception 'Result version has no entries';
  end if;
  update public.schoolpro_competition_result_runs
    set status='approved',approved_by=auth.uid(),approved_at=now()
    where id=p_run and school_id=p_school;
end
$$;
revoke all on function public.schoolpro_approve_competition_results(uuid,uuid) from public,anon;
grant execute on function public.schoolpro_approve_competition_results(uuid,uuid) to authenticated;

create or replace function public.schoolpro_publish_competition_results(p_school uuid,p_run uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_event uuid;
begin
  if not private.schoolpro_is_competition_result_manager(p_school) then
    raise exception 'Only the active Game Master can publish competition results';
  end if;
  select event_id into v_event from public.schoolpro_competition_result_runs
    where id=p_run and school_id=p_school and status='approved' for update;
  if v_event is null then raise exception 'Only an approved result version can be published'; end if;
  perform 1 from public.schoolpro_competition_events
    where id=v_event and school_id=p_school and status='completed' for update;
  if not found then raise exception 'The competition event must be completed before publication'; end if;
  update public.schoolpro_competition_result_runs set status='superseded'
    where school_id=p_school and event_id=v_event and status='published';
  update public.schoolpro_competition_result_runs
    set status='published',published_by=auth.uid(),published_at=now()
    where id=p_run and school_id=p_school;
end
$$;
revoke all on function public.schoolpro_publish_competition_results(uuid,uuid) from public,anon;
grant execute on function public.schoolpro_publish_competition_results(uuid,uuid) to authenticated;
