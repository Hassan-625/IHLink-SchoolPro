-- Parents may submit and read their own transfer submissions, but must not
-- edit or delete payment evidence after submission. Finance staff retain
-- management access through the finance role boundary.

drop policy if exists "schoolpro_module_permission" on public.schoolpro_payment_submissions;

create policy "school finance manages payment submissions"
on public.schoolpro_payment_submissions
for all
to authenticated
using (
  private.has_school_access(
    school_id,
    array[
      'proprietor'::school_member_role,
      'administrator'::school_member_role,
      'accountant'::school_member_role,
      'bursar'::school_member_role
    ]
  )
)
with check (
  private.has_school_access(
    school_id,
    array[
      'proprietor'::school_member_role,
      'administrator'::school_member_role,
      'accountant'::school_member_role,
      'bursar'::school_member_role
    ]
  )
);

create policy "linked guardians submit own pending payments"
on public.schoolpro_payment_submissions
for insert
to authenticated
with check (
  submitted_by = (select auth.uid())
  and status = 'pending'
  and exists (
    select 1
    from public.schoolpro_guardian_links g
    where g.school_id = schoolpro_payment_submissions.school_id
      and g.guardian_user_id = (select auth.uid())
      and g.status = 'active'
  )
);
