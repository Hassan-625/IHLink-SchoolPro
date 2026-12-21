-- Former-student external examination history with school-scoped RPC access.
create table if not exists public.schoolpro_external_exam_history (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  exam_type text not null check (exam_type in ('common_entrance','jssce','waec','neco','gce','nabteb','other')),
  exam_board text not null,
  exam_year integer not null check (exam_year between 1950 and 2200),
  session text,
  attempt_number integer not null default 1 check (attempt_number between 1 and 10),
  registration_number text,
  centre_name text,
  result_status text not null default 'pending' check (result_status in ('pending','released','withheld','cancelled')),
  subjects jsonb not null default '[]'::jsonb check (jsonb_typeof(subjects)='array'),
  overall_grade text,
  certificate_reference text,
  result_released_at date,
  document_path text,
  notes text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schoolpro_external_exam_history_student_fk
    foreign key (student_id) references public.schoolpro_students(id) on delete cascade
);
create index if not exists schoolpro_external_exam_history_student_idx
  on public.schoolpro_external_exam_history(school_id, student_id, exam_year desc, exam_type);
create unique index if not exists schoolpro_external_exam_history_attempt_uidx
  on public.schoolpro_external_exam_history(school_id, student_id, exam_type, exam_board, exam_year, attempt_number);

alter table public.schoolpro_external_exam_history enable row level security;
revoke all on public.schoolpro_external_exam_history from anon, authenticated;

create or replace function public.schoolpro_external_exam_history_list(p_student uuid)
returns setof public.schoolpro_external_exam_history
language plpgsql
stable
security definer
set search_path=''
as $$
declare v_school uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select school_id into v_school from public.schoolpro_students where id=p_student;
  if v_school is null or not (
    private.has_school_access(
      v_school,
      array[
        'proprietor'::public.school_member_role,
        'administrator'::public.school_member_role,
        'exam_officer'::public.school_member_role,
        'head_teacher'::public.school_member_role,
        'vice_principal'::public.school_member_role,
        'registrar'::public.school_member_role
      ]::public.school_member_role[]
    )
  ) then raise exception 'Not authorized to view examination history'; end if;
  return query select e.* from public.schoolpro_external_exam_history e
    where e.school_id=v_school and e.student_id=p_student
    order by e.exam_year desc,e.exam_type,e.attempt_number;
end;
$$;

create or replace function public.schoolpro_external_exam_history_save(
  p_student uuid,
  p_exam_type text,
  p_exam_board text,
  p_exam_year integer,
  p_session text default null,
  p_attempt_number integer default 1,
  p_registration_number text default null,
  p_centre_name text default null,
  p_result_status text default 'pending',
  p_subjects jsonb default '[]'::jsonb,
  p_overall_grade text default null,
  p_certificate_reference text default null,
  p_result_released_at date default null,
  p_document_path text default null,
  p_notes text default null,
  p_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare v_school uuid; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select school_id into v_school from public.schoolpro_students where id=p_student;
  if v_school is null then raise exception 'Student not found'; end if;
  if not (
    private.has_school_access(
      v_school,
      array[
        'proprietor'::public.school_member_role,
        'administrator'::public.school_member_role,
        'exam_officer'::public.school_member_role,
        'head_teacher'::public.school_member_role,
        'vice_principal'::public.school_member_role,
        'registrar'::public.school_member_role
      ]::public.school_member_role[]
    )
  ) then raise exception 'Not authorized to manage examination history'; end if;
  if p_exam_type not in ('common_entrance','jssce','waec','neco','gce','nabteb','other')
    or p_exam_year not between 1950 and 2200
    or p_attempt_number not between 1 and 10
    or p_result_status not in ('pending','released','withheld','cancelled')
    or jsonb_typeof(coalesce(p_subjects,'[]'::jsonb)) <> 'array'
    or length(trim(coalesce(p_exam_board,'')))=0
  then raise exception 'Invalid examination history details'; end if;
  if p_document_path is not null and p_document_path not like v_school::text || '/external-exam-results/%' then
    raise exception 'Invalid examination document path'; end if;

  if p_id is null then
    insert into public.schoolpro_external_exam_history(
      school_id,student_id,exam_type,exam_board,exam_year,session,attempt_number,
      registration_number,centre_name,result_status,subjects,overall_grade,
      certificate_reference,result_released_at,document_path,notes,created_by
    ) values (
      v_school,p_student,p_exam_type,trim(p_exam_board),p_exam_year,nullif(trim(coalesce(p_session,'')),''),
      p_attempt_number,nullif(trim(coalesce(p_registration_number,'')),''),
      nullif(trim(coalesce(p_centre_name,'')),''),p_result_status,coalesce(p_subjects,'[]'::jsonb),
      nullif(trim(coalesce(p_overall_grade,'')),''),nullif(trim(coalesce(p_certificate_reference,'')),''),
      p_result_released_at,p_document_path,nullif(trim(coalesce(p_notes,'')),''),auth.uid()
    ) returning id into v_id;
  else
    update public.schoolpro_external_exam_history set
      exam_type=p_exam_type,exam_board=trim(p_exam_board),exam_year=p_exam_year,
      session=nullif(trim(coalesce(p_session,'')),''),
      attempt_number=p_attempt_number,
      registration_number=nullif(trim(coalesce(p_registration_number,'')),''),
      centre_name=nullif(trim(coalesce(p_centre_name,'')),''),
      result_status=p_result_status,subjects=coalesce(p_subjects,'[]'::jsonb),
      overall_grade=nullif(trim(coalesce(p_overall_grade,'')),''),
      certificate_reference=nullif(trim(coalesce(p_certificate_reference,'')),''),
      result_released_at=p_result_released_at,document_path=p_document_path,
      notes=nullif(trim(coalesce(p_notes,'')),''),updated_at=now()
    where id=p_id and school_id=v_school and student_id=p_student
    returning id into v_id;
    if v_id is null then raise exception 'Examination record not found'; end if;
  end if;
  return v_id;
end;
$$;

revoke all on function public.schoolpro_external_exam_history_list(uuid) from public,anon;
revoke all on function public.schoolpro_external_exam_history_save(uuid,text,text,integer,text,integer,text,text,text,jsonb,text,text,date,text,text,uuid) from public,anon;
grant execute on function public.schoolpro_external_exam_history_list(uuid) to authenticated;
grant execute on function public.schoolpro_external_exam_history_save(uuid,text,text,integer,text,integer,text,text,text,jsonb,text,text,date,text,text,uuid) to authenticated;
