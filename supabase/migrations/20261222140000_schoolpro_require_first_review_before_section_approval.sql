-- Require the Exam Officer's recorded first review before a Section Head can approve results.
-- Invalidated first reviews are deliberately not accepted after a correction/reset.

create or replace function public.schoolpro_approve_section_results(
  p_school uuid,
  p_section text,
  p_term text,
  p_session text
)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  n integer;
begin
  if auth.uid() is null or not private.is_active_account() then
    raise exception 'Authentication required';
  end if;
  if not coalesce(private.schoolpro_module_allowed(p_school,'results'),false) then
    raise exception 'Module permission denied: results';
  end if;
  if p_section not in ('nursery','primary','junior_secondary','senior_secondary','other')
     or nullif(trim(p_term),'') is null or nullif(trim(p_session),'') is null then
    raise exception 'Choose a valid section, term and session';
  end if;

  -- Use the same role- and precedence-aware authority predicate as
  -- class/student review. A Principal appointment suppresses VP authority
  -- for that section even when the VP appointment remains active.
  if not exists(select 1 from public.schoolpro_classes c
    where c.school_id=p_school and c.level=p_section
      and private.schoolpro_member_leads_class(p_school,c.id)) then
    raise exception 'Only the eligible appointed section head can approve this section; an appointed Principal takes precedence over a Vice Principal';
  end if;

  perform private.schoolpro_lock_result_scope(p_school,p_term,p_session,'section',null,p_section);
  if not private.schoolpro_result_scope_mixed_state(p_school,p_term,p_session,'section',null,p_section,'section') then
    raise exception 'Every allocated subject result for every student in the section must be complete and submitted by its Form Master';
  end if;
  if not exists(select 1 from public.schoolpro_result_workflow w
    join public.schoolpro_classes c on c.school_id=w.school_id and c.id=w.class_id
    where w.school_id=p_school and c.level=p_section
      and w.term=trim(p_term) and w.session=trim(p_session)) then
    raise exception 'No submitted class results exist in this section for the selected period';
  end if;

  -- The first review is a distinct Exam Officer stage. A correction/reset
  -- invalidates the prior review, so the class must be reviewed again.
  if exists (
    select 1
    from public.schoolpro_result_workflow w
    join public.schoolpro_classes c
      on c.school_id=w.school_id and c.id=w.class_id
    where w.school_id=p_school and c.level=p_section
      and w.term=trim(p_term) and w.session=trim(p_session)
      and w.status in ('submitted','section_approved')
      and not exists (
        select 1
        from public.schoolpro_result_first_reviews fr
        where fr.school_id=w.school_id
          and fr.class_id=w.class_id
          and fr.term=w.term
          and fr.session=w.session
          and fr.status='forwarded'
      )
  ) then
    raise exception 'Section approval blocked: the Exam Officer must complete and forward the first review for every submitted class in this section';
  end if;

  perform set_config('app.schoolpro_section_approval','on',true);
  update public.schoolpro_results r set status='approved',updated_at=now()
  where r.school_id=p_school and r.term=trim(p_term) and r.session=trim(p_session)
    and r.status='draft' and not r.locked
    and exists(select 1 from public.schoolpro_result_workflow w
      join public.schoolpro_classes c on c.school_id=w.school_id and c.id=w.class_id
      where w.result_id=r.id and w.status='submitted' and c.level=p_section);
  get diagnostics n=row_count;
  if n=0 then
    raise exception 'No submitted results were available for section approval';
  end if;

  update public.schoolpro_result_workflow w set status='section_approved',
    section_approved_by=auth.uid(),section_approved_at=now(),updated_at=now()
  from public.schoolpro_classes c
  where c.school_id=w.school_id and c.id=w.class_id and w.school_id=p_school
    and c.level=p_section and w.term=trim(p_term) and w.session=trim(p_session)
    and w.status in ('submitted','approved');

  insert into public.schoolpro_audit_logs(school_id,actor_id,action,entity_type,entity_id,metadata)
  values(p_school,auth.uid(),'Entire section result approved','section',p_school,
    jsonb_build_object('section',p_section,'term',trim(p_term),'session',trim(p_session),'result_count',n));
  return n;
end
$function$;

comment on function public.schoolpro_approve_section_results(uuid,text,text,text)
is 'Section Head approval requires a current forwarded Exam Officer first review for every submitted class in the section.';
