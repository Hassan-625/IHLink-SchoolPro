create table if not exists public.schoolpro_finance_form_configs (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
 form_kind text not null check(form_kind in ('imprest','expense')),
 title text not null check(length(trim(title)) between 2 and 100),
 instructions text,
 fields jsonb not null default '[]'::jsonb check(jsonb_typeof(fields)='array' and jsonb_array_length(fields)<=30),
 updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(school_id,form_kind)
);
alter table public.schoolpro_imprest_requests add column if not exists custom_fields jsonb not null default '{}'::jsonb;
alter table public.schoolpro_expense_entries add column if not exists custom_fields jsonb not null default '{}'::jsonb;
alter table public.schoolpro_finance_form_configs enable row level security;
grant select,insert,update on public.schoolpro_finance_form_configs to authenticated;
drop policy if exists "SchoolPro finance form config read" on public.schoolpro_finance_form_configs;
create policy "SchoolPro finance form config read" on public.schoolpro_finance_form_configs
 for select to authenticated using(private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]));
drop policy if exists "SchoolPro finance form config manage" on public.schoolpro_finance_form_configs;
create policy "SchoolPro finance form config manage" on public.schoolpro_finance_form_configs
 for all to authenticated using(private.schoolpro_operationally_active(school_id) and private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]))
 with check(private.schoolpro_operationally_active(school_id) and updated_by=auth.uid() and private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]));
