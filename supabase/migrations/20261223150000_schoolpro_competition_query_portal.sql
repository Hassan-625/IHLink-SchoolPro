-- Audited Games & Events queries, complaints and correction requests from Form Masters and House Masters.
create table if not exists public.schoolpro_competition_queries (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
  event_title text not null,
  request_type text not null check (request_type in ('query','complaint','correction_request')),
  subject text not null,
  message text not null,
  class_id uuid references public.schoolpro_classes(id) on delete restrict,
  house_id uuid references public.schoolpro_houses(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_by_member_id uuid not null references public.schoolpro_members(id) on delete restrict,
  status text not null default 'open' check (status in ('open','in_review','responded','closed')),
  response text,
  responded_by uuid references auth.users(id) on delete set null,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((class_id is not null)::int + (house_id is not null)::int = 1)
);
create index if not exists schoolpro_competition_queries_inbox_idx
  on public.schoolpro_competition_queries(school_id,status,created_at desc);
create index if not exists schoolpro_competition_queries_creator_idx
  on public.schoolpro_competition_queries(school_id,created_by,created_at desc);
alter table public.schoolpro_competition_queries enable row level security;
revoke all on public.schoolpro_competition_queries from public,anon,authenticated;

create or replace function public.schoolpro_submit_competition_query(
  p_school uuid,p_scope text,p_class uuid,p_house uuid,p_event_title text,
  p_request_type text,p_subject text,p_message text
) returns uuid
language plpgsql security definer set search_path=''
as $$
declare v_member public.schoolpro_members;v_id uuid;
begin
  if auth.uid() is null or not private.is_active_account()
    or not private.schoolpro_operationally_active(p_school) then
    raise exception 'Active school access is required';
  end if;
  if p_scope is null or p_scope not in ('class','house')
    or p_request_type is null or p_request_type not in ('query','complaint','correction_request')
    or nullif(btrim(p_event_title),'') is null
    or nullif(btrim(p_subject),'') is null
    or nullif(btrim(p_message),'') is null
    or length(p_message)>5000 then
    raise exception 'Enter an event, request type, subject and a message of at most 5000 characters';
  end if;
  select * into v_member from public.schoolpro_members m
   where m.school_id=p_school and m.user_id=auth.uid()
     and m.status='active' and m.employment_status='active'
     and m.role in ('teacher','class_teacher')
   limit 1;
  if v_member.id is null then raise exception 'An active teaching staff appointment is required'; end if;
  if p_scope='class' then
    if p_class is null or p_house is not null or not exists(
      select 1 from public.schoolpro_classes c
      where c.id=p_class and c.school_id=p_school
        and c.form_teacher_id=v_member.id and c.archived_at is null
    ) then raise exception 'You can only raise a class request for a class where you are the appointed Form Master'; end if;
  else
    if p_house is null or p_class is not null or not exists(
      select 1 from public.schoolpro_house_master_assignments a
      where a.school_id=p_school and a.house_id=p_house
        and a.member_id=v_member.id and a.ended_at is null
    ) then raise exception 'You can only raise a house request for your currently assigned house'; end if;
  end if;
  insert into public.schoolpro_competition_queries(
    school_id,event_title,request_type,subject,message,class_id,house_id,created_by,created_by_member_id
  ) values(
    p_school,btrim(p_event_title),p_request_type,btrim(p_subject),btrim(p_message),
    case when p_scope='class' then p_class end,
    case when p_scope='house' then p_house end,auth.uid(),v_member.id
  ) returning id into v_id;
  return v_id;
end
$$;
revoke all on function public.schoolpro_submit_competition_query(uuid,text,uuid,uuid,text,text,text,text) from public,anon;
grant execute on function public.schoolpro_submit_competition_query(uuid,text,uuid,uuid,text,text,text,text) to authenticated;

create or replace function public.schoolpro_competition_queries_for_viewer(p_school uuid)
returns table(
  id uuid,event_title text,request_type text,subject text,message text,
  class_id uuid,house_id uuid,class_label text,house_name text,
  created_by_member_id uuid,created_by_name text,status text,response text,
  created_at timestamptz,responded_at timestamptz
)
language plpgsql stable security definer set search_path=''
as $$
begin
  if auth.uid() is null or not private.is_active_account()
    or not private.schoolpro_operationally_active(p_school) then
    raise exception 'Active school access is required';
  end if;
  if private.schoolpro_is_competition_result_manager(p_school) then
    return query
      select q.id,q.event_title,q.request_type,q.subject,q.message,q.class_id,q.house_id,
        concat_ws(' ',c.name,c.arm),h.name,q.created_by_member_id,m.role::text,
        q.status,q.response,q.created_at,q.responded_at
      from public.schoolpro_competition_queries q
      join public.schoolpro_members m on m.id=q.created_by_member_id and m.school_id=q.school_id
      left join public.schoolpro_classes c on c.id=q.class_id and c.school_id=q.school_id
      left join public.schoolpro_houses h on h.id=q.house_id and h.school_id=q.school_id
      where q.school_id=p_school
      order by q.created_at desc;
  elsif exists(select 1 from public.schoolpro_members m where m.school_id=p_school
      and m.user_id=auth.uid() and m.status='active' and m.employment_status='active'
      and m.role in ('teacher','class_teacher')) then
    return query
      select q.id,q.event_title,q.request_type,q.subject,q.message,q.class_id,q.house_id,
        concat_ws(' ',c.name,c.arm),h.name,q.created_by_member_id,m.role::text,
        q.status,q.response,q.created_at,q.responded_at
      from public.schoolpro_competition_queries q
      join public.schoolpro_members m on m.id=q.created_by_member_id and m.school_id=q.school_id
      left join public.schoolpro_classes c on c.id=q.class_id and c.school_id=q.school_id
      left join public.schoolpro_houses h on h.id=q.house_id and h.school_id=q.school_id
      where q.school_id=p_school and q.created_by=auth.uid()
      order by q.created_at desc;
  else
    raise exception 'You are not permitted to view Games & Events requests';
  end if;
end
$$;
revoke all on function public.schoolpro_competition_queries_for_viewer(uuid) from public,anon;
grant execute on function public.schoolpro_competition_queries_for_viewer(uuid) to authenticated;

create or replace function public.schoolpro_respond_competition_query(
  p_school uuid,p_request uuid,p_status text,p_response text
) returns void
language plpgsql security definer set search_path=''
as $$
begin
  if not private.schoolpro_is_competition_result_manager(p_school) then
    raise exception 'Only the active Game Master can respond to Games & Events requests';
  end if;
  if p_status is null or p_status not in ('in_review','responded','closed')
    or nullif(btrim(p_response),'') is null or length(p_response)>5000 then
    raise exception 'Provide a response and a valid request status';
  end if;
  update public.schoolpro_competition_queries
    set status=p_status,response=btrim(p_response),responded_by=auth.uid(),
      responded_at=now(),updated_at=now()
    where id=p_request and school_id=p_school and status<>'closed';
  if not found then raise exception 'Open Games & Events request not found'; end if;
end
$$;
revoke all on function public.schoolpro_respond_competition_query(uuid,uuid,text,text) from public,anon;
grant execute on function public.schoolpro_respond_competition_query(uuid,uuid,text,text) to authenticated;
