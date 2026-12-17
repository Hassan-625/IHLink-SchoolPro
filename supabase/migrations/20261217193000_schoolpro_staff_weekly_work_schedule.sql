create table if not exists public.schoolpro_staff_weekly_work_schedules (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
 session text not null,
 week_start date not null,
 week_end date not null,
 staff_member_id uuid not null references public.schoolpro_members(id) on delete cascade,
 work_date date not null,
 day_of_week integer not null check(day_of_week between 1 and 7),
 start_time time without time zone not null,
 end_time time without time zone not null,
 task_title text not null check(length(trim(task_title)) between 3 and 160),
 task_details text not null default '',
 department text not null default '',
 work_location text not null default '',
 status text not null default 'scheduled' check(status in ('scheduled','completed','cancelled')),
 created_by uuid not null references auth.users(id) on delete restrict,
 updated_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint schoolpro_staff_work_week_range check(week_end>=week_start and work_date between week_start and week_end),
 constraint schoolpro_staff_work_time check(end_time>start_time)
);
create index if not exists schoolpro_staff_weekly_schedule_staff_week_idx
 on public.schoolpro_staff_weekly_work_schedules(school_id,staff_member_id,week_start,work_date);
create index if not exists schoolpro_staff_weekly_schedule_school_week_idx
 on public.schoolpro_staff_weekly_work_schedules(school_id,week_start,work_date,status);
alter table public.schoolpro_staff_weekly_work_schedules enable row level security;
grant select,insert,update,delete on public.schoolpro_staff_weekly_work_schedules to authenticated;
drop policy if exists "SchoolPro staff weekly schedule scoped read" on public.schoolpro_staff_weekly_work_schedules;
create policy "SchoolPro staff weekly schedule scoped read"
 on public.schoolpro_staff_weekly_work_schedules for select to authenticated
 using (
  private.schoolpro_operationally_active(school_id)
  and exists(select 1 from public.schoolpro_members m
   where m.id=staff_member_id and m.school_id=schoolpro_staff_weekly_work_schedules.school_id
    and m.status='active' and (m.user_id=(select auth.uid()) or exists(
     select 1 from public.schoolpro_members manager
     where manager.school_id=schoolpro_staff_weekly_work_schedules.school_id
      and manager.user_id=(select auth.uid()) and manager.status='active'
      and manager.role::text in ('proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal')
    )))
 );
drop policy if exists "SchoolPro management creates staff weekly schedules" on public.schoolpro_staff_weekly_work_schedules;
create policy "SchoolPro management creates staff weekly schedules"
 on public.schoolpro_staff_weekly_work_schedules for insert to authenticated
 with check (
  private.schoolpro_operationally_active(school_id)
  and created_by=(select auth.uid()) and updated_by=(select auth.uid())
  and exists(select 1 from public.schoolpro_members m
   where m.id=staff_member_id and m.school_id=schoolpro_staff_weekly_work_schedules.school_id and m.status='active')
  and exists(select 1 from public.schoolpro_members manager
   where manager.school_id=schoolpro_staff_weekly_work_schedules.school_id
    and manager.user_id=(select auth.uid()) and manager.status='active'
    and manager.role::text in ('proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal'))
 );
drop policy if exists "SchoolPro management updates staff weekly schedules" on public.schoolpro_staff_weekly_work_schedules;
create policy "SchoolPro management updates staff weekly schedules"
 on public.schoolpro_staff_weekly_work_schedules for update to authenticated
 using (
  private.schoolpro_operationally_active(school_id)
  and exists(select 1 from public.schoolpro_members manager
   where manager.school_id=schoolpro_staff_weekly_work_schedules.school_id
    and manager.user_id=(select auth.uid()) and manager.status='active'
    and manager.role::text in ('proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal'))
 )
 with check (
  private.schoolpro_operationally_active(school_id)
  and updated_by=(select auth.uid())
  and exists(select 1 from public.schoolpro_members manager
   where manager.school_id=schoolpro_staff_weekly_work_schedules.school_id
    and manager.user_id=(select auth.uid()) and manager.status='active'
    and manager.role::text in ('proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal'))
  and exists(select 1 from public.schoolpro_members m
   where m.id=staff_member_id and m.school_id=schoolpro_staff_weekly_work_schedules.school_id and m.status='active')
 );
drop policy if exists "SchoolPro management deletes staff weekly schedules" on public.schoolpro_staff_weekly_work_schedules;
create policy "SchoolPro management deletes staff weekly schedules"
 on public.schoolpro_staff_weekly_work_schedules for delete to authenticated
 using (
  private.schoolpro_operationally_active(school_id)
  and exists(select 1 from public.schoolpro_members manager
   where manager.school_id=schoolpro_staff_weekly_work_schedules.school_id
    and manager.user_id=(select auth.uid()) and manager.status='active'
    and manager.role::text in ('proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal'))
 );
