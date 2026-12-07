-- Parent / guardian read access to published school communications and calendar events.
-- Parents can only see parent-facing announcements and school-wide or linked-child class events.
create policy "active linked families read parent announcements"
on public.schoolpro_announcements
for select
to authenticated
using (
  auth.uid() is not null
  and published is true
  and coalesce(private.is_active_account(), false)
  and private.schoolpro_operationally_active(school_id)
  and lower(trim(coalesce(audience, ''))) in (
    'all',
    'everyone',
    'parents',
    'parent',
    'parent/guardian',
    'parent/guardians',
    'parents/guardians',
    'parent_guardians',
    'parents & guardians',
    'students and parents',
    'students & parents',
    'families'
  )
  and exists (
    select 1
    from public.schoolpro_guardian_links g
    where g.school_id = schoolpro_announcements.school_id
      and g.guardian_user_id = auth.uid()
      and g.status = 'active'
  )
);

create policy "active linked families read school calendar"
on public.schoolpro_calendar_events
for select
to authenticated
using (
  auth.uid() is not null
  and coalesce(private.is_active_account(), false)
  and private.schoolpro_operationally_active(school_id)
  and exists (
    select 1
    from public.schoolpro_guardian_links g
    where g.school_id = schoolpro_calendar_events.school_id
      and g.guardian_user_id = auth.uid()
      and g.status = 'active'
  )
  and (
    class_id is null
    or private.schoolpro_family_class_read(school_id, class_id, session)
  )
);
