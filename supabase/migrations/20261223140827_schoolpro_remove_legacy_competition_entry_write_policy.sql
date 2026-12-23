-- Remove the legacy result-manager policy that could grant non-Game-Master
-- roles write access to competition entries. The scoped Game Master policy
-- created by the Games & Events approval migration remains in force.
drop policy if exists "Game Masters manage competition entries"
 on public.schoolpro_competition_entries;
