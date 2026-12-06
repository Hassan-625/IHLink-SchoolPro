create table if not exists public.schoolpro_family_report_views (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique,
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  term text not null,
  session text not null,
  viewer_type text not null check (viewer_type in ('student','guardian','school_staff')),
  created_at timestamptz not null default now()
);
create index if not exists schoolpro_family_report_views_scope_idx
  on public.schoolpro_family_report_views(school_id, created_at desc);
alter table public.schoolpro_family_report_views enable row level security;
revoke all on public.schoolpro_family_report_views from public, anon, authenticated;
grant all on public.schoolpro_family_report_views to service_role;

create or replace function private.schoolpro_record_family_report_view(
  p_event_id uuid,
  p_school uuid,
  p_student uuid,
  p_term text,
  p_session text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  viewer uuid := auth.uid();
  student_user uuid;
  view_type text;
  allowed boolean;
begin
  if viewer is null or p_event_id is null or p_school is null or p_student is null
     or nullif(trim(p_term), '') is null or nullif(trim(p_session), '') is null then
    raise exception 'A valid authenticated report view is required';
  end if;

  select s.user_id into student_user
  from public.schoolpro_students s
  where s.id = p_student and s.school_id = p_school;

  if not found then
    raise exception 'Student is not in the selected school';
  end if;

  select a.allowed into allowed
  from public.schoolpro_result_access(p_student, trim(p_term), trim(p_session)) a
  limit 1;

  if not coalesce(allowed, false) then
    raise exception 'Report access is not authorized';
  end if;

  if not exists (
    select 1 from public.schoolpro_results r
    where r.school_id = p_school and r.student_id = p_student
      and r.term = trim(p_term) and r.session = trim(p_session)
      and r.status::text = 'published' and r.locked is true
  ) then
    raise exception 'Only published and locked reports can be audited as viewed';
  end if;

  if student_user = viewer then
    view_type := 'student';
  elsif exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id = p_school and g.student_id = p_student
      and g.guardian_user_id = viewer and g.status = 'active'
  ) then
    view_type := 'guardian';
  else
    view_type := 'school_staff';
  end if;

  insert into public.schoolpro_family_report_views (
    event_id, school_id, student_id, viewer_id, term, session, viewer_type
  ) values (
    p_event_id, p_school, p_student, viewer, trim(p_term), trim(p_session), view_type
  )
  on conflict (event_id) do nothing;

  return true;
end;
$function$;
revoke all on function private.schoolpro_record_family_report_view(uuid,uuid,uuid,text,text)
  from public, anon, authenticated;

create or replace function public.schoolpro_record_family_report_view(
  p_event_id uuid,
  p_school uuid,
  p_student uuid,
  p_term text,
  p_session text
)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select private.schoolpro_record_family_report_view(p_event_id,p_school,p_student,p_term,p_session)
$function$;
revoke all on function public.schoolpro_record_family_report_view(uuid,uuid,uuid,text,text)
  from public, anon;
grant execute on function public.schoolpro_record_family_report_view(uuid,uuid,uuid,text,text)
  to authenticated;

create or replace function private.schoolpro_family_report_view_audit(
  p_school uuid,
  p_limit integer default 100
)
returns table (
  viewed_at timestamptz,
  student_name text,
  admission_number text,
  class_name text,
  term text,
  session text,
  viewer_name text,
  viewer_email text,
  viewer_type text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or p_school is null
     or not private.schoolpro_can_issue_transcript(p_school) then
    raise exception 'Not authorized to view family report view history';
  end if;

  return query
  select
    v.created_at,
    concat_ws(' ', s.first_name, s.middle_name, s.last_name),
    s.admission_number,
    s.class_name,
    v.term,
    v.session,
    coalesce(nullif(concat_ws(' ', p.first_name, p.middle_name, p.last_name), ''), p.email, 'Unavailable'),
    p.email,
    v.viewer_type
  from public.schoolpro_family_report_views v
  join public.schoolpro_students s on s.id = v.student_id and s.school_id = v.school_id
  left join public.profiles p on p.id = v.viewer_id
  where v.school_id = p_school
  order by v.created_at desc
  limit greatest(1, least(coalesce(p_limit, 100), 200));
end;
$function$;
revoke all on function private.schoolpro_family_report_view_audit(uuid,integer)
  from public, anon, authenticated;

create or replace function public.schoolpro_family_report_view_audit(
  p_school uuid,
  p_limit integer default 100
)
returns table (
  viewed_at timestamptz,
  student_name text,
  admission_number text,
  class_name text,
  term text,
  session text,
  viewer_name text,
  viewer_email text,
  viewer_type text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select * from private.schoolpro_family_report_view_audit(p_school,p_limit)
$function$;
revoke all on function public.schoolpro_family_report_view_audit(uuid,integer)
  from public, anon;
grant execute on function public.schoolpro_family_report_view_audit(uuid,integer)
  to authenticated;
