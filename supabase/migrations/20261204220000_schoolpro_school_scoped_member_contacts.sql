begin;

-- School-scoped directory/contact details. These values never overwrite the
-- shared IHLink identity in public.profiles.
create table if not exists public.schoolpro_member_school_contacts (
  school_id uuid not null,
  user_id uuid not null,
  first_name text not null,
  middle_name text,
  last_name text not null,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (school_id, user_id)
);

alter table public.schoolpro_member_school_contacts enable row level security;
revoke all on public.schoolpro_member_school_contacts from anon, public;
grant select on public.schoolpro_member_school_contacts to authenticated;

drop policy if exists schoolpro_member_school_contacts_admin_read
  on public.schoolpro_member_school_contacts;
create policy schoolpro_member_school_contacts_admin_read
  on public.schoolpro_member_school_contacts for select to authenticated
  using (
    private.has_school_access(
      school_id,
      array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]
    )
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'super_admin' and p.status = 'active'
    )
    or exists (
      select 1 from public.schoolpro_schools s
      where s.id = schoolpro_member_school_contacts.school_id and s.owner_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.schoolpro_members m
      join public.schoolpro_member_responsibilities r
        on r.school_id = m.school_id and r.member_id = m.id
      where m.school_id = schoolpro_member_school_contacts.school_id
        and m.user_id = (select auth.uid()) and m.status = 'active'
        and r.responsibility = 'school_admin' and r.ended_at is null
    )
  );

create or replace function public.schoolpro_correct_member_school_contact_atomic(
  p_school_id uuid,
  p_target_user_id uuid,
  p_actor_id uuid,
  p_first_name text,
  p_middle_name text,
  p_last_name text,
  p_phone text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  school_owner uuid;
  actor_role text;
  actor_status text;
  actor_global_role text;
  actor_global_status text;
  actor_member_id uuid;
  target_member_id uuid;
  target_guardian_link_id uuid;
  target_profile_status text;
  before_contact jsonb;
  after_contact jsonb;
  fields text[];
begin
  if p_actor_id is null or p_target_user_id is null or p_actor_id = p_target_user_id then
    raise exception 'Invalid actor or target';
  end if;
  if coalesce(trim(p_first_name), '') = '' or length(trim(p_first_name)) > 100
     or coalesce(trim(p_last_name), '') = '' or length(trim(p_last_name)) > 100
     or length(trim(coalesce(p_middle_name, ''))) > 100
     or (nullif(trim(coalesce(p_phone, '')), '') is not null
         and trim(p_phone) !~ '^[+0-9() .-]{7,40}$') then
    raise exception 'Invalid profile fields';
  end if;

  select s.owner_id into school_owner
  from public.schoolpro_schools s where s.id = p_school_id for key share;
  if not found then raise exception 'School not found'; end if;

  select m.id, m.role::text, m.status::text
    into actor_member_id, actor_role, actor_status
  from public.schoolpro_members m
  where m.school_id = p_school_id and m.user_id = p_actor_id
  for key share;

  select p.role::text, p.status::text
    into actor_global_role, actor_global_status
  from public.profiles p where p.id = p_actor_id for key share;

  if actor_global_status is distinct from 'active' then raise exception 'Actor account is inactive'; end if;
  if actor_member_id is not null and actor_status is distinct from 'active' then
    raise exception 'Actor school membership is inactive';
  end if;
  if not (
    school_owner = p_actor_id
    or (actor_member_id is not null and actor_role in ('proprietor', 'administrator'))
    or (actor_member_id is not null and exists (
      select 1 from public.schoolpro_member_responsibilities r
      where r.school_id = p_school_id and r.member_id = actor_member_id
        and r.responsibility = 'school_admin' and r.ended_at is null
    ))
    or (actor_global_role = 'super_admin' and actor_global_status = 'active')
  ) then raise exception 'Not authorized for this school'; end if;

  select m.id into target_member_id
  from public.schoolpro_members m
  where m.school_id = p_school_id and m.user_id = p_target_user_id and m.status = 'active'
  order by m.id limit 1 for key share;

  select g.id into target_guardian_link_id
  from public.schoolpro_guardian_links g
  where g.school_id = p_school_id and g.guardian_user_id = p_target_user_id and g.status = 'active'
  order by g.id limit 1 for key share;

  if target_member_id is null and target_guardian_link_id is null then
    raise exception 'Target account is not linked to this school';
  end if;

  select p.status::text into target_profile_status
  from public.profiles p where p.id = p_target_user_id for update;
  if target_profile_status is distinct from 'active' then raise exception 'Target account is not active'; end if;

  insert into public.schoolpro_member_school_contacts (
    school_id, user_id, first_name, middle_name, last_name, phone
  )
  select p_school_id, p.id, p.first_name, p.middle_name, p.last_name, p.phone
  from public.profiles p where p.id = p_target_user_id
  on conflict (school_id, user_id) do nothing;

  select jsonb_build_object(
    'first_name', c.first_name, 'middle_name', c.middle_name,
    'last_name', c.last_name, 'phone', c.phone
  ) into before_contact
  from public.schoolpro_member_school_contacts c
  where c.school_id = p_school_id and c.user_id = p_target_user_id
  for update;

  after_contact := jsonb_build_object(
    'first_name', trim(p_first_name),
    'middle_name', nullif(trim(coalesce(p_middle_name, '')), ''),
    'last_name', trim(p_last_name),
    'phone', nullif(trim(coalesce(p_phone, '')), '')
  );

  select coalesce(array_agg(k order by k), array[]::text[])
    into fields
  from jsonb_each(after_contact) item(k, v)
  where before_contact -> k is distinct from item.v;

  if cardinality(fields) = 0 then
    return jsonb_build_object('changed', false, 'fields', fields, 'scope', 'school');
  end if;

  update public.schoolpro_member_school_contacts
  set first_name = after_contact ->> 'first_name',
      middle_name = after_contact ->> 'middle_name',
      last_name = after_contact ->> 'last_name',
      phone = after_contact ->> 'phone',
      updated_at = now()
  where school_id = p_school_id and user_id = p_target_user_id;

  insert into public.schoolpro_profile_change_audit (
    school_id, target_user_id, changed_by, changed_fields, before_values, after_values
  ) values (
    p_school_id, p_target_user_id, p_actor_id, fields, before_contact, after_contact
  );

  return jsonb_build_object('changed', true, 'fields', fields, 'scope', 'school');
end;
$$;

-- Disable the previous service-role-only global-profile correction RPC.
revoke all on function public.schoolpro_correct_member_profile_atomic(uuid, uuid, uuid, text, text, text, text)
  from service_role;
revoke all on function public.schoolpro_correct_member_school_contact_atomic(uuid, uuid, uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.schoolpro_correct_member_school_contact_atomic(uuid, uuid, uuid, text, text, text, text)
  to service_role;

-- Safe rollback is fail-closed: revert the app/Edge Function only if needed, but keep
-- both correction RPCs revoked and retain this table's data. Do not re-enable the old
-- global-profile RPC or drop scoped contact rows; recover by forward-fixing the app.
commit;
