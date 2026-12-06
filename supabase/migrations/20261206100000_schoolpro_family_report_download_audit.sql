create or replace function private.schoolpro_family_report_download_audit(
  p_school uuid,
  p_limit integer default 100
)
returns table (
  downloaded_at timestamptz,
  student_name text,
  admission_number text,
  class_name text,
  term text,
  session text,
  downloaded_by text,
  downloaded_by_email text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or p_school is null
     or not private.schoolpro_can_issue_transcript(p_school) then
    raise exception 'Not authorized to view family report download history';
  end if;

  return query
  select
    download.created_at,
    concat_ws(' ', student.first_name, student.middle_name, student.last_name),
    student.admission_number,
    student.class_name,
    download.term,
    download.session,
    coalesce(
      nullif(concat_ws(' ', profile.first_name, profile.middle_name, profile.last_name), ''),
      profile.email,
      'Unavailable'
    ),
    profile.email
  from public.schoolpro_family_report_downloads download
  join public.schoolpro_students student
    on student.id = download.student_id
   and student.school_id = download.school_id
  left join public.profiles profile
    on profile.id = download.user_id
  where download.school_id = p_school
  order by download.created_at desc
  limit greatest(1, least(coalesce(p_limit, 100), 200));
end;
$function$;

revoke all on function private.schoolpro_family_report_download_audit(uuid, integer)
  from public, anon, authenticated;

create or replace function public.schoolpro_family_report_download_audit(
  p_school uuid,
  p_limit integer default 100
)
returns table (
  downloaded_at timestamptz,
  student_name text,
  admission_number text,
  class_name text,
  term text,
  session text,
  downloaded_by text,
  downloaded_by_email text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select *
  from private.schoolpro_family_report_download_audit(p_school, p_limit)
$function$;

revoke all on function public.schoolpro_family_report_download_audit(uuid, integer)
  from public, anon;
grant execute on function public.schoolpro_family_report_download_audit(uuid, integer)
  to authenticated;
