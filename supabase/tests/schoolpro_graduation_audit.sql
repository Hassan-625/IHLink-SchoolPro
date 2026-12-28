-- Disposable end-to-end regression for the explicit-date graduation lifecycle.
-- CI runs this after restoring the schema-only baseline and applying migrations.
-- All synthetic auth, school, student, promotion, archive and event rows are rolled back.

do $structure$
declare
  v_col boolean;
begin
  select exists(select 1 from information_schema.columns
    where table_schema='public' and table_name='schoolpro_promotions'
      and column_name='effective_graduation_date' and data_type='date') into v_col;
  if not v_col then raise exception 'Missing explicit effective graduation date'; end if;
  if to_regclass('public.schoolpro_graduation_events') is null then
    raise exception 'Missing append-only graduation event table';
  end if;
  if to_regclass('public.schoolpro_graduation_reversals') is null then
    raise exception 'Missing append-only graduation reversal table';
  end if;
  if to_regprocedure('public.schoolpro_reverse_graduation(uuid,uuid,text,text)') is null then
    raise exception 'Missing separately authorized graduation reversal RPC';
  end if;
  if position('exam_officer' in pg_get_functiondef(
       'public.schoolpro_reverse_graduation(uuid,uuid,text,text)'::regprocedure))=0 then
    raise exception 'Exam officers must be authorized by the graduation reversal RPC';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public'
    and tablename='schoolpro_graduation_reversals'
    and policyname='Authorized school graduation reversal readers'
    and position('exam_officer' in coalesce(qual,''))>0) then
    raise exception 'Exam officers must be able to read graduation reversal audit events';
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.schoolpro_graduation_reversals'::regclass
    and tgname='schoolpro_graduation_reversals_immutable' and not tgisinternal) then
    raise exception 'Missing append-only graduation reversal guard';
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.schoolpro_promotions'::regclass
    and tgname='trg_schoolpro_record_graduation_event' and not tgisinternal) then
    raise exception 'Missing transactional graduation event trigger';
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.schoolpro_graduation_events'::regclass
    and tgname='schoolpro_graduation_events_immutable' and not tgisinternal) then
    raise exception 'Missing append-only audit mutation guard';
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.schoolpro_promotions'::regclass
    and tgname='schoolpro_guard_effective_graduation_date' and not tgisinternal) then
    raise exception 'Missing write-once effective date guard';
  end if;
  if (select count(*) from pg_constraint c
      join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
      where c.conrelid='public.schoolpro_graduation_events'::regclass
        and c.contype='f' and c.confrelid='auth.users'::regclass
        and a.attname in ('decided_by','applied_by') and c.confdeltype='r') <> 2 then
    raise exception 'Graduation audit actor references must use ON DELETE RESTRICT to preserve immutable events';
  end if;
  if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='schoolpro_bulk_academic_action'
      and pg_get_function_identity_arguments(p.oid) like '%date%') then
    raise exception 'Missing date-aware bulk RPC overload';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public'
    and tablename='schoolpro_graduation_events'
    and policyname='Authorized school graduation event readers') then
    raise exception 'Missing tenant-scoped event read policy';
  end if;
  if not exists (
    select 1 from pg_trigger archive_t
    join pg_trigger audit_t on audit_t.tgrelid=archive_t.tgrelid
    where archive_t.tgrelid='public.schoolpro_promotions'::regclass
      and archive_t.tgname='schoolpro_archive_applied_progression'
      and audit_t.tgname='trg_schoolpro_record_graduation_event'
      and archive_t.tgname < audit_t.tgname
  ) then
    raise exception 'Graduation audit trigger must run after the final enrolment archive trigger';
  end if;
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
$structure$;

begin;

-- A real owner identity and active subscription satisfy the same access checks
-- used by create_schoolpro_progression() and apply_schoolpro_promotion().
insert into auth.users(id,email)
values ('11111111-1111-4111-8111-111111111111','graduation-regression@example.invalid');
insert into public.profiles(id,email,role,status)
values ('11111111-1111-4111-8111-111111111111','graduation-regression@example.invalid','customer','active');
insert into auth.users(id,email)
values ('22222222-2222-4222-8222-222222222222','graduation-outsider@example.invalid');
insert into public.profiles(id,email,role,status)
values ('22222222-2222-4222-8222-222222222222','graduation-outsider@example.invalid','customer','active');
insert into public.schoolpro_schools(id,owner_id,name,code,status)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        '11111111-1111-4111-8111-111111111111',
        'Graduation Regression School','GRAD-REGRESSION','active');
insert into public.schoolpro_subscriptions(school_id,tier,billing_cycle,amount,status)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','starter','annual',0,'active');

insert into public.schoolpro_classes(id,school_id,name,arm,level)
values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','SS3','A','senior_secondary');

insert into public.schoolpro_students(
  id,school_id,admission_number,first_name,last_name,class_name,class_id,status,enrollment_session
) values
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'GRAD-TEST-001','Ada','Graduate','SS3 A','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','active',null),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'GRAD-TEST-002','Bea','MissingDate','SS3 A','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','active',null),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc3','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'GRAD-TEST-003','Cy','Atomicity','SS3 A','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','active',null);

-- The canonical batch resolver uses session enrolment history once a school
-- has any history rows, so seed each test pupil's current source-session row.
insert into public.schoolpro_enrollment_history(
  school_id,student_id,session,class_id,class_name,arm,section,status
) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cccccccc-cccc-4ccc-8ccc-ccccccccccc1','2025/2026','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','SS3','A','senior_secondary','active'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cccccccc-cccc-4ccc-8ccc-ccccccccccc2','2025/2026','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','SS3','A','senior_secondary','active'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cccccccc-cccc-4ccc-8ccc-ccccccccccc3','2025/2026','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','SS3','A','senior_secondary','active');

select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);

do $lifecycle$
declare
  v_promotion uuid;
  v_result jsonb;
  v_rejected boolean := false;
  v_event_id uuid;
  v_reversal_id uuid;
begin
  -- Use the canonical decision creator, then the date-aware public bulk RPC.
  v_promotion := public.create_schoolpro_progression(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1','2025/2026','graduated',null,
    'End-of-year graduation regression'
  );
  v_result := public.schoolpro_bulk_academic_action(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2025/2026','apply_progression',
    array['cccccccc-cccc-4ccc-8ccc-ccccccccccc1'::uuid],date '2026-07-31'
  );
  if coalesce((v_result->>'processed')::integer,0) <> 1 then
    raise exception 'Canonical apply path did not process the graduation: %',v_result;
  end if;
  if not exists(select 1 from public.schoolpro_students
    where id='cccccccc-cccc-4ccc-8ccc-ccccccccccc1' and status='graduated') then
    raise exception 'Canonical apply path did not graduate the student';
  end if;
  if not exists(select 1 from public.schoolpro_promotions
    where id=v_promotion and status='applied'
      and effective_graduation_date=date '2026-07-31'
      and applied_by='11111111-1111-4111-8111-111111111111') then
    raise exception 'Applied promotion is missing its explicit effective date or actor';
  end if;
  if not exists(select 1 from public.schoolpro_enrollment_history
    where school_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      and student_id='cccccccc-cccc-4ccc-8ccc-ccccccccccc1'
      and session='2025/2026' and class_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
      and class_name='SS3' and arm='A' and section='senior_secondary'
      and status='graduated' and graduation_year=2026 and promotion_id=v_promotion) then
    raise exception 'Final graduation enrolment snapshot was not archived';
  end if;
  select id into v_event_id from public.schoolpro_graduation_events
    where promotion_id=v_promotion;
  if v_event_id is null or not exists(select 1 from public.schoolpro_graduation_events
    where id=v_event_id and student_id='cccccccc-cccc-4ccc-8ccc-ccccccccccc1'
      and source_session='2025/2026' and final_class_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
      and final_class_name='SS3' and final_arm='A' and final_section='senior_secondary'
      and graduation_year=2026 and effective_graduation_date=date '2026-07-31'
      and decided_by='11111111-1111-4111-8111-111111111111'
      and applied_by='11111111-1111-4111-8111-111111111111') then
    raise exception 'Immutable graduation event does not match the final archived snapshot';
  end if;

  -- Re-applying an already-applied graduation must be idempotent: no second
  -- application, no duplicate immutable event, and no status regression.
  v_result := public.schoolpro_bulk_academic_action(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2025/2026','apply_progression',
    array['cccccccc-cccc-4ccc-8ccc-ccccccccccc1'::uuid],date '2026-07-31'
  );
  if coalesce((v_result->>'processed')::integer,0) <> 0
     or (select count(*) from public.schoolpro_graduation_events where promotion_id=v_promotion) <> 1
     or not exists(select 1 from public.schoolpro_students
       where id='cccccccc-cccc-4ccc-8ccc-ccccccccccc1' and status='graduated') then
    raise exception 'Duplicate graduation application was not safely rejected/idempotent: %',v_result;
  end if;

  -- The actual audit table rejects both update and delete.
  begin
    update public.schoolpro_graduation_events set reason='tampered' where id=v_event_id;
  exception when others then
    v_rejected := position('append-only' in lower(sqlerrm)) > 0;
  end;
  if not v_rejected then raise exception 'Graduation event update was not rejected'; end if;
  v_rejected := false;
  begin
    delete from public.schoolpro_graduation_events where id=v_event_id;
  exception when others then
    v_rejected := position('append-only' in lower(sqlerrm)) > 0;
  end;
  if not v_rejected then raise exception 'Graduation event deletion was not rejected'; end if;

  -- The effective date on the applied promotion is write-once as well.
  v_rejected := false;
  begin
    update public.schoolpro_promotions
      set effective_graduation_date=date '2026-08-01'
      where id=v_promotion;
  exception when others then
    v_rejected := position('write-once' in lower(sqlerrm)) > 0;
  end;
  if not v_rejected then raise exception 'Applied promotion effective date was not protected from rewriting'; end if;

  -- A missing date is skipped by the batch, leaving the student and decision pending.
  v_promotion := public.create_schoolpro_progression(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc2','2025/2026','graduated',null,
    'Missing date regression'
  );
  v_result := public.schoolpro_bulk_academic_action(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2025/2026','apply_progression',
    array['cccccccc-cccc-4ccc-8ccc-ccccccccccc2'::uuid],null
  );
  if coalesce((v_result->>'processed')::integer,0) <> 0
     or jsonb_array_length(coalesce(v_result->'skipped','[]'::jsonb)) <> 1 then
    raise exception 'Graduation without a date was not isolated as a skipped decision: %',v_result;
  end if;
  if not exists(select 1 from public.schoolpro_students
    where id='cccccccc-cccc-4ccc-8ccc-ccccccccccc2' and status='active')
     or not exists(select 1 from public.schoolpro_promotions
       where id=v_promotion and status='pending' and effective_graduation_date is null)
     or not exists(select 1 from public.schoolpro_enrollment_history
       where student_id='cccccccc-cccc-4ccc-8ccc-ccccccccccc2' and session='2025/2026'
         and status='active' and promotion_id is null) then
    raise exception 'Missing-date graduation partially changed student, promotion or archive state';
  end if;

  -- Inject a deterministic audit-sink failure for one promotion. The exception
  -- must roll back the preceding student update and archive-trigger write too.
  create or replace function private.schoolpro_test_fail_graduation_event()
  returns trigger language plpgsql set search_path=''
  as $fail$
  begin
    if new.promotion_id::text = nullif(current_setting('test.fail_graduation_promotion',true),'') then
      raise exception 'Forced graduation audit sink failure';
    end if;
    return new;
  end;
  $fail$;
  create trigger schoolpro_test_fail_graduation_event
    before insert on public.schoolpro_graduation_events
    for each row execute function private.schoolpro_test_fail_graduation_event();

  -- Force the audit sink to fail for a third student. The exception handler in
  -- the batch must roll back the student update, promotion update and archive row.
  v_promotion := public.create_schoolpro_progression(
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc3','2025/2026','graduated',null,
    'Atomicity regression'
  );
  perform set_config('test.fail_graduation_promotion',v_promotion::text,true);
  v_result := public.schoolpro_bulk_academic_action(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2025/2026','apply_progression',
    array['cccccccc-cccc-4ccc-8ccc-ccccccccccc3'::uuid],date '2026-07-31'
  );
  if coalesce((v_result->>'processed')::integer,0) <> 0
     or jsonb_array_length(coalesce(v_result->'skipped','[]'::jsonb)) <> 1 then
    raise exception 'Audit sink failure did not produce one isolated skipped decision: %',v_result;
  end if;
  if not exists(select 1 from public.schoolpro_students
    where id='cccccccc-cccc-4ccc-8ccc-ccccccccccc3' and status='active')
     or not exists(select 1 from public.schoolpro_promotions
       where id=v_promotion and status='pending' and effective_graduation_date is null)
     or not exists(select 1 from public.schoolpro_enrollment_history
       where student_id='cccccccc-cccc-4ccc-8ccc-ccccccccccc3' and session='2025/2026'
         and status='active' and promotion_id is null)
     or exists(select 1 from public.schoolpro_graduation_events where promotion_id=v_promotion) then
    raise exception 'Audit failure left a partial graduation state; apply transaction was not atomic';
  end if;
  -- The ordinary Return/Re-enrol path must reject a graduate.
  v_rejected := false;
  begin
    perform public.schoolpro_return_student(
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      '2026/2027'
    );
  exception when others then
    v_rejected := position('Only a previously transferred or withdrawn student' in sqlerrm) > 0;
  end;
  if not v_rejected then
    raise exception 'Ordinary Return/Re-enrol unexpectedly accepted a graduated student';
  end if;

  -- An unrelated active account cannot invoke the exceptional reversal.
  perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
  v_rejected := false;
  begin
    perform public.schoolpro_reverse_graduation(
      v_event_id,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      '2026/2027','Unauthorized reversal regression attempt'
    );
  exception when others then
    v_rejected := position('Not authorized' in sqlerrm) > 0;
  end;
  if not v_rejected then
    raise exception 'Non-member account was allowed to reverse a graduation';
  end if;

  -- Restore the school owner and perform one explicit, reasoned reversal.
  perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
  v_reversal_id := public.schoolpro_reverse_graduation(
    v_event_id,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    '2026/2027','Approved correction: graduation decision was recorded in error.'
  );
  if v_reversal_id is null
     or not exists(select 1 from public.schoolpro_students
       where id='cccccccc-cccc-4ccc-8ccc-ccccccccccc1'
         and status='active'
         and class_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1') then
    raise exception 'Authorized reversal did not restore the student to the selected active class';
  end if;
  if not exists(select 1 from public.schoolpro_enrollment_history
    where school_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      and student_id='cccccccc-cccc-4ccc-8ccc-ccccccccccc1'
      and session='2026/2027' and class_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
      and status='active') then
    raise exception 'Reversal did not create the new active enrolment snapshot';
  end if;
  if not exists(select 1 from public.schoolpro_graduation_events
    where id=v_event_id and effective_graduation_date=date '2026-07-31')
     or not exists(select 1 from public.schoolpro_graduation_reversals
       where id=v_reversal_id and graduation_event_id=v_event_id
         and student_id='cccccccc-cccc-4ccc-8ccc-ccccccccccc1'
         and reentry_session='2026/2027'
         and reentry_class_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
         and reversed_by='11111111-1111-4111-8111-111111111111'
         and reason='Approved correction: graduation decision was recorded in error.') then
    raise exception 'Reversal did not preserve original graduation and append the complete reversal audit';
  end if;

  v_rejected := false;
  begin
    perform public.schoolpro_reverse_graduation(
      v_event_id,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      '2027/2028','Attempt duplicate reversal'
    );
  exception when others then
    v_rejected := position('Only the currently graduated student' in sqlerrm) > 0
      or position('already been reversed' in sqlerrm) > 0;
  end;
  if not v_rejected then
    raise exception 'Duplicate graduation reversal was not rejected';
  end if;

  v_rejected := false;
  begin
    update public.schoolpro_graduation_reversals
      set reason='tampered reversal reason' where id=v_reversal_id;
  exception when others then
    v_rejected := position('append-only' in lower(sqlerrm)) > 0;
  end;
  if not v_rejected then
    raise exception 'Graduation reversal audit event was mutable';
  end if;
end;
$lifecycle$;

-- A different active account with no membership in the source school must
-- not be able to read that school's graduation audit events.
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $tenant_isolation$
begin
  if exists (
    select 1 from public.schoolpro_graduation_events
    where school_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  ) then
    raise exception 'A non-member account can read another school graduation audit events';
  end if;
end;
$tenant_isolation$;
reset role;

rollback;

\echo 'PASS: canonical graduation decision/apply, explicit date, archived final class snapshot, immutable event, missing-date rejection and archive/event atomicity.';
