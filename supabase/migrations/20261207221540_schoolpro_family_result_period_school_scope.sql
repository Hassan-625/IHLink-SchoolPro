-- Keep the score-free family result-period manifest tenant-consistent.
-- The student authorization check is retained; this additionally rejects any
-- malformed result row whose school_id does not match its student's school.
create or replace function private.schoolpro_family_result_periods(p_student uuid)
returns table(term text,session text,allowed boolean,reason text)
language plpgsql stable security definer set search_path='' as $$
begin
 if not private.schoolpro_can_read_student(p_student) then
  raise exception 'Student access is not available';
 end if;
 return query
  select distinct r.term,r.session,a.allowed,a.reason
  from public.schoolpro_students s
  join public.schoolpro_results r
    on r.student_id=s.id
   and r.school_id=s.school_id
  cross join lateral private.schoolpro_result_access(r.student_id,r.term,r.session) a
  where s.id=p_student
    and r.status='published'
    and r.locked
  order by r.session desc,r.term;
end
$$;
revoke all on function private.schoolpro_family_result_periods(uuid) from public,anon;
grant execute on function private.schoolpro_family_result_periods(uuid) to authenticated;
