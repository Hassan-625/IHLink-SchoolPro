-- Fee schedules are defined at the class-name level and cover every arm.
-- Existing arm-specific schedules remain valid and continue to match their arm.
create or replace function public.create_schoolpro_fee_bundle(
 p_school uuid,p_name text,p_classes text[],p_term text,p_session text,p_due date,p_items jsonb
) returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare item jsonb; target text; fee_id uuid; amount numeric; total numeric:=0; ids jsonb:='[]'::jsonb;
begin
 if auth.uid() is null
  or not coalesce(private.schoolpro_module_allowed(p_school,'finance'),false)
  or not coalesce(private.has_school_access(p_school,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]),false)
 then raise exception 'School finance permission required'; end if;
 if nullif(trim(p_name),'') is null or length(p_name)>200
  or nullif(trim(p_term),'') is null or nullif(trim(p_session),'') is null
  or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 100
 then raise exception 'Enter a fee name, academic period and at least one charge'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
  amount:=(item->>'amount')::numeric;
  if nullif(trim(item->>'label'),'') is null or length(item->>'label')>200
   or amount is null or amount<0 or amount<>round(amount,2)
   or amount::text in ('NaN','Infinity','-Infinity')
  then raise exception 'Every charge needs a name and a valid amount'; end if;
  total:=total+amount;
 end loop;
 if p_classes is not null and cardinality(p_classes)=0 then raise exception 'Select a class in this section'; end if;
 foreach target in array coalesce(p_classes,array[null::text]) loop
  if target is not null and not exists(
   select 1 from public.schoolpro_classes c
   where c.school_id=p_school and (c.name=target or concat_ws(' ',c.name,nullif(c.arm,''))=target)
  ) then raise exception 'Choose a class in this school'; end if;
  insert into public.schoolpro_fee_structures(school_id,name,class_name,term,session,amount,due_date,created_by)
  values(p_school,trim(p_name),target,trim(p_term),trim(p_session),total,p_due,auth.uid())
  returning id into fee_id;
  insert into public.schoolpro_fee_items(fee_structure_id,label,amount,category,sort_order)
  select fee_id,trim(value->>'label'),(value->>'amount')::numeric,
   case when value->>'category' in ('fee','levy','books','transport','hostel','uniform','other') then value->>'category' else 'other' end,
   ordinality::integer-1
  from jsonb_array_elements(p_items) with ordinality;
  ids:=ids||jsonb_build_array(fee_id);
 end loop;
 return jsonb_build_object('structures',ids,'total',total);
end
$function$;

-- Match a class-level fee structure to all arms in the selected academic session.
-- A legacy arm-specific class_name remains supported for existing schedules.
create or replace function private.sync_schoolpro_fee_invoices(p_structure uuid,p_class text default null)
returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
 f public.schoolpro_fee_structures; s public.schoolpro_students; ex public.schoolpro_fee_exceptions;
 old public.schoolpro_invoices; gross numeric; discount_amt numeric; scholarship_amt numeric; waiver_amt numeric; net numeric;
 issued integer:=0; refreshed integer:=0; retained integer:=0; target text;
begin
 select * into f from public.schoolpro_fee_structures where id=p_structure for update;
 if f.id is null then raise exception 'Fee structure not found'; end if;
 if not f.is_active then return jsonb_build_object('processed',0,'issued',0,'updated',0,'retained',0); end if;
 target:=coalesce(p_class,f.class_name);
 select coalesce(sum(amount) filter(where not is_optional),0) into gross
 from public.schoolpro_fee_items where fee_structure_id=f.id;
 if gross=0 then gross:=f.amount; end if;
 if gross is null or gross<0 or gross<>round(gross,2) then raise exception 'Fee must be nonnegative with at most two decimal places'; end if;
 for s in
  select candidate.* from public.schoolpro_students candidate
  where candidate.school_id=f.school_id and candidate.status='active'
   and (
    target is null
    or (
     case when exists(select 1 from public.schoolpro_enrollment_history h where h.school_id=f.school_id) then
      exists(
       select 1 from public.schoolpro_enrollment_history e
       where e.school_id=candidate.school_id and e.student_id=candidate.id and e.session=f.session
        and (
         e.class_name=target
         or concat_ws(' ',e.class_name,nullif(e.arm,''))=target
         or exists(select 1 from public.schoolpro_classes c where c.id=e.class_id and c.school_id=e.school_id and c.name=target)
         or exists(select 1 from public.schoolpro_classes c where c.id=e.class_id and c.school_id=e.school_id and concat_ws(' ',c.name,nullif(c.arm,''))=target)
        )
      )
     else
      candidate.class_name=target
      or exists(
       select 1 from public.schoolpro_classes c
       where c.id=candidate.class_id and c.school_id=candidate.school_id
        and (c.name=target or concat_ws(' ',c.name,nullif(c.arm,''))=target)
      )
     end
    )
   )
  order by candidate.id
 loop
  ex:=null;
  select * into ex from public.schoolpro_fee_exceptions
  where school_id=f.school_id and student_id=s.id and term=f.term and session=f.session;
  discount_amt:=0; scholarship_amt:=0; waiver_amt:=0;
  if ex.id is not null then
   if ex.exception_type='full_waiver' or ex.waived then waiver_amt:=gross;
   elsif ex.exception_type='partial_waiver' then waiver_amt:=case when ex.value_type='percentage' then gross*ex.value/100 else coalesce(nullif(ex.value,0),ex.partial_waiver) end;
   elsif ex.exception_type='scholarship' then scholarship_amt:=case when ex.value_type='percentage' then gross*ex.value/100 else coalesce(nullif(ex.value,0),ex.scholarship) end;
   else discount_amt:=case when ex.value_type='percentage' then gross*ex.value/100 else coalesce(nullif(ex.value,0),ex.discount) end;
   end if;
  end if;
  discount_amt:=round(least(gross,greatest(0,discount_amt)),2);
  scholarship_amt:=round(least(gross-discount_amt,greatest(0,scholarship_amt)),2);
  waiver_amt:=round(least(gross-discount_amt-scholarship_amt,greatest(0,waiver_amt)),2);
  net:=greatest(0,gross-discount_amt-scholarship_amt-waiver_amt);
  select * into old from public.schoolpro_invoices
  where student_id=s.id and fee_structure_id=f.id for update;
  if old.id is null then
   insert into public.schoolpro_invoices(
    school_id,student_id,fee_structure_id,title,term,session,gross_amount,amount_due,due_date,
    discount,scholarship,waiver_amount,status,notes,created_by
   ) values(
    f.school_id,s.id,f.id,f.name,f.term,f.session,gross,net,f.due_date,
    discount_amt,scholarship_amt,waiver_amt,
    case when net=0 then 'waived'::public.schoolpro_invoice_status else 'unpaid'::public.schoolpro_invoice_status end,
    ex.notes,coalesce(auth.uid(),f.created_by)
   );
   issued:=issued+1;
  elsif old.amount_paid>0 or old.status in ('paid','part_paid') then
   retained:=retained+1;
  elsif (old.amount_due,old.gross_amount,old.discount,old.scholarship,old.waiver_amount,old.title,old.due_date)
   is distinct from (net,gross,discount_amt,scholarship_amt,waiver_amt,f.name,f.due_date) then
   if exists(select 1 from public.schoolpro_payment_intents where invoice_id=old.id and status='pending') then
    raise exception 'A pending payment instruction must be reconciled before changing this fee';
   end if;
   update public.schoolpro_invoices set title=f.name,amount_due=net,gross_amount=gross,
    discount=discount_amt,scholarship=scholarship_amt,waiver_amount=waiver_amt,
    due_date=f.due_date,notes=ex.notes,
    status=case when net=0 then 'waived'::public.schoolpro_invoice_status else 'unpaid'::public.schoolpro_invoice_status end,
    updated_at=now() where id=old.id;
   refreshed:=refreshed+1;
  else
   retained:=retained+1;
  end if;
 end loop;
 if issued+refreshed>0 then
  insert into public.audit_logs(actor_id,action,product,target_type,target_id,metadata)
  values(auth.uid(),'School fee invoices synchronized','schoolpro','fee_structure',f.id::text,
   jsonb_build_object('school_id',f.school_id,'issued',issued,'updated',refreshed,'retained',retained));
 end if;
 return jsonb_build_object('processed',issued+refreshed+retained,'issued',issued,'updated',refreshed,'retained',retained,'gross',gross);
end
$function$;

-- Examination fee schedules also target a class name, not a single arm.
-- Keep support for older arm-specific p_candidate_class values.
create or replace function public.schoolpro_create_exam_schedule(
 p_school uuid,p_exam_type text,p_session text,p_candidate_class text,p_amount numeric,p_due_date date,p_student_ids uuid[]
) returns jsonb
language plpgsql security definer set search_path to ''
as $function$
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
  or not private.has_school_access(p_school,array['proprietor','administrator','accountant','bursar']::public.school_member_role[])
 then raise exception 'You do not have permission to manage examination fees for this school'; end if;
 if exists(select 1 from unnest(p_student_ids) as selected(student_id) group by student_id having count(*)>1) then raise exception 'Duplicate candidate selection'; end if;
 if exists(
  select 1 from unnest(p_student_ids) x(id)
  left join public.schoolpro_students s on s.id=x.id and s.school_id=p_school and s.status='active'
   and (
    s.class_name=p_candidate_class
    or exists(
     select 1 from public.schoolpro_classes c
     where c.id=s.class_id and c.school_id=s.school_id
      and (c.name=p_candidate_class or concat_ws(' ',c.name,nullif(c.arm,''))=p_candidate_class)
    )
   )
   and (
    not exists(select 1 from public.schoolpro_enrollment_history h where h.school_id=p_school)
    or exists(
     select 1 from public.schoolpro_enrollment_history e
     where e.school_id=p_school and e.student_id=s.id and e.session=p_session
      and (
       e.class_name=p_candidate_class
       or concat_ws(' ',e.class_name,nullif(e.arm,''))=p_candidate_class
       or exists(select 1 from public.schoolpro_classes c where c.id=e.class_id and c.school_id=e.school_id and c.name=p_candidate_class)
       or exists(select 1 from public.schoolpro_classes c where c.id=e.class_id and c.school_id=e.school_id and concat_ws(' ',c.name,nullif(c.arm,''))=p_candidate_class)
      )
    )
   )
  where s.id is null
 ) then raise exception 'Every selected candidate must be an active student in the selected class and academic session'; end if;
 schedule_name:=initcap(replace(p_exam_type,'_',' '))||' Examination Fee';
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
  ) values(
   p_school,student_id,structure_id,schedule_name,'Examination',p_session,p_amount,p_amount,p_due_date,
   0,0,0,'unpaid','Examination candidate fee',actor
  ) returning id into invoice_id;
  insert into public.schoolpro_exam_candidates(school_id,schedule_id,student_id,invoice_id,created_by)
  values(p_school,schedule_id,student_id,invoice_id,actor);
  inserted_count:=inserted_count+1;
 end loop;
 insert into public.audit_logs(actor_id,action,product,target_type,target_id,metadata)
 values(actor,'Examination fee schedule created','schoolpro','exam_fee_schedule',schedule_id::text,
  jsonb_build_object('school_id',p_school,'exam_type',p_exam_type,'session',p_session,'candidate_class',p_candidate_class,'candidate_count',inserted_count,'amount',p_amount));
 return jsonb_build_object('schedule_id',schedule_id,'fee_structure_id',structure_id,'candidates_created',inserted_count);
end;
$function$;
