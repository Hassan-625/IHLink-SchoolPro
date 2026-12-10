-- Stage 1: configurable admission serials and private birth-certificate records.
create table public.schoolpro_admission_number_settings (
  school_id uuid primary key references public.schoolpro_schools(id) on delete cascade,
  number_template text not null default '{PREFIX}/{YYYY}/{SEQ}',
  sequence_width integer not null default 4 check (sequence_width between 1 and 12),
  next_sequence bigint not null default 1 check (next_sequence > 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint schoolpro_admission_template_length check (char_length(number_template) between 1 and 100)
);

alter table public.schoolpro_admission_number_settings enable row level security;
create policy "School leaders read admission serial settings"
  on public.schoolpro_admission_number_settings for select to authenticated
  using (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]));
create policy "School leaders manage admission serial settings"
  on public.schoolpro_admission_number_settings for all to authenticated
  using (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]))
  with check (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]));
grant select, insert, update, delete on public.schoolpro_admission_number_settings to authenticated;

create or replace function public.schoolpro_save_admission_number_template(
  p_school_id uuid,
  p_template text,
  p_sequence_width integer default 4
) returns public.schoolpro_admission_number_settings
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_template text := btrim(coalesce(p_template, ''));
  v_max_existing bigint := 0;
  v_saved public.schoolpro_admission_number_settings;
  v_remainder text;
begin
  if auth.uid() is null
     or not private.has_school_access(p_school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]) then
    raise exception 'Proprietor or Administrator access is required to configure admission numbers';
  end if;
  if p_sequence_width is null or p_sequence_width < 1 or p_sequence_width > 12 then
    raise exception 'Sequence width must be between 1 and 12';
  end if;
  if char_length(v_template) < 1 or char_length(v_template) > 100 then
    raise exception 'Enter an admission-number template between 1 and 100 characters';
  end if;
  if (length(v_template) - length(replace(v_template, '{SEQ}', ''))) / 5 <> 1 then
    raise exception 'The template must contain {SEQ} exactly once';
  end if;
  v_remainder := replace(replace(replace(v_template, '{SEQ}', ''), '{YYYY}', ''), '{YY}', '');
  if position('{' in v_remainder) > 0 or position('}' in v_remainder) > 0 then
    raise exception 'Only {PREFIX}, {YYYY}, {YY} and {SEQ} placeholders are supported';
  end if;
  if (length(v_template) - length(replace(v_template, '{YYYY}', ''))) / 6 > 1
     or (length(v_template) - length(replace(v_template, '{YY}', ''))) / 4 > 1 then
    raise exception 'Use a year placeholder no more than once';
  end if;
  select coalesce(max(((regexp_match(admission_number, '([0-9]+)$'))[1])::bigint), 0)
    into v_max_existing
  from public.schoolpro_students
  where school_id = p_school_id
    and admission_number ~ '[0-9]+$'
    and length((regexp_match(admission_number, '([0-9]+)$'))[1]) < 18;
  insert into public.schoolpro_admission_number_settings
    (school_id, number_template, sequence_width, next_sequence, updated_by, updated_at)
  values
    (p_school_id, v_template, p_sequence_width, greatest(v_max_existing + 1, 1), auth.uid(), now())
  on conflict (school_id) do update
    set number_template = excluded.number_template,
        sequence_width = excluded.sequence_width,
        next_sequence = greatest(public.schoolpro_admission_number_settings.next_sequence, excluded.next_sequence),
        updated_by = auth.uid(),
        updated_at = now()
  returning * into v_saved;
  return v_saved;
end;
$function$;

create or replace function public.schoolpro_generate_admission_number(p_school_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_settings public.schoolpro_admission_number_settings;
  v_sequence bigint;
  v_prefix text;
  v_result text;
begin
  if auth.uid() is null
     or not private.has_school_access(p_school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]) then
    raise exception 'Proprietor or Administrator access is required to generate admission numbers';
  end if;
  select * into v_settings
  from public.schoolpro_admission_number_settings
  where school_id = p_school_id
  for update;
  if not found then
    raise exception 'Configure the school admission-number template first';
  end if;
  v_sequence := v_settings.next_sequence;
  update public.schoolpro_admission_number_settings
    set next_sequence = next_sequence + 1, updated_at = now()
    where school_id = p_school_id;
  v_prefix := coalesce((select name from public.schoolpro_schools where id = p_school_id), 'SCHOOL');
  v_result := replace(v_settings.number_template, '{PREFIX}', upper(regexp_replace(v_prefix, '[^A-Za-z0-9]+', '', 'g')));
  v_result := replace(v_result, '{YYYY}', to_char(current_date, 'YYYY'));
  v_result := replace(v_result, '{YY}', to_char(current_date, 'YY'));
  v_result := replace(v_result, '{SEQ}', case when length(v_sequence::text) > v_settings.sequence_width then v_sequence::text else lpad(v_sequence::text, v_settings.sequence_width, '0') end);
  return v_result;
end;
$function$;

create or replace function private.schoolpro_assign_admission_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing_max bigint;
  v_new_sequence bigint;
begin
  if nullif(btrim(new.admission_number), '') is null then
    new.admission_number := public.schoolpro_generate_admission_number(new.school_id);
  else
    if new.admission_number ~ '[0-9]+
    from public.schoolpro_students
    where school_id = new.school_id
      and admission_number ~ '[0-9]+$'
      and length((regexp_match(admission_number, '([0-9]+)$'))[1]) < 18;
    update public.schoolpro_admission_number_settings
      set next_sequence = greatest(next_sequence, v_existing_max + 1, coalesce(v_new_sequence, 0) + 1), updated_at = now()
      where school_id = new.school_id;
  end if;
  return new;
end;
$function$;

revoke all on function private.schoolpro_assign_admission_number() from public, anon, authenticated;
drop trigger if exists schoolpro_assign_admission_number on public.schoolpro_students;
create trigger schoolpro_assign_admission_number
before insert on public.schoolpro_students
for each row execute function private.schoolpro_assign_admission_number();

revoke all on function public.schoolpro_save_admission_number_template(uuid, text, integer) from public, anon;
grant execute on function public.schoolpro_save_admission_number_template(uuid, text, integer) to authenticated;
revoke all on function public.schoolpro_generate_admission_number(uuid) from public, anon;
grant execute on function public.schoolpro_generate_admission_number(uuid) to authenticated;

create table public.schoolpro_student_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  document_type text not null check (document_type in ('birth_certificate')),
  file_name text not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  file_size bigint not null check (file_size > 0 and file_size <= 10485760),
  uploaded_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (student_id, document_type)
);

create index schoolpro_student_documents_school_student_idx
  on public.schoolpro_student_documents (school_id, student_id);

create or replace function private.schoolpro_validate_student_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (
    select 1 from public.schoolpro_students s
    where s.id = new.student_id and s.school_id = new.school_id
  ) then
    raise exception 'Student document must belong to a student in the selected school';
  end if;
  if new.uploaded_by is distinct from auth.uid() then
    raise exception 'Document uploader must be the signed-in user';
  end if;
  if not private.has_school_access(new.school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]) then
    raise exception 'Proprietor or Administrator access is required to upload birth certificates';
  end if;
  return new;
end;
$function$;

revoke all on function private.schoolpro_validate_student_document() from public, anon, authenticated;
create trigger schoolpro_validate_student_document
before insert or update on public.schoolpro_student_documents
for each row execute function private.schoolpro_validate_student_document();

alter table public.schoolpro_student_documents enable row level security;
create policy "School leaders manage student identity documents"
  on public.schoolpro_student_documents for all to authenticated
  using (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]))
  with check (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]));
grant select, insert, update, delete on public.schoolpro_student_documents to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('schoolpro-student-documents', 'schoolpro-student-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "School leaders upload student identity documents" on storage.objects;
create policy "School leaders upload student identity documents"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders read student identity documents" on storage.objects;
create policy "School leaders read student identity documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders update student identity documents" on storage.objects;
create policy "School leaders update student identity documents"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders delete student identity documents" on storage.objects;
create policy "School leaders delete student identity documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
 and length((regexp_match(new.admission_number, '([0-9]+)
    from public.schoolpro_students
    where school_id = new.school_id
      and admission_number ~ '[0-9]+$'
      and length((regexp_match(admission_number, '([0-9]+)$'))[1]) < 18;
    update public.schoolpro_admission_number_settings
      set next_sequence = greatest(next_sequence, v_existing_max + 1), updated_at = now()
      where school_id = new.school_id;
  end if;
  return new;
end;
$function$;

revoke all on function private.schoolpro_assign_admission_number() from public, anon, authenticated;
drop trigger if exists schoolpro_assign_admission_number on public.schoolpro_students;
create trigger schoolpro_assign_admission_number
before insert on public.schoolpro_students
for each row execute function private.schoolpro_assign_admission_number();

revoke all on function public.schoolpro_save_admission_number_template(uuid, text, integer) from public, anon;
grant execute on function public.schoolpro_save_admission_number_template(uuid, text, integer) to authenticated;
revoke all on function public.schoolpro_generate_admission_number(uuid) from public, anon;
grant execute on function public.schoolpro_generate_admission_number(uuid) to authenticated;

create table public.schoolpro_student_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  document_type text not null check (document_type in ('birth_certificate')),
  file_name text not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  file_size bigint not null check (file_size > 0 and file_size <= 10485760),
  uploaded_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (student_id, document_type)
);

create index schoolpro_student_documents_school_student_idx
  on public.schoolpro_student_documents (school_id, student_id);

create or replace function private.schoolpro_validate_student_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (
    select 1 from public.schoolpro_students s
    where s.id = new.student_id and s.school_id = new.school_id
  ) then
    raise exception 'Student document must belong to a student in the selected school';
  end if;
  if new.uploaded_by is distinct from auth.uid() then
    raise exception 'Document uploader must be the signed-in user';
  end if;
  if not private.has_school_access(new.school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]) then
    raise exception 'Proprietor or Administrator access is required to upload birth certificates';
  end if;
  return new;
end;
$function$;

revoke all on function private.schoolpro_validate_student_document() from public, anon, authenticated;
create trigger schoolpro_validate_student_document
before insert or update on public.schoolpro_student_documents
for each row execute function private.schoolpro_validate_student_document();

alter table public.schoolpro_student_documents enable row level security;
create policy "School leaders manage student identity documents"
  on public.schoolpro_student_documents for all to authenticated
  using (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]))
  with check (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]));
grant select, insert, update, delete on public.schoolpro_student_documents to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('schoolpro-student-documents', 'schoolpro-student-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "School leaders upload student identity documents" on storage.objects;
create policy "School leaders upload student identity documents"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders read student identity documents" on storage.objects;
create policy "School leaders read student identity documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders update student identity documents" on storage.objects;
create policy "School leaders update student identity documents"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders delete student identity documents" on storage.objects;
create policy "School leaders delete student identity documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
))[1]) < 18 then
      v_new_sequence := ((regexp_match(new.admission_number, '([0-9]+)
    from public.schoolpro_students
    where school_id = new.school_id
      and admission_number ~ '[0-9]+$'
      and length((regexp_match(admission_number, '([0-9]+)$'))[1]) < 18;
    update public.schoolpro_admission_number_settings
      set next_sequence = greatest(next_sequence, v_existing_max + 1), updated_at = now()
      where school_id = new.school_id;
  end if;
  return new;
end;
$function$;

revoke all on function private.schoolpro_assign_admission_number() from public, anon, authenticated;
drop trigger if exists schoolpro_assign_admission_number on public.schoolpro_students;
create trigger schoolpro_assign_admission_number
before insert on public.schoolpro_students
for each row execute function private.schoolpro_assign_admission_number();

revoke all on function public.schoolpro_save_admission_number_template(uuid, text, integer) from public, anon;
grant execute on function public.schoolpro_save_admission_number_template(uuid, text, integer) to authenticated;
revoke all on function public.schoolpro_generate_admission_number(uuid) from public, anon;
grant execute on function public.schoolpro_generate_admission_number(uuid) to authenticated;

create table public.schoolpro_student_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  document_type text not null check (document_type in ('birth_certificate')),
  file_name text not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  file_size bigint not null check (file_size > 0 and file_size <= 10485760),
  uploaded_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (student_id, document_type)
);

create index schoolpro_student_documents_school_student_idx
  on public.schoolpro_student_documents (school_id, student_id);

create or replace function private.schoolpro_validate_student_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (
    select 1 from public.schoolpro_students s
    where s.id = new.student_id and s.school_id = new.school_id
  ) then
    raise exception 'Student document must belong to a student in the selected school';
  end if;
  if new.uploaded_by is distinct from auth.uid() then
    raise exception 'Document uploader must be the signed-in user';
  end if;
  if not private.has_school_access(new.school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]) then
    raise exception 'Proprietor or Administrator access is required to upload birth certificates';
  end if;
  return new;
end;
$function$;

revoke all on function private.schoolpro_validate_student_document() from public, anon, authenticated;
create trigger schoolpro_validate_student_document
before insert or update on public.schoolpro_student_documents
for each row execute function private.schoolpro_validate_student_document();

alter table public.schoolpro_student_documents enable row level security;
create policy "School leaders manage student identity documents"
  on public.schoolpro_student_documents for all to authenticated
  using (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]))
  with check (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]));
grant select, insert, update, delete on public.schoolpro_student_documents to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('schoolpro-student-documents', 'schoolpro-student-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "School leaders upload student identity documents" on storage.objects;
create policy "School leaders upload student identity documents"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders read student identity documents" on storage.objects;
create policy "School leaders read student identity documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders update student identity documents" on storage.objects;
create policy "School leaders update student identity documents"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders delete student identity documents" on storage.objects;
create policy "School leaders delete student identity documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
))[1])::bigint;
    end if;
    select coalesce(max(((regexp_match(admission_number, '([0-9]+)
    from public.schoolpro_students
    where school_id = new.school_id
      and admission_number ~ '[0-9]+$'
      and length((regexp_match(admission_number, '([0-9]+)$'))[1]) < 18;
    update public.schoolpro_admission_number_settings
      set next_sequence = greatest(next_sequence, v_existing_max + 1), updated_at = now()
      where school_id = new.school_id;
  end if;
  return new;
end;
$function$;

revoke all on function private.schoolpro_assign_admission_number() from public, anon, authenticated;
drop trigger if exists schoolpro_assign_admission_number on public.schoolpro_students;
create trigger schoolpro_assign_admission_number
before insert on public.schoolpro_students
for each row execute function private.schoolpro_assign_admission_number();

revoke all on function public.schoolpro_save_admission_number_template(uuid, text, integer) from public, anon;
grant execute on function public.schoolpro_save_admission_number_template(uuid, text, integer) to authenticated;
revoke all on function public.schoolpro_generate_admission_number(uuid) from public, anon;
grant execute on function public.schoolpro_generate_admission_number(uuid) to authenticated;

create table public.schoolpro_student_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  document_type text not null check (document_type in ('birth_certificate')),
  file_name text not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  file_size bigint not null check (file_size > 0 and file_size <= 10485760),
  uploaded_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (student_id, document_type)
);

create index schoolpro_student_documents_school_student_idx
  on public.schoolpro_student_documents (school_id, student_id);

create or replace function private.schoolpro_validate_student_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (
    select 1 from public.schoolpro_students s
    where s.id = new.student_id and s.school_id = new.school_id
  ) then
    raise exception 'Student document must belong to a student in the selected school';
  end if;
  if new.uploaded_by is distinct from auth.uid() then
    raise exception 'Document uploader must be the signed-in user';
  end if;
  if not private.has_school_access(new.school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]) then
    raise exception 'Proprietor or Administrator access is required to upload birth certificates';
  end if;
  return new;
end;
$function$;

revoke all on function private.schoolpro_validate_student_document() from public, anon, authenticated;
create trigger schoolpro_validate_student_document
before insert or update on public.schoolpro_student_documents
for each row execute function private.schoolpro_validate_student_document();

alter table public.schoolpro_student_documents enable row level security;
create policy "School leaders manage student identity documents"
  on public.schoolpro_student_documents for all to authenticated
  using (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]))
  with check (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]));
grant select, insert, update, delete on public.schoolpro_student_documents to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('schoolpro-student-documents', 'schoolpro-student-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "School leaders upload student identity documents" on storage.objects;
create policy "School leaders upload student identity documents"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders read student identity documents" on storage.objects;
create policy "School leaders read student identity documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders update student identity documents" on storage.objects;
create policy "School leaders update student identity documents"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders delete student identity documents" on storage.objects;
create policy "School leaders delete student identity documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
))[1])::bigint), 0)
      into v_existing_max
    from public.schoolpro_students
    where school_id = new.school_id
      and admission_number ~ '[0-9]+$'
      and length((regexp_match(admission_number, '([0-9]+)$'))[1]) < 18;
    update public.schoolpro_admission_number_settings
      set next_sequence = greatest(next_sequence, v_existing_max + 1), updated_at = now()
      where school_id = new.school_id;
  end if;
  return new;
end;
$function$;

revoke all on function private.schoolpro_assign_admission_number() from public, anon, authenticated;
drop trigger if exists schoolpro_assign_admission_number on public.schoolpro_students;
create trigger schoolpro_assign_admission_number
before insert on public.schoolpro_students
for each row execute function private.schoolpro_assign_admission_number();

revoke all on function public.schoolpro_save_admission_number_template(uuid, text, integer) from public, anon;
grant execute on function public.schoolpro_save_admission_number_template(uuid, text, integer) to authenticated;
revoke all on function public.schoolpro_generate_admission_number(uuid) from public, anon;
grant execute on function public.schoolpro_generate_admission_number(uuid) to authenticated;

create table public.schoolpro_student_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  document_type text not null check (document_type in ('birth_certificate')),
  file_name text not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  file_size bigint not null check (file_size > 0 and file_size <= 10485760),
  uploaded_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (student_id, document_type)
);

create index schoolpro_student_documents_school_student_idx
  on public.schoolpro_student_documents (school_id, student_id);

create or replace function private.schoolpro_validate_student_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (
    select 1 from public.schoolpro_students s
    where s.id = new.student_id and s.school_id = new.school_id
  ) then
    raise exception 'Student document must belong to a student in the selected school';
  end if;
  if new.uploaded_by is distinct from auth.uid() then
    raise exception 'Document uploader must be the signed-in user';
  end if;
  if not private.has_school_access(new.school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]) then
    raise exception 'Proprietor or Administrator access is required to upload birth certificates';
  end if;
  return new;
end;
$function$;

revoke all on function private.schoolpro_validate_student_document() from public, anon, authenticated;
create trigger schoolpro_validate_student_document
before insert or update on public.schoolpro_student_documents
for each row execute function private.schoolpro_validate_student_document();

alter table public.schoolpro_student_documents enable row level security;
create policy "School leaders manage student identity documents"
  on public.schoolpro_student_documents for all to authenticated
  using (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]))
  with check (private.has_school_access(school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]));
grant select, insert, update, delete on public.schoolpro_student_documents to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('schoolpro-student-documents', 'schoolpro-student-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "School leaders upload student identity documents" on storage.objects;
create policy "School leaders upload student identity documents"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders read student identity documents" on storage.objects;
create policy "School leaders read student identity documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders update student identity documents" on storage.objects;
create policy "School leaders update student identity documents"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "School leaders delete student identity documents" on storage.objects;
create policy "School leaders delete student identity documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'schoolpro-student-documents'
    and public.schoolpro_member_can_manage(((storage.foldername(name))[1])::uuid)
  );
