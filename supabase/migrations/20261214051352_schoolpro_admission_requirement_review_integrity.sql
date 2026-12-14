begin;

-- Applicant requirement rows are immutable snapshots. Only the review fields
-- may change after creation; new rows must always start pending.
create or replace function private.schoolpro_stamp_admission_requirement_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'pending'
       or new.reviewed_by is not null
       or new.reviewed_at is not null then
      raise exception 'New admission requirements must start pending and unreviewed';
    end if;
    return new;
  end if;

  if new.school_id is distinct from old.school_id
     or new.application_id is distinct from old.application_id
     or new.requirement_title is distinct from old.requirement_title
     or new.requirement_type is distinct from old.requirement_type
     or new.is_required is distinct from old.is_required
     or (new.template_id is distinct from old.template_id and new.template_id is not null) then
    raise exception 'Applicant requirement snapshots cannot be reassigned or edited';
  end if;

  if (new.reviewed_by is distinct from old.reviewed_by
      or new.reviewed_at is distinct from old.reviewed_at)
     and new.status is not distinct from old.status
     and new.review_notes is not distinct from old.review_notes then
    raise exception 'Review identity and timestamp are system-managed';
  end if;

  if new.status is distinct from old.status
     or new.review_notes is distinct from old.review_notes then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  else
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
  end if;

  if new.status = 'waived'
     and nullif(btrim(coalesce(new.review_notes, '')), '') is null then
    raise exception 'A review note is required when waiving an admission requirement';
  end if;

  return new;
end;
$function$;

revoke all on function private.schoolpro_stamp_admission_requirement_review()
  from public, anon, authenticated;

drop trigger if exists schoolpro_stamp_admission_requirement_review
  on public.schoolpro_admission_requirement_checks;

create trigger schoolpro_stamp_admission_requirement_review
before insert or update on public.schoolpro_admission_requirement_checks
for each row
execute function private.schoolpro_stamp_admission_requirement_review();

commit;
