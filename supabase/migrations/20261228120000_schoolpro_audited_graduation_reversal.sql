-- Exceptional, explicitly authorized reversal of an applied graduation.
-- The original promotion and graduation event remain immutable; this creates
-- a separate reversal event and a new active enrolment snapshot.
begin;

create table if not exists public.schoolpro_graduation_reversals (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete restrict,
  student_id uuid not null references public.schoolpro_students(id) on delete restrict,
  graduation_event_id uuid not null unique
    references public.schoolpro_graduation_events(id) on delete restrict,
  reentry_session text not null
    check (reentry_session ~ '^[0-9]{4}/[0-9]{4}$'),
  reentry_class_id uuid not null references public.schoolpro_classes(id) on delete restrict,
  reentry_class_name text not null,
  reentry_arm text not null default '',
  reentry_section text not null,
  reason text not null check (length(trim(reason)) >= 10),
  reversed_by uuid not null references auth.users(id) on delete restrict,
  reversed_at timestamptz not null default now(),
  recorded_at timestamptz not null default now()
);

create index if not exists schoolpro_graduation_reversals_student_idx
  on public.schoolpro_graduation_reversals(school_id, student_id, reversed_at desc);

alter table public.schoolpro_graduation_reversals enable row level security;
revoke all on public.schoolpro_graduation_reversals from public, anon, authenticated;
grant select on public.schoolpro_graduation_reversals to authenticated;

create policy "Authorized school graduation reversal readers"
on public.schoolpro_graduation_reversals for select to authenticated
using (
  auth.uid() is not null and (
    private.is_admin(array['super_admin'::public.user_role])
    or private.has_school_access(
      school_id,
      array[
        'proprietor'::public.school_member_role,
        'administrator'::public.school_member_role,
        'head_teacher'::public.school_member_role,
        'vice_principal'::public.school_member_role,
        'registrar'::public.school_member_role,
        'exam_officer'::public.school_member_role
      ]::public.school_member_role[]
    )
  )
);

create or replace function private.schoolpro_prevent_graduation_reversal_mutation()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  raise exception 'Graduation reversal audit events are append-only';
end;
$$;
revoke all on function private.schoolpro_prevent_graduation_reversal_mutation() from public, anon, authenticated;

drop trigger if exists schoolpro_graduation_reversals_immutable
  on public.schoolpro_graduation_reversals;
create trigger schoolpro_graduation_reversals_immutable
before update or delete on public.schoolpro_graduation_reversals
for each row execute function private.schoolpro_prevent_graduation_reversal_mutation();

create or replace function public.schoolpro_reverse_graduation(
  p_graduation_event uuid,
  p_reentry_class uuid,
  p_reentry_session text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  g public.schoolpro_graduation_events;
  s public.schoolpro_students;
  c public.schoolpro_classes;
  v_reversal uuid;
  v_start_year integer;
begin
  if auth.uid() is null or not private.is_active_account() then
    raise exception 'Authentication required';
  end if;

  select * into g
  from public.schoolpro_graduation_events
  where id=p_graduation_event
  for update;

  if g.id is null then
    raise exception 'Graduation record not found';
  end if;

  if not private.schoolpro_module_allowed(g.school_id,'students')
     or not private.schoolpro_module_allowed(g.school_id,'promotions')
     or not (
       private.is_admin(array['super_admin'::public.user_role])
       or private.has_school_access(
         g.school_id,
         array[
           'proprietor'::public.school_member_role,
           'administrator'::public.school_member_role,
           'head_teacher'::public.school_member_role,
           'vice_principal'::public.school_member_role,
           'registrar'::public.school_member_role,
        'exam_officer'::public.school_member_role
         ]::public.school_member_role[]
       )
     ) then
    raise exception 'Not authorized to reverse graduation';
  end if;

  if p_reason is null or length(trim(p_reason)) < 10 then
    raise exception 'Provide a reason of at least 10 characters';
  end if;

  if p_reentry_session is null
     or p_reentry_session !~ '^[0-9]{4}/[0-9]{4}$' then
    raise exception 'Choose a valid re-entry academic session';
  end if;
  v_start_year := split_part(p_reentry_session,'/',1)::integer;
  if split_part(p_reentry_session,'/',2)::integer <> v_start_year+1 then
    raise exception 'Academic session must span consecutive years';
  end if;

  select * into s
  from public.schoolpro_students
  where id=g.student_id and school_id=g.school_id
  for update;

  if s.id is null or s.status <> 'graduated' then
    raise exception 'Only the currently graduated student on this record can be reversed';
  end if;

  if exists (
    select 1 from public.schoolpro_graduation_reversals r
    where r.graduation_event_id=g.id
  ) then
    raise exception 'This graduation has already been reversed';
  end if;

  select * into c
  from public.schoolpro_classes
  where id=p_reentry_class and school_id=g.school_id and archived_at is null;

  if c.id is null then
    raise exception 'Choose an active class belonging to this school';
  end if;

  if exists (
    select 1 from public.schoolpro_enrollment_history eh
    where eh.school_id=g.school_id
      and eh.student_id=g.student_id
      and eh.session=p_reentry_session
  ) then
    raise exception 'An enrolment history record already exists for the selected session';
  end if;

  update public.schoolpro_students
  set status='active',
      class_id=c.id,
      class_name=concat_ws(' ',c.name,nullif(c.arm,'')),
      enrollment_session=p_reentry_session
  where id=s.id and school_id=g.school_id;

  insert into public.schoolpro_enrollment_history(
    school_id,student_id,session,class_id,class_name,arm,section,status
  ) values (
    g.school_id,g.student_id,p_reentry_session,c.id,c.name,
    coalesce(c.arm,''),coalesce(c.level,'unassigned'),'active'
  );

  insert into public.schoolpro_graduation_reversals(
    school_id,student_id,graduation_event_id,reentry_session,
    reentry_class_id,reentry_class_name,reentry_arm,reentry_section,
    reason,reversed_by
  ) values (
    g.school_id,g.student_id,g.id,p_reentry_session,c.id,c.name,
    coalesce(c.arm,''),coalesce(c.level,'unassigned'),trim(p_reason),auth.uid()
  )
  returning id into v_reversal;

  insert into public.schoolpro_audit_logs(
    school_id,actor_id,action,entity_type,entity_id,metadata
  ) values (
    g.school_id,auth.uid(),'Graduation reversed','student',g.student_id,
    jsonb_build_object(
      'reversal_id',v_reversal,
      'graduation_event_id',g.id,
      'promotion_id',g.promotion_id,
      'reentry_session',p_reentry_session,
      'reentry_class_id',c.id,
      'reason',trim(p_reason)
    )
  );

  return v_reversal;
end;
$$;

revoke all on function public.schoolpro_reverse_graduation(uuid,uuid,text,text)
  from public, anon;
grant execute on function public.schoolpro_reverse_graduation(uuid,uuid,text,text)
  to authenticated;

commit;
