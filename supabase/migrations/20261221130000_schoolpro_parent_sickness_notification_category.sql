-- Add a dedicated sickness notification category to the existing parent-to-school care queue.
-- This reuses the established parent concern workflow and its linked-child RLS policies.
alter table public.schoolpro_parent_concerns
  drop constraint if exists schoolpro_parent_concerns_category_check;
alter table public.schoolpro_parent_concerns
  add constraint schoolpro_parent_concerns_category_check
  check (category in ('academic','attendance','bullying','safety','behaviour','wellbeing','sickness','transport','other'));
