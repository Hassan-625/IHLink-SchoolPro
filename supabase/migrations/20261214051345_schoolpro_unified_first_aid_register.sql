begin;
create table if not exists public.schoolpro_first_aid_records (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete restrict,
 person_type text not null check(person_type in ('student','staff')),
 student_id uuid references public.schoolpro_students(id) on delete restrict,
 member_id uuid references public.schoolpro_members(id) on delete restrict,
 incident_at timestamptz not null,
 incident_type text not null check(incident_type in ('injury','illness','allergic_reaction','burn','cut','fall','breathing_difficulty','other')),
 severity text not null default 'moderate' check(severity in ('mild','moderate','urgent','emergency')),
 location text,
 symptoms_or_injury text not null check(length(trim(symptoms_or_injury)) between 5 and 3000),
 first_aid_given text not null check(length(trim(first_aid_given)) between 3 and 5000),
 supplies_used text,
 outcome text not null check(outcome in ('returned_to_class','sent_home','referred_to_clinic','emergency_referral','monitoring','other')),
 referral_details text,
 attended_by uuid references public.schoolpro_members(id) on delete restrict,
 guardian_contacted boolean not null default false,
 guardian_contact_note text,
 follow_up_required boolean not null default false,
 follow_up_at date,
 follow_up_note text,
 status text not null default 'treated' check(status in ('treated','referred','follow_up','closed')),
 recorded_by uuid not null references auth.users(id) on delete restrict,
 closed_by uuid references auth.users(id) on delete set null,
 closed_at timestamptz,
 closure_note text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint schoolpro_first_aid_person_type_check check(
  (person_type='student' and student_id is not null and member_id is null)
  or (person_type='staff' and member_id is not null and student_id is null)
 ),
 constraint schoolpro_first_aid_follow_up_check check(not follow_up_required or follow_up_at is not null)
);
create index if not exists schoolpro_first_aid_school_incident_idx
 on public.schoolpro_first_aid_records(school_id,incident_at desc,status);
create index if not exists schoolpro_first_aid_student_idx
 on public.schoolpro_first_aid_records(school_id,student_id,incident_at desc);
create index if not exists schoolpro_first_aid_member_idx
 on public.schoolpro_first_aid_records(school_id,member_id,incident_at desc);
create table if not exists public.schoolpro_first_aid_record_events (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete restrict,
 first_aid_record_id uuid not null references public.schoolpro_first_aid_records(id) on delete restrict,
 event_type text not null,
 actor_id uuid references auth.users(id) on delete set null,
 before_state jsonb,
 after_state jsonb not null,
 created_at timestamptz not null default now()
);
create index if not exists schoolpro_first_aid_record_events_record_idx
 on public.schoolpro_first_aid_record_events(school_id,first_aid_record_id,created_at);
alter table public.schoolpro_first_aid_records enable row level security;
alter table public.schoolpro_first_aid_record_events enable row level security;
revoke all on public.schoolpro_first_aid_records from anon,authenticated;
revoke all on public.schoolpro_first_aid_record_events from anon,authenticated;
grant select on public.schoolpro_first_aid_records to authenticated;
grant select on public.schoolpro_first_aid_record_events to authenticated;

create or replace function private.schoolpro_first_aid_manager(p_school uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
 select auth.uid() is not null and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(p_school)
  and private.schoolpro_module_allowed(p_school,'medical')
  and private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])
$function$;

create policy "SchoolPro first aid records authorised read" on public.schoolpro_first_aid_records
 for select to authenticated using(
  private.schoolpro_first_aid_manager(school_id)
  or (recorded_by=auth.uid() and coalesce(private.is_active_account(),false) and private.schoolpro_operationally_active(school_id) and private.schoolpro_module_allowed(school_id,'medical') and exists(select 1 from public.schoolpro_members m where m.school_id=schoolpro_first_aid_records.school_id and m.user_id=auth.uid() and m.status='active'))
  or exists(select 1 from public.schoolpro_members m where m.id=attended_by and m.school_id=schoolpro_first_aid_records.school_id and m.user_id=auth.uid() and m.status='active' and private.schoolpro_module_allowed(schoolpro_first_aid_records.school_id,'medical'))
  or exists(select 1 from public.schoolpro_members m where m.id=member_id and m.school_id=schoolpro_first_aid_records.school_id and m.user_id=auth.uid() and m.status='active' and private.schoolpro_module_allowed(schoolpro_first_aid_records.school_id,'medical'))
 );
create policy "SchoolPro first aid events authorised read" on public.schoolpro_first_aid_record_events
 for select to authenticated using(
  private.schoolpro_first_aid_manager(school_id)
  or (coalesce(private.is_active_account(),false) and private.schoolpro_operationally_active(school_id) and private.schoolpro_module_allowed(school_id,'medical') and exists(select 1 from public.schoolpro_first_aid_records r where r.id=schoolpro_first_aid_record_events.first_aid_record_id
   and r.school_id=schoolpro_first_aid_record_events.school_id and (r.recorded_by=auth.uid() and exists(select 1 from public.schoolpro_members own where own.school_id=r.school_id and own.user_id=auth.uid() and own.status='active')
    or exists(select 1 from public.schoolpro_members m where m.id=r.attended_by and m.school_id=r.school_id and m.user_id=auth.uid() and m.status='active')
    or exists(select 1 from public.schoolpro_members own_person where own_person.id=r.member_id and own_person.school_id=r.school_id and own_person.user_id=auth.uid() and own_person.status='active'))))
 );

create or replace function private.capture_schoolpro_first_aid_event()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
 insert into public.schoolpro_first_aid_record_events(school_id,first_aid_record_id,event_type,actor_id,before_state,after_state)
 values(new.school_id,new.id,
  case when tg_op='INSERT' then 'record_created'
   when old.status is distinct from new.status then 'status_changed'
   when old.follow_up_note is distinct from new.follow_up_note or old.follow_up_at is distinct from new.follow_up_at then 'follow_up_updated'
   else 'record_updated' end,
  auth.uid(),case when tg_op='INSERT' then null else to_jsonb(old) end,to_jsonb(new));
 return new;
end;$function$;
drop trigger if exists schoolpro_first_aid_event_history on public.schoolpro_first_aid_records;
create trigger schoolpro_first_aid_event_history after insert or update on public.schoolpro_first_aid_records
 for each row execute function private.capture_schoolpro_first_aid_event();
revoke all on function private.capture_schoolpro_first_aid_event() from public,anon,authenticated;

create or replace function private.schoolpro_first_aid_reporter(p_school uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
 select auth.uid() is not null and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(p_school)
  and private.schoolpro_module_allowed(p_school,'medical')
  and private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher','nurse','teacher','class_teacher']::public.school_member_role[])
$function$;

create or replace function public.schoolpro_create_first_aid_record(
 p_school uuid,p_person_type text,p_student uuid,p_member uuid,p_incident_at timestamptz,
 p_incident_type text,p_severity text,p_location text,p_symptoms text,p_first_aid text,p_supplies text,
 p_outcome text,p_referral text,p_attended_by uuid,p_guardian_contacted boolean,p_guardian_note text,
 p_follow_up_required boolean,p_follow_up_at date,p_follow_up_note text
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_id uuid; v_status text;
begin
 if not private.schoolpro_first_aid_reporter(p_school) then raise exception 'Active school staff with First Aid reporting access are required.'; end if;
 if p_person_type not in ('student','staff') or p_incident_at is null
  or p_incident_type not in ('injury','illness','allergic_reaction','burn','cut','fall','breathing_difficulty','other')
  or p_severity not in ('mild','moderate','urgent','emergency')
  or length(trim(coalesce(p_symptoms,''))) not between 5 and 3000
  or length(trim(coalesce(p_first_aid,''))) not between 3 and 5000
  or p_outcome not in ('returned_to_class','sent_home','referred_to_clinic','emergency_referral','monitoring','other') then
  raise exception 'Complete the incident type, severity, description, first aid given and outcome.';
 end if;
 if p_person_type='student' then
  if p_student is null or p_member is not null or not exists(select 1 from public.schoolpro_students s where s.id=p_student and s.school_id=p_school) then
   raise exception 'Choose a student belonging to this school.';
  end if;
  if p_guardian_contacted and length(trim(coalesce(p_guardian_note,'')))<3 then raise exception 'Record the guardian contact details.'; end if;
 else
  if p_member is null or p_student is not null or not exists(select 1 from public.schoolpro_members m where m.id=p_member and m.school_id=p_school and m.status='active' and m.employment_status='active') then
   raise exception 'Choose an active staff member belonging to this school.';
  end if;
  if coalesce(p_guardian_contacted,false) then raise exception 'Guardian contact is only applicable to student records.'; end if;
 end if;
 if not exists(select 1 from public.schoolpro_members m where m.id=p_attended_by and m.school_id=p_school and m.status='active' and m.employment_status='active') then
  raise exception 'Choose the active staff member who administered first aid.';
 end if;
 if coalesce(p_follow_up_required,false) and p_follow_up_at is null then raise exception 'Choose a follow-up date.';
 end if;
 v_status:=case when p_outcome in ('referred_to_clinic','emergency_referral') then 'referred'
  when coalesce(p_follow_up_required,false) then 'follow_up' else 'treated' end;
 insert into public.schoolpro_first_aid_records(school_id,person_type,student_id,member_id,incident_at,incident_type,severity,location,
  symptoms_or_injury,first_aid_given,supplies_used,outcome,referral_details,attended_by,guardian_contacted,guardian_contact_note,
  follow_up_required,follow_up_at,follow_up_note,status,recorded_by)
 values(p_school,p_person_type,p_student,p_member,p_incident_at,p_incident_type,p_severity,nullif(trim(coalesce(p_location,'')),''),
  trim(p_symptoms),trim(p_first_aid),nullif(trim(coalesce(p_supplies,'')),''),p_outcome,nullif(trim(coalesce(p_referral,'')),''),
  p_attended_by,coalesce(p_guardian_contacted,false),nullif(trim(coalesce(p_guardian_note,'')),''),
  coalesce(p_follow_up_required,false),p_follow_up_at,nullif(trim(coalesce(p_follow_up_note,'')),''),v_status,auth.uid())
 returning id into v_id;
 return v_id;
end;$function$;

create or replace function public.schoolpro_update_first_aid_follow_up(
 p_record uuid,p_follow_up_required boolean,p_follow_up_at date,p_follow_up_note text,p_status text
) returns void language plpgsql security definer set search_path=''
as $function$
declare v_row public.schoolpro_first_aid_records;
begin
 select * into v_row from public.schoolpro_first_aid_records where id=p_record for update;
 if v_row.id is null or not private.schoolpro_first_aid_manager(v_row.school_id) then raise exception 'Authorised clinic access is required.'; end if;
 if v_row.status='closed' then raise exception 'Closed first aid records cannot be changed.'; end if;
 if p_status not in ('treated','referred','follow_up') then raise exception 'Choose a valid first aid record status.'; end if;
 if coalesce(p_follow_up_required,false) and p_follow_up_at is null then raise exception 'Choose a follow-up date.'; end if;
 update public.schoolpro_first_aid_records set follow_up_required=coalesce(p_follow_up_required,false),
  follow_up_at=p_follow_up_at,follow_up_note=nullif(trim(coalesce(p_follow_up_note,'')),''),
  status=p_status,updated_at=now() where id=p_record;
end;$function$;

create or replace function public.schoolpro_close_first_aid_record(p_record uuid,p_note text)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_row public.schoolpro_first_aid_records;
begin
 select * into v_row from public.schoolpro_first_aid_records where id=p_record for update;
 if v_row.id is null or not private.schoolpro_first_aid_manager(v_row.school_id) then raise exception 'Authorised clinic access is required.'; end if;
 if v_row.status='closed' or length(trim(coalesce(p_note,'')))<5 then raise exception 'Provide a closure note for an open record.'; end if;
 update public.schoolpro_first_aid_records set status='closed',closed_by=auth.uid(),closed_at=now(),closure_note=trim(p_note),updated_at=now() where id=p_record;
end;$function$;

revoke all on function public.schoolpro_create_first_aid_record(uuid,text,uuid,uuid,timestamptz,text,text,text,text,text,text,text,text,uuid,boolean,text,boolean,date,text) from public,anon;
revoke all on function public.schoolpro_update_first_aid_follow_up(uuid,boolean,date,text,text) from public,anon;
revoke all on function public.schoolpro_close_first_aid_record(uuid,text) from public,anon;
grant execute on function public.schoolpro_create_first_aid_record(uuid,text,uuid,uuid,timestamptz,text,text,text,text,text,text,text,text,uuid,boolean,text,boolean,date,text) to authenticated;
grant execute on function public.schoolpro_update_first_aid_follow_up(uuid,boolean,date,text,text) to authenticated;
grant execute on function public.schoolpro_close_first_aid_record(uuid,text) to authenticated;

-- Migrate existing student-only First Aid incidents into the unified student/staff register.
-- Keep the original incident tables intact for historical compatibility.
insert into public.schoolpro_first_aid_records(
 id,school_id,person_type,student_id,member_id,incident_at,incident_type,severity,location,
 symptoms_or_injury,first_aid_given,supplies_used,outcome,referral_details,attended_by,
 guardian_contacted,guardian_contact_note,follow_up_required,follow_up_at,follow_up_note,status,
 recorded_by,closed_by,closed_at,closure_note,created_at,updated_at
)
select i.id,i.school_id,'student',i.student_id,null,i.incident_at,
 case lower(trim(i.incident_type))
  when 'injury' then 'injury' when 'illness' then 'illness' when 'fever or illness' then 'illness'
  when 'allergic reaction' then 'allergic_reaction' when 'allergic_reaction' then 'allergic_reaction'
  when 'burn' then 'burn' when 'cut or wound' then 'cut' when 'cut' then 'cut'
  when 'fall' then 'fall' when 'breathing difficulty' then 'breathing_difficulty'
  when 'breathing_difficulty' then 'breathing_difficulty' else 'other' end,
 case i.severity when 'minor' then 'mild' when 'serious' then 'urgent' else i.severity end,
 nullif(trim(i.location),''),
 left(coalesce(nullif(trim(i.description),''),nullif(trim(i.symptoms),''),'Incident details migrated from the previous First Aid register.'),3000),
 coalesce(nullif(trim(i.first_aid_administered),''),'Treatment details not recorded in the previous register.'),
 null,
 case when i.referral_required then 'referred_to_clinic' else 'monitoring' end,
 nullif(trim(i.referral_destination),''),
 null,
 i.guardian_contacted,nullif(trim(i.guardian_contact_notes),''),
 i.follow_up_required,case when i.follow_up_at is null then null else i.follow_up_at::date end,null,
 case when i.status='closed' then 'closed' when i.status='referred' then 'referred' when i.status='follow_up' then 'follow_up' else 'treated' end,
 i.created_by,i.closed_by,i.closed_at,
 case when i.status='closed' then coalesce(nullif(trim(i.outcome),''),'Closed record migrated from the previous First Aid register.') else null end,
 i.created_at,i.updated_at
from public.schoolpro_first_aid_incidents i
on conflict(id) do nothing;

insert into public.schoolpro_first_aid_record_events(id,school_id,first_aid_record_id,event_type,actor_id,before_state,after_state,created_at)
select e.id,e.school_id,e.incident_id,e.event_type,e.actor_id,e.before_state,e.after_state,e.created_at
from public.schoolpro_first_aid_events e
on conflict(id) do nothing;

commit;
