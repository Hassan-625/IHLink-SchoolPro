begin;
create table if not exists public.schoolpro_staff_assessment_criteria (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete restrict,
 criterion_key text not null check(criterion_key ~ '^[a-z0-9_]{2,60}$'),
 label text not null check(length(trim(label)) between 2 and 100),
 description text not null default '',
 weight numeric(5,2) not null check(weight>0 and weight<=100),
 is_active boolean not null default true,
 sort_order integer not null default 0,
 created_by uuid not null references auth.users(id) on delete restrict,
 updated_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(school_id,criterion_key)
);
create table if not exists public.schoolpro_staff_assessments (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete restrict,
 member_id uuid not null references public.schoolpro_members(id) on delete restrict,
 session text not null,
 term text not null,
 current_position text not null default '',
 proposed_position text,
 recommendation text not null check(recommendation in ('retain','promote','training','performance_improvement','no_promotion')),
 scores jsonb not null default '{}'::jsonb check(jsonb_typeof(scores)='object'),
 criteria_snapshot jsonb not null default '[]'::jsonb check(jsonb_typeof(criteria_snapshot)='array'),
 overall_score numeric(5,2) not null default 0 check(overall_score between 0 and 100),
 assessor_note text not null default '',
 status text not null default 'draft' check(status in ('draft','submitted','approved','changes_requested','rejected','promotion_applied')),
 assessed_by uuid not null references auth.users(id) on delete restrict,
 submitted_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 review_note text,
 promotion_applied_by uuid references auth.users(id) on delete set null,
 promotion_applied_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(school_id,member_id,session,term)
);
create table if not exists public.schoolpro_staff_assessment_events (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete restrict,
 assessment_id uuid not null references public.schoolpro_staff_assessments(id) on delete restrict,
 event_type text not null,
 actor_id uuid references auth.users(id) on delete set null,
 before_state jsonb,
 after_state jsonb not null,
 created_at timestamptz not null default now()
);
create index if not exists schoolpro_staff_assessment_school_period_idx
 on public.schoolpro_staff_assessments(school_id,session,term,status,created_at desc);
create index if not exists schoolpro_staff_assessment_member_idx
 on public.schoolpro_staff_assessments(school_id,member_id,created_at desc);
alter table public.schoolpro_staff_assessment_criteria enable row level security;
alter table public.schoolpro_staff_assessments enable row level security;
alter table public.schoolpro_staff_assessment_events enable row level security;
revoke all on public.schoolpro_staff_assessment_criteria from anon,authenticated;
revoke all on public.schoolpro_staff_assessments from anon,authenticated;
revoke all on public.schoolpro_staff_assessment_events from anon,authenticated;
grant select on public.schoolpro_staff_assessment_criteria to authenticated;
grant select on public.schoolpro_staff_assessments to authenticated;
grant select on public.schoolpro_staff_assessment_events to authenticated;
create policy "SchoolPro staff assessment criteria read" on public.schoolpro_staff_assessment_criteria
 for select to authenticated using(private.schoolpro_module_allowed(school_id,'staff') and private.has_school_access(school_id,array['proprietor','administrator','hr_officer']::public.school_member_role[]));
create policy "SchoolPro staff assessments own or HR read" on public.schoolpro_staff_assessments
 for select to authenticated using(private.schoolpro_module_allowed(school_id,'staff') and (
  exists(select 1 from public.schoolpro_members m where m.id=public.schoolpro_staff_assessments.member_id and m.school_id=public.schoolpro_staff_assessments.school_id and m.user_id=auth.uid())
  or private.has_school_access(school_id,array['proprietor','administrator','hr_officer']::public.school_member_role[])
 ));
create policy "SchoolPro staff assessment events own or HR read" on public.schoolpro_staff_assessment_events
 for select to authenticated using(private.schoolpro_module_allowed(school_id,'staff') and exists(
  select 1 from public.schoolpro_staff_assessments a join public.schoolpro_members m on m.id=a.member_id and m.school_id=a.school_id
   where a.id=public.schoolpro_staff_assessment_events.assessment_id and a.school_id=public.schoolpro_staff_assessment_events.school_id and (m.user_id=auth.uid() or private.has_school_access(a.school_id,array['proprietor','administrator','hr_officer']::public.school_member_role[]))
 ));
create or replace function private.capture_schoolpro_staff_assessment_event()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
 insert into public.schoolpro_staff_assessment_events(school_id,assessment_id,event_type,actor_id,before_state,after_state)
 values(new.school_id,new.id,
  case when tg_op='INSERT' then 'assessment_created'
   when old.status is distinct from new.status then 'status_changed'
   when old.proposed_position is distinct from new.proposed_position then 'promotion_proposed'
   else 'assessment_updated' end,
  auth.uid(),case when tg_op='INSERT' then null else to_jsonb(old) end,to_jsonb(new));
 return new;
end;$function$;
drop trigger if exists schoolpro_staff_assessment_event_history on public.schoolpro_staff_assessments;
create trigger schoolpro_staff_assessment_event_history after insert or update on public.schoolpro_staff_assessments
 for each row execute function private.capture_schoolpro_staff_assessment_event();
revoke all on function private.capture_schoolpro_staff_assessment_event() from public,anon,authenticated;

create or replace function public.schoolpro_save_staff_assessment_criteria(p_school uuid,p_criteria jsonb)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_item jsonb; v_total numeric(7,2); v_count integer;
begin
 if auth.uid() is null or not private.is_active_account() or not private.schoolpro_operationally_active(p_school)
  or not private.schoolpro_module_allowed(p_school,'staff') or not private.has_school_access(p_school,array['proprietor','administrator','hr_officer']::public.school_member_role[]) then
  raise exception 'HR or school leadership access is required to configure assessment criteria.';
 end if;
 if p_criteria is null or jsonb_typeof(p_criteria)<>'array' or jsonb_array_length(p_criteria)<1 or jsonb_array_length(p_criteria)>25 then
  raise exception 'Configure between 1 and 25 assessment criteria.';
 end if;
 select count(distinct x->>'key'),sum((x->>'weight')::numeric) into v_count,v_total from jsonb_array_elements(p_criteria) x;
 if v_count<>jsonb_array_length(p_criteria) or round(v_total,2)<>100 then
  raise exception 'Criterion keys must be unique and active criterion weights must total exactly 100.';
 end if;
 for v_item in select value from jsonb_array_elements(p_criteria) loop
  if coalesce(v_item->>'key','') !~ '^[a-z0-9_]{2,60}$'
   or length(trim(coalesce(v_item->>'label',''))) not between 2 and 100
   or coalesce((v_item->>'weight')::numeric,0)<=0 or coalesce((v_item->>'weight')::numeric,0)>100 then
   raise exception 'Each criterion needs a valid key, label and positive weight.';
  end if;
 end loop;
 update public.schoolpro_staff_assessment_criteria set is_active=false,updated_by=auth.uid(),updated_at=now() where school_id=p_school;
 for v_item in select value from jsonb_array_elements(p_criteria) loop
  insert into public.schoolpro_staff_assessment_criteria(school_id,criterion_key,label,description,weight,is_active,sort_order,created_by,updated_by)
  values(p_school,v_item->>'key',trim(v_item->>'label'),coalesce(v_item->>'description',''),(v_item->>'weight')::numeric,true,coalesce((v_item->>'sort_order')::integer,0),auth.uid(),auth.uid())
  on conflict(school_id,criterion_key) do update set label=excluded.label,description=excluded.description,weight=excluded.weight,is_active=true,sort_order=excluded.sort_order,updated_by=auth.uid(),updated_at=now();
 end loop;
end;$function$;

create or replace function public.schoolpro_save_staff_assessment(
 p_id uuid,p_school uuid,p_member uuid,p_session text,p_term text,p_current_position text,
 p_proposed_position text,p_recommendation text,p_scores jsonb,p_assessor_note text default null
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_member public.schoolpro_members; v_assessment uuid; v_score numeric(5,2); v_snapshot jsonb; v_item record; v_count integer;
begin
 if auth.uid() is null or not private.is_active_account() or not private.schoolpro_operationally_active(p_school)
  or not private.schoolpro_module_allowed(p_school,'staff') or not private.has_school_access(p_school,array['proprietor','administrator','hr_officer']::public.school_member_role[]) then
  raise exception 'HR or school leadership access is required to assess staff.';
 end if;
 select * into v_member from public.schoolpro_members where id=p_member and school_id=p_school and status='active' and employment_status='active';
 if v_member.id is null then raise exception 'Choose an active staff member.'; end if;
 if length(trim(coalesce(p_session,'')))<4 or length(trim(coalesce(p_term,'')))<2 then raise exception 'Choose the academic session and term.';
 end if;
 if p_recommendation not in ('retain','promote','training','performance_improvement','no_promotion') then raise exception 'Choose a valid assessment recommendation.'; end if;
 if p_recommendation='promote' and length(trim(coalesce(p_proposed_position,''))) not between 2 and 120 then raise exception 'Enter the proposed position for a promotion recommendation.'; end if;
 if p_scores is null or jsonb_typeof(p_scores)<>'object' then raise exception 'Provide a score for each active assessment criterion.'; end if;
 select count(*) into v_count from public.schoolpro_staff_assessment_criteria where school_id=p_school and is_active;
 if v_count<1 then raise exception 'The school must configure assessment criteria before assessing staff.'; end if;
 if (select count(*) from jsonb_object_keys(p_scores))<>v_count then raise exception 'Scores must match all active assessment criteria.';
 end if;
 for v_item in select criterion_key,weight from public.schoolpro_staff_assessment_criteria where school_id=p_school and is_active loop
  if not (p_scores ? v_item.criterion_key) or (p_scores->>v_item.criterion_key) !~ '^[1-5]$' then
   raise exception 'Enter a score from 1 to 5 for every criterion.';
  end if;
 end loop;
 select round(sum((p_scores->>c.criterion_key)::numeric*c.weight)/100*20,2),
  jsonb_agg(jsonb_build_object('key',c.criterion_key,'label',c.label,'description',c.description,'weight',c.weight,'score',(p_scores->>c.criterion_key)::integer) order by c.sort_order,c.label)
 into v_score,v_snapshot from public.schoolpro_staff_assessment_criteria c where c.school_id=p_school and c.is_active;
 if p_id is null then
  insert into public.schoolpro_staff_assessments(school_id,member_id,session,term,current_position,proposed_position,recommendation,scores,criteria_snapshot,overall_score,assessor_note,assessed_by)
  values(p_school,p_member,trim(p_session),trim(p_term),coalesce(trim(p_current_position),''),nullif(trim(coalesce(p_proposed_position,'')),''),p_recommendation,p_scores,v_snapshot,v_score,coalesce(p_assessor_note,''),auth.uid())
  returning id into v_assessment;
 else
  update public.schoolpro_staff_assessments set session=trim(p_session),term=trim(p_term),current_position=coalesce(trim(p_current_position),''),proposed_position=nullif(trim(coalesce(p_proposed_position,'')),''),
   recommendation=p_recommendation,scores=p_scores,criteria_snapshot=v_snapshot,overall_score=v_score,assessor_note=coalesce(p_assessor_note,''),
   updated_at=now()
  where id=p_id and school_id=p_school and member_id=p_member and assessed_by=auth.uid() and status in ('draft','changes_requested')
  returning id into v_assessment;
  if v_assessment is null then raise exception 'This assessment is no longer editable. Refresh and try again.'; end if;
 end if;
 return v_assessment;
end;$function$;

create or replace function public.schoolpro_submit_staff_assessment(p_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_row public.schoolpro_staff_assessments;
begin
 select * into v_row from public.schoolpro_staff_assessments where id=p_id for update;
 if v_row.id is null or v_row.assessed_by<>auth.uid() or v_row.status not in ('draft','changes_requested')
  or not coalesce(private.is_active_account(),false) or not private.schoolpro_operationally_active(v_row.school_id)
  or not private.schoolpro_module_allowed(v_row.school_id,'staff') or not private.has_school_access(v_row.school_id,array['proprietor','administrator','hr_officer']::public.school_member_role[]) then
  raise exception 'Only your editable staff assessment in an active school can be submitted.';
 end if;
 update public.schoolpro_staff_assessments set status='submitted',submitted_at=now(),reviewed_by=null,reviewed_at=null,review_note=null,updated_at=now() where id=p_id;
end;$function$;

create or replace function public.schoolpro_review_staff_assessment(p_id uuid,p_decision text,p_note text default null)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_row public.schoolpro_staff_assessments;
begin
 select * into v_row from public.schoolpro_staff_assessments where id=p_id for update;
 if v_row.id is null then raise exception 'Staff assessment not found.'; end if;
 if auth.uid() is null or not private.is_active_account() or not private.schoolpro_operationally_active(v_row.school_id)
  or not private.schoolpro_module_allowed(v_row.school_id,'staff') or not private.has_school_access(v_row.school_id,array['proprietor','administrator']::public.school_member_role[]) then
  raise exception 'Only the proprietor or administrator can approve staff assessments.';
 end if;
 if exists(select 1 from public.schoolpro_members m where m.id=v_row.member_id and m.school_id=v_row.school_id and m.user_id=auth.uid()) then raise exception 'Another authorised person must review your own staff assessment.'; end if;
 if v_row.status<>'submitted' or p_decision not in ('approved','changes_requested','rejected') then raise exception 'Choose a submitted assessment and a valid review decision.'; end if;
 if p_decision in ('changes_requested','rejected') and length(trim(coalesce(p_note,'')))<5 then raise exception 'Explain the decision in at least five characters.';
 end if;
 update public.schoolpro_staff_assessments set status=p_decision,reviewed_by=auth.uid(),reviewed_at=now(),review_note=nullif(trim(coalesce(p_note,'')),''),updated_at=now() where id=p_id;
end;$function$;

create or replace function public.schoolpro_apply_staff_promotion(p_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_row public.schoolpro_staff_assessments;
begin
 select * into v_row from public.schoolpro_staff_assessments where id=p_id for update;
 if v_row.id is null or v_row.status<>'approved' or v_row.recommendation<>'promote'
  or length(trim(coalesce(v_row.proposed_position,'')))<2 or v_row.promotion_applied_at is not null then
  raise exception 'Only an approved, unapplied promotion recommendation can be executed.';
 end if;
 if auth.uid() is null or not private.is_active_account() or not private.schoolpro_operationally_active(v_row.school_id)
  or not private.schoolpro_module_allowed(v_row.school_id,'staff') or not private.has_school_access(v_row.school_id,array['proprietor','administrator']::public.school_member_role[]) then
  raise exception 'Only the proprietor or administrator can execute a staff promotion.';
 end if;
 if exists(select 1 from public.schoolpro_members m where m.id=v_row.member_id and m.school_id=v_row.school_id and m.user_id=auth.uid()) then
  raise exception 'A proprietor or administrator cannot execute their own staff promotion.';
 end if;
 update public.schoolpro_members set position_title=trim(v_row.proposed_position)
 where id=v_row.member_id and school_id=v_row.school_id and status='active' and employment_status='active';
 if not found then raise exception 'The staff member is no longer active; promotion was not applied.'; end if;
 update public.schoolpro_staff_assessments set status='promotion_applied',promotion_applied_by=auth.uid(),promotion_applied_at=now(),updated_at=now() where id=p_id;
end;$function$;

revoke all on function public.schoolpro_save_staff_assessment_criteria(uuid,jsonb) from public,anon;
revoke all on function public.schoolpro_save_staff_assessment(uuid,uuid,uuid,text,text,text,text,text,jsonb,text) from public,anon;
revoke all on function public.schoolpro_submit_staff_assessment(uuid) from public,anon;
revoke all on function public.schoolpro_review_staff_assessment(uuid,text,text) from public,anon;
revoke all on function public.schoolpro_apply_staff_promotion(uuid) from public,anon;
grant execute on function public.schoolpro_save_staff_assessment_criteria(uuid,jsonb) to authenticated;
grant execute on function public.schoolpro_save_staff_assessment(uuid,uuid,uuid,text,text,text,text,text,jsonb,text) to authenticated;
grant execute on function public.schoolpro_submit_staff_assessment(uuid) to authenticated;
grant execute on function public.schoolpro_review_staff_assessment(uuid,text,text) to authenticated;
grant execute on function public.schoolpro_apply_staff_promotion(uuid) to authenticated;
commit;
