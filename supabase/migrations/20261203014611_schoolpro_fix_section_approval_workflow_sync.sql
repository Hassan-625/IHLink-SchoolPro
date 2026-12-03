begin;

create or replace function private.sync_schoolpro_result_workflow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- Section Head approval is a two-table transition: the result row becomes
  -- approved, while its workflow row must move directly from submitted to
  -- section_approved. The approval RPC performs that explicit workflow update
  -- after all result rows pass the section-approval guard. Do not write the
  -- legacy, unsupported workflow status 'approved' from this sync trigger.
  if new.status = 'approved' and old.status is distinct from 'approved' then
    return new;
  elsif new.status = 'published' and old.status is distinct from 'published' then
    update public.schoolpro_result_workflow
    set status = 'published',
        published_at = coalesce(new.published_at, now()),
        updated_at = now()
    where result_id = new.id and status = 'exam_approved';
  elsif new.status = 'draft' and old.status in ('approved', 'published') then
    update public.schoolpro_result_workflow
    set status = 'draft',
        submitted_by = null,
        submitted_at = null,
        approved_by = null,
        approved_at = null,
        published_at = null,
        updated_at = now()
    where result_id = new.id;
  end if;
  return new;
end
$function$;

commit;
