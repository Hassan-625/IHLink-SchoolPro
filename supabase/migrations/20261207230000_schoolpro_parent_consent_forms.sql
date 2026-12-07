create table if not exists public.schoolpro_parent_consent_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  title text not null,
  category text not null default 'general' check (category in ('trip','medical','media','activity','general')),
  description text not null,
  response_due_at timestamptz,
  status text not null default 'open' check (status in ('open','closed')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schoolpro_parent_consent_title_length check (char_length(trim(title)) between 4 and 160),
  constraint schoolpro_parent_consent_description_length check (char_length(trim(description)) between 10 and 4000)
);
create index if not exists schoolpro_parent_consent_requests_student_idx
  on public.schoolpro_parent_consent_requests(school_id,student_id,status,created_at desc);

create table if not exists public.schoolpro_parent_consent_responses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  request_id uuid not null references public.schoolpro_parent_consent_requests(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  guardian_user_id uuid not null references auth.users(id) on delete cascade,
  decision text not null check (decision in ('consented','declined')),
  note text,
  responded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(request_id,guardian_user_id),
  constraint schoolpro_parent_consent_note_length check (note is null or char_length(note) <= 2000)
);
create index if not exists schoolpro_parent_consent_responses_school_request_idx
  on public.schoolpro_parent_consent_responses(school_id,request_id,responded_at desc);

alter table public.schoolpro_parent_consent_requests enable row level security;
alter table public.schoolpro_parent_consent_responses enable row level security;
grant select,insert,update on public.schoolpro_parent_consent_requests to authenticated;
grant select,insert,update on public.schoolpro_parent_consent_responses to authenticated;
revoke update on public.schoolpro_parent_consent_responses from authenticated;
grant update(decision,note,responded_at,updated_at) on public.schoolpro_parent_consent_responses to authenticated;

create policy "parent consent request linked family read"
on public.schoolpro_parent_consent_requests for select to authenticated using (
  coalesce(private.is_active_account(),false)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_consent_requests.school_id
      and g.student_id=schoolpro_parent_consent_requests.student_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
);

create policy "school staff manage parent consent requests"
on public.schoolpro_parent_consent_requests for all to authenticated using (
  coalesce(private.is_active_account(),false)
  and private.schoolpro_module_allowed(school_id,'parents')
) with check (
  coalesce(private.is_active_account(),false)
  and private.schoolpro_module_allowed(school_id,'parents')
);

create policy "parent consent response own read"
on public.schoolpro_parent_consent_responses for select to authenticated using (
  guardian_user_id=auth.uid()
  and coalesce(private.is_active_account(),false)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_consent_responses.school_id
      and g.student_id=schoolpro_parent_consent_responses.student_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
);

create policy "school staff read parent consent responses"
on public.schoolpro_parent_consent_responses for select to authenticated using (
  coalesce(private.is_active_account(),false)
  and private.schoolpro_module_allowed(school_id,'parents')
);

create policy "parent consent response create own"
on public.schoolpro_parent_consent_responses for insert to authenticated with check (
  guardian_user_id=auth.uid()
  and coalesce(private.is_active_account(),false)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_consent_responses.school_id
      and g.student_id=schoolpro_parent_consent_responses.student_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
  and exists (
    select 1 from public.schoolpro_parent_consent_requests r
    where r.id=schoolpro_parent_consent_responses.request_id
      and r.school_id=schoolpro_parent_consent_responses.school_id
      and r.student_id=schoolpro_parent_consent_responses.student_id
      and r.status='open'
  )
);

create policy "parent consent response update own"
on public.schoolpro_parent_consent_responses for update to authenticated using (
  guardian_user_id=auth.uid()
  and coalesce(private.is_active_account(),false)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_consent_responses.school_id
      and g.student_id=schoolpro_parent_consent_responses.student_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
  and exists (
    select 1 from public.schoolpro_parent_consent_requests r
    where r.id=schoolpro_parent_consent_responses.request_id
      and r.school_id=schoolpro_parent_consent_responses.school_id
      and r.student_id=schoolpro_parent_consent_responses.student_id
      and r.status='open'
  )
) with check (
  guardian_user_id=auth.uid()
  and coalesce(private.is_active_account(),false)
  and exists (
    select 1 from public.schoolpro_guardian_links g
    where g.school_id=schoolpro_parent_consent_responses.school_id
      and g.student_id=schoolpro_parent_consent_responses.student_id
      and g.guardian_user_id=auth.uid() and g.status='active'
  )
  and exists (
    select 1 from public.schoolpro_parent_consent_requests r
    where r.id=schoolpro_parent_consent_responses.request_id
      and r.school_id=schoolpro_parent_consent_responses.school_id
      and r.student_id=schoolpro_parent_consent_responses.student_id
      and r.status='open'
  )
);
