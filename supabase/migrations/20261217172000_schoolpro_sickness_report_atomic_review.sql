-- Make parent sickness submissions auditable and staff review atomic.
-- Clinical report writes are limited to the parent insert policy and this reviewed RPC.

create or replace function private.schoolpro_audit_parent_sickness_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.schoolpro_sickness_report_audit
    (school_id, sickness_report_id, actor_user_id, action, previous_status, new_status, details)
  values
    (new.school_id, new.id, new.parent_user_id, 'submitted', null, new.status,
     jsonb_build_object('severity', new.severity, 'student_id', new.student_id));
  return new;
end;
$function$;

revoke all on function private.schoolpro_audit_parent_sickness_submission() from public, anon, authenticated;
drop trigger if exists schoolpro_audit_parent_sickness_submission on public.schoolpro_parent_sickness_reports;
create trigger schoolpro_audit_parent_sickness_submission
after insert on public.schoolpro_parent_sickness_reports
for each row execute function private.schoolpro_audit_parent_sickness_submission();

-- Replace broad staff table writes with read-only access. All reviews must use the RPC below.
drop policy if exists "Authorised school staff review sickness reports" on public.schoolpro_parent_sickness_reports;
create policy "Authorised school staff read sickness reports"
on public.schoolpro_parent_sickness_reports for select to authenticated
using (
  private.schoolpro_operationally_active(school_id)
  and private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])
);

drop policy if exists "Authorised staff write sickness audit" on public.schoolpro_sickness_report_audit;
revoke insert, update, delete on public.schoolpro_sickness_report_audit from authenticated;
grant select on public.schoolpro_sickness_report_audit to authenticated;

create or replace function public.schoolpro_review_parent_sickness_report(
  p_report uuid,
  p_status text,
  p_response text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_report public.schoolpro_parent_sickness_reports;
  v_response text := nullif(btrim(coalesce(p_response, '')), '');
begin
  if auth.uid() is null or not coalesce(private.is_active_account(), false) then
    raise exception 'An active signed-in school account is required';
  end if;

  select * into v_report
  from public.schoolpro_parent_sickness_reports
  where id = p_report
  for update;

  if not found then
    raise exception 'Sickness report not found';
  end if;

  if not private.schoolpro_operationally_active(v_report.school_id)
     or not private.has_school_access(
       v_report.school_id,
       array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[]
     ) then
    raise exception 'Authorised school clinic or leadership access is required';
  end if;

  if p_status not in ('under_review','school_contacted','resolved','closed') then
    raise exception 'Choose a valid sickness report review status';
  end if;
  if v_response is not null and char_length(v_response) > 2000 then
    raise exception 'The parent response must not exceed 2000 characters';
  end if;

  update public.schoolpro_parent_sickness_reports
  set status = p_status,
      school_response = v_response,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  where id = p_report;

  insert into public.schoolpro_sickness_report_audit
    (school_id, sickness_report_id, actor_user_id, action, previous_status, new_status, details)
  values
    (v_report.school_id, v_report.id, auth.uid(),
     case when v_report.status = p_status then 'response_updated' else 'reviewed' end,
     v_report.status, p_status,
     jsonb_build_object('response_updated', v_response is not null));

  return p_report;
end;
$function$;

revoke all on function public.schoolpro_review_parent_sickness_report(uuid, text, text) from public, anon;
grant execute on function public.schoolpro_review_parent_sickness_report(uuid, text, text) to authenticated;
