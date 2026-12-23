-- Explicit effective graduation dates and immutable graduation audit events.
-- Historical promotions remain undated; no backfill is performed.
begin;

alter table public.schoolpro_promotions
  add column if not exists effective_graduation_date date;

create table if not exists public.schoolpro_graduation_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete restrict,
  student_id uuid not null references public.schoolpro_students(id) on delete restrict,
  promotion_id uuid not null unique references public.schoolpro_promotions(id) on delete restrict,
  source_session text not null check (source_session ~ '^[0-9]{4}/[0-9]{4}$'),
  final_class_id uuid not null references public.schoolpro_classes(id) on delete restrict,
  final_class_name text not null,
  final_arm text not null default '',
  final_section text not null,
  graduation_year integer not null check (graduation_year between 1950 and 2200),
  effective_graduation_date date not null,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz not null,
  applied_by uuid references auth.users(id) on delete set null,
  applied_at timestamptz not null,
  reason text,
  recorded_at timestamptz not null default now()
);

create index if not exists schoolpro_graduation_events_student_idx
  on public.schoolpro_graduation_events(school_id, student_id, graduation_year desc);

alter table public.schoolpro_graduation_events enable row level security;
revoke all on public.schoolpro_graduation_events from public, anon, authenticated;
grant select on public.schoolpro_graduation_events to authenticated;

create policy "Authorized school graduation event readers"
on public.schoolpro_graduation_events for select to authenticated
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

create or replace function private.schoolpro_require_graduation_date()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare v_date text;
begin
  if new.status='applied' and old.status is distinct from 'applied' and new.decision='graduated' then
    v_date := nullif(current_setting('ihlink.schoolpro_effective_graduation_date',true),'');
    if v_date is null then
      raise exception 'An explicit effective graduation date is required';
    end if;
    begin
      new.effective_graduation_date := v_date::date;
    exception when others then
      raise exception 'Enter a valid effective graduation date';
    end;
    if new.effective_graduation_date is null then
      raise exception 'An explicit effective graduation date is required';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.schoolpro_require_graduation_date() from public, anon, authenticated;

drop trigger if exists schoolpro_require_graduation_date on public.schoolpro_promotions;
create trigger schoolpro_require_graduation_date
before update of status on public.schoolpro_promotions
for each row execute function private.schoolpro_require_graduation_date();

create or replace function private.schoolpro_record_graduation_event()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare h public.schoolpro_enrollment_history;
begin
  if new.status<>'applied' or old.status='applied' or new.decision<>'graduated' then
    return new;
  end if;
  if new.effective_graduation_date is null or new.applied_at is null then
    raise exception 'Graduation date and application timestamp are required for the audit event';
  end if;
  select * into h
  from public.schoolpro_enrollment_history
  where school_id=new.school_id and student_id=new.student_id and session=new.session;
  if h.school_id is null or h.promotion_id is distinct from new.id or h.status<>'graduated' then
    raise exception 'Final graduation enrolment snapshot is missing';
  end if;
  insert into public.schoolpro_graduation_events(
    school_id,student_id,promotion_id,source_session,final_class_id,final_class_name,
    final_arm,final_section,graduation_year,effective_graduation_date,
    decided_by,decided_at,applied_by,applied_at,reason
  ) values (
    new.school_id,new.student_id,new.id,new.session,h.class_id,h.class_name,
    h.arm,h.section,h.graduation_year,new.effective_graduation_date,
    new.decided_by,new.created_at,new.applied_by,new.applied_at,new.reason
  );
  return new;
end;
$$;
revoke all on function private.schoolpro_record_graduation_event() from public, anon, authenticated;

drop trigger if exists trg_schoolpro_record_graduation_event on public.schoolpro_promotions;
create trigger trg_schoolpro_record_graduation_event
after update of status on public.schoolpro_promotions
for each row execute function private.schoolpro_record_graduation_event();

create or replace function private.schoolpro_prevent_graduation_event_mutation()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  raise exception 'Graduation audit events are append-only';
end;
$$;
revoke all on function private.schoolpro_prevent_graduation_event_mutation() from public, anon, authenticated;

drop trigger if exists schoolpro_graduation_events_immutable on public.schoolpro_graduation_events;
create trigger schoolpro_graduation_events_immutable
before update or delete on public.schoolpro_graduation_events
for each row execute function private.schoolpro_prevent_graduation_event_mutation();


-- Effective date is write-once: only the pending -> applied graduation
-- transition may set it, and an applied date can never be rewritten.
create or replace function private.schoolpro_guard_effective_graduation_date()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare v_date text;
begin
  if old.effective_graduation_date is not distinct from new.effective_graduation_date then
    return new;
  end if;
  v_date := nullif(current_setting('ihlink.schoolpro_effective_graduation_date',true),'');
  if old.status='applied'
     or old.decision<>'graduated'
     or new.status<>'applied'
     or v_date is null
     or new.effective_graduation_date is distinct from v_date::date then
    raise exception 'Effective graduation date is write-once and must be captured during authorized application';
  end if;
  return new;
end;
$$;
revoke all on function private.schoolpro_guard_effective_graduation_date() from public, anon, authenticated;
drop trigger if exists schoolpro_guard_effective_graduation_date on public.schoolpro_promotions;
create trigger schoolpro_guard_effective_graduation_date
before update of effective_graduation_date on public.schoolpro_promotions
for each row execute function private.schoolpro_guard_effective_graduation_date();

-- Five-argument overload keeps all existing callers intact. The original
-- batch RPC still performs role checks, row locking and canonical application.
create or replace function public.schoolpro_bulk_academic_action(
  p_school uuid,
  p_session text,
  p_action text,
  p_students uuid[],
  p_effective_graduation_date date
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_action<>'apply_progression' then
    if p_effective_graduation_date is not null then
      raise exception 'An effective graduation date is only accepted when applying progression decisions';
    end if;
    return private.schoolpro_bulk_academic_action(p_school,p_session,p_action,p_students);
  end if;
  if exists (
    select 1 from public.schoolpro_promotions p
    where p.school_id=p_school and p.session=p_session
      and p.status='pending' and p.decision='graduated'
      and (p_students is null or p.student_id=any(p_students))
  ) and p_effective_graduation_date is null then
    raise exception 'An explicit effective graduation date is required for selected graduation decisions';
  end if;
  perform set_config('ihlink.schoolpro_effective_graduation_date',coalesce(p_effective_graduation_date::text,''),true);
  v_result := private.schoolpro_bulk_academic_action(p_school,p_session,p_action,p_students);
  perform set_config('ihlink.schoolpro_effective_graduation_date','',true);
  return v_result;
exception when others then
  perform set_config('ihlink.schoolpro_effective_graduation_date','',true);
  raise;
end;
$$;

revoke all on function public.schoolpro_bulk_academic_action(uuid,text,text,uuid[],date) from public,anon;
grant execute on function public.schoolpro_bulk_academic_action(uuid,text,text,uuid[],date) to authenticated;

commit;
