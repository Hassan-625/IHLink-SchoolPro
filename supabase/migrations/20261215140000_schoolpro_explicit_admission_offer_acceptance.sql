begin;

-- The legacy RPC marked terms accepted without an explicit guardian action.
-- Keep its signature for older clients, but prevent it from recording acceptance.
create or replace function public.accept_schoolpro_admission_offer(
  p_token uuid,
  p_name text,
  p_email text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
begin
  raise exception 'Explicit acceptance of admission offer terms is required. Please reload the offer link.';
end
$function$;

create or replace function public.accept_schoolpro_admission_offer_with_terms(
  p_token uuid,
  p_name text,
  p_email text,
  p_notes text,
  p_terms_accepted boolean
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  o public.schoolpro_admission_offers;
  a public.schoolpro_admissions;
  v_name text := nullif(btrim(p_name), '');
  v_email text := nullif(lower(btrim(p_email)), '');
begin
  if p_token is null then
    raise exception 'Invalid admission offer';
  end if;

  select * into o
  from public.schoolpro_admission_offers
  where public_token = p_token
  for update;

  if o.id is null then
    raise exception 'Invalid admission offer';
  end if;

  if o.expires_at is not null and now() > o.expires_at then
    raise exception 'Admission offer expired';
  end if;

  if o.status = 'accepted' then
    return jsonb_build_object('accepted', true, 'offer_number', o.offer_number);
  end if;

  if o.status not in ('issued', 'offered', 'pending') then
    raise exception 'Offer cannot be accepted';
  end if;

  if p_terms_accepted is distinct from true then
    raise exception 'You must confirm acceptance of the admission offer terms';
  end if;

  if v_name is null or length(v_name) > 120 then
    raise exception 'Enter the accepting parent or guardian full name';
  end if;

  if v_email is null
     or length(v_email) > 254
     or v_email !~ '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$' then
    raise exception 'Enter a valid guardian email address';
  end if;

  select * into a
  from public.schoolpro_admissions
  where id = o.application_id
  for update;

  if a.id is null then
    raise exception 'Application not found';
  end if;

  insert into public.schoolpro_admission_acceptances(
    application_id, offer_id, accepted_by_name, accepted_by_email, terms_accepted, notes
  )
  values (
    o.application_id, o.id, v_name, v_email, true, p_notes
  )
  on conflict(application_id) do update set
    offer_id = excluded.offer_id,
    accepted_by_name = excluded.accepted_by_name,
    accepted_by_email = excluded.accepted_by_email,
    terms_accepted = true,
    notes = excluded.notes,
    accepted_at = now();

  update public.schoolpro_admission_offers
  set status = 'accepted',
      accepted_at = now()
  where id = o.id;

  update public.schoolpro_admissions
  set accepted_at = now(),
      status = 'accepted'
  where id = o.application_id;

  return jsonb_build_object('accepted', true, 'offer_number', o.offer_number);
end
$function$;

revoke all on function public.accept_schoolpro_admission_offer_with_terms(uuid, text, text, text, boolean)
  from public;
grant execute on function public.accept_schoolpro_admission_offer_with_terms(uuid, text, text, text, boolean)
  to anon, authenticated, service_role;

commit;
