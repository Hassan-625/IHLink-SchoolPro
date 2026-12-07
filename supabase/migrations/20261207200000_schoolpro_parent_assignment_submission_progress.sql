create policy "assignment submission linked family read"
on public.schoolpro_assignment_submissions
for select
to authenticated
using (
  auth.uid() is not null
  and coalesce(private.is_active_account(), false)
  and exists (
    select 1
    from public.schoolpro_assignments a
    join public.schoolpro_guardian_links g
      on g.student_id = schoolpro_assignment_submissions.student_id
     and g.school_id = a.school_id
     and g.guardian_user_id = auth.uid()
     and g.status = 'active'
    where a.id = schoolpro_assignment_submissions.assignment_id
      and private.schoolpro_family_class_read(a.school_id, a.class_id, a.session)
  )
);
