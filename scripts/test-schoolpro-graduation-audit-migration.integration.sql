-- Regression contract for the explicit-date graduation lifecycle migration.
-- Run against a disposable Supabase database after applying the migration.
-- These checks are intentionally structural and do not fabricate school records.
do $$
declare
  v_col boolean;
  v_table boolean;
  v_trigger boolean;
  v_rpc boolean;
  v_policy boolean;
  v_immutable boolean;
  v_date_guard boolean;
begin
  select exists(select 1 from information_schema.columns
    where table_schema='public' and table_name='schoolpro_promotions'
      and column_name='effective_graduation_date' and data_type='date') into v_col;
  if not v_col then raise exception 'Missing explicit effective graduation date'; end if;

  select to_regclass('public.schoolpro_graduation_events') is not null into v_table;
  if not v_table then raise exception 'Missing append-only graduation event table'; end if;

  select exists(select 1 from pg_trigger
    where tgrelid='public.schoolpro_promotions'::regclass
      and tgname='trg_schoolpro_record_graduation_event' and not tgisinternal) into v_trigger;
  if not v_trigger then raise exception 'Missing transactional graduation event trigger'; end if;

  select exists(select 1 from pg_trigger
    where tgrelid='public.schoolpro_graduation_events'::regclass
      and tgname='schoolpro_graduation_events_immutable' and not tgisinternal) into v_immutable;
  if not v_immutable then raise exception 'Missing append-only audit mutation guard'; end if;

  select exists(select 1 from pg_trigger
    where tgrelid='public.schoolpro_promotions'::regclass
      and tgname='schoolpro_guard_effective_graduation_date' and not tgisinternal) into v_date_guard;
  if not v_date_guard then raise exception 'Missing write-once effective date guard'; end if;

  select exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='schoolpro_bulk_academic_action'
      and pg_get_function_identity_arguments(p.oid) like '%date%') into v_rpc;
  if not v_rpc then raise exception 'Missing date-aware bulk RPC overload'; end if;

  select exists(select 1 from pg_policies
    where schemaname='public' and tablename='schoolpro_graduation_events'
      and policyname='Authorized school graduation event readers') into v_policy;
  if not v_policy then raise exception 'Missing tenant-scoped event read policy'; end if;


  -- PostgreSQL runs same-event triggers alphabetically. The archive trigger
  -- must materialize the final class snapshot before the immutable event writer.
  if not exists (
    select 1
    from pg_trigger archive_t
    join pg_trigger audit_t on audit_t.tgrelid=archive_t.tgrelid
    where archive_t.tgrelid='public.schoolpro_promotions'::regclass
      and archive_t.tgname='schoolpro_archive_applied_progression'
      and audit_t.tgname='trg_schoolpro_record_graduation_event'
      and archive_t.tgname < audit_t.tgname
  ) then
    raise exception 'Graduation audit trigger must run after the final enrolment archive trigger';
  end if;

  -- Ensure the event writer uses the immutable archived snapshot and captures
  -- the explicitly supplied date, rather than deriving a date from applied_at.
  if position('schoolpro_enrollment_history' in pg_get_functiondef(
       'private.schoolpro_record_graduation_event()'::regprocedure))=0
     or position('effective_graduation_date' in pg_get_functiondef(
       'private.schoolpro_record_graduation_event()'::regprocedure))=0 then
    raise exception 'Graduation event writer is not bound to the archived snapshot and explicit date';
  end if;

  if position('ihlink.schoolpro_effective_graduation_date' in pg_get_functiondef(
       'private.schoolpro_require_graduation_date()'::regprocedure))=0 then
    raise exception 'Graduation application does not require the transaction-scoped explicit date';
  end if;

  if has_table_privilege('authenticated','public.schoolpro_graduation_events','INSERT')
    or has_table_privilege('authenticated','public.schoolpro_graduation_events','UPDATE')
    or has_table_privilege('authenticated','public.schoolpro_graduation_events','DELETE') then
    raise exception 'Authenticated clients must not mutate graduation audit events';
  end if;
end;
$$;


-- Runtime guard tests use isolated temporary rows. They exercise the actual
-- trigger functions without inserting synthetic school/student records.
do $$
declare
  v_rejected boolean := false;
  v_saved_date date;
begin
  create temporary table graduation_guard_fixture (
    id integer primary key,
    status text not null,
    decision text not null,
    effective_graduation_date date
  ) on commit drop;

  create trigger fixture_require_date
    before update of status on graduation_guard_fixture
    for each row execute function private.schoolpro_require_graduation_date();
  create trigger fixture_guard_date
    before update of effective_graduation_date on graduation_guard_fixture
    for each row execute function private.schoolpro_guard_effective_graduation_date();

  insert into graduation_guard_fixture values (1,'pending','graduated',null);

  begin
    update graduation_guard_fixture set status='applied' where id=1;
  exception when others then
    v_rejected := position('explicit effective graduation date is required' in lower(sqlerrm)) > 0;
  end;
  if not v_rejected then
    raise exception 'Graduation application without an explicit date was not rejected';
  end if;

  perform set_config('ihlink.schoolpro_effective_graduation_date','2026-07-31',true);
  update graduation_guard_fixture set status='applied' where id=1;
  select effective_graduation_date into v_saved_date
    from graduation_guard_fixture where id=1;
  if v_saved_date is distinct from date '2026-07-31' then
    raise exception 'Explicit effective graduation date was not persisted';
  end if;

  v_rejected := false;
  begin
    update graduation_guard_fixture
      set effective_graduation_date=date '2026-08-01' where id=1;
  exception when others then
    v_rejected := position('write-once' in lower(sqlerrm)) > 0;
  end;
  if not v_rejected then
    raise exception 'Applied graduation date was not protected against rewriting';
  end if;

  perform set_config('ihlink.schoolpro_effective_graduation_date','',true);
end;
$$;

do $$
declare
  v_rejected boolean := false;
begin
  create temporary table graduation_event_immutability_fixture (id integer primary key)
    on commit drop;
  create trigger fixture_events_immutable
    before update or delete on graduation_event_immutability_fixture
    for each row execute function private.schoolpro_prevent_graduation_event_mutation();
  insert into graduation_event_immutability_fixture values (1);

  begin
    update graduation_event_immutability_fixture set id=2 where id=1;
  exception when others then
    v_rejected := position('append-only' in lower(sqlerrm)) > 0;
  end;
  if not v_rejected then
    raise exception 'Graduation event update was not rejected';
  end if;

  v_rejected := false;
  begin
    delete from graduation_event_immutability_fixture where id=1;
  exception when others then
    v_rejected := position('append-only' in lower(sqlerrm)) > 0;
  end;
  if not v_rejected then
    raise exception 'Graduation event deletion was not rejected';
  end if;
end;
$$;
