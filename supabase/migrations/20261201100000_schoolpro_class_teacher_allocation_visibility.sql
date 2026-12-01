-- Restore class-scoped staff and subject-allocation reads for Form Masters.
-- The default has_school_access role list intentionally excludes class_teacher;
-- the directory must authorize active class-capable memberships and then scope
-- returned staff to classes the caller can actually read.
create or replace function private.schoolpro_class_staff_directory(p_school uuid)
returns table(id uuid,user_id uuid,role text,name text)
language sql stable security definer set search_path=''
as $function$
  with readable_classes as materialized (
    select c.id,c.form_teacher_id
    from public.schoolpro_classes c
    where c.school_id=p_school and c.archived_at is null
      and private.schoolpro_can_read_class(c.id)
  ),
  related_staff as materialized (
    select rc.form_teacher_id as member_id
    from readable_classes rc where rc.form_teacher_id is not null
    union
    select a.teacher_member_id
    from readable_classes rc
    join public.schoolpro_subject_assignments a
      on a.school_id=p_school and a.class_id=rc.id and a.ended_at is null
    where a.teacher_member_id is not null
  )
  select m.id,m.user_id,m.role::text,
    coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),'Staff member')
  from public.schoolpro_members m
  join public.profiles p on p.id=m.user_id
  where m.school_id=p_school and m.status='active'
    and auth.uid() is not null and private.is_active_account()
    and private.schoolpro_operationally_active(p_school)
    and (
      private.is_admin(array['super_admin']::public.user_role[])
      or exists (
        select 1 from public.schoolpro_members caller
        where caller.school_id=p_school and caller.user_id=auth.uid()
          and caller.status='active'
          and caller.role in (
            'proprietor','administrator','teacher','class_teacher','accountant',
            'vice_principal','head_teacher','registrar','admissions_officer',
            'exam_officer','it_admin','discipline_master','game_master'
          )
      )
    )
    and (
      private.has_school_access(
        p_school,array['proprietor','administrator']::public.school_member_role[]
      )
      or m.user_id=auth.uid()
      or exists(select 1 from related_staff rs where rs.member_id=m.id)
    );
$function$;

-- A Form Master may read allocations only for the class they coordinate.
drop policy if exists "Form masters read their class allocations"
  on public.schoolpro_subject_assignments;
create policy "Form masters read their class allocations"
on public.schoolpro_subject_assignments
for select to authenticated
using (
  auth.uid() is not null
  and private.is_active_account()
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1
    from public.schoolpro_members m
    join public.schoolpro_classes c
      on c.school_id=m.school_id and c.form_teacher_id=m.id
     and c.id=schoolpro_subject_assignments.class_id and c.archived_at is null
    where m.school_id=schoolpro_subject_assignments.school_id
      and m.user_id=auth.uid() and m.status='active'
      and m.role in ('teacher','class_teacher')
  )
);
