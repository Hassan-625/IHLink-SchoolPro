-- Restore the first-login activation window for HA ACADEMY accounts
-- affected by the original seven-day credential expiry. Auth bans are cleared
-- individually only after a successful password activation.
alter table public.schoolpro_initial_credentials
  alter column expires_at set default (now() + interval '90 days');

update public.schoolpro_initial_credentials ic
set expires_at = now() + interval '90 days'
from auth.users u
join public.profiles p on p.id = u.id
where ic.user_id = u.id
  and u.banned_until > now()
  and u.deleted_at is null
  and p.status = 'active'
  and ic.consumed_at is null
  and ic.school_id = 'ac7ac8a8-5035-4e39-8868-cad54add84a6';
