-- Allow active guardians to read only their own linked children's hostel allocations.
-- Room rows are visible to guardians only when referenced by an allocation they may read.
drop policy if exists "parent read linked child hostel allocations" on public.schoolpro_hostel_allocations;
create policy "parent read linked child hostel allocations"
on public.schoolpro_hostel_allocations
for select to authenticated
using (
  active is true
  and private.is_active_account()
  and exists (
    select 1
    from public.schoolpro_guardian_links gl
    where gl.student_id = schoolpro_hostel_allocations.student_id
      and gl.school_id = schoolpro_hostel_allocations.school_id
      and gl.guardian_user_id = (select auth.uid())
      and gl.status = 'active'
  )
);

drop policy if exists "parent read allocated hostel room" on public.schoolpro_hostel_rooms;
create policy "parent read allocated hostel room"
on public.schoolpro_hostel_rooms
for select to authenticated
using (
  private.is_active_account()
  and exists (
    select 1
    from public.schoolpro_hostel_allocations ha
    join public.schoolpro_guardian_links gl
      on gl.student_id = ha.student_id
     and gl.school_id = ha.school_id
    where ha.room_id = schoolpro_hostel_rooms.id
      and ha.school_id = schoolpro_hostel_rooms.school_id
      and ha.active is true
      and gl.guardian_user_id = (select auth.uid())
      and gl.status = 'active'
  )
);
