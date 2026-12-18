create or replace function private.schoolpro_result_access(p_student uuid,p_term text,p_session text)
returns table(allowed boolean,outstanding numeric,reason text) language plpgsql stable security definer set search_path='' as $$
declare s public.schoolpro_students;fs public.schoolpro_finance_settings;debt numeric;hold boolean;exception_allowed boolean;ts public.schoolpro_result_term_settings;recorded_days integer;attended_days integer;excused_days integer;expected_days integer;
begin
 if not private.schoolpro_can_read_student(p_student) then return;end if;
 select * into s from public.schoolpro_students where id=p_student;
 select * into fs from public.schoolpro_finance_settings where school_id=s.school_id;
 select coalesce(sum(greatest(i.amount_due-i.amount_paid,0)),0),coalesce(bool_or(i.result_hold),false) into debt,hold from public.schoolpro_invoices i where i.student_id=s.id and i.school_id=s.school_id and i.term=trim(p_term) and i.session=trim(p_session) and i.status<>'waived';
 -- Staff review is separate from family release; family users never inherit staff bypass.
 if exists(select 1 from public.schoolpro_schools sc where sc.id=s.school_id and sc.owner_id=auth.uid()) or private.is_admin(array['super_admin'::public.user_role]) or exists(select 1 from public.schoolpro_members m where m.school_id=s.school_id and m.user_id=auth.uid() and m.role::text not in('parent','student')) then return query select true,debt,null::text;return;end if;
 select o.allowed into exception_allowed from public.schoolpro_result_access_overrides o where o.student_id=s.id and o.school_id=s.school_id and o.term=trim(p_term) and o.session=trim(p_session);
 if exception_allowed is true then return query select true,debt,null::text;return;end if;
 if coalesce(fs.block_results_for_attendance,false) then
  select * into ts from public.schoolpro_result_term_settings where school_id=s.school_id and term=trim(p_term) and session=trim(p_session);
  if ts.term_start_date is null or ts.term_end_date is null then
   return query select false,debt,'Your school is reviewing attendance for this result. Please contact your school.'::text;return;
  end if;
  select count(distinct attendance_date),
         count(distinct attendance_date) filter(where status::text in('present','late')),
         count(distinct attendance_date) filter(where status::text='excused')
    into recorded_days,attended_days,excused_days
    from public.schoolpro_attendance
   where student_id=s.id and school_id=s.school_id
     and attendance_date between ts.term_start_date and ts.term_end_date;
  expected_days:=greatest(coalesce(nullif(ts.class_days,0),recorded_days),recorded_days)-coalesce(excused_days,0);
  if expected_days<=0 or 100.0*attended_days/expected_days<coalesce(fs.minimum_attendance_percent,75) then
   return query select false,debt,'Your school has paused this result because attendance is below its requirement. Please contact your school.'::text;return;
  end if;
 end if;
 if hold or (coalesce(fs.block_results_when_owing,false) and debt>coalesce(fs.allowed_outstanding,0)) then return query select false,debt,'Your school has paused this result. Please contact the school accounts office.'::text;else return query select true,debt,null::text;end if;
end $$;
