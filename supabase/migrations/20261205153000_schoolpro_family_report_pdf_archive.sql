create table if not exists public.schoolpro_family_report_downloads (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
 student_id uuid not null references public.schoolpro_students(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 term text not null,
 session text not null,
 result_fingerprint text not null,
 storage_path text not null unique,
 created_at timestamptz not null default now()
);
create index if not exists schoolpro_family_report_downloads_scope_idx
 on public.schoolpro_family_report_downloads(school_id,student_id,created_at desc);
alter table public.schoolpro_family_report_downloads enable row level security;
revoke all on public.schoolpro_family_report_downloads from anon,authenticated;
grant all on public.schoolpro_family_report_downloads to service_role;
