-- Read-only parent access to each linked child's active transport assignment.
-- Parents never receive route-catalogue access or transport write permissions.

create index if not exists schoolpro_student_transport_parent_lookup_idx
  on public.schoolpro_student_transport(school_id, student_id, active, session);

drop policy if exists "Parents read linked child transport assignments" on public.schoolpro_student_transport;
create policy "Parents read linked child transport assignments"
on public.schoolpro_student_transport
for select to authenticated
using (
  active
  and coalesce(private.is_active_account(), false)
  and private.schoolpro_operationally_active(school_id)
  and private.schoolpro_module_allowed(school_id, 'transport'::text)
  and exists (
    select 1
    from public.schoolpro_guardian_links g
    join public.schoolpro_transport_routes r
      on r.id = schoolpro_student_transport.route_id
     and r.school_id = schoolpro_student_transport.school_id
     and r.active
    where g.school_id = schoolpro_student_transport.school_id
      and g.student_id = schoolpro_student_transport.student_id
      and g.guardian_user_id = (select auth.uid())
      and g.status = 'active'
  )
);

drop policy if exists "Parents read routes assigned to linked children" on public.schoolpro_transport_routes;
create policy "Parents read routes assigned to linked children"
on public.schoolpro_transport_routes
for select to authenticated
using (
  active
  and coalesce(private.is_active_account(), false)
  and private.schoolpro_operationally_active(school_id)
  and private.schoolpro_module_allowed(school_id, 'transport'::text)
  and exists (
    select 1
    from public.schoolpro_student_transport st
    join public.schoolpro_guardian_links g
      on g.school_id = st.school_id
     and g.student_id = st.student_id
    where st.school_id = schoolpro_transport_routes.school_id
      and st.route_id = schoolpro_transport_routes.id
      and st.active
      and g.guardian_user_id = (select auth.uid())
      and g.status = 'active'
  )
);
