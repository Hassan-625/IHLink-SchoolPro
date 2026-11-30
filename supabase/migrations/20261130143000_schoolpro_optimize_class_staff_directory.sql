-- Improve the staff-directory RPC used by teacher and class workspaces.
-- Materialize the caller's readable classes once instead of repeatedly evaluating
-- nested class-visibility checks for every candidate staff member.

create index if not exists schoolpro_subject_assignments_active_class_staff_idx
  on public.schoolpro_subject_assignments (school_id, class_id, teacher_member_id)
  where ended_at is null and teacher_member_id is not null;

create index if not exists schoolpro_students_school_class_user_idx
  on public.schoolpro_students (school_id, class_id, user_id);

create or replace function private.schoolpro_class_staff_directory(p_school uuid)
returns table(id uuid,user_id uuid,role text,name text)
language sql stable security definer set search_path=''
as $function$
  with readable_classes as materialized (
    select c.id,c.form_teacher_id
    from public.schoolpro_classes c
    where c.school_id=p_school
      and c.archived_at is null
      and private.schoolpro_can_read_class(c.id)
  ),
  related_staff as materialized (
    select rc.form_teacher_id as member_id
    from readable_classes rc
    where rc.form_teacher_id is not null
    union
    select a.teacher_member_id
    from readable_classes rc
    join public.schoolpro_subject_assignments a
      on a.school_id=p_school
     and a.class_id=rc.id
     and a.ended_at is null
    where a.teacher_member_id is not null
  )
  select m.id,m.user_id,m.role::text,
    coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),'Staff member')
  from public.schoolpro_members m
  join public.profiles p on p.id=m.user_id
  where m.school_id=p_school
    and m.status='active'
    and auth.uid() is not null
    and private.is_active_account()
    and private.schoolpro_operationally_active(p_school)
    and private.has_school_access(p_school)
    and (
      private.has_school_access(
        p_school,array['proprietor','administrator']::public.school_member_role[]
      )
      or m.user_id=auth.uid()
      or exists(select 1 from related_staff rs where rs.member_id=m.id)
    );
$function$;

revoke all on function private.schoolpro_class_staff_directory(uuid) from public,anon;
grant execute on function private.schoolpro_class_staff_directory(uuid) to authenticated;

