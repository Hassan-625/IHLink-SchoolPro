begin;

alter table public.schoolpro_first_aid_records
  add column if not exists hospital_taken boolean not null default false,
  add column if not exists hospital_name text,
  add column if not exists hospital_departure_at timestamptz,
  add column if not exists hospital_transport text,
  add column if not exists hospital_accompanied_by text,
  add column if not exists hospital_notes text;

alter table public.schoolpro_first_aid_records
  drop constraint if exists schoolpro_first_aid_hospital_transfer_check;
alter table public.schoolpro_first_aid_records
  add constraint schoolpro_first_aid_hospital_transfer_check check (
    not hospital_taken or (
      person_type = 'student'
      and length(trim(coalesce(hospital_name,''))) >= 2
      and hospital_departure_at is not null
      and length(trim(coalesce(hospital_transport,''))) >= 2
      and length(trim(coalesce(hospital_accompanied_by,''))) >= 2
    )
  );

create or replace function public.schoolpro_create_first_aid_record_with_hospital(
 p_school uuid,p_person_type text,p_student uuid,p_member uuid,p_incident_at timestamptz,
 p_incident_type text,p_severity text,p_location text,p_symptoms text,p_first_aid text,p_supplies text,
 p_outcome text,p_referral text,p_attended_by uuid,p_guardian_contacted boolean,p_guardian_note text,
 p_follow_up_required boolean,p_follow_up_at date,p_follow_up_note text,
 p_hospital_taken boolean,p_hospital_name text,p_hospital_departure_at timestamptz,
 p_hospital_transport text,p_hospital_accompanied_by text,p_hospital_notes text
) returns uuid
language plpgsql
security definer
set search_path=''
as $function$
declare v_id uuid;
begin
 if coalesce(p_hospital_taken,false) then
  if p_person_type <> 'student'
   or length(trim(coalesce(p_hospital_name,''))) < 2
   or p_hospital_departure_at is null
   or length(trim(coalesce(p_hospital_transport,''))) < 2
   or length(trim(coalesce(p_hospital_accompanied_by,''))) < 2 then
   raise exception 'For a student hospital transfer, record the hospital, departure time, transport and accompanying person.';
  end if;
 end if;

 v_id := public.schoolpro_create_first_aid_record(
  p_school,p_person_type,p_student,p_member,p_incident_at,p_incident_type,p_severity,
  p_location,p_symptoms,p_first_aid,p_supplies,p_outcome,p_referral,p_attended_by,
  p_guardian_contacted,p_guardian_note,p_follow_up_required,p_follow_up_at,p_follow_up_note
 );

 if coalesce(p_hospital_taken,false) then
  update public.schoolpro_first_aid_records
   set hospital_taken=true,
       hospital_name=trim(p_hospital_name),
       hospital_departure_at=p_hospital_departure_at,
       hospital_transport=trim(p_hospital_transport),
       hospital_accompanied_by=trim(p_hospital_accompanied_by),
       hospital_notes=nullif(trim(coalesce(p_hospital_notes,'')),''),
       updated_at=now()
   where id=v_id and school_id=p_school;
 end if;
 return v_id;
end;
$function$;

revoke all on function public.schoolpro_create_first_aid_record_with_hospital(
 uuid,text,uuid,uuid,timestamptz,text,text,text,text,text,text,text,text,uuid,boolean,text,boolean,date,text,boolean,text,timestamptz,text,text,text
) from public,anon;
grant execute on function public.schoolpro_create_first_aid_record_with_hospital(
 uuid,text,uuid,uuid,timestamptz,text,text,text,text,text,text,text,text,uuid,boolean,text,boolean,date,text,boolean,text,timestamptz,text,text,text
) to authenticated;

commit;
