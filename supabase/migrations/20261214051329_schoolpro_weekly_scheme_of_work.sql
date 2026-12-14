create table if not exists public.schoolpro_schemes_of_work (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
 session text not null,
 term text not null,
 class_id uuid not null references public.schoolpro_classes(id) on delete restrict,
 subject_id uuid not null references public.schoolpro_subjects(id) on delete restrict,
 week_number integer not null check(week_number between 1 and 53),
 week_start date not null,
 week_end date not null,
 topic text not null check(length(trim(topic)) between 3 and 250),
 subtopics text not null default '',
 objectives text not null default '',
 teaching_activities text not null default '',
 learning_resources text not null default '',
 assessment text not null default '',
 assignment text not null default '',
 status text not null default 'draft' check(status in ('draft','submitted','approved','changes_requested')),
 created_by uuid not null references auth.users(id) on delete restrict,
 updated_by uuid not null references auth.users(id) on delete restrict,
 submitted_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 review_comment text,
 revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint schoolpro_scheme_week_range check(week_end>=week_start),
 unique(school_id,session,term,class_id,subject_id,week_number)
);
create index if not exists schoolpro_schemes_school_session_term_idx
 on public.schoolpro_schemes_of_work(school_id,session,term,week_number);
create index if not exists schoolpro_schemes_class_subject_idx
 on public.schoolpro_schemes_of_work(school_id,class_id,subject_id,status);
alter table public.schoolpro_schemes_of_work enable row level security;
grant select on public.schoolpro_schemes_of_work to authenticated;
drop policy if exists "SchoolPro scheme of work read own or reviewer" on public.schoolpro_schemes_of_work;
create policy "SchoolPro scheme of work read own or reviewer" on public.schoolpro_schemes_of_work
 for select to authenticated using(
  created_by=auth.uid() or exists(
   select 1 from public.schoolpro_members m where m.school_id=schoolpro_schemes_of_work.school_id
    and m.user_id=auth.uid() and m.role::text in ('proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal')
  )
 );
create or replace function public.schoolpro_save_scheme_of_work(
 p_id uuid,p_school uuid,p_session text,p_term text,p_class uuid,p_subject uuid,p_week_number integer,
 p_week_start date,p_week_end date,p_topic text,p_subtopics text,p_objectives text,
 p_teaching_activities text,p_learning_resources text,p_assessment text,p_assignment text
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_member public.schoolpro_members; v_role text; v_id uuid; v_status text;
begin
 if auth.uid() is null or not coalesce(private.is_active_account(),false) or not private.schoolpro_operationally_active(p_school) then
  raise exception 'An active school account is required to save a Scheme of Work.';
 end if;
 select * into v_member from public.schoolpro_members where school_id=p_school and user_id=auth.uid();
 if v_member.id is null then raise exception 'You are not a member of this school.'; end if;
 v_role:=v_member.role::text;
 if p_session is null or length(trim(p_session))<4 or p_term is null or length(trim(p_term))<2
  or p_class is null or p_subject is null or p_week_number not between 1 and 53
  or p_week_start is null or p_week_end is null or p_week_end<p_week_start
  or p_topic is null or length(trim(p_topic)) not between 3 and 250 then
  raise exception 'Complete the academic period, class, subject, week dates and topic.';
 end if;
 if not exists(select 1 from public.schoolpro_classes c where c.id=p_class and c.school_id=p_school and c.archived_at is null)
  or not exists(select 1 from public.schoolpro_subjects s where s.id=p_subject and s.school_id=p_school) then
  raise exception 'The selected class or subject does not belong to this school or is unavailable.';
 end if;
 if v_role not in ('proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal') then
  if v_role not in ('teacher','class_teacher') then raise exception 'Only assigned teachers and academic reviewers can prepare schemes of work.'; end if;
  if not exists(select 1 from public.schoolpro_subject_assignments a where a.school_id=p_school and a.session=p_session
    and a.class_id=p_class and a.subject_id=p_subject and a.teacher_member_id=v_member.id)
   and not exists(select 1 from public.schoolpro_classes c where c.id=p_class and c.school_id=p_school and c.form_teacher_id=v_member.id) then
   raise exception 'You can only prepare schemes for classes and subjects assigned to you.';
  end if;
 end if;
 if p_id is null then
  insert into public.schoolpro_schemes_of_work(school_id,session,term,class_id,subject_id,week_number,week_start,week_end,
   topic,subtopics,objectives,teaching_activities,learning_resources,assessment,assignment,created_by,updated_by)
  values(p_school,trim(p_session),trim(p_term),p_class,p_subject,p_week_number,p_week_start,p_week_end,trim(p_topic),
   coalesce(p_subtopics,''),coalesce(p_objectives,''),coalesce(p_teaching_activities,''),coalesce(p_learning_resources,''),
   coalesce(p_assessment,''),coalesce(p_assignment,''),auth.uid(),auth.uid()) returning id into v_id;
 else
  update public.schoolpro_schemes_of_work set session=trim(p_session),term=trim(p_term),class_id=p_class,subject_id=p_subject,
   week_number=p_week_number,week_start=p_week_start,week_end=p_week_end,topic=trim(p_topic),subtopics=coalesce(p_subtopics,''),
   objectives=coalesce(p_objectives,''),teaching_activities=coalesce(p_teaching_activities,''),
   learning_resources=coalesce(p_learning_resources,''),assessment=coalesce(p_assessment,''),assignment=coalesce(p_assignment,''),
   updated_by=auth.uid(),revision=revision+1,updated_at=now()
  where id=p_id and school_id=p_school and created_by=auth.uid() and status in ('draft','changes_requested')
  returning id into v_id;
  if v_id is null then raise exception 'This Scheme of Work is no longer editable. Refresh the register.'; end if;
 end if;
 return v_id;
end;$function$;
create or replace function public.schoolpro_submit_scheme_of_work(p_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_row public.schoolpro_schemes_of_work; v_member public.schoolpro_members; v_role text;
begin
 select * into v_row from public.schoolpro_schemes_of_work where id=p_id for update;
 if v_row.id is null or v_row.created_by<>auth.uid() or v_row.status not in ('draft','changes_requested')
  or auth.uid() is null or not coalesce(private.is_active_account(),false) or not private.schoolpro_operationally_active(v_row.school_id)
  or not exists(select 1 from public.schoolpro_members m where m.school_id=v_row.school_id and m.user_id=auth.uid()) then
  raise exception 'Only your editable Scheme of Work in an active school membership can be submitted.';
 end if;
 select * into v_member from public.schoolpro_members where school_id=v_row.school_id and user_id=auth.uid();
 if v_member.id is null then raise exception 'You are no longer a member of this school.'; end if;
 v_role:=v_member.role::text;
 if v_role not in ('proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal') then
  if v_role not in ('teacher','class_teacher') then raise exception 'Only assigned teachers can submit a Scheme of Work.'; end if;
  if not exists(select 1 from public.schoolpro_subject_assignments a where a.school_id=v_row.school_id and a.session=v_row.session and a.class_id=v_row.class_id and a.subject_id=v_row.subject_id and a.teacher_member_id=v_member.id)
   and not exists(select 1 from public.schoolpro_classes c where c.id=v_row.class_id and c.school_id=v_row.school_id and c.form_teacher_id=v_member.id) then
   raise exception 'Your class or subject assignment has changed. You can no longer submit this plan.';
  end if;
 end if;
 if length(trim(v_row.objectives))<3 or length(trim(v_row.teaching_activities))<3 then
  raise exception 'Add learning objectives and teaching activities before submitting.';
 end if;
 update public.schoolpro_schemes_of_work set status='submitted',submitted_at=now(),reviewed_by=null,reviewed_at=null,
  review_comment=null,updated_by=auth.uid(),updated_at=now() where id=p_id;
end;$function$;
create or replace function public.schoolpro_review_scheme_of_work(p_id uuid,p_decision text,p_comment text default null)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_row public.schoolpro_schemes_of_work;
begin
 select * into v_row from public.schoolpro_schemes_of_work where id=p_id for update;
 if v_row.id is null then raise exception 'Scheme of Work not found.'; end if;
 if auth.uid() is null or not coalesce(private.is_active_account(),false) or not private.schoolpro_operationally_active(v_row.school_id)
  or not exists(select 1 from public.schoolpro_members m where m.school_id=v_row.school_id and m.user_id=auth.uid()
  and m.role::text in ('proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal')) then
  raise exception 'You are not authorised to review this Scheme of Work.';
 end if;
 if v_row.status<>'submitted' then raise exception 'Only submitted schemes can be reviewed.'; end if;
 if p_decision not in ('approved','changes_requested') then raise exception 'Choose approve or request changes.'; end if;
 if p_decision='changes_requested' and length(trim(coalesce(p_comment,'')))<5 then raise exception 'Explain the changes required before returning this scheme.';
 end if;
 update public.schoolpro_schemes_of_work set status=p_decision,reviewed_by=auth.uid(),reviewed_at=now(),
  review_comment=nullif(trim(coalesce(p_comment,'')),''),updated_by=auth.uid(),updated_at=now() where id=p_id;
end;$function$;
revoke all on function public.schoolpro_save_scheme_of_work(uuid,uuid,text,text,uuid,uuid,integer,date,date,text,text,text,text,text,text,text) from public,anon;
revoke all on function public.schoolpro_submit_scheme_of_work(uuid) from public,anon;
revoke all on function public.schoolpro_review_scheme_of_work(uuid,text,text) from public,anon;
grant execute on function public.schoolpro_save_scheme_of_work(uuid,uuid,text,text,uuid,uuid,integer,date,date,text,text,text,text,text,text,text) to authenticated;
grant execute on function public.schoolpro_submit_scheme_of_work(uuid) to authenticated;
grant execute on function public.schoolpro_review_scheme_of_work(uuid,text,text) to authenticated;
