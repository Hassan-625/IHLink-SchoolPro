-- Keep the restrictive result-scope policy aligned with the term-aware family release gate.
-- Family readers are admitted only when the cached period map confirms schoolpro_result_access(...).allowed.
drop policy if exists schoolpro_result_subject_scope_guard on public.schoolpro_results;

create policy schoolpro_result_subject_scope_guard
on public.schoolpro_results
as restrictive
for select
to authenticated
using (
  private.schoolpro_can_read_result(school_id, student_id, subject_id, session)
  or (
    private.schoolpro_can_read_student(student_id)
    and (
      private.schoolpro_cached_family_result_periods()
      ? (student_id::text || '|' || term || '|' || session)
    )
  )
);
