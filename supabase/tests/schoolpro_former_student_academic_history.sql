-- Disposable authorization and publication regression for former-student academic history.
begin;

do $structure$
declare d text;
begin
  if to_regprocedure('public.schoolpro_former_student_academic_history(uuid)') is null then
    raise exception 'Missing former-student academic history RPC';
  end if;
  d:=pg_get_functiondef('private.schoolpro_former_student_academic_history(uuid)'::regprocedure);
  if position('private.schoolpro_can_issue_transcript' in d)=0
     or position('s.status not in' in d)=0
     or position('r.status=''published''' in d)=0
     or position('r.locked is true' in d)=0
     or position('private.schoolpro_result_access' in d)=0
     or position('r.school_id=s.school_id' in d)=0
     or position('r.student_id=s.id' in d)=0 then
    raise exception 'Former-student history is missing one or more authorization/publication guards';
  end if;
  if has_function_privilege('anon','public.schoolpro_former_student_academic_history(uuid)','EXECUTE')
     or not has_function_privilege('authenticated','public.schoolpro_former_student_academic_history(uuid)','EXECUTE') then
    raise exception 'Former-student history RPC grants are incorrect';
  end if;
end
$structure$;

insert into auth.users(id,email)
values
 ('d1111111-1111-4111-8111-111111111111','former-history-owner@example.invalid'),
 ('d2222222-2222-4222-8222-222222222222','former-history-outsider@example.invalid');
insert into public.profiles(id,email,role,status)
values
 ('d1111111-1111-4111-8111-111111111111','former-history-owner@example.invalid','customer','active'),
 ('d2222222-2222-4222-8222-222222222222','former-history-outsider@example.invalid','customer','active');
insert into public.schoolpro_schools(id,owner_id,name,code,status)
values ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        'd1111111-1111-4111-8111-111111111111',
        'Former History Regression School','FHR-REGRESSION','active');
insert into public.schoolpro_subscriptions(school_id,tier,billing_cycle,amount,status)
values ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','starter','annual',0,'active');
insert into public.schoolpro_classes(id,school_id,name,arm,level)
values ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
        'daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','SS3','A','senior_secondary');
insert into public.schoolpro_students(
 id,school_id,admission_number,first_name,last_name,class_name,class_id,status,enrollment_session
) values (
 'dccccccc-cccc-4ccc-8ccc-ccccccccccc1',
 'daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 'FHR-001','Ada','Former','SS3 A',
 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','active','2025/2026'
);
-- Student creation may already create the session history row; normalize it
-- instead of inserting a duplicate against the (school, student, session) key.
update public.schoolpro_enrollment_history
set class_id='dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    class_name='SS3',
    arm='A',
    section='senior_secondary',
    status='graduated'
where school_id='daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  and student_id='dccccccc-cccc-4ccc-8ccc-ccccccccccc1'
  and session='2025/2026';
do $enrollment$
begin
  if not exists (
    select 1 from public.schoolpro_enrollment_history
    where school_id='daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      and student_id='dccccccc-cccc-4ccc-8ccc-ccccccccccc1'
      and session='2025/2026'
      and class_name='SS3'
      and arm='A'
      and section='senior_secondary'
      and status='graduated'
  ) then
    raise exception 'Expected student enrollment history row was not created';
  end if;
end
$enrollment$;
insert into public.schoolpro_subjects(id,school_id,name,code,class_name)
values
 ('deeeeeee-eeee-4eee-8eee-eeeeeeeeeee1','daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Mathematics','FHR-MTH','SS3'),
 ('deeeeeee-eeee-4eee-8eee-eeeeeeeeeee2','daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Physics','FHR-PHY','SS3'),
 ('deeeeeee-eeee-4eee-8eee-eeeeeeeeeee3','daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Chemistry','FHR-CHM','SS3');
-- This test seeds already-published historical records, not new teacher score
-- entry. Disable only the subject-teacher write guard during this isolated
-- fixture insert, then restore it before exercising the read authorization.
do $fixture_guard$
declare trigger_name text;
begin
  for trigger_name in
    select tgname from pg_trigger
    where tgrelid='public.schoolpro_results'::regclass
      and tgfoid='private.schoolpro_enforce_subject_teacher_result_write()'::regprocedure
      and not tgisinternal
  loop
    execute format('alter table public.schoolpro_results disable trigger %I',trigger_name);
  end loop;
end
$fixture_guard$;

insert into public.schoolpro_results(
 id,school_id,student_id,subject_id,term,session,ca_score,exam_score,status,locked
) values
 ('df111111-1111-4111-8111-111111111111','daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','dccccccc-cccc-4ccc-8ccc-ccccccccccc1','deeeeeee-eeee-4eee-8eee-eeeeeeeeeee1','First Term','2025/2026',30,60,'published',true),
 ('df222222-2222-4222-8222-222222222222','daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','dccccccc-cccc-4ccc-8ccc-ccccccccccc1','deeeeeee-eeee-4eee-8eee-eeeeeeeeeee2','First Term','2025/2026',25,55,'published',false),
 ('df333333-3333-4333-8333-333333333333','daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','dccccccc-cccc-4ccc-8ccc-ccccccccccc1','deeeeeee-eeee-4eee-8eee-eeeeeeeeeee3','First Term','2025/2026',20,50,'draft',true);

do $restore_guard$
declare trigger_name text;
begin
  for trigger_name in
    select tgname from pg_trigger
    where tgrelid='public.schoolpro_results'::regclass
      and tgfoid='private.schoolpro_enforce_subject_teacher_result_write()'::regprocedure
      and not tgisinternal
  loop
    execute format('alter table public.schoolpro_results enable trigger %I',trigger_name);
  end loop;
end
$restore_guard$;

-- Historical results are created while the pupil is enrolled; only then is
-- the pupil moved to the former-student state used by the read endpoint.
update public.schoolpro_students
set status='graduated'
where id='dccccccc-cccc-4ccc-8ccc-ccccccccccc1';
update public.schoolpro_enrollment_history
set status='graduated'
where school_id='daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  and student_id='dccccccc-cccc-4ccc-8ccc-ccccccccccc1'
  and session='2025/2026';

select set_config('request.jwt.claim.sub','d1111111-1111-4111-8111-111111111111',true);
do $authorized$
declare result jsonb;
begin
 result:=public.schoolpro_former_student_academic_history('dccccccc-cccc-4ccc-8ccc-ccccccccccc1');
 if jsonb_array_length(result)<>1
    or result->0->>'session'<>'2025/2026'
    or result->0->'terms'->0->>'term'<>'First Term'
    or jsonb_array_length(result->0->'terms'->0->'subjects')<>1
    or result->0->'terms'->0->'subjects'->0->>'subject'<>'Mathematics'
    or (result->0->'terms'->0->'subjects'->0->>'score')::numeric<>90 then
   raise exception 'Published locked former-student history did not return the expected academic record: %',result;
 end if;
 update public.schoolpro_students set status='active'
 where id='dccccccc-cccc-4ccc-8ccc-ccccccccccc1';
 begin
   perform public.schoolpro_former_student_academic_history('dccccccc-cccc-4ccc-8ccc-ccccccccccc1');
   raise exception 'Active student record was accepted as former-student history';
 exception when others then
   if sqlerrm='Active student record was accepted as former-student history' then raise; end if;
 end;
 update public.schoolpro_students set status='graduated'
 where id='dccccccc-cccc-4ccc-8ccc-ccccccccccc1';
end
$authorized$;

select set_config('request.jwt.claim.sub','d2222222-2222-4222-8222-222222222222',true);
do $denied$
begin
 begin
   perform public.schoolpro_former_student_academic_history('dccccccc-cccc-4ccc-8ccc-ccccccccccc1');
   raise exception 'Cross-tenant outsider read former-student academic history';
 exception when others then
   if sqlerrm='Cross-tenant outsider read former-student academic history' then raise; end if;
 end;
end
$denied$;

rollback;
select 'PASS: former-student academic history authorization, tenant isolation, former-status gate and published/locked/fee-access filtering' result;
