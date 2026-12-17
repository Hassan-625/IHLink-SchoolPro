-- Keep the weekly staff schedule private to signed-in, policy-authorized school users.
revoke all on table public.schoolpro_staff_weekly_work_schedules from anon, public;
grant select, insert, update, delete on table public.schoolpro_staff_weekly_work_schedules to authenticated;
