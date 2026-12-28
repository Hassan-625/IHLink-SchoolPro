-- Regression: issued transcript snapshots are immutable; revocation is one-time metadata.
begin;

do $structure$
declare d text;
begin
  if to_regprocedure('private.schoolpro_guard_transcript_issue_immutability()') is null then
    raise exception 'Missing transcript immutability guard';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid='public.schoolpro_transcript_issues'::regclass
      and tgname='schoolpro_transcript_issue_immutability'
      and not tgisinternal
  ) then
    raise exception 'Transcript immutability trigger is not installed';
  end if;
  d:=pg_get_functiondef('private.schoolpro_guard_transcript_issue_immutability()'::regprocedure);
  if position('Issued transcript snapshots and issue metadata are immutable' in d)=0
     or position('Transcript revocation metadata is immutable once recorded' in d)=0
     or position('Issued transcript records are retained permanently' in d)=0 then
    raise exception 'Transcript immutability guard is missing required protections';
  end if;
end
$structure$;

insert into auth.users(id,email)
values ('d3111111-3111-4111-8111-311111111111','transcript-immutability@example.invalid');
insert into public.profiles(id,email,role,status)
values ('d3111111-3111-4111-8111-311111111111','transcript-immutability@example.invalid','customer','active');
insert into public.schoolpro_schools(id,owner_id,name,code,status)
values ('d3aaaaaa-3aaa-4aaa-8aaa-3aaaaaaaaaaa',
        'd3111111-3111-4111-8111-311111111111',
        'Transcript Immutability Regression','TIR-REGRESSION','active');
insert into public.schoolpro_classes(id,school_id,name,arm,level)
values ('d3bbbbbb-3bbb-4bbb-8bbb-3bbbbbbbbbbb',
        'd3aaaaaa-3aaa-4aaa-8aaa-3aaaaaaaaaaa','SS3','A','senior_secondary');
insert into public.schoolpro_students(
 id,school_id,admission_number,first_name,last_name,class_name,class_id,status,enrollment_session
) values (
 'd3cccccc-3ccc-4ccc-8ccc-3ccccccccccc',
 'd3aaaaaa-3aaa-4aaa-8aaa-3aaaaaaaaaaa',
 'TIR-001','Test','Transcript','SS3 A',
 'd3bbbbbb-3bbb-4bbb-8bbb-3bbbbbbbbbbb','graduated','2025/2026'
);

-- The historical enrichment trigger is unrelated to this guard; disable it
-- only for the isolated snapshot fixture, leaving the immutability trigger active.
do $disable_enrichment$
declare t text;
begin
  for t in
    select tgname from pg_trigger
    where tgrelid='public.schoolpro_transcript_issues'::regclass
      and tgfoid='private.schoolpro_transcript_enrichment()'::regprocedure
      and not tgisinternal
  loop
    execute format('alter table public.schoolpro_transcript_issues disable trigger %I',t);
  end loop;
end
$disable_enrichment$;

insert into public.schoolpro_transcript_issues(
 id,school_id,student_id,serial_number,snapshot,issued_by,issued_at
) values (
 'd3dddddd-3ddd-4ddd-8ddd-3ddddddddddd',
 'd3aaaaaa-3aaa-4aaa-8aaa-3aaaaaaaaaaa',
 'd3cccccc-3ccc-4ccc-8ccc-3ccccccccccc',
 'TIR-SNAPSHOT-001',
 '{"student_name":"Test Transcript","records":[{"session":"2025/2026","term":"First Term","score":90}]}'::jsonb,
 'd3111111-3111-4111-8111-311111111111',
 '2026-12-27T10:00:00Z'
);

do $restore_enrichment$
declare t text;
begin
  for t in
    select tgname from pg_trigger
    where tgrelid='public.schoolpro_transcript_issues'::regclass
      and tgfoid='private.schoolpro_transcript_enrichment()'::regprocedure
      and not tgisinternal
  loop
    execute format('alter table public.schoolpro_transcript_issues enable trigger %I',t);
  end loop;
end
$restore_enrichment$;

do $immutability$
declare original jsonb;
begin
  select snapshot into original from public.schoolpro_transcript_issues
  where id='d3dddddd-3ddd-4ddd-8ddd-3ddddddddddd';

  begin
    update public.schoolpro_transcript_issues
    set snapshot='{"student_name":"Tampered"}'::jsonb
    where id='d3dddddd-3ddd-4ddd-8ddd-3ddddddddddd';
    raise exception 'Transcript snapshot mutation unexpectedly succeeded';
  exception when others then
    if sqlerrm='Transcript snapshot mutation unexpectedly succeeded' then raise; end if;
  end;

  begin
    delete from public.schoolpro_transcript_issues
    where id='d3dddddd-3ddd-4ddd-8ddd-3ddddddddddd';
    raise exception 'Transcript issue deletion unexpectedly succeeded';
  exception when others then
    if sqlerrm='Transcript issue deletion unexpectedly succeeded' then raise; end if;
  end;

  update public.schoolpro_transcript_issues
  set revoked_at='2026-12-27T11:00:00Z',
      revoked_by='d3111111-3111-4111-8111-311111111111'
  where id='d3dddddd-3ddd-4ddd-8ddd-3ddddddddddd';

  -- Existing revoke RPC uses COALESCE; a repeated call must leave the
  -- original revocation timestamp and actor unchanged.
  update public.schoolpro_transcript_issues
  set revoked_at=coalesce(revoked_at,now()),
      revoked_by=coalesce(revoked_by,'d3111111-3111-4111-8111-311111111111')
  where id='d3dddddd-3ddd-4ddd-8ddd-3ddddddddddd';

  if not exists (
    select 1 from public.schoolpro_transcript_issues
    where id='d3dddddd-3ddd-4ddd-8ddd-3ddddddddddd'
      and snapshot=original
      and revoked_at='2026-12-27T11:00:00Z'
      and revoked_by='d3111111-3111-4111-8111-311111111111'
  ) then
    raise exception 'Transcript snapshot or original revocation metadata was not preserved';
  end if;

  begin
    update public.schoolpro_transcript_issues
    set revoked_at='2026-12-27T12:00:00Z'
    where id='d3dddddd-3ddd-4ddd-8ddd-3ddddddddddd';
    raise exception 'Transcript revocation rewrite unexpectedly succeeded';
  exception when others then
    if sqlerrm='Transcript revocation rewrite unexpectedly succeeded' then raise; end if;
  end;
end
$immutability$;

rollback;
select 'PASS: issued transcript snapshot/metadata immutability, permanent retention and one-time revocation' result;
