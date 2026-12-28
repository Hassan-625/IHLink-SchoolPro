-- Preserve issued transcript snapshots and their issue metadata as write-once records.
-- Revocation is the sole permitted metadata transition and may occur only once.
begin;

create or replace function private.schoolpro_guard_transcript_issue_immutability()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if tg_op='DELETE' then
    raise exception 'Issued transcript records are retained permanently';
  end if;

  if (to_jsonb(new)-'revoked_at'-'revoked_by')
     is distinct from
     (to_jsonb(old)-'revoked_at'-'revoked_by') then
    raise exception 'Issued transcript snapshots and issue metadata are immutable';
  end if;

  if old.revoked_at is not null then
    if new.revoked_at is distinct from old.revoked_at
       or new.revoked_by is distinct from old.revoked_by then
      raise exception 'Transcript revocation metadata is immutable once recorded';
    end if;
    return new;
  end if;

  if new.revoked_at is null then
    if new.revoked_by is not null then
      raise exception 'Transcript revocation actor requires a revocation timestamp';
    end if;
    return new;
  end if;

  if new.revoked_by is null then
    raise exception 'Transcript revocation requires an authenticated actor';
  end if;

  return new;
end;
$$;

revoke all on function private.schoolpro_guard_transcript_issue_immutability() from public,anon,authenticated;

drop trigger if exists schoolpro_transcript_issue_immutability on public.schoolpro_transcript_issues;
create trigger schoolpro_transcript_issue_immutability
before update or delete on public.schoolpro_transcript_issues
for each row execute function private.schoolpro_guard_transcript_issue_immutability();

commit;
