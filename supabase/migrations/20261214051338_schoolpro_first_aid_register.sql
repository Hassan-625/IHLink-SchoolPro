begin;
create table if not exists public.schoolpro_first_aid_incidents (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete restrict,
 student_id uuid not null references public.schoolpro_students(id) on delete restrict,
 created_by uuid not null references auth.users(id) on delete restrict,
 incident_at timestamptz not null,
 location text not null default '',
 incident_type text not null check(length(trim(incident_type)) between 2 and 100),
 severity text not null default 'minor' check(severity in ('minor','moderate','serious','emergency')),
 description text not null check(length(trim(description)) between 5 and 3000),
 symptoms text not null default '',
 first_aid_administered text not null default '',
 guardian_contacted boolean not null default false,
 guardian_contacted_at timestamptz,
 guardian_contact_notes text not null default '',
 referral_required boolean not null default false,
 referral_destination text not null default '',
 referred_at timestamptz,
 follow_up_required boolean not null default false,
 follow_up_at timestamptz,
 outcome text not null default '',
 status text not null default 'reported' check(status in ('reported','under_care','referred','follow_up','closed')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 closed_by uuid references auth.users(id) on delete set null,
 closed_at timestamptz,
 constraint schoolpro_first_aid_follow_up_date_check check(not follow_up_required or follow_up_at is not null),
 constraint schoolpro_first_aid_referral_destination_check check(not referral_required or length(trim(referral_destination))>=2),
 constraint schoolpro_first_aid_guardian_contact_check check(not guardian_contacted or guardian_contacted_at is not null)
);
create index if not exists schoolpro_first_aid_school_date_idx on public.schoolpro_first_aid_incidents(school_id,incident_at desc);
create index if not exists schoolpro_first_aid_student_date_idx on public.schoolpro_first_aid_incidents(school_id,student_id,incident_at desc);
create table if not exists public.schoolpro_first_aid_events (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete restrict,
 incident_id uuid not null references public.schoolpro_first_aid_incidents(id) on delete restrict,
 event_type text not null,
 actor_id uuid references auth.users(id) on delete set null,
 before_state jsonb,
 after_state jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.schoolpro_first_aid_incidents enable row level security;
alter table public.schoolpro_first_aid_events enable row level security;
revoke all on public.schoolpro_first_aid_incidents from anon,authenticated;
revoke all on public.schoolpro_first_aid_events from anon,authenticated;
grant select on public.schoolpro_first_aid_incidents to authenticated;
grant select on public.schoolpro_first_aid_events to authenticated;
create policy "SchoolPro First Aid incident scoped read" on public.schoolpro_first_aid_incidents
 for select to authenticated using (
  private.schoolpro_module_allowed(school_id,'medical')
  and (
   private.has_school_access(school_id,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])
   or created_by=auth.uid()
  )
 );
create policy "SchoolPro First Aid event scoped read" on public.schoolpro_first_aid_events
 for select to authenticated using (
  private.schoolpro_module_allowed(school_id,'medical')
  and exists(select 1 from public.schoolpro_first_aid_incidents i where i.id=schoolpro_first_aid_events.incident_id and i.school_id=schoolpro_first_aid_events.school_id
   and (i.created_by=auth.uid() or private.has_school_access(i.school_id,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])))
 );
create or replace function private.capture_schoolpro_first_aid_event()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
 insert into public.schoolpro_first_aid_events(school_id,incident_id,event_type,actor_id,before_state,after_state)
 values(new.school_id,new.id,
  case when tg_op='INSERT' then 'incident_reported'
   when old.status is distinct from new.status then 'status_changed'
   when old.first_aid_administered is distinct from new.first_aid_administered then 'treatment_updated'
   else 'incident_updated' end,
  auth.uid(),case when tg_op='INSERT' then null else to_jsonb(old) end,to_jsonb(new));
 return new;
end;$function$;
drop trigger if exists schoolpro_first_aid_event_history on public.schoolpro_first_aid_incidents;
create trigger schoolpro_first_aid_event_history after insert or update on public.schoolpro_first_aid_incidents
 for each row execute function private.capture_schoolpro_first_aid_event();
revoke all on function private.capture_schoolpro_first_aid_event() from public,anon,authenticated;

create or replace function public.schoolpro_create_first_aid_incident(
 p_school uuid,p_student uuid,p_incident_at timestamptz,p_location text,p_incident_type text,p_severity text,
 p_description text,p_symptoms text default null
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_id uuid;
begin
 if auth.uid() is null or not private.is_active_account() or not private.schoolpro_operationally_active(p_school)
  or not private.schoolpro_module_allowed(p_school,'medical')
  or not private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher','nurse','teacher','class_teacher']::public.school_member_role[]) then
  raise exception 'An active school staff member with First Aid reporting access is required.';
 end if;
 if not exists(select 1 from public.schoolpro_students s where s.id=p_student and s.school_id=p_school) then raise exception 'Choose a student in this school.'; end if;
 if p_incident_at is null or p_incident_at>now()+interval '1 day' then raise exception 'Enter a valid incident date and time.'; end if;
 if length(trim(coalesce(p_incident_type,''))) not between 2 and 100 or length(trim(coalesce(p_description,''))) not between 5 and 3000 then
  raise exception 'Enter the incident type and a description of at least five characters.';
 end if;
 if p_severity not in ('minor','moderate','serious','emergency') then raise exception 'Choose a valid incident severity.'; end if;
 insert into public.schoolpro_first_aid_incidents(school_id,student_id,created_by,incident_at,location,incident_type,severity,description,symptoms)
 values(p_school,p_student,auth.uid(),p_incident_at,coalesce(trim(p_location),''),trim(p_incident_type),p_severity,trim(p_description),coalesce(trim(p_symptoms),''))
 returning id into v_id;
 return v_id;
end;$function$;

create or replace function public.schoolpro_update_first_aid_incident(
 p_id uuid,p_first_aid text,p_guardian_contacted boolean,p_guardian_contacted_at timestamptz,p_guardian_contact_notes text,
 p_referral_required boolean,p_referral_destination text,p_referred_at timestamptz,p_follow_up_required boolean,
 p_follow_up_at timestamptz,p_outcome text,p_status text
) returns void language plpgsql security definer set search_path=''
as $function$
declare v_row public.schoolpro_first_aid_incidents;
begin
 select * into v_row from public.schoolpro_first_aid_incidents where id=p_id for update;
 if v_row.id is null then raise exception 'First Aid incident not found.'; end if;
 if auth.uid() is null or not private.is_active_account() or not private.schoolpro_operationally_active(v_row.school_id)
  or not private.schoolpro_module_allowed(v_row.school_id,'medical')
  or not private.has_school_access(v_row.school_id,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[]) then
  raise exception 'Only the school clinic or authorised school leadership can update treatment and follow-up details.';
 end if;
 if p_status not in ('reported','under_care','referred','follow_up','closed') then raise exception 'Choose a valid incident status.'; end if;
 if p_guardian_contacted and p_guardian_contacted_at is null then raise exception 'Record when the guardian was contacted.'; end if;
 if p_referral_required and length(trim(coalesce(p_referral_destination,'')))<2 then raise exception 'Enter the hospital or referral destination.'; end if;
 if p_follow_up_required and p_follow_up_at is null then raise exception 'Choose a follow-up date.'; end if;
 if p_status='closed' and length(trim(coalesce(p_outcome,'')))<3 then raise exception 'Enter the outcome before closing the incident.'; end if;
 update public.schoolpro_first_aid_incidents set
  first_aid_administered=coalesce(trim(p_first_aid),''),
  guardian_contacted=coalesce(p_guardian_contacted,false),
  guardian_contacted_at=case when p_guardian_contacted then p_guardian_contacted_at else null end,
  guardian_contact_notes=coalesce(trim(p_guardian_contact_notes),''),
  referral_required=coalesce(p_referral_required,false),
  referral_destination=case when p_referral_required then coalesce(trim(p_referral_destination),'') else '' end,
  referred_at=case when p_referral_required then coalesce(p_referred_at,now()) else null end,
  follow_up_required=coalesce(p_follow_up_required,false),
  follow_up_at=case when p_follow_up_required then p_follow_up_at else null end,
  outcome=coalesce(trim(p_outcome),''),
  status=p_status,closed_by=case when p_status='closed' then auth.uid() else null end,
  closed_at=case when p_status='closed' then now() else null end,updated_at=now()
 where id=p_id;
end;$function$;
revoke all on function public.schoolpro_create_first_aid_incident(uuid,uuid,timestamptz,text,text,text,text,text) from public,anon;
revoke all on function public.schoolpro_update_first_aid_incident(uuid,text,boolean,timestamptz,text,boolean,text,timestamptz,boolean,timestamptz,text,text) from public,anon;
grant execute on function public.schoolpro_create_first_aid_incident(uuid,uuid,timestamptz,text,text,text,text,text) to authenticated;
grant execute on function public.schoolpro_update_first_aid_incident(uuid,text,boolean,timestamptz,text,boolean,text,timestamptz,boolean,timestamptz,text,text) to authenticated;
commit;
