-- Honour the same explicit personnel permission in linked-imprest expense validation
-- that the expense INSERT policy already requires.
create or replace function private.validate_schoolpro_expense_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare v_request public.schoolpro_imprest_requests;
begin
 if new.imprest_id is null then return new; end if;

 select * into v_request
 from public.schoolpro_imprest_requests
 where id=new.imprest_id
   and school_id=new.school_id
   and session=new.session;

 if v_request.id is null or v_request.status<>'disbursed' then
  raise exception 'An expense can only be linked to a disbursed imprest from the same school and session.';
 end if;

 if v_request.requested_by<>auth.uid()
  and not private.schoolpro_finance_user_can(new.school_id,'submit_expense') then
  raise exception 'You can only record expenses against your own imprest request unless you have the submit-expense permission.';
 end if;

 return new;
end;
$function$;
