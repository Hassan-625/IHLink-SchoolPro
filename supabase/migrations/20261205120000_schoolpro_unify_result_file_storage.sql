-- Keep every generated result artifact in one private SchoolPro bucket.
-- Uploaded result templates remain in school-result-templates because they are
-- reusable design assets, not generated student/class results.

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values (
  'schoolpro-result-outputs',
  'schoolpro-result-outputs',
  false,
  52428800,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do update
set public=false,
    file_size_limit=excluded.file_size_limit,
    allowed_mime_types=excluded.allowed_mime_types;

do $check$
begin
  if not exists (
    select 1 from storage.buckets
    where id='schoolpro-result-outputs'
      and public=false
      and file_size_limit=52428800
  ) then
    raise exception 'The private SchoolPro result-output bucket must exist and allow 50 MiB result workbooks';
  end if;
end
$check$;

-- Class register and per-student review workbooks now share the same bucket
-- as official student result outputs. Their object paths and metadata records
-- remain distinct and continue to be authorized against their own batch rows.
drop policy if exists schoolpro_class_result_batches_storage_insert on storage.objects;
drop policy if exists schoolpro_class_result_batches_storage_read on storage.objects;
drop policy if exists schoolpro_class_result_batches_storage_delete_failed on storage.objects;

-- The legacy batch bucket was verified empty before consolidation. Remove it only
-- when it still contains no objects; never cascade-delete stored files.
delete from storage.buckets b
where b.id='schoolpro-class-result-batches'
  and not exists (select 1 from storage.objects o where o.bucket_id=b.id);

create policy schoolpro_class_result_batches_storage_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id='schoolpro-result-outputs'
    and owner_id=(select auth.uid())::text
    and exists (
      select 1
      from public.schoolpro_class_result_batches b
      where b.status='uploading' and b.created_by=(select auth.uid())
        and private.schoolpro_can_manage_class_result_batch(b.school_id,b.class_id,b.session)
        and private.schoolpro_module_allowed(b.school_id,'results')
        and (
          b.storage_path=name
          or exists (
            select 1 from public.schoolpro_class_result_batch_reviews r
            where r.batch_id=b.id and r.student_storage_path=name
          )
        )
    )
  );

create policy schoolpro_class_result_batches_storage_read
  on storage.objects for select to authenticated
  using (
    bucket_id='schoolpro-result-outputs'
    and exists (
      select 1 from public.schoolpro_class_result_batches b
      where (b.storage_path=name or exists (
        select 1 from public.schoolpro_class_result_batch_reviews r
        where r.batch_id=b.id and r.student_storage_path=name
      ))
        and private.schoolpro_can_manage_class_result_batch(b.school_id,b.class_id,b.session)
        and private.schoolpro_module_allowed(b.school_id,'results')
    )
  );

create policy schoolpro_class_result_batches_storage_delete_failed
  on storage.objects for delete to authenticated
  using (
    bucket_id='schoolpro-result-outputs'
    and exists (
      select 1 from public.schoolpro_class_result_batches b
      where b.status in ('failed','cancelled')
        and (b.storage_path=name or exists (
          select 1 from public.schoolpro_class_result_batch_reviews r
          where r.batch_id=b.id and r.student_storage_path=name
        ))
        and private.schoolpro_can_manage_class_result_batch(b.school_id,b.class_id,b.session)
        and private.schoolpro_module_allowed(b.school_id,'results')
    )
  );

-- Ready transition must verify the register and every student workbook in the
-- canonical result bucket before a batch can enter review.
create or replace function public.schoolpro_mark_class_result_batch_ready(
  p_batch_id uuid
) returns text
language plpgsql
security definer
set search_path=''
as $$
declare
  v_batch public.schoolpro_class_result_batches%rowtype;
begin
  if auth.uid() is null or not coalesce(private.is_active_account(),false) then
    raise exception 'An active account is required';
  end if;

  select b.* into v_batch
  from public.schoolpro_class_result_batches b
  where b.id=p_batch_id
  for update;

  if not found
     or not private.schoolpro_can_manage_class_result_batch(v_batch.school_id,v_batch.class_id,v_batch.session)
     or not private.schoolpro_module_allowed(v_batch.school_id,'results') then
    raise exception 'The class-result batch is unavailable';
  end if;
  if v_batch.status not in ('uploading','prepared') then
    raise exception 'Only an uploading or already prepared class-result batch can be marked ready';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id='schoolpro-result-outputs'
      and o.name=v_batch.storage_path
      and coalesce(o.owner_id,o.owner::text)=(select auth.uid())::text
  ) or exists (
    select 1 from public.schoolpro_class_result_batch_reviews r
    where r.batch_id=p_batch_id
      and not exists (
        select 1 from storage.objects o
        where o.bucket_id='schoolpro-result-outputs'
          and o.name=r.student_storage_path
          and coalesce(o.owner_id,o.owner::text)=(select auth.uid())::text
      )
  ) then
    raise exception 'The private class register and every student workbook upload must be verified';
  end if;

  update public.schoolpro_class_result_batches
  set status='prepared',updated_at=now()
  where id=p_batch_id;
  return 'prepared';
end;
$$;
revoke all on function public.schoolpro_mark_class_result_batch_ready(uuid) from public,anon;
grant execute on function public.schoolpro_mark_class_result_batch_ready(uuid) to authenticated;

