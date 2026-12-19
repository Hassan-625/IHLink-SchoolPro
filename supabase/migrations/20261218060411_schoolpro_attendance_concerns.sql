-- Configurable attendance-concern monitoring and audited staff/guardian escalation.
-- Late attendance counts as attended; it remains a separate punctuality signal.
-- Guardian notification defaults to after school review, not automatic messaging.

create table public.schoolpro_attendance_concern_settings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  late_threshold integer not null default 3 check (late_threshold between 1 and 100),
  late_lookback_instructional_days integer not null default 10 check (late_lookback_instructional_days between 1 and 180),
  absence_threshold integer not null default 4 check (absence_threshold between 1 and 100),
  absence_lookback_instructional_days integer not null default 10 check (absence_lookback_instructional_days between 1 and 180),
  unexplained_absence_threshold integer not null default 2 check (unexplained_absence_threshold between 1 and 100),
  unexplained_absence_lookback_instructional_days integer not null default 10 check (unexplained_absence_lookback_instructional_days between 1 and 180),
  guardian_notification_mode text not null default 'after_review'
    check (guardian_notification_mode in ('after_review','immediate')),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  constraint schoolpro_attendance_concern_settings_school_key unique (school_id)
);

create table public.schoolpro_attendance_concerns (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  class_id uuid not null references public.schoolpro_classes(id) on delete cascade,
  session text not null,
  term text not null default '',
  concern_type text not null check (concern_type in ('repeated_lateness','frequent_absence','unexplained_absence')),
  threshold integer not null check (threshold > 0),
  observed_count integer not null check (observed_count >= 0),
  lookback_instructional_days integer not null check (lookback_instructional_days > 0),
  window_start date not null,
  window_end date not null,
  status text not null default 'open'
    check (status in ('open','under_review','parent_notified','resolved')),
  assigned_member_id uuid references public.schoolpro_members(id) on delete set null,
  parent_notified_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text,
  resolved_at timestamptz,
  resolved_by uuid,
  resolution_note text,
  last_triggered_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schoolpro_attendance_concerns_window_check check (window_end >= window_start),
  constraint schoolpro_attendance_concerns_active_threshold_check check (status='resolved' or observed_count >= threshold)
);

create unique index schoolpro_attendance_concerns_active_key
  on public.schoolpro_attendance_concerns(school_id,student_id,session,term,concern_type)
  where status <> 'resolved';
create index schoolpro_attendance_concerns_school_status_idx
  on public.schoolpro_attendance_concerns(school_id,status,last_triggered_at desc);
create index schoolpro_attendance_concerns_student_idx
  on public.schoolpro_attendance_concerns(student_id,session,concern_type);

create table public.schoolpro_attendance_concern_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  concern_id uuid not null references public.schoolpro_attendance_concerns(id) on delete cascade,
  actor_user_id uuid,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index schoolpro_attendance_concern_events_lookup_idx
  on public.schoolpro_attendance_concern_events(concern_id,created_at);

alter table public.schoolpro_attendance_concern_settings enable row level security;
create or replace function private.schoolpro_can_read_attendance_concern(p_school uuid,p_class uuid,p_student uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select auth.uid() is not null and private.is_active_account() and (
    private.is_admin(array['super_admin']::public.user_role[]) or private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher','discipline_master']::public.school_member_role[])
    or exists (
      select 1 from public.schoolpro_classes c
      join public.schoolpro_members m on m.id=c.form_teacher_id and m.school_id=c.school_id
      where c.id=p_class and c.school_id=p_school and c.archived_at is null
        and m.user_id=auth.uid() and m.status='active'
        and m.role::text in ('teacher','class_teacher')
    )
    or exists (
      select 1 from public.schoolpro_guardian_links gl
      where gl.school_id=p_school and gl.student_id=p_student
        and gl.guardian_user_id=auth.uid() and gl.status='active'
    )
  );
$function$;
revoke all on function private.schoolpro_can_read_attendance_concern(uuid,uuid,uuid) from public,anon;
grant execute on function private.schoolpro_can_read_attendance_concern(uuid,uuid,uuid) to authenticated;


alter table public.schoolpro_attendance_concerns enable row level security;
alter table public.schoolpro_attendance_concern_events enable row level security;

insert into public.schoolpro_attendance_concern_settings(school_id)
select s.id from public.schoolpro_schools s
on conflict (school_id) do nothing;

create or replace function private.schoolpro_seed_attendance_concern_settings()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
  insert into public.schoolpro_attendance_concern_settings(school_id)
  values(new.id) on conflict (school_id) do nothing;
  return new;
end;
$function$;
revoke all on function private.schoolpro_seed_attendance_concern_settings() from public,anon,authenticated;
create trigger schoolpro_seed_attendance_concern_settings
after insert on public.schoolpro_schools
for each row execute function private.schoolpro_seed_attendance_concern_settings();

create or replace function private.schoolpro_can_read_attendance_concern_settings(p_school uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select auth.uid() is not null and private.is_active_account() and (
    private.is_admin(array['super_admin']::public.user_role[])
    or private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher','discipline_master']::public.school_member_role[])
    or exists (
      select 1 from public.schoolpro_classes c
      join public.schoolpro_members m on m.id=c.form_teacher_id and m.school_id=c.school_id
      where c.school_id=p_school and m.user_id=auth.uid() and m.status='active'
        and m.role::text in ('teacher','class_teacher')
    )
  );
$function$;
revoke all on function private.schoolpro_can_read_attendance_concern_settings(uuid) from public,anon;
grant execute on function private.schoolpro_can_read_attendance_concern_settings(uuid) to authenticated;

create policy "Attendance concern settings leaders read"
  on public.schoolpro_attendance_concern_settings for select to authenticated
  using (private.schoolpro_can_read_attendance_concern_settings(school_id));
create policy "Attendance concern settings leaders manage"
  on public.schoolpro_attendance_concern_settings for all to authenticated
  using ((private.is_admin(array['super_admin']::public.user_role[]) or private.has_school_access(school_id, array['proprietor','administrator']::public.school_member_role[])))
  with check ((private.is_admin(array['super_admin']::public.user_role[]) or private.has_school_access(school_id, array['proprietor','administrator']::public.school_member_role[])));

create or replace function private.schoolpro_can_read_attendance_concern_row(
  p_school uuid,p_class uuid,p_student uuid,p_parent_notified boolean
)
returns boolean language sql stable security definer set search_path=''
as $function$
  select private.schoolpro_can_read_attendance_concern(p_school,p_class,p_student)
    and (
      private.is_admin(array['super_admin']::public.user_role[])
      or private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher','discipline_master']::public.school_member_role[])
      or exists (
        select 1 from public.schoolpro_classes c
        join public.schoolpro_members m on m.id=c.form_teacher_id and m.school_id=c.school_id
        where c.id=p_class and c.school_id=p_school and m.user_id=auth.uid()
          and m.status='active' and m.role::text in ('teacher','class_teacher')
      )
      or (
        coalesce(p_parent_notified,false)
        and exists(select 1 from public.schoolpro_guardian_links gl
          where gl.school_id=p_school and gl.student_id=p_student
            and gl.guardian_user_id=auth.uid() and gl.status='active')
      )
    );
$function$;
revoke all on function private.schoolpro_can_read_attendance_concern_row(uuid,uuid,uuid,boolean) from public,anon;
grant execute on function private.schoolpro_can_read_attendance_concern_row(uuid,uuid,uuid,boolean) to authenticated;

create policy "Attendance concerns assigned staff and linked guardians read"
  on public.schoolpro_attendance_concerns for select to authenticated
  using (private.schoolpro_can_read_attendance_concern_row(school_id,class_id,student_id,parent_notified_at is not null));
create policy "Attendance concern leaders update"
  on public.schoolpro_attendance_concerns for update to authenticated
  using ((private.is_admin(array['super_admin']::public.user_role[]) or private.has_school_access(school_id, array['proprietor','administrator']::public.school_member_role[])))
  with check ((private.is_admin(array['super_admin']::public.user_role[]) or private.has_school_access(school_id, array['proprietor','administrator']::public.school_member_role[])));

create or replace function private.schoolpro_can_read_attendance_concern_events(p_school uuid,p_class uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select auth.uid() is not null and private.is_active_account() and (
    private.is_admin(array['super_admin']::public.user_role[])
    or private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher','discipline_master']::public.school_member_role[])
    or exists (
      select 1 from public.schoolpro_classes c
      join public.schoolpro_members m on m.id=c.form_teacher_id and m.school_id=c.school_id
      where c.id=p_class and c.school_id=p_school
        and m.user_id=auth.uid() and m.status='active'
        and m.role::text in ('teacher','class_teacher')
    )
  );
$function$;
revoke all on function private.schoolpro_can_read_attendance_concern_events(uuid,uuid) from public,anon;
grant execute on function private.schoolpro_can_read_attendance_concern_events(uuid,uuid) to authenticated;

create policy "Attendance concern events assigned staff read"
  on public.schoolpro_attendance_concern_events for select to authenticated
  using (exists (
    select 1 from public.schoolpro_attendance_concerns c
    where c.id=schoolpro_attendance_concern_events.concern_id
      and private.schoolpro_can_read_attendance_concern_events(c.school_id,c.class_id)
  ));

revoke all on public.schoolpro_attendance_concern_settings from public,anon;
revoke all on public.schoolpro_attendance_concerns from public,anon;
revoke all on public.schoolpro_attendance_concern_events from public,anon;
grant select,insert,update,delete on public.schoolpro_attendance_concern_settings to authenticated;
grant select,update on public.schoolpro_attendance_concerns to authenticated;
grant select on public.schoolpro_attendance_concern_events to authenticated;

create or replace function private.schoolpro_touch_attendance_concern_row()
returns trigger language plpgsql set search_path=''
as $function$
begin
  if tg_op='UPDATE' then
    new.school_id:=old.school_id;
    new.created_at:=old.created_at;
    new.created_by:=old.created_by;
  else
    new.created_by:=auth.uid();
  end if;
  new.updated_at:=now();
  new.updated_by:=auth.uid();
  return new;
end;
$function$;
revoke all on function private.schoolpro_touch_attendance_concern_row() from public,anon,authenticated;

create trigger schoolpro_attendance_concern_settings_touch
before insert or update on public.schoolpro_attendance_concern_settings
for each row execute function private.schoolpro_touch_attendance_concern_row();

create or replace function private.schoolpro_record_attendance_concern_event(
  p_school uuid,p_concern uuid,p_type text,p_details jsonb default '{}'::jsonb
) returns void language sql security definer set search_path=''
as $function$
  insert into public.schoolpro_attendance_concern_events(school_id,concern_id,actor_user_id,event_type,details)
  values(p_school,p_concern,auth.uid(),p_type,coalesce(p_details,'{}'::jsonb));
$function$;
revoke all on function private.schoolpro_record_attendance_concern_event(uuid,uuid,text,jsonb) from public,anon,authenticated;

create or replace function private.schoolpro_evaluate_attendance_concerns()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare
  v_school uuid;
  v_student uuid;
  v_class uuid;
  v_session text;
  v_term text;
  v_settings public.schoolpro_attendance_concern_settings%rowtype;
  v_form_master uuid;
  v_late_count integer;
  v_absence_count integer;
  v_absent_count integer;
  v_late_start date;
  v_absence_start date;
  v_absent_start date;
  v_late_dates date[];
  v_absence_dates date[];
  v_unexplained_dates date[];
  v_term_start date;
  v_term_end date;
  v_admission_date date;
  v_transfer_date date;
  v_window_start date;
  v_window_end date;
  v_concern uuid;
  v_type text;
  v_threshold integer;
  v_lookback integer;
  v_count integer;
  v_start date;
begin
  if tg_op='DELETE' then
    v_school:=old.school_id; v_student:=old.student_id; v_class:=old.class_id;
    v_session:=old.session; v_term:=old.term; v_window_end:=old.attendance_date;
  else
    v_school:=new.school_id; v_student:=new.student_id; v_class:=new.class_id;
    v_session:=new.session; v_term:=new.term; v_window_end:=new.attendance_date;
  end if;
  if v_session is null or v_session='' then return null; end if;
  v_term:=coalesce(v_term,'');

  select * into v_settings from public.schoolpro_attendance_concern_settings
   where school_id=v_school and enabled=true;
  if not found then return null; end if;

  select c.form_teacher_id into v_form_master
    from public.schoolpro_classes c where c.id=v_class and c.school_id=v_school;

  select t.term_start_date,t.term_end_date
    into v_term_start,v_term_end
  from public.schoolpro_result_term_settings t
  where t.school_id=v_school and t.session=v_session and t.term=v_term
  limit 1;
  if not found or v_term_start is null or v_term_end is null then return null; end if;

  select s.admission_date,s.transferred_out_at::date
    into v_admission_date,v_transfer_date
  from public.schoolpro_students s
  where s.id=v_student and s.school_id=v_school;
  if not found then return null; end if;

  v_window_start:=greatest(v_term_start,coalesce(v_admission_date,v_term_start));
  -- Re-evaluate against the latest attendance date for the whole student/term,
  -- not merely the date of the row being corrected. Otherwise correcting an
  -- earlier absence would silently exclude later absences from the lookback.
  select greatest(v_window_end,coalesce(max(a.attendance_date),v_window_end))
    into v_window_end
  from public.schoolpro_attendance a
  where a.school_id=v_school and a.student_id=v_student
    and a.session=v_session and coalesce(a.term,'')=v_term;
  v_window_end:=least(v_window_end,v_term_end,coalesce(v_transfer_date,v_term_end));
  if v_window_end<v_window_start then return null; end if;

  select coalesce(array_agg(recent.calendar_date order by recent.calendar_date desc),array[]::date[])
    into v_late_dates
  from (
    select d.day::date as calendar_date
    from pg_catalog.generate_series(v_window_start,v_window_end,interval '1 day') d(day)
    where private.schoolpro_is_instructional_day(v_school,v_session,v_class,d.day::date)
    order by d.day desc limit v_settings.late_lookback_instructional_days
  ) recent;

  select coalesce(array_agg(recent.calendar_date order by recent.calendar_date desc),array[]::date[])
    into v_absence_dates
  from (
    select d.day::date as calendar_date
    from pg_catalog.generate_series(v_window_start,v_window_end,interval '1 day') d(day)
    where private.schoolpro_is_instructional_day(v_school,v_session,v_class,d.day::date)
    order by d.day desc limit v_settings.absence_lookback_instructional_days
  ) recent;

  select coalesce(array_agg(recent.calendar_date order by recent.calendar_date desc),array[]::date[])
    into v_unexplained_dates
  from (
    select d.day::date as calendar_date
    from pg_catalog.generate_series(v_window_start,v_window_end,interval '1 day') d(day)
    where private.schoolpro_is_instructional_day(v_school,v_session,v_class,d.day::date)
    order by d.day desc limit v_settings.unexplained_absence_lookback_instructional_days
  ) recent;

  select count(*) filter(where a.status='late'),
         min(a.attendance_date) filter(where a.status='late')
    into v_late_count,v_late_start
  from public.schoolpro_attendance a
  where a.school_id=v_school and a.student_id=v_student
    and a.session=v_session and coalesce(a.term,'')=v_term
    and a.attendance_date=any(v_late_dates);

  select count(*) filter(where a.status='absent'),
         min(a.attendance_date) filter(where a.status='absent')
    into v_absence_count,v_absence_start
  from public.schoolpro_attendance a
  where a.school_id=v_school and a.student_id=v_student
    and a.session=v_session and coalesce(a.term,'')=v_term
    and a.attendance_date=any(v_absence_dates);

  select count(*) filter(where a.status='absent' and nullif(btrim(a.notes),'') is null),
         min(a.attendance_date) filter(where a.status='absent' and nullif(btrim(a.notes),'') is null)
    into v_absent_count,v_absent_start
  from public.schoolpro_attendance a
  where a.school_id=v_school and a.student_id=v_student
    and a.session=v_session and coalesce(a.term,'')=v_term
    and a.attendance_date=any(v_unexplained_dates);

  for v_type,v_threshold,v_lookback,v_count,v_start in
    select 'repeated_lateness',v_settings.late_threshold,v_settings.late_lookback_instructional_days,v_late_count,v_late_start
    union all
    select 'frequent_absence',v_settings.absence_threshold,v_settings.absence_lookback_instructional_days,v_absence_count,v_absence_start
    union all
    select 'unexplained_absence',v_settings.unexplained_absence_threshold,v_settings.unexplained_absence_lookback_instructional_days,v_absent_count,v_absent_start
  loop
    if coalesce(v_count,0)<v_threshold or v_start is null then
      v_concern:=null;
      update public.schoolpro_attendance_concerns
         set observed_count=coalesce(v_count,0),
             threshold=v_threshold,
             lookback_instructional_days=v_lookback,
             window_start=coalesce(v_start,window_start),
             window_end=v_window_end,
             status=case when status='open' then 'resolved' else status end,
             resolution_note=case when status='open'
               then coalesce(resolution_note,'Automatically closed after an attendance correction; the configured concern threshold is no longer met.')
               else resolution_note end,
             resolved_at=case when status='open' then coalesce(resolved_at,now()) else resolved_at end,
             resolved_by=case when status='open' then coalesce(resolved_by,auth.uid()) else resolved_by end,
             updated_at=now()
       where school_id=v_school and student_id=v_student and session=v_session
         and term=v_term and concern_type=v_type and status<>'resolved'
         and (observed_count is distinct from coalesce(v_count,0)
           or window_end is distinct from v_window_end
           or window_start is distinct from coalesce(v_start,window_start)
           or threshold is distinct from v_threshold
           or lookback_instructional_days is distinct from v_lookback)
      returning id into v_concern;

      if v_concern is not null then
        perform private.schoolpro_record_attendance_concern_event(
          v_school,v_concern,'attendance_reconciled',
          jsonb_build_object('concern_type',v_type,'observed_count',coalesce(v_count,0),
            'threshold',v_threshold,'status_after_correction',
            (select status from public.schoolpro_attendance_concerns where id=v_concern))
        );
      end if;
      continue;
    end if;

    insert into public.schoolpro_attendance_concerns(
      school_id,student_id,class_id,session,term,concern_type,threshold,observed_count,
      lookback_instructional_days,window_start,window_end,assigned_member_id,last_triggered_at
    ) values (
      v_school,v_student,v_class,v_session,v_term,v_type,v_threshold,v_count,
      v_lookback,v_start,v_window_end,v_form_master,now()
    )
    on conflict (school_id,student_id,session,term,concern_type) where status <> 'resolved'
    do update set observed_count=excluded.observed_count,threshold=excluded.threshold,
      lookback_instructional_days=excluded.lookback_instructional_days,
      window_start=excluded.window_start,window_end=excluded.window_end,
      class_id=excluded.class_id,assigned_member_id=excluded.assigned_member_id,
      last_triggered_at=now(),updated_at=now()
    returning id into v_concern;

    if not exists(select 1 from public.schoolpro_attendance_concern_events e
      where e.concern_id=v_concern and e.event_type='threshold_met'
        and e.details->>'count'=v_count::text
        and e.details->>'threshold'=v_threshold::text
        and e.details->>'window_start'=v_start::text
        and e.details->>'window_end'=v_window_end::text) then
      perform private.schoolpro_record_attendance_concern_event(
        v_school,v_concern,'threshold_met',
        jsonb_build_object('concern_type',v_type,'count',v_count,'threshold',v_threshold,
          'lookback_instructional_days',v_lookback,'window_start',v_start,'window_end',v_window_end)
      );
    end if;

    insert into public.schoolpro_notifications(school_id,user_id,title,message,kind,href,event_key)
    select v_school,recipient.user_id,
      case when v_type='repeated_lateness' then 'Repeated late arrival concern' when v_type='frequent_absence' then 'Frequent absence concern' else 'Unexplained absence concern' end,
      'Attendance follow-up is required for a student in your school. Review the Attendance module for dates and details.',
      'attendance_concern','/schoolpro/attendance',
      'attendance-concern:'||v_concern::text||':staff:'||recipient.user_id::text
    from (
      select s.owner_id as user_id from public.schoolpro_schools s
       where s.id=v_school and s.owner_id is not null
      union
      select m.user_id from public.schoolpro_members m
       where m.school_id=v_school and m.status='active'
         and m.role::text in ('proprietor','administrator','vice_principal','head_teacher','discipline_master')
      union
      select fm.user_id from public.schoolpro_members fm
       where fm.id=v_form_master and fm.school_id=v_school and fm.status='active'
    ) recipient
    where recipient.user_id is not null
    on conflict (school_id,user_id,event_key) where event_key is not null do nothing;

    if not exists(select 1 from public.schoolpro_attendance_concern_events e
      where e.concern_id=v_concern and e.event_type='staff_escalation_sent') then
      perform private.schoolpro_record_attendance_concern_event(
        v_school,v_concern,'staff_escalation_sent',jsonb_build_object('recipient_group','form_master_and_school_authorities')
      );
    end if;

    if v_settings.guardian_notification_mode='immediate'
       and exists(select 1 from public.schoolpro_guardian_links gl
         where gl.school_id=v_school and gl.student_id=v_student and gl.status='active') then
      insert into public.schoolpro_notifications(school_id,user_id,title,message,kind,href,event_key)
      select v_school,gl.guardian_user_id,
        case when v_type='repeated_lateness' then 'Attendance punctuality concern' when v_type='frequent_absence' then 'Frequent absence concern' else 'Unexplained absence concern' end,
        'The school has recorded a repeated attendance concern. Please contact the school for details and follow-up.',
        'attendance_concern','/schoolpro/parent-care',
        'attendance-concern:'||v_concern::text||':guardian:'||gl.guardian_user_id::text
      from public.schoolpro_guardian_links gl
      where gl.school_id=v_school and gl.student_id=v_student and gl.status='active'
      on conflict (school_id,user_id,event_key) where event_key is not null do nothing;

      update public.schoolpro_attendance_concerns
         set parent_notified_at=coalesce(parent_notified_at,now()),status='parent_notified',updated_at=now()
       where id=v_concern and parent_notified_at is null;
      perform private.schoolpro_record_attendance_concern_event(v_school,v_concern,'guardian_notification_sent',jsonb_build_object('mode','immediate'));
    end if;
  end loop;
  return null;
end;
$function$;

revoke all on function private.schoolpro_evaluate_attendance_concerns() from public,anon,authenticated;
create trigger schoolpro_attendance_evaluate_concerns
after insert or update or delete on public.schoolpro_attendance
for each row execute function private.schoolpro_evaluate_attendance_concerns();

create or replace function public.schoolpro_review_attendance_concern(p_concern uuid,p_review_note text)
returns boolean language plpgsql security definer set search_path=''
as $function$
declare v_concern public.schoolpro_attendance_concerns%rowtype;
begin
  if auth.uid() is null or not private.is_active_account() then
    raise exception 'An active signed-in school account is required';
  end if;
  if nullif(btrim(p_review_note),'') is null then
    raise exception 'A school review note is required';
  end if;

  select * into v_concern from public.schoolpro_attendance_concerns where id=p_concern for update;
  if not found then raise exception 'Attendance concern was not found'; end if;
  if not (
    private.is_admin(array['super_admin']::public.user_role[])
    or private.has_school_access(v_concern.school_id,array['proprietor','administrator','vice_principal','head_teacher','discipline_master']::public.school_member_role[])
    or exists (
      select 1 from public.schoolpro_classes c
      join public.schoolpro_members m on m.id=c.form_teacher_id and m.school_id=c.school_id
      where c.id=v_concern.class_id and c.school_id=v_concern.school_id
        and m.user_id=auth.uid() and m.status='active'
    )
  ) then raise exception 'You are not authorised to review this attendance concern'; end if;

  if v_concern.status='resolved' then
    raise exception 'A resolved attendance concern cannot be reviewed again';
  end if;
  if v_concern.parent_notified_at is not null then return true; end if;

  update public.schoolpro_attendance_concerns
     set status='under_review',reviewed_at=now(),reviewed_by=auth.uid(),
         review_note=btrim(p_review_note),updated_at=now()
   where id=v_concern.id;

  insert into public.schoolpro_attendance_concern_events(school_id,concern_id,actor_user_id,event_type,details)
  values(v_concern.school_id,v_concern.id,auth.uid(),'school_review_completed',
    jsonb_build_object('review_note',btrim(p_review_note)));
  return true;
end;
$function$;
revoke all on function public.schoolpro_review_attendance_concern(uuid,text) from public,anon;
grant execute on function public.schoolpro_review_attendance_concern(uuid,text) to authenticated;

create or replace function public.schoolpro_notify_attendance_concern_guardians(p_concern uuid)
returns boolean language plpgsql security definer set search_path=''
as $function$
declare v_concern public.schoolpro_attendance_concerns%rowtype;
begin
  select * into v_concern from public.schoolpro_attendance_concerns where id=p_concern for update;
  if not found then raise exception 'Attendance concern was not found'; end if;
  if not (
    private.is_admin(array['super_admin']::public.user_role[]) or private.has_school_access(v_concern.school_id,array['proprietor','administrator','vice_principal','head_teacher','discipline_master']::public.school_member_role[])
    or exists (
      select 1 from public.schoolpro_classes c
      join public.schoolpro_members m on m.id=c.form_teacher_id and m.school_id=c.school_id
      where c.id=v_concern.class_id and c.school_id=v_concern.school_id
        and m.user_id=auth.uid() and m.status='active'
    )
  ) then raise exception 'You are not authorised to review this attendance concern'; end if;

  if v_concern.parent_notified_at is not null then return true; end if;
  if v_concern.status<>'under_review' or v_concern.reviewed_at is null then
    raise exception 'Complete and record the school review before notifying the parent or guardian';
  end if;

  if not exists(select 1 from public.schoolpro_guardian_links gl
    where gl.school_id=v_concern.school_id and gl.student_id=v_concern.student_id and gl.status='active') then
    raise exception 'No active parent or guardian account is linked to this student';
  end if;

  insert into public.schoolpro_notifications(school_id,user_id,title,message,kind,href,event_key)
  select v_concern.school_id,gl.guardian_user_id,
    case when v_concern.concern_type='repeated_lateness' then 'Attendance punctuality concern' when v_concern.concern_type='frequent_absence' then 'Frequent absence concern' else 'Unexplained absence concern' end,
    'The school has reviewed an attendance concern. Please contact the school for details and follow-up.',
    'attendance_concern','/schoolpro/parent-care',
    'attendance-concern:'||v_concern.id::text||':guardian:'||gl.guardian_user_id::text
  from public.schoolpro_guardian_links gl
  where gl.school_id=v_concern.school_id and gl.student_id=v_concern.student_id and gl.status='active'
  on conflict (school_id,user_id,event_key) where event_key is not null do nothing;

  update public.schoolpro_attendance_concerns
     set parent_notified_at=coalesce(parent_notified_at,now()),status='parent_notified',updated_at=now()
   where id=v_concern.id;
  insert into public.schoolpro_attendance_concern_events(school_id,concern_id,actor_user_id,event_type,details)
  values(v_concern.school_id,v_concern.id,auth.uid(),'guardian_notification_sent',jsonb_build_object('mode','after_review'));
  return true;
end;
$function$;
revoke all on function public.schoolpro_notify_attendance_concern_guardians(uuid) from public,anon;
grant execute on function public.schoolpro_notify_attendance_concern_guardians(uuid) to authenticated;

create or replace function public.schoolpro_resolve_attendance_concern(p_concern uuid,p_resolution_note text)
returns boolean language plpgsql security definer set search_path=''
as $function$
declare v_concern public.schoolpro_attendance_concerns%rowtype;
begin
  select * into v_concern from public.schoolpro_attendance_concerns where id=p_concern for update;
  if not found then raise exception 'Attendance concern was not found'; end if;
  if not (private.is_admin(array['super_admin']::public.user_role[]) or private.has_school_access(v_concern.school_id,array['proprietor','administrator']::public.school_member_role[])) then
    raise exception 'Only school leaders can resolve an attendance concern';
  end if;
  if nullif(btrim(p_resolution_note),'') is null then raise exception 'A resolution note is required'; end if;
  update public.schoolpro_attendance_concerns
     set status='resolved',resolved_at=now(),resolved_by=auth.uid(),resolution_note=btrim(p_resolution_note),updated_at=now()
   where id=v_concern.id;
  insert into public.schoolpro_attendance_concern_events(school_id,concern_id,actor_user_id,event_type,details)
  values(v_concern.school_id,v_concern.id,auth.uid(),'resolved',jsonb_build_object('resolution_note',btrim(p_resolution_note)));
  return true;
end;
$function$;
revoke all on function public.schoolpro_resolve_attendance_concern(uuid,text) from public,anon;
grant execute on function public.schoolpro_resolve_attendance_concern(uuid,text) to authenticated;


-- Canonical instructional-day denominator shared by attendance reports and term summaries.
-- Timetable precedence: class timetable, school-wide timetable, then configured weekdays.
-- Explicit calendar exceptions override events; ordinary events do not change attendance days.
alter table public.schoolpro_calendar_events
  add column if not exists attendance_impact text not null default 'ordinary';

do $attendance_impact_constraint$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.schoolpro_calendar_events'::regclass
      and conname='schoolpro_calendar_events_attendance_impact_check'
  ) then
    alter table public.schoolpro_calendar_events
      add constraint schoolpro_calendar_events_attendance_impact_check
      check (attendance_impact in ('ordinary','instructional_activity','school_closure','make_up_instructional_day'));
  end if;
end;
$attendance_impact_constraint$;

create index if not exists schoolpro_calendar_events_attendance_impact_idx
  on public.schoolpro_calendar_events(school_id,session,event_date,end_date,class_id,attendance_impact);

drop policy if exists "C0 calendar events owner and platform admin read" on public.schoolpro_calendar_events;
create policy "C0 calendar events owner and platform admin read"
on public.schoolpro_calendar_events
for select to authenticated
using (
  private.is_admin(array['super_admin']::public.user_role[])
  or exists(
    select 1 from public.schoolpro_schools s
    where s.id=schoolpro_calendar_events.school_id and s.owner_id=auth.uid()
  )
);

drop policy if exists "C0 schoolwide timetable read for active staff" on public.schoolpro_timetable_entries;
create policy "C0 schoolwide timetable read for active staff"
on public.schoolpro_timetable_entries
for select to authenticated
using (
  class_id is null
  and (
    private.is_admin(array['super_admin']::public.user_role[])
    or exists(
      select 1 from public.schoolpro_members m
      where m.school_id=schoolpro_timetable_entries.school_id
        and m.user_id=auth.uid() and m.status='active'
    )
  )
);

create or replace function private.schoolpro_is_instructional_day(
  p_school uuid,p_session text,p_class uuid,p_day date
)
returns boolean
language plpgsql
stable
security invoker
set search_path=''
as $function$
declare
  v_exception_type text;
  v_weekday_count integer;
begin
  select x.exception_type into v_exception_type
  from public.schoolpro_instructional_calendar_exceptions x
  where x.school_id=p_school and x.session=p_session and x.calendar_date=p_day;
  if found then return v_exception_type='make_up_instructional'; end if;

  if exists(select 1 from public.schoolpro_calendar_events e
    where e.school_id=p_school and (e.session=p_session or e.session is null)
      and (e.class_id=p_class or e.class_id is null)
      and e.event_date<=p_day and coalesce(e.end_date,e.event_date)>=p_day
      and e.attendance_impact='school_closure') then
    return false;
  end if;

  if exists(select 1 from public.schoolpro_calendar_events e
    where e.school_id=p_school and (e.session=p_session or e.session is null)
      and (e.class_id=p_class or e.class_id is null)
      and e.event_date<=p_day and coalesce(e.end_date,e.event_date)>=p_day
      and e.attendance_impact in ('instructional_activity','make_up_instructional_day')) then
    return true;
  end if;

  if exists(select 1 from public.schoolpro_timetable_entries t
    where t.school_id=p_school and t.session=p_session and t.class_id=p_class) then
    return exists(select 1 from public.schoolpro_timetable_entries t
      where t.school_id=p_school and t.session=p_session and t.class_id=p_class
        and t.weekday=extract(isodow from p_day)::smallint);
  end if;

  if exists(select 1 from public.schoolpro_timetable_entries t
    where t.school_id=p_school and t.session=p_session and t.class_id is null) then
    return exists(select 1 from public.schoolpro_timetable_entries t
      where t.school_id=p_school and t.session=p_session and t.class_id is null
        and t.weekday=extract(isodow from p_day)::smallint);
  end if;

  if not exists(select 1 from public.schoolpro_instructional_calendar_settings s
    where s.school_id=p_school and s.session=p_session and s.is_configured) then
    raise exception 'Configure the weekly instructional pattern before calculating attendance';
  end if;
  select count(*)::integer into v_weekday_count from public.schoolpro_instructional_weekdays w
  where w.school_id=p_school and w.session=p_session;
  if v_weekday_count<>7 then
    raise exception 'The configured weekly instructional pattern must define all seven weekdays';
  end if;
  return exists(select 1 from public.schoolpro_instructional_weekdays w
    where w.school_id=p_school and w.session=p_session
      and w.iso_weekday=extract(isodow from p_day)::smallint and w.is_instructional);
end;
$function$;
revoke all on function private.schoolpro_is_instructional_day(uuid,text,uuid,date) from public,anon;
grant execute on function private.schoolpro_is_instructional_day(uuid,text,uuid,date) to authenticated;

create or replace function private.schoolpro_can_manage_instructional_calendar(p_school uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select auth.uid() is not null and private.is_active_account() and (
    exists(select 1 from public.schoolpro_schools s
      where s.id=p_school and s.owner_id=auth.uid())
    or exists(select 1 from public.schoolpro_members m
      where m.school_id=p_school and m.user_id=auth.uid()
        and m.status='active' and m.role in ('proprietor','administrator'))
  );
$function$;
revoke all on function private.schoolpro_can_manage_instructional_calendar(uuid) from public,anon;
grant execute on function private.schoolpro_can_manage_instructional_calendar(uuid) to authenticated;

create or replace function private.schoolpro_enforce_instructional_attendance_day()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_admission_date date;
  v_transfer_date date;
  v_current_class uuid;
begin
  if tg_op='UPDATE'
     and new.attendance_date is not distinct from old.attendance_date
     and new.school_id is not distinct from old.school_id
     and new.session is not distinct from old.session
     and new.class_id is not distinct from old.class_id
     and new.student_id is not distinct from old.student_id then
    return new;
  end if;

  if new.session is null or btrim(new.session)='' then
    raise exception 'Choose an academic session before recording attendance';
  end if;
  if not exists(
    select 1 from public.schoolpro_result_term_settings t
    where t.school_id=new.school_id and t.session=new.session
      and t.term_start_date is not null and t.term_end_date is not null
      and new.attendance_date between t.term_start_date and t.term_end_date
  ) then
    raise exception 'Attendance date must fall within a configured term in the selected academic session';
  end if;
  select s.admission_date,s.transferred_out_at::date,s.class_id
    into v_admission_date,v_transfer_date,v_current_class
  from public.schoolpro_students s
  where s.id=new.student_id and s.school_id=new.school_id;
  if not found then
    raise exception 'The student is not enrolled in this school';
  end if;
  if (v_admission_date is not null and new.attendance_date<v_admission_date)
     or (v_transfer_date is not null and new.attendance_date>v_transfer_date) then
    raise exception 'Attendance date must fall within the student enrollment period';
  end if;

  if exists(select 1 from public.schoolpro_enrollment_history h where h.school_id=new.school_id) then
    if not exists(select 1 from public.schoolpro_enrollment_history h
      where h.school_id=new.school_id and h.session=new.session
        and h.student_id=new.student_id and h.class_id=new.class_id) then
      raise exception 'Student is not enrolled in the selected class for this academic session';
    end if;
  elsif v_current_class is distinct from new.class_id then
    raise exception 'Student is not assigned to the selected class';
  end if;
  if not private.schoolpro_is_instructional_day(
    new.school_id,new.session,new.class_id,new.attendance_date
  ) then
    raise exception 'Attendance cannot be recorded on a non-instructional school day';
  end if;
  return new;
end;
$function$;
revoke all on function private.schoolpro_enforce_instructional_attendance_day() from public,anon,authenticated;
drop trigger if exists schoolpro_validate_instructional_day on public.schoolpro_attendance;
create trigger schoolpro_validate_instructional_day
before insert or update on public.schoolpro_attendance
for each row execute function private.schoolpro_enforce_instructional_attendance_day();

create or replace function public.schoolpro_save_instructional_weekdays(
  p_school uuid,p_session text,p_instructional_days smallint[]
)
returns boolean
language plpgsql
security definer
set search_path=''
as $function$
begin
  if auth.uid() is null or not private.is_active_account() then
    raise exception 'An active signed-in school account is required';
  end if;
  if p_school is null or nullif(btrim(p_session),'') is null
     or not private.schoolpro_valid_session(p_session) then
    raise exception 'A valid school and academic session are required';
  end if;
  if not private.schoolpro_can_manage_instructional_calendar(p_school) then
    raise exception 'Only the proprietor or school administrator can configure instructional weekdays';
  end if;
  if p_instructional_days is null or cardinality(p_instructional_days)=0
     or exists(select 1 from pg_catalog.unnest(p_instructional_days) d where d is null or d<1 or d>7)
     or cardinality(p_instructional_days)<>(select count(distinct d) from pg_catalog.unnest(p_instructional_days) d) then
    raise exception 'Choose at least one unique instructional weekday from Monday through Sunday';
  end if;

  insert into public.schoolpro_instructional_calendar_settings(
    school_id,session,is_configured,created_by,updated_by
  ) values(p_school,p_session,true,auth.uid(),auth.uid())
  on conflict (school_id,session) do update
    set is_configured=true,updated_by=auth.uid(),updated_at=now();

  delete from public.schoolpro_instructional_weekdays
  where school_id=p_school and session=p_session;

  insert into public.schoolpro_instructional_weekdays(
    school_id,session,iso_weekday,is_instructional,created_by,updated_by
  )
  select p_school,p_session,d::smallint,d::smallint=any(p_instructional_days),auth.uid(),auth.uid()
  from pg_catalog.generate_series(1,7) as d;

  return true;
end;
$function$;
revoke all on function public.schoolpro_save_instructional_weekdays(uuid,text,smallint[]) from public,anon;
grant execute on function public.schoolpro_save_instructional_weekdays(uuid,text,smallint[]) to authenticated;

create or replace function public.schoolpro_attendance_calendar_summary(
  p_school uuid,
  p_session text,
  p_term text,
  p_class uuid,
  p_student uuid,
  p_from date default null,
  p_to date default null
)
returns table(
  open_days integer,
  calendar_source text,
  period_start date,
  period_end date,
  enrollment_start date,
  enrollment_end date,
  eligible_dates date[]
)
language plpgsql
stable
security invoker
set search_path=''
as $function$
declare
  v_term_start date;
  v_term_end date;
  v_admission_date date;
  v_transfer_date date;
  v_period_start date;
  v_period_end date;
  v_enrollment_start date;
  v_enrollment_end date;
  v_class_timetable_count integer;
  v_school_timetable_count integer;
  v_source text;
  v_open_days integer;
  v_open_dates date[]:=array[]::date[];
begin
  select t.term_start_date,t.term_end_date
    into v_term_start,v_term_end
  from public.schoolpro_result_term_settings t
  where t.school_id=p_school and t.session=p_session and t.term=p_term
  limit 1;

  if not found or v_term_start is null or v_term_end is null or v_term_end<v_term_start then
    raise exception 'The selected academic term does not have a valid configured date range';
  end if;

  if not exists(select 1 from public.schoolpro_classes c
    where c.id=p_class and c.school_id=p_school) then
    raise exception 'The selected class was not found or is not accessible';
  end if;

  select s.admission_date,s.transferred_out_at::date
    into v_admission_date,v_transfer_date
  from public.schoolpro_students s
  where s.id=p_student and s.school_id=p_school;

  if not found then
    raise exception 'The selected student was not found or is not accessible';
  end if;
  if exists(select 1 from public.schoolpro_enrollment_history h where h.school_id=p_school) then
    if not exists(select 1 from public.schoolpro_enrollment_history h
      where h.school_id=p_school and h.session=p_session and h.student_id=p_student and h.class_id=p_class) then
      raise exception 'Student is not enrolled in this class for the selected academic session';
    end if;
  elsif not exists(select 1 from public.schoolpro_students s
      where s.id=p_student and s.school_id=p_school and s.class_id=p_class) then
    raise exception 'Student is not assigned to this class';
  end if;

  v_period_start:=greatest(coalesce(p_from,v_term_start),v_term_start);
  v_period_end:=least(coalesce(p_to,v_term_end),v_term_end);
  v_enrollment_start:=greatest(v_period_start,coalesce(v_admission_date,v_term_start));
  v_enrollment_end:=least(v_period_end,coalesce(v_transfer_date,v_term_end));

  select count(*)::integer into v_class_timetable_count
  from public.schoolpro_timetable_entries t
  where t.school_id=p_school and t.session=p_session and t.class_id=p_class;

  if v_class_timetable_count>0 then
    v_source:='class_timetable';
  else
    select count(*)::integer into v_school_timetable_count
    from public.schoolpro_timetable_entries t
    where t.school_id=p_school and t.session=p_session and t.class_id is null;
    if v_school_timetable_count>0 then
      v_source:='school_timetable';
    else
      v_source:='configured_weekdays';
    end if;
  end if;

  if v_source='configured_weekdays' and not exists(
    select 1 from public.schoolpro_instructional_calendar_settings s
    where s.school_id=p_school and s.session=p_session and s.is_configured
  ) then
    raise exception 'Configure the weekly instructional pattern or add a class/school timetable before calculating attendance';
  end if;
  if v_source='configured_weekdays' and
     (select count(*) from public.schoolpro_instructional_weekdays w
      where w.school_id=p_school and w.session=p_session)<>7 then
    raise exception 'The configured weekly instructional pattern must define all seven weekdays';
  end if;

  if v_period_end<v_period_start or v_enrollment_end<v_enrollment_start then
    open_days:=0;
    calendar_source:=v_source;
    period_start:=v_period_start;
    period_end:=v_period_end;
    enrollment_start:=v_enrollment_start;
    enrollment_end:=v_enrollment_end;
    eligible_dates:=array[]::date[];
    return next;
    return;
  end if;

  select count(*)::integer,
         coalesce(array_agg(d.day::date order by d.day),array[]::date[])
    into v_open_days,v_open_dates
  from pg_catalog.generate_series(v_enrollment_start,v_enrollment_end,interval '1 day') as d(day)
  where private.schoolpro_is_instructional_day(p_school,p_session,p_class,d.day::date);

  open_days:=coalesce(v_open_days,0);
  calendar_source:=v_source;
  period_start:=v_period_start;
  period_end:=v_period_end;
  enrollment_start:=v_enrollment_start;
  enrollment_end:=v_enrollment_end;
  eligible_dates:=coalesce(v_open_dates,array[]::date[]);
  return next;
end;
$function$;

revoke all on function public.schoolpro_attendance_calendar_summary(uuid,text,text,uuid,uuid,date,date) from public,anon;
grant execute on function public.schoolpro_attendance_calendar_summary(uuid,text,text,uuid,uuid,date,date) to authenticated;


-- Batch the authoritative calculation for an entire class and a date range that may
-- span more than one configured term. Each term is resolved independently, then summed.
create or replace function public.schoolpro_attendance_class_calendar_summary(
  p_school uuid,
  p_session text,
  p_class uuid,
  p_student_ids uuid[],
  p_from date,
  p_to date
)
returns table(
  student_id uuid,
  open_days integer,
  calendar_source text,
  period_start date,
  period_end date,
  enrollment_start date,
  enrollment_end date,
  eligible_dates date[]
)
language plpgsql
stable
security invoker
set search_path=''
as $function$
declare
  v_student uuid;
  v_student_row record;
  v_term record;
  v_calendar_cache jsonb:='{}'::jsonb;
  v_term_cache jsonb;
  v_term_open_dates date[];
  v_student_dates date[];
  v_day date;
  v_class_timetable_count integer;
  v_school_timetable_count integer;
  v_source text;
  v_term_period_start date;
  v_term_period_end date;
  v_term_enrollment_start date;
  v_term_enrollment_end date;
  v_admission_date date;
  v_transfer_date date;
  v_current_class uuid;
  v_total integer;
  v_sources text[];
  v_period_start date;
  v_period_end date;
  v_enrollment_start date;
  v_enrollment_end date;
  v_open_dates date[];
begin
  if p_from is null or p_to is null or p_to<p_from then
    raise exception 'Choose a valid attendance reporting date range';
  end if;
  if not exists(select 1 from public.schoolpro_classes c
    where c.id=p_class and c.school_id=p_school and c.archived_at is null) then
    raise exception 'The selected class was not found or is not accessible';
  end if;

  -- Build each class/session/term calendar once, then reuse it for every student.
  for v_term in
    select t.term,t.term_start_date,t.term_end_date
    from public.schoolpro_result_term_settings t
    where t.school_id=p_school and t.session=p_session
      and t.term_start_date is not null and t.term_end_date is not null
      and t.term_end_date>=p_from and t.term_start_date<=p_to
    order by t.term_start_date
  loop
    v_term_period_start:=greatest(p_from,v_term.term_start_date);
    v_term_period_end:=least(p_to,v_term.term_end_date);

    select count(*)::integer into v_class_timetable_count
    from public.schoolpro_timetable_entries t
    where t.school_id=p_school and t.session=p_session and t.class_id=p_class;
    if v_class_timetable_count>0 then
      v_source:='class_timetable';
    else
      select count(*)::integer into v_school_timetable_count
      from public.schoolpro_timetable_entries t
      where t.school_id=p_school and t.session=p_session and t.class_id is null;
      if v_school_timetable_count>0 then
        v_source:='school_timetable';
      else
        v_source:='configured_weekdays';
        if not exists(select 1 from public.schoolpro_instructional_calendar_settings s
          where s.school_id=p_school and s.session=p_session and s.is_configured)
          or (select count(*) from public.schoolpro_instructional_weekdays w
              where w.school_id=p_school and w.session=p_session)<>7 then
          raise exception 'Configure the weekly instructional pattern or add a class/school timetable before calculating attendance';
        end if;
      end if;
    end if;

    v_term_open_dates:=array[]::date[];
    for v_day in
      select g.day::date
      from pg_catalog.generate_series(v_term_period_start,v_term_period_end,interval '1 day') as g(day)
    loop
      if private.schoolpro_is_instructional_day(p_school,p_session,p_class,v_day) then
        v_term_open_dates:=array_append(v_term_open_dates,v_day);
      end if;
    end loop;

    v_calendar_cache:=v_calendar_cache||jsonb_build_object(
      v_term.term,
      jsonb_build_object(
        'calendar_source',v_source,
        'period_start',v_term_period_start,
        'period_end',v_term_period_end,
        'open_dates',to_jsonb(v_term_open_dates)
      )
    );
  end loop;

  for v_student in
    select distinct x.student_id
    from pg_catalog.unnest(coalesce(p_student_ids,array[]::uuid[])) as x(student_id)
  loop
    select s.admission_date,s.transferred_out_at::date,s.class_id
      into v_admission_date,v_transfer_date,v_current_class
    from public.schoolpro_students s
    where s.id=v_student and s.school_id=p_school;
    if not found then
      raise exception 'A selected student was not found or is not accessible';
    end if;

    if exists(select 1 from public.schoolpro_enrollment_history h where h.school_id=p_school) then
      if not exists(select 1 from public.schoolpro_enrollment_history h
        where h.school_id=p_school and h.session=p_session and h.student_id=v_student and h.class_id=p_class) then
        raise exception 'A selected student is not enrolled in this class for the selected academic session';
      end if;
    elsif v_current_class is distinct from p_class then
      raise exception 'A selected student is not assigned to this class';
    end if;

    v_total:=0;
    v_sources:=array[]::text[];
    v_period_start:=null;
    v_period_end:=null;
    v_enrollment_start:=null;
    v_enrollment_end:=null;
    v_open_dates:=array[]::date[];

    for v_term in
      select t.term,t.term_start_date,t.term_end_date
      from public.schoolpro_result_term_settings t
      where t.school_id=p_school and t.session=p_session
        and t.term_start_date is not null and t.term_end_date is not null
        and t.term_end_date>=p_from and t.term_start_date<=p_to
      order by t.term_start_date
    loop
      v_term_cache:=v_calendar_cache->v_term.term;
      v_term_period_start:=(v_term_cache->>'period_start')::date;
      v_term_period_end:=(v_term_cache->>'period_end')::date;
      v_term_enrollment_start:=greatest(v_term_period_start,coalesce(v_admission_date,v_term_period_start));
      v_term_enrollment_end:=least(v_term_period_end,coalesce(v_transfer_date,v_term_period_end));

      select coalesce(array_agg(x.day::date order by x.day::date),array[]::date[])
        into v_student_dates
      from jsonb_array_elements_text(coalesce(v_term_cache->'open_dates','[]'::jsonb)) as x(day)
      where x.day::date between v_term_enrollment_start and v_term_enrollment_end;

      v_total:=v_total+cardinality(v_student_dates);
      v_open_dates:=v_open_dates||v_student_dates;
      v_source:=v_term_cache->>'calendar_source';
      if not (v_source=any(v_sources)) then v_sources:=array_append(v_sources,v_source); end if;
      v_period_start:=case when v_period_start is null then v_term_period_start else least(v_period_start,v_term_period_start) end;
      v_period_end:=case when v_period_end is null then v_term_period_end else greatest(v_period_end,v_term_period_end) end;
      v_enrollment_start:=case when v_enrollment_start is null then v_term_enrollment_start else least(v_enrollment_start,v_term_enrollment_start) end;
      v_enrollment_end:=case when v_enrollment_end is null then v_term_enrollment_end else greatest(v_enrollment_end,v_term_enrollment_end) end;
    end loop;

    if v_period_start is not null then
      student_id:=v_student;
      open_days:=v_total;
      calendar_source:=array_to_string(v_sources,', ');
      period_start:=v_period_start;
      period_end:=v_period_end;
      enrollment_start:=v_enrollment_start;
      enrollment_end:=v_enrollment_end;
      eligible_dates:=v_open_dates;
      return next;
    end if;
  end loop;
end;
$function$;

revoke all on function public.schoolpro_attendance_class_calendar_summary(uuid,text,uuid,uuid[],date,date) from public,anon;
grant execute on function public.schoolpro_attendance_class_calendar_summary(uuid,text,uuid,uuid[],date,date) to authenticated;


-- Cumulative Form Master entry: store final counts without fabricating daily rows.
create table public.schoolpro_attendance_period_summaries (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  class_id uuid not null references public.schoolpro_classes(id) on delete cascade,
  student_id uuid not null references public.schoolpro_students(id) on delete cascade,
  session text not null,
  term text not null,
  period_start date not null,
  period_end date not null,
  present_days integer not null check (present_days>=0),
  late_days integer not null check (late_days>=0),
  absent_days integer not null check (absent_days>=0),
  excused_days integer not null check (excused_days>=0),
  open_days integer not null check (open_days>0),
  attendance_percentage numeric(5,2) generated always as (
    round(((present_days+late_days)::numeric*100)/open_days,2)
  ) stored,
  punctuality_percentage numeric(5,2) generated always as (
    case when present_days+late_days>0
      then round((present_days::numeric*100)/(present_days+late_days),2)
      else null end
  ) stored,
  source_mode text not null default 'cumulative' check (source_mode='cumulative'),
  status text not null default 'submitted' check (status in ('submitted','approved','locked','voided')),
  revision integer not null default 1 check (revision>0),
  submitted_by uuid,
  submitted_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  correction_note text,
  constraint schoolpro_attendance_period_summary_dates_check check (period_end>=period_start),
  constraint schoolpro_attendance_period_summary_reconcile_check
    check (present_days+late_days+absent_days+excused_days=open_days)
);

create unique index schoolpro_attendance_period_summaries_active_key
  on public.schoolpro_attendance_period_summaries(school_id,student_id,session,term)
  where status<>'voided';
create index schoolpro_attendance_period_summaries_class_idx
  on public.schoolpro_attendance_period_summaries(school_id,class_id,session,term,status);

create table public.schoolpro_attendance_period_summary_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  summary_id uuid not null references public.schoolpro_attendance_period_summaries(id) on delete cascade,
  class_id uuid not null,
  student_id uuid not null,
  actor_user_id uuid,
  event_type text not null check (event_type in ('submitted','corrected','voided')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index schoolpro_attendance_period_summary_events_idx
  on public.schoolpro_attendance_period_summary_events(summary_id,created_at);

alter table public.schoolpro_attendance_period_summaries enable row level security;
alter table public.schoolpro_attendance_period_summary_events enable row level security;

create or replace function private.schoolpro_can_manage_attendance_summary(p_school uuid,p_class uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select auth.uid() is not null and private.is_active_account() and (
    private.is_admin(array['super_admin']::public.user_role[])
    or private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher','discipline_master']::public.school_member_role[])
    or exists (
      select 1 from public.schoolpro_classes c
      join public.schoolpro_members m on m.id=c.form_teacher_id and m.school_id=c.school_id
      where c.id=p_class and c.school_id=p_school and c.archived_at is null
        and m.user_id=auth.uid() and m.status='active'
        and m.role::text in ('teacher','class_teacher')
    )
  );
$function$;
revoke all on function private.schoolpro_can_manage_attendance_summary(uuid,uuid) from public,anon;
grant execute on function private.schoolpro_can_manage_attendance_summary(uuid,uuid) to authenticated;

create policy "Attendance period summaries staff and guardians read"
  on public.schoolpro_attendance_period_summaries for select to authenticated
  using (private.schoolpro_can_read_attendance_concern(school_id,class_id,student_id));
create policy "Attendance period summary events assigned staff read"
  on public.schoolpro_attendance_period_summary_events for select to authenticated
  using (private.schoolpro_can_manage_attendance_summary(school_id,class_id));

revoke all on public.schoolpro_attendance_period_summaries from public,anon,authenticated;
revoke all on public.schoolpro_attendance_period_summary_events from public,anon,authenticated;
grant select on public.schoolpro_attendance_period_summaries to authenticated;
grant select on public.schoolpro_attendance_period_summary_events to authenticated;

create or replace function private.schoolpro_enforce_no_attendance_summary_overlap()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
  if exists(
    select 1 from public.schoolpro_attendance_period_summaries s
    where s.school_id=new.school_id and s.student_id=new.student_id
      and s.session=new.session and s.status<>'voided'
      and new.attendance_date between s.period_start and s.period_end
  ) then
    raise exception 'Daily attendance cannot overlap a submitted cumulative attendance summary';
  end if;
  return new;
end;
$function$;
revoke all on function private.schoolpro_enforce_no_attendance_summary_overlap() from public,anon,authenticated;
create trigger schoolpro_z_attendance_period_summary_no_overlap
before insert or update on public.schoolpro_attendance
for each row execute function private.schoolpro_enforce_no_attendance_summary_overlap();

create or replace function public.schoolpro_save_attendance_period_summary(
  p_school uuid,
  p_class uuid,
  p_student uuid,
  p_session text,
  p_term text,
  p_present_days integer,
  p_late_days integer,
  p_absent_days integer,
  p_excused_days integer,
  p_correction_note text default null
)
returns uuid
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_calendar record;
  v_existing public.schoolpro_attendance_period_summaries%rowtype;
  v_id uuid;
  v_before jsonb;
  v_after jsonb;
begin
  if auth.uid() is null or not private.is_active_account() then
    raise exception 'An active signed-in school account is required';
  end if;
  if p_school is null or p_class is null or p_student is null or nullif(btrim(p_session),'') is null or nullif(btrim(p_term),'') is null then
    raise exception 'School, class, student, session and term are required';
  end if;
  if p_present_days is null or p_late_days is null or p_absent_days is null or p_excused_days is null
     or p_present_days<0 or p_late_days<0 or p_absent_days<0 or p_excused_days<0 then
    raise exception 'Attendance day totals cannot be negative';
  end if;
  if not exists(select 1 from public.schoolpro_classes c
    where c.id=p_class and c.school_id=p_school and c.archived_at is null) then
    raise exception 'The selected class was not found or is not accessible';
  end if;
  if not (
    private.is_admin(array['super_admin']::public.user_role[])
    or private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher']::public.school_member_role[])
    or exists (
      select 1 from public.schoolpro_classes c
      join public.schoolpro_members m on m.id=c.form_teacher_id and m.school_id=c.school_id
      where c.id=p_class and c.school_id=p_school and c.archived_at is null
        and m.user_id=auth.uid() and m.status='active'
        and m.role::text in ('teacher','class_teacher')
    )
  ) then raise exception 'Only the assigned Form Master or authorized school leaders can submit term attendance totals'; end if;

  select * into v_calendar
  from public.schoolpro_attendance_calendar_summary(p_school,p_session,p_term,p_class,p_student,null,null);

  if coalesce(v_calendar.open_days,0)<=0
     or v_calendar.enrollment_end<v_calendar.enrollment_start then
    raise exception 'This student has no eligible instructional days in the selected term';
  end if;
  if p_present_days+p_late_days+p_absent_days+p_excused_days<>v_calendar.open_days then
    raise exception 'Attendance totals must add up to the calendar-derived % eligible open days',v_calendar.open_days;
  end if;

  if exists(
    select 1 from public.schoolpro_attendance a
    where a.school_id=p_school and a.student_id=p_student
      and a.session=p_session and a.attendance_date between v_calendar.enrollment_start and v_calendar.enrollment_end
  ) then
    raise exception 'Daily attendance already exists in this period. Reconcile the daily register before using cumulative entry';
  end if;

  select * into v_existing
  from public.schoolpro_attendance_period_summaries s
  where s.school_id=p_school and s.student_id=p_student and s.session=p_session and s.term=p_term
    and s.status<>'voided'
  for update;

  if found then
    if v_existing.status<>'submitted' then
      raise exception 'This attendance summary is approved or locked and requires the formal correction workflow';
    end if;
    if nullif(btrim(p_correction_note),'') is null then
      raise exception 'A correction note is required when changing a submitted attendance summary';
    end if;
    v_before:=jsonb_build_object(
      'present_days',v_existing.present_days,'late_days',v_existing.late_days,
      'absent_days',v_existing.absent_days,'excused_days',v_existing.excused_days,
      'open_days',v_existing.open_days,'attendance_percentage',v_existing.attendance_percentage,
      'punctuality_percentage',v_existing.punctuality_percentage,'revision',v_existing.revision
    );
    update public.schoolpro_attendance_period_summaries
       set class_id=p_class,period_start=v_calendar.enrollment_start,period_end=v_calendar.enrollment_end,
           present_days=p_present_days,late_days=p_late_days,absent_days=p_absent_days,
           excused_days=p_excused_days,open_days=v_calendar.open_days,
           revision=revision+1,correction_note=btrim(p_correction_note),
           updated_by=auth.uid(),updated_at=now()
     where id=v_existing.id returning id into v_id;
    select jsonb_build_object(
      'present_days',present_days,'late_days',late_days,'absent_days',absent_days,
      'excused_days',excused_days,'open_days',open_days,
      'attendance_percentage',attendance_percentage,'punctuality_percentage',punctuality_percentage,
      'revision',revision
    ) into v_after from public.schoolpro_attendance_period_summaries where id=v_id;
    insert into public.schoolpro_attendance_period_summary_events(
      school_id,summary_id,class_id,student_id,actor_user_id,event_type,details
    ) values(p_school,v_id,p_class,p_student,auth.uid(),'corrected',
      jsonb_build_object('before',v_before,'after',v_after,'correction_note',btrim(p_correction_note)));
  else
    insert into public.schoolpro_attendance_period_summaries(
      school_id,class_id,student_id,session,term,period_start,period_end,
      present_days,late_days,absent_days,excused_days,open_days,submitted_by,updated_by
    ) values(
      p_school,p_class,p_student,p_session,p_term,v_calendar.enrollment_start,v_calendar.enrollment_end,
      p_present_days,p_late_days,p_absent_days,p_excused_days,v_calendar.open_days,auth.uid(),auth.uid()
    ) returning id into v_id;
    insert into public.schoolpro_attendance_period_summary_events(
      school_id,summary_id,class_id,student_id,actor_user_id,event_type,details
    ) values(p_school,v_id,p_class,p_student,auth.uid(),'submitted',
      jsonb_build_object('present_days',p_present_days,'late_days',p_late_days,
        'absent_days',p_absent_days,'excused_days',p_excused_days,'open_days',v_calendar.open_days));
  end if;

  return v_id;
end;
$function$;
revoke all on function public.schoolpro_save_attendance_period_summary(uuid,uuid,uuid,text,text,integer,integer,integer,integer,text) from public,anon;
grant execute on function public.schoolpro_save_attendance_period_summary(uuid,uuid,uuid,text,text,integer,integer,integer,integer,text) to authenticated;
 

-- Result release uses the same calendar denominator and accepts either daily records
-- or a reconciled cumulative Form Master summary, never both for the same period.
create or replace function private.schoolpro_result_access(p_student uuid,p_term text,p_session text)
returns table(allowed boolean,outstanding numeric,reason text)
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  s public.schoolpro_students;
  fs public.schoolpro_finance_settings;
  ts public.schoolpro_result_term_settings;
  v_summary public.schoolpro_attendance_period_summaries%rowtype;
  debt numeric;
  hold boolean;
  exception_allowed boolean;
  v_class uuid;
  v_class_count integer;
  expected_days integer;
  attended_days integer;
  v_calendar record;
begin
  if not private.schoolpro_can_read_student(p_student) then return; end if;
  select * into s from public.schoolpro_students where id=p_student;
  select * into fs from public.schoolpro_finance_settings where school_id=s.school_id;
  select coalesce(sum(greatest(i.amount_due-i.amount_paid,0)),0),coalesce(bool_or(i.result_hold),false)
    into debt,hold
  from public.schoolpro_invoices i
  where i.student_id=s.id and i.school_id=s.school_id
    and i.term=trim(p_term) and i.session=trim(p_session) and i.status<>'waived';

  -- Staff review remains separate from family release; family users never inherit staff bypass.
  if exists(select 1 from public.schoolpro_schools sc where sc.id=s.school_id and sc.owner_id=auth.uid())
     or private.is_admin(array['super_admin'::public.user_role])
     or exists(select 1 from public.schoolpro_members m
       where m.school_id=s.school_id and m.user_id=auth.uid() and m.role::text not in('parent','student')) then
    return query select true,debt,null::text; return;
  end if;

  select o.allowed into exception_allowed
  from public.schoolpro_result_access_overrides o
  where o.student_id=s.id and o.school_id=s.school_id
    and o.term=trim(p_term) and o.session=trim(p_session);
  if exception_allowed is true then return query select true,debt,null::text; return; end if;

  if coalesce(fs.block_results_for_attendance,false) then
    select * into ts from public.schoolpro_result_term_settings
    where school_id=s.school_id and term=trim(p_term) and session=trim(p_session);
    if ts.term_start_date is null or ts.term_end_date is null then
      return query select false,debt,'Your school is reviewing attendance for this result. Please contact your school.'::text; return;
    end if;

    select * into v_summary
    from public.schoolpro_attendance_period_summaries
    where school_id=s.school_id and student_id=s.id
      and term=trim(p_term) and session=trim(p_session)
      and status in ('submitted','approved','locked')
    limit 1;

    if found then
      if exists(select 1 from public.schoolpro_attendance a
        where a.school_id=s.school_id and a.student_id=s.id
          and a.session=trim(p_session)
          and a.attendance_date between v_summary.period_start and v_summary.period_end) then
        return query select false,debt,'Your school is reconciling overlapping daily and cumulative attendance records. Please contact your school.'::text; return;
      end if;
      begin
        select * into v_calendar
        from public.schoolpro_attendance_calendar_summary(
          s.school_id,trim(p_session),trim(p_term),v_summary.class_id,s.id,
          ts.term_start_date,ts.term_end_date
        );
      exception when others then
        return query select false,debt,'Your school is reviewing the instructional calendar for this result. Please contact your school.'::text;
        return;
      end;
      if v_calendar.open_days is distinct from v_summary.open_days
         or v_calendar.enrollment_start is distinct from v_summary.period_start
         or v_calendar.enrollment_end is distinct from v_summary.period_end
         or v_summary.present_days+v_summary.late_days+v_summary.absent_days+v_summary.excused_days
              is distinct from v_calendar.open_days then
        return query select false,debt,'The instructional calendar changed after attendance totals were submitted. Your school must reconcile the final attendance summary before releasing this result.'::text;
        return;
      end if;
      expected_days:=v_calendar.open_days;
      attended_days:=v_summary.present_days+v_summary.late_days;
    else
      select count(distinct a.class_id)::integer,(array_agg(distinct a.class_id))[1]
        into v_class_count,v_class
      from public.schoolpro_attendance a
      where a.school_id=s.school_id and a.student_id=s.id
        and a.session=trim(p_session)
        and a.attendance_date between ts.term_start_date and ts.term_end_date;

      if coalesce(v_class_count,0)>1 then
        return query select false,debt,'Your school is reviewing a class transfer within this attendance period. Please contact your school.'::text; return;
      end if;
      if v_class is null then
        if exists(select 1 from public.schoolpro_enrollment_history h where h.school_id=s.school_id) then
          select h.class_id into v_class
          from public.schoolpro_enrollment_history h
          where h.school_id=s.school_id and h.session=trim(p_session) and h.student_id=s.id;
        else
          v_class:=s.class_id;
        end if;
      end if;
      if v_class is null then
        return query select false,debt,'Your school is reviewing attendance for this result. Please contact your school.'::text; return;
      end if;

      begin
        select * into v_calendar
        from public.schoolpro_attendance_calendar_summary(
          s.school_id,trim(p_session),trim(p_term),v_class,s.id,
          ts.term_start_date,ts.term_end_date
        );
      exception when others then
        return query select false,debt,'Your school is reviewing the instructional calendar for this result. Please contact your school.'::text;
        return;
      end;
      expected_days:=v_calendar.open_days;
      select count(distinct a.attendance_date) filter(where a.status::text in('present','late'))
        into attended_days
      from public.schoolpro_attendance a
      where a.student_id=s.id and a.school_id=s.school_id
        and a.session=trim(p_session) and coalesce(a.term,'')=trim(p_term)
        and a.attendance_date between v_calendar.enrollment_start and v_calendar.enrollment_end
        and private.schoolpro_is_instructional_day(s.school_id,trim(p_session),v_class,a.attendance_date);
    end if;

    if coalesce(expected_days,0)<=0
       or 100.0*coalesce(attended_days,0)/expected_days<coalesce(fs.minimum_attendance_percent,75) then
      return query select false,debt,'Your school has paused this result because attendance is below its requirement. Please contact your school.'::text; return;
    end if;
  end if;

  if hold or (coalesce(fs.block_results_when_owing,false) and debt>coalesce(fs.allowed_outstanding,0)) then
    return query select false,debt,'Your school has paused this result. Please contact the school accounts office.'::text;
  else
    return query select true,debt,null::text;
  end if;
end;
$function$;
revoke all on function private.schoolpro_result_access(uuid,text,text) from public,anon;
grant execute on function private.schoolpro_result_access(uuid,text,text) to authenticated;
