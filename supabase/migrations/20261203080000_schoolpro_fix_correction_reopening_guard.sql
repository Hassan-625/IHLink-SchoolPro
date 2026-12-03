-- Align the result-write guard with the Section Head -> Exam Officer
-- correction lifecycle. The request is pending_exam_officer when reopening runs.
-- Preserve the explicitly audited Super Admin override path.

create or replace function private.schoolpro_enforce_subject_teacher_result_write()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_class uuid;
begin
  if auth.uid() is null or not private.is_active_account()
     or not private.schoolpro_module_allowed(new.school_id,'results') then
    raise exception 'Authentication or Results module permission required to enter or change assessment scores';
  end if;

  if tg_op='UPDATE'
     and new.school_id is not distinct from old.school_id
     and new.student_id is not distinct from old.student_id
     and new.subject_id is not distinct from old.subject_id
     and new.term is not distinct from old.term
     and new.session is not distinct from old.session
     and new.ca_score is not distinct from old.ca_score
     and new.exam_score is not distinct from old.exam_score
     and new.total_score is not distinct from old.total_score
     and new.assessment_scores is not distinct from old.assessment_scores
     and new.assessment_scheme_id is not distinct from old.assessment_scheme_id then

    -- Section approval is only allowed inside the complete-section approval RPC.
    if old.status='draft' and new.status='approved' and not old.locked and not new.locked
       and current_setting('app.schoolpro_section_approval',true)='on'
       and (private.is_admin(array['super_admin']::public.user_role[])
         or private.schoolpro_member_leads_student_section(new.school_id,new.student_id,new.session))
       and exists(select 1 from public.schoolpro_result_workflow w
         where w.result_id=old.id and w.status='submitted') then
      return new;
    end if;

    -- A section head may return a section-approved class to Draft through the correction RPC.
    if old.status='approved' and new.status='draft' and not old.locked and not new.locked
       and current_setting('app.schoolpro_section_return',true)='on'
       and private.schoolpro_member_leads_student_section(new.school_id,new.student_id,new.session)
       and exists(select 1 from public.schoolpro_result_workflow w
         where w.result_id=old.id and w.status='section_approved') then
      return new;
    end if;

    -- Final publication is only allowed inside the Exam Officer publication RPC.
    if old.status='approved' and new.status='published' and not old.locked and new.locked
       and current_setting('app.schoolpro_exam_publication',true)='on'
       and private.schoolpro_is_exam_officer(new.school_id)
       and exists(select 1 from public.schoolpro_result_workflow w
         where w.result_id=old.id and w.status='exam_approved') then
      return new;
    end if;

    -- Only the authorized Exam Officer correction RPC (or audited Super Admin
    -- override) can reopen a result included in a forwarded correction batch.
    if old.status in ('approved','published') and new.status='draft' and not new.locked
       and (private.schoolpro_is_exam_officer(new.school_id)
         or private.is_admin(array['super_admin']::public.user_role[]))
       and nullif(current_setting('app.schoolpro_correction_reopen',true),'') is not null
       and exists(
         select 1 from public.schoolpro_result_correction_batches b
         join public.schoolpro_result_correction_batch_items i on i.batch_id=b.id
         where b.id=nullif(current_setting('app.schoolpro_correction_reopen',true),'')::uuid
           and b.school_id=new.school_id
           and b.status='pending_exam_officer'
           and i.result_id=old.id
       ) then
      return new;
    end if;

    if new.status is not distinct from old.status
       and new.locked is not distinct from old.locked then
      return new;
    end if;
  end if;

  -- Score writes require the exact active subject allocation.
  select coalesce((
    select eh.class_id from public.schoolpro_enrollment_history eh
    where eh.school_id=new.school_id and eh.student_id=new.student_id
      and eh.session=trim(coalesce(new.session,''))
    order by eh.created_at desc limit 1
  ),s.class_id) into v_class
  from public.schoolpro_students s where s.school_id=new.school_id and s.id=new.student_id;

  if v_class is null or not exists(
    select 1 from public.schoolpro_members m
    join public.schoolpro_subject_assignments a
      on a.school_id=m.school_id and a.teacher_member_id=m.id
    where m.school_id=new.school_id and m.user_id=auth.uid() and m.status='active'
      and m.role::text in ('teacher','class_teacher')
      and a.class_id=v_class and a.subject_id=new.subject_id
      and a.session=trim(coalesce(new.session,'')) and a.ended_at is null
  ) then
    raise exception 'Only the active subject teacher assigned to this class and subject can enter or update these scores';
  end if;

  if tg_op='UPDATE' and (old.status<>'draft' or old.locked or new.status<>'draft' or new.locked) then
    raise exception 'Only unlocked Draft scores can be edited; use the authorized class or section workflow';
  end if;
  if tg_op='INSERT' and (new.status<>'draft' or new.locked) then
    raise exception 'Subject teachers can create only unlocked Draft scores';
  end if;
  return new;
end
$function$;
