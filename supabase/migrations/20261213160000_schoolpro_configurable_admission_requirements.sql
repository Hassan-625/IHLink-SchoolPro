-- Configurable admission requirements and applicant-specific review snapshots.
create table public.schoolpro_admission_requirement_templates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  description text,
  requirement_type text not null default 'document' check (requirement_type in ('document','screening','other')),
  is_required boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id)
);
create index schoolpro_admission_requirement_templates_school_idx
  on public.schoolpro_admission_requirement_templates(school_id, is_active, sort_order);

create table public.schoolpro_admission_requirement_checks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  application_id uuid not null references public.schoolpro_admissions(id) on delete cascade,
  template_id uuid references public.schoolpro_admission_requirement_templates(id) on delete set null,
  requirement_title text not null,
  requirement_type text not null check (requirement_type in ('document','screening','other')),
  is_required boolean not null default true,
  status text not null default 'pending' check (status in ('pending','verified','waived','rejected')),
  review_notes text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (application_id, template_id)
);
create index schoolpro_admission_requirement_checks_application_idx
  on public.schoolpro_admission_requirement_checks(school_id, application_id, status);

alter table public.schoolpro_admission_requirement_templates enable row level security;
alter table public.schoolpro_admission_requirement_checks enable row level security;

create policy "Admission leaders manage requirement templates"
on public.schoolpro_admission_requirement_templates for all to authenticated
using (private.has_school_access(school_id, array['proprietor'::public.school_member_role,'administrator'::public.school_member_role,'registrar'::public.school_member_role,'admissions_officer'::public.school_member_role]))
with check (private.has_school_access(school_id, array['proprietor'::public.school_member_role,'administrator'::public.school_member_role,'registrar'::public.school_member_role,'admissions_officer'::public.school_member_role]));

create policy "Admission leaders manage applicant requirement checks"
on public.schoolpro_admission_requirement_checks for all to authenticated
using (private.has_school_access(school_id, array['proprietor'::public.school_member_role,'administrator'::public.school_member_role,'registrar'::public.school_member_role,'admissions_officer'::public.school_member_role]))
with check (
  private.has_school_access(school_id, array['proprietor'::public.school_member_role,'administrator'::public.school_member_role,'registrar'::public.school_member_role,'admissions_officer'::public.school_member_role])
  and exists (select 1 from public.schoolpro_admissions a where a.id=application_id and a.school_id=schoolpro_admission_requirement_checks.school_id)
);

grant select, insert, update, delete on public.schoolpro_admission_requirement_templates to authenticated;
grant select, insert, update, delete on public.schoolpro_admission_requirement_checks to authenticated;\n\ncreate or replace function private.schoolpro_validate_admission_requirement_check()\nreturns trigger language plpgsql security definer set search_path = ''\nas $function$\nbegin\n  if not exists (select 1 from public.schoolpro_admissions a where a.id=new.application_id and a.school_id=new.school_id) then\n    raise exception 'Admission requirement must belong to an application in the same school';\n  end if;\n  if new.template_id is not null and not exists (select 1 from public.schoolpro_admission_requirement_templates t where t.id=new.template_id and t.school_id=new.school_id) then\n    raise exception 'Admission requirement template belongs to another school';\n  end if;\n  return new;\nend;\n$function$;\nrevoke all on function private.schoolpro_validate_admission_requirement_check() from public, anon, authenticated;\ndrop trigger if exists schoolpro_validate_admission_requirement_check on public.schoolpro_admission_requirement_checks;\ncreate trigger schoolpro_validate_admission_requirement_check before insert or update on public.schoolpro_admission_requirement_checks for each row execute function private.schoolpro_validate_admission_requirement_check();

create or replace function private.schoolpro_snapshot_admission_requirements()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  insert into public.schoolpro_admission_requirement_checks(
    school_id, application_id, template_id, requirement_title, requirement_type, is_required
  )
  select new.school_id, new.id, t.id, t.title, t.requirement_type, t.is_required
  from public.schoolpro_admission_requirement_templates t
  where t.school_id=new.school_id and t.is_active=true
  on conflict (application_id, template_id) do nothing;
  return new;
end;
$function$;
revoke all on function private.schoolpro_snapshot_admission_requirements() from public, anon, authenticated;
drop trigger if exists schoolpro_snapshot_admission_requirements on public.schoolpro_admissions;
create trigger schoolpro_snapshot_admission_requirements
after insert on public.schoolpro_admissions
for each row execute function private.schoolpro_snapshot_admission_requirements();

-- Existing applicants receive a snapshot of the school's currently active requirements.
insert into public.schoolpro_admission_requirement_checks(
  school_id, application_id, template_id, requirement_title, requirement_type, is_required
)
select a.school_id, a.id, t.id, t.title, t.requirement_type, t.is_required
from public.schoolpro_admissions a
join public.schoolpro_admission_requirement_templates t on t.school_id=a.school_id and t.is_active=true
on conflict (application_id, template_id) do nothing;

create or replace function private.schoolpro_stamp_admission_requirement_review()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  if new.status is distinct from old.status or new.review_notes is distinct from old.review_notes then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;
  if new.status='waived' and nullif(btrim(coalesce(new.review_notes,'')),'') is null then
    raise exception 'A review note is required when waiving an admission requirement';
  end if;
  return new;
end;
$function$;
revoke all on function private.schoolpro_stamp_admission_requirement_review() from public, anon, authenticated;
drop trigger if exists schoolpro_stamp_admission_requirement_review on public.schoolpro_admission_requirement_checks;
create trigger schoolpro_stamp_admission_requirement_review
before update on public.schoolpro_admission_requirement_checks
for each row execute function private.schoolpro_stamp_admission_requirement_review();

create or replace function private.schoolpro_guard_admission_requirement_completion()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_missing text;
begin
  if new.enrollment_status='enrolled' and old.enrollment_status is distinct from 'enrolled' then
    select string_agg(c.requirement_title, ', ' order by c.requirement_title)
      into v_missing
    from public.schoolpro_admission_requirement_checks c
    where c.application_id=new.id and c.school_id=new.school_id
      and c.is_required=true and c.status not in ('verified','waived');
    if v_missing is not null then
      raise exception 'Enrolment is blocked. Complete or formally waive these mandatory requirements: %', v_missing;
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function private.schoolpro_guard_admission_requirement_completion() from public, anon, authenticated;
drop trigger if exists schoolpro_guard_admission_requirement_completion on public.schoolpro_admissions;
create trigger schoolpro_guard_admission_requirement_completion
before update of enrollment_status on public.schoolpro_admissions
for each row execute function private.schoolpro_guard_admission_requirement_completion();
