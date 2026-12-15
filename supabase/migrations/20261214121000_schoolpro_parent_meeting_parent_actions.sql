alter table public.schoolpro_parent_meeting_requests
  add column if not exists parent_follow_up text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'schoolpro_parent_meeting_parent_follow_up_length'
      and conrelid = 'public.schoolpro_parent_meeting_requests'::regclass
  ) then
    alter table public.schoolpro_parent_meeting_requests
      add constraint schoolpro_parent_meeting_parent_follow_up_length
      check (parent_follow_up is null or char_length(parent_follow_up) <= 4000);
  end if;
end $$;

create or replace function public.schoolpro_parent_update_meeting_request(
  p_request_id uuid,
  p_action text,
  p_preferred_at timestamptz default null,
  p_alternative_at timestamptz default null,
  p_message text default null
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  actor uuid := auth.uid();
  target_school uuid;
  current_status text;
  current_scheduled_at timestamptz;
begin
  if actor is null or not coalesce(private.is_active_account(), false) then
    raise exception 'An active authenticated parent account is required';
  end if;

  select r.school_id, r.status, r.scheduled_at
    into target_school, current_status, current_scheduled_at
  from public.schoolpro_parent_meeting_requests r
  where r.id = p_request_id
    and r.parent_user_id = actor
    and exists (
      select 1
      from public.schoolpro_guardian_links g
      where g.school_id = r.school_id
        and g.student_id = r.student_id
        and g.guardian_user_id = actor
        and g.status = 'active'
    )
  for update;

  if target_school is null or not private.schoolpro_operationally_active(target_school) then
    raise exception 'Meeting request not found or no longer accessible';
  end if;

  if p_action = 'cancel' then
    if current_status not in ('requested', 'under_review', 'reschedule_requested', 'confirmed') then
      raise exception 'This meeting request can no longer be cancelled';
    end if;
    if current_scheduled_at is not null and current_scheduled_at <= now() then
      raise exception 'A meeting that has already started or passed cannot be cancelled here';
    end if;

    update public.schoolpro_parent_meeting_requests
    set status = 'cancelled',
        parent_follow_up = coalesce(nullif(trim(coalesce(p_message, '')), ''), 'Cancelled by parent'),
        updated_at = now()
    where id = p_request_id and parent_user_id = actor;

    return true;
  end if;

  if p_action = 'reschedule' then
    if current_status not in ('reschedule_requested', 'confirmed') then
      raise exception 'The school must request rescheduling or confirm a meeting before new dates can be proposed';
    end if;
    if p_preferred_at is null or p_preferred_at <= now() then
      raise exception 'Choose a future preferred meeting date and time';
    end if;
    if p_alternative_at is not null and (p_alternative_at <= now() or p_alternative_at = p_preferred_at) then
      raise exception 'Choose a different future alternative date and time';
    end if;
    if char_length(trim(coalesce(p_message, ''))) < 10 or char_length(p_message) > 4000 then
      raise exception 'Explain the rescheduling request in at least 10 characters';
    end if;

    update public.schoolpro_parent_meeting_requests
    set status = 'requested',
        preferred_at = p_preferred_at,
        alternative_at = p_alternative_at,
        scheduled_at = null,
        parent_follow_up = trim(p_message),
        updated_at = now()
    where id = p_request_id and parent_user_id = actor;

    return true;
  end if;

  raise exception 'Unsupported parent meeting action';
end;
$function$;

revoke all on function public.schoolpro_parent_update_meeting_request(uuid, text, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.schoolpro_parent_update_meeting_request(uuid, text, timestamptz, timestamptz, text) to authenticated;
