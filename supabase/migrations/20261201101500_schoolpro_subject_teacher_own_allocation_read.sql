-- Pair the existing restrictive teacher-allocation visibility guard with
-- a permissive read policy. Teachers may read only their own assigned rows;
-- Form Masters continue to use the separate class-scoped policy.
drop policy if exists "Assigned teachers read own allocations"
  on public.schoolpro_subject_assignments;

create policy "Assigned teachers read own allocations"
on public.schoolpro_subject_assignments
for select
to authenticated
using (
  auth.uid() is not null
  and private.is_active_account()
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1
    from public.schoolpro_members m
    where m.school_id=schoolpro_subject_assignments.school_id
      and m.user_id=auth.uid()
      and m.status='active'
      and m.role in ('teacher','class_teacher')
      and m.id=schoolpro_subject_assignments.teacher_member_id
  )
);
