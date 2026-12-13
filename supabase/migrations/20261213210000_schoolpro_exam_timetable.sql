create table if not exists public.schoolpro_exam_timetable_entries (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
 session text not null,
 exam_title text not null check (length(trim(exam_title)) between 2 and 160),
 exam_type text not null default 'term' check (exam_type in ('term','mock','common_entrance','jssce','waec','neco','gce','nabteb','other')),
 exam_date date not null,
 start_time time without time zone not null,
 end_time time without time zone not null,
 class_id uuid not null references public.schoolpro_classes(id) on delete cascade,
 subject_id uuid not null references public.schoolpro_subjects(id) on delete restrict,
 venue text,
 instructions text,
 status text not null default 'draft' check (status in ('draft','published','cancelled')),
 published_at timestamptz,
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint schoolpro_exam_timetable_valid_time check (end_time > start_time)
);

create index if not exists schoolpro_exam_timetable_school_session_date_idx
 on public.schoolpro_exam_timetable_entries(school_id,session,exam_date,start_time);
create index if not exists schoolpro_exam_timetable_class_session_idx
 on public.schoolpro_exam_timetable_entries(school_id,class_id,session,status);

alter table public.schoolpro_exam_timetable_entries enable row level security;
grant select,insert,update,delete on public.schoolpro_exam_timetable_entries to authenticated;

create policy "SchoolPro exam timetable scoped read"
 on public.schoolpro_exam_timetable_entries for select to authenticated
 using (
  private.schoolpro_module_allowed(school_id,'timetable')
  or private.has_school_access(school_id,array['proprietor','administrator','head_teacher','vice_principal','exam_officer']::public.school_member_role[])
  or private.is_admin(array['super_admin']::public.user_role[])
  or (
   status='published'
   and coalesce(private.is_active_account(),false)
   and private.schoolpro_operationally_active(school_id)
   and exists (
    select 1
    from public.schoolpro_students s
    left join public.schoolpro_enrollment_history e
      on e.school_id=s.school_id and e.student_id=s.id and e.session=schoolpro_exam_timetable_entries.session
    where s.school_id=schoolpro_exam_timetable_entries.school_id
      and coalesce(e.class_id,s.class_id)=schoolpro_exam_timetable_entries.class_id
      and (e.student_id is not null or not exists (
       select 1 from public.schoolpro_enrollment_history h
       where h.school_id=s.school_id and h.student_id=s.id
      ))
      and (
       s.user_id=auth.uid()
       or exists (
        select 1 from public.schoolpro_guardian_links g
        where g.school_id=s.school_id and g.student_id=s.id
          and g.guardian_user_id=auth.uid() and g.status='active'
       )
      )
   )
  )
 );

create policy "SchoolPro exam timetable staff insert"
 on public.schoolpro_exam_timetable_entries for insert to authenticated
 with check (
  private.schoolpro_operationally_active(school_id)
  and (
   private.has_school_access(school_id,array['proprietor','administrator','head_teacher','vice_principal','exam_officer']::public.school_member_role[])
   or private.is_admin(array['super_admin']::public.user_role[])
  )
 );

create policy "SchoolPro exam timetable staff update"
 on public.schoolpro_exam_timetable_entries for update to authenticated
 using (
  private.schoolpro_operationally_active(school_id)
  and (
   private.has_school_access(school_id,array['proprietor','administrator','head_teacher','vice_principal','exam_officer']::public.school_member_role[])
   or private.is_admin(array['super_admin']::public.user_role[])
  )
 )
 with check (
  private.schoolpro_operationally_active(school_id)
  and (
   private.has_school_access(school_id,array['proprietor','administrator','head_teacher','vice_principal','exam_officer']::public.school_member_role[])
   or private.is_admin(array['super_admin']::public.user_role[])
  )
 );

create policy "SchoolPro exam timetable staff delete"
 on public.schoolpro_exam_timetable_entries for delete to authenticated
 using (
  private.schoolpro_operationally_active(school_id)
  and (
   private.has_school_access(school_id,array['proprietor','administrator','head_teacher','vice_principal','exam_officer']::public.school_member_role[])
   or private.is_admin(array['super_admin']::public.user_role[])
  )
 );
