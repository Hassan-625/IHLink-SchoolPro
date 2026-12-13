-- Stage 4: examination schedules, candidate registration and existing-ledger invoices.
create table public.schoolpro_exam_fee_schedules (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  fee_structure_id uuid not null references public.schoolpro_fee_structures(id) on delete restrict,
  exam_type text not null check (exam_type in ('common_entrance','jssce','waec','neco','gce','nabteb')),
  session text not null,
  candidate_class text not null,
  amount numeric(14,2) not null check (amount > 0),
  due_date date,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (school_id, exam_type, session, candidate_class),
  unique (fee_structure_id)
);
create table public.schoolpro_exam_candidates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  schedule_id uuid not null references public.schoolpro_exam_fee_schedules(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete restrict,
  invoice_id uuid not null references public.schoolpro_invoices(id) on delete restrict,
  registration_number text,
  status text not null default 'registered' check (status in ('registered','withdrawn')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(schedule_id, student_id),
  unique(school_id, registration_number)
);
create index schoolpro_exam_schedule_school_idx on public.schoolpro_exam_fee_schedules(school_id,session,is_active);
create index schoolpro_exam_candidates_student_idx on public.schoolpro_exam_candidates(student_id,schedule_id);
alter table public.schoolpro_exam_fee_schedules enable row level security;
alter table public.schoolpro_exam_candidates enable row level security;
create policy "School finance reads examination schedules" on public.schoolpro_exam_fee_schedules
 for select to authenticated using (
   private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[])
   and private.schoolpro_module_allowed(school_id,'finance')
 );
create policy "School finance reads examination candidates" on public.schoolpro_exam_candidates
 for select to authenticated using (
   (private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[])
     and private.schoolpro_module_allowed(school_id,'finance'))
   or exists(select 1 from public.schoolpro_guardian_links g where g.student_id=schoolpro_exam_candidates.student_id and g.guardian_user_id=(select auth.uid()) and g.status='active')
 );
grant select on public.schoolpro_exam_fee_schedules, public.schoolpro_exam_candidates to authenticated;

create or replace function public.schoolpro_create_exam_schedule(
 p_school uuid, p_exam_type text, p_session text, p_candidate_class text,
 p_amount numeric, p_due_date date, p_student_ids uuid[]
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
 actor uuid := auth.uid();
 schedule_id uuid;
 structure_id uuid;
 student_id uuid;
 invoice_id uuid;
 schedule_name text;
 inserted_count integer := 0;
begin
 if actor is null then raise exception 'Authentication required'; end if;
 if p_exam_type not in ('common_entrance','jssce','waec','neco','gce','nabteb') then raise exception 'Unsupported examination type'; end if;
 if coalesce(trim(p_session),'')='' or coalesce(trim(p_candidate_class),'')='' then raise exception 'Session and candidate class are required'; end if;
 if p_exam_type='common_entrance' and p_candidate_class !~* '^primary\\y' then raise exception 'Common Entrance candidates must be in a Primary class'; end if;
 if p_exam_type='jssce' and p_candidate_class !~* '^jss\\s*3\\y' then raise exception 'JSSCE candidates must be in JSS 3'; end if;
 if p_exam_type in ('waec','neco','gce','nabteb') and p_candidate_class !~* '^sss\\s*3\\y' then raise exception 'Senior external examination candidates must be in SSS 3'; end if;
 if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then raise exception 'Enter a valid examination charge'; end if;
 if coalesce(array_length(p_student_ids,1),0)=0 then raise exception 'Select at least one candidate'; end if;
 if not private.schoolpro_operationally_active(p_school)
   or not private.schoolpro_module_allowed(p_school,'finance')
   or not private.has_school_access(p_school,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]) then
   raise exception 'You do not have permission to manage examination fees for this school';
 end if;
 if exists(select 1 from unnest(p_student_ids) as selected(student_id) group by student_id having count(*)>1) then raise exception 'Duplicate candidate selection'; end if;
 if exists(select 1 from unnest(p_student_ids) x(id)
   left join public.schoolpro_students s on s.id=x.id and s.school_id=p_school and s.status='active' and s.class_name=p_candidate_class
     and (not exists(select 1 from public.schoolpro_enrollment_history h where h.school_id=p_school)
       or exists(select 1 from public.schoolpro_enrollment_history e where e.school_id=p_school and e.student_id=s.id and e.session=p_session and e.class_name||case when coalesce(e.arm,'')='' then '' else ' '||e.arm end=p_candidate_class))
   where s.id is null) then raise exception 'Every selected candidate must be an active student in the selected class'; end if;
 schedule_name := initcap(replace(p_exam_type,'_',' ')) || ' Examination Fee';
 insert into public.schoolpro_fee_structures(school_id,name,class_name,term,session,amount,due_date,is_active,created_by)
 values(p_school,schedule_name,p_candidate_class,'Examination',p_session,p_amount,p_due_date,true,actor)
 returning id into structure_id;
 insert into public.schoolpro_fee_items(fee_structure_id,label,amount,category,sort_order,is_optional)
 values(structure_id,schedule_name,p_amount,'exam',0,false);
 insert into public.schoolpro_exam_fee_schedules(school_id,fee_structure_id,exam_type,session,candidate_class,amount,due_date,created_by)
 values(p_school,structure_id,p_exam_type,p_session,p_candidate_class,p_amount,p_due_date,actor)
 returning id into schedule_id;
 foreach student_id in array p_student_ids loop
   insert into public.schoolpro_invoices(
     school_id,student_id,fee_structure_id,title,term,session,gross_amount,amount_due,due_date,
     discount,scholarship,waiver_amount,status,notes,created_by
   ) values (
     p_school,student_id,structure_id,schedule_name,'Examination',p_session,p_amount,p_amount,p_due_date,
     0,0,0,'unpaid','Examination candidate fee',actor
   ) returning id into invoice_id;
   insert into public.schoolpro_exam_candidates(school_id,schedule_id,student_id,invoice_id,created_by)
   values(p_school,schedule_id,student_id,invoice_id,actor);
   inserted_count := inserted_count + 1;
 end loop;
 insert into public.audit_logs(actor_id,action,product,target_type,target_id,metadata)
 values(actor,'Examination fee schedule created','schoolpro','exam_fee_schedule',schedule_id::text,
   jsonb_build_object('school_id',p_school,'exam_type',p_exam_type,'session',p_session,'candidate_class',p_candidate_class,'candidate_count',inserted_count,'amount',p_amount));
 return jsonb_build_object('schedule_id',schedule_id,'fee_structure_id',structure_id,'candidates_created',inserted_count);
end;
$$;
revoke all on function public.schoolpro_create_exam_schedule(uuid,text,text,text,numeric,date,uuid[]) from public,anon;
grant execute on function public.schoolpro_create_exam_schedule(uuid,text,text,text,numeric,date,uuid[]) to authenticated;
