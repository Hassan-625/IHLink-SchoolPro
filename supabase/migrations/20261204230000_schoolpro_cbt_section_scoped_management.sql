-- Keep SchoolPro CBT management within appointed sections and retire obsolete
-- school-wide authorization entry points. Subject allocation checks remain intact.

create or replace function private.schoolpro_cbt_management_access(p_school uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $function$
  select
    (select auth.uid()) is not null
    and coalesce(private.is_active_account(),false)
    and private.schoolpro_operationally_active(p_school)
    and private.schoolpro_module_allowed(p_school,'cbt')
    and (
      private.is_admin(array['super_admin']::public.user_role[])
      or exists (
        select 1 from public.schoolpro_schools s
        where s.id=p_school and s.owner_id=(select auth.uid())
      )
      or exists (
        select 1 from public.schoolpro_members m
        where m.school_id=p_school
          and m.user_id=(select auth.uid())
          and m.status='active'
          and (
            m.role::text in ('proprietor','exam_officer')
            or (
              m.role::text='administrator'
              and lower(coalesce(m.position_title,'')) not in ('principal','vice principal','vice-principal')
            )
          )
      )
    );
$function$;

revoke all on function private.schoolpro_cbt_management_access(uuid) from public,anon;
grant execute on function private.schoolpro_cbt_management_access(uuid) to authenticated;

create or replace function private.schoolpro_cbt_class_management_access(
  p_school uuid,
  p_class uuid
)
returns boolean
language sql
stable
security definer
set search_path=''
as $function$
  select
    p_class is not null
    and (select auth.uid()) is not null
    and coalesce(private.is_active_account(),false)
    and private.schoolpro_operationally_active(p_school)
    and private.schoolpro_module_allowed(p_school,'cbt')
    and (
      private.schoolpro_cbt_management_access(p_school)
      or private.schoolpro_member_leads_class(p_school,p_class)
    );
$function$;

revoke all on function private.schoolpro_cbt_class_management_access(uuid,uuid) from public,anon;
grant execute on function private.schoolpro_cbt_class_management_access(uuid,uuid) to authenticated;

create or replace function private.schoolpro_cbt_form_master_read(
  p_school uuid,
  p_class uuid,
  p_session text
)
returns boolean
language sql
stable
security definer
set search_path=''
as $function$
  select
    p_class is not null
    and nullif(btrim(p_session),'') is not null
    and private.schoolpro_valid_session(btrim(p_session))
    and (select auth.uid()) is not null
    and coalesce(private.is_active_account(),false)
    and private.schoolpro_operationally_active(p_school)
    and private.schoolpro_module_allowed(p_school,'cbt')
    and exists (
      select 1
      from public.schoolpro_classes c
      join public.schoolpro_members m
        on m.id=c.form_teacher_id
       and m.school_id=c.school_id
       and m.user_id=(select auth.uid())
       and m.status='active'
       and m.role::text='class_teacher'
      where c.id=p_class
        and c.school_id=p_school
        and c.archived_at is null
    );
$function$;

revoke all on function private.schoolpro_cbt_form_master_read(uuid,uuid,text) from public,anon;
grant execute on function private.schoolpro_cbt_form_master_read(uuid,uuid,text) to authenticated;

create or replace function private.schoolpro_cbt_can_author(
  p_school uuid,
  p_class uuid,
  p_subject uuid,
  p_session text
)
returns boolean
language sql
stable
security definer
set search_path=''
as $function$
  select
    (select auth.uid()) is not null
    and coalesce(private.is_active_account(),false)
    and private.schoolpro_operationally_active(p_school)
    and private.schoolpro_module_allowed(p_school,'cbt')
    and p_class is not null
    and p_subject is not null
    and nullif(btrim(p_session),'') is not null
    and private.schoolpro_valid_session(btrim(p_session))
    and (
      (
        private.schoolpro_cbt_management_access(p_school)
        or (
          private.schoolpro_cbt_class_management_access(p_school,p_class)
          and p_session is not null
          and private.schoolpro_valid_session(btrim(p_session))
        )
      )
      or private.schoolpro_cbt_staff_scope(p_school,p_class,p_subject,p_session)
    );
$function$;

create or replace function private.schoolpro_cbt_can_read_test(
  p_school uuid,
  p_class uuid,
  p_subject uuid,
  p_session text
)
returns boolean
language sql
stable
security definer
set search_path=''
as $function$
  select
    (select auth.uid()) is not null
    and coalesce(private.is_active_account(),false)
    and private.schoolpro_operationally_active(p_school)
    and private.schoolpro_module_allowed(p_school,'cbt')
    and (
      (
        private.schoolpro_cbt_management_access(p_school)
        or (
          private.schoolpro_cbt_class_management_access(p_school,p_class)
          and p_session is not null
          and private.schoolpro_valid_session(btrim(p_session))
        )
      )
      or private.schoolpro_cbt_staff_scope(p_school,p_class,p_subject,p_session)
      or private.schoolpro_cbt_form_master_read(p_school,p_class,p_session)
      or (
        private.schoolpro_cbt_management_access(p_school)
        and (p_session is null or private.schoolpro_valid_session(btrim(p_session)))
      )
    );
$function$;

-- Test update/delete: school-wide managers retain legacy null-session access;
-- section leaders must target a class they currently lead and a valid session.
drop policy if exists "CBT staff update own assigned drafts" on public.schoolpro_cbt_tests;
create policy "CBT scoped managers or authors update drafts"
on public.schoolpro_cbt_tests
for update to authenticated
using (
  (
    private.schoolpro_cbt_management_access(school_id)
    and (session is null or private.schoolpro_valid_session(btrim(session)))
  )
  or (
    private.schoolpro_cbt_class_management_access(school_id,class_id)
    and class_id is not null
    and session is not null
    and private.schoolpro_valid_session(btrim(session))
  )
  or (
    status='draft'
    and created_by=(select auth.uid())
    and private.schoolpro_cbt_staff_scope(school_id,class_id,subject_id,session)
  )
)
with check (
  (
    private.schoolpro_cbt_management_access(school_id)
    and (session is null or private.schoolpro_valid_session(btrim(session)))
  )
  or (
    private.schoolpro_cbt_class_management_access(school_id,class_id)
    and class_id is not null
    and session is not null
    and private.schoolpro_valid_session(btrim(session))
  )
  or (
    status='draft'
    and created_by=(select auth.uid())
    and private.schoolpro_cbt_staff_scope(school_id,class_id,subject_id,session)
  )
);

drop policy if exists "CBT staff delete own assigned drafts" on public.schoolpro_cbt_tests;
create policy "CBT scoped managers or authors delete drafts"
on public.schoolpro_cbt_tests
for delete to authenticated
using (
  private.schoolpro_cbt_management_access(school_id)
  or (
    private.schoolpro_cbt_class_management_access(school_id,class_id)
    and class_id is not null
    and session is not null
    and private.schoolpro_valid_session(btrim(session))
  )
  or (
    status='draft'
    and created_by=(select auth.uid())
    and private.schoolpro_cbt_staff_scope(school_id,class_id,subject_id,session)
  )
);

-- Question bank rows with class scope are visible/editable to the appointed
-- section leader for that class. Null-class legacy rows remain school-manager only.
drop policy if exists "Question bank assigned session access" on public.schoolpro_question_bank;
create policy "Question bank assigned session access"
on public.schoolpro_question_bank
for all to authenticated
using (
  (
    private.schoolpro_cbt_management_access(school_id)
    and (session is null or private.schoolpro_valid_session(btrim(session)))
  )
  or (
    private.schoolpro_cbt_class_management_access(school_id,class_id)
    and class_id is not null
    and session is not null
    and private.schoolpro_valid_session(btrim(session))
  )
  or private.schoolpro_cbt_staff_scope(school_id,class_id,subject_id,session)
)
with check (
  (
    (
      private.schoolpro_cbt_management_access(school_id)
      and (session is null or private.schoolpro_valid_session(btrim(session)))
    )
    or (
      private.schoolpro_cbt_class_management_access(school_id,class_id)
      and class_id is not null
      and session is not null
      and private.schoolpro_valid_session(btrim(session))
    )
    or private.schoolpro_cbt_staff_scope(school_id,class_id,subject_id,session)
  )
  and (
    created_by=(select auth.uid())
    or private.schoolpro_cbt_management_access(school_id)
    or (
      class_id is not null
      and private.schoolpro_cbt_class_management_access(school_id,class_id)
    )
  )
);

-- Parent test scope controls test-question links, including section managers.
drop policy if exists "CBT test question assigned session insert" on public.schoolpro_cbt_test_questions;
create policy "CBT test question assigned session insert"
on public.schoolpro_cbt_test_questions
for insert to authenticated
with check (
  exists (
    select 1 from public.schoolpro_cbt_tests t
    where t.id=test_id
      and (
        (
          private.schoolpro_cbt_management_access(t.school_id)
          or (
            (
          private.schoolpro_cbt_management_access(t.school_id)
          or (
            private.schoolpro_cbt_class_management_access(t.school_id,t.class_id)
            and t.session is not null
            and private.schoolpro_valid_session(btrim(t.session))
          )
        )
            and t.session is not null
            and private.schoolpro_valid_session(btrim(t.session))
          )
        )
        or (
          t.status='draft'
          and t.created_by=(select auth.uid())
          and private.schoolpro_cbt_staff_scope(t.school_id,t.class_id,t.subject_id,t.session)
        )
      )
  )
  and exists (
    select 1 from public.schoolpro_question_bank q
    join public.schoolpro_cbt_tests t on t.id=test_id
    where q.id=question_id
      and q.school_id=t.school_id
      and q.subject_id is not distinct from t.subject_id
      and (q.class_id is null or q.class_id=t.class_id)
      and q.session is not distinct from t.session
  )
);

drop policy if exists "CBT test question assigned session update" on public.schoolpro_cbt_test_questions;
create policy "CBT test question assigned session update"
on public.schoolpro_cbt_test_questions
for update to authenticated
using (
  exists (
    select 1 from public.schoolpro_cbt_tests t
    where t.id=test_id
      and (
        (
          private.schoolpro_cbt_management_access(t.school_id)
          or (
            private.schoolpro_cbt_class_management_access(t.school_id,t.class_id)
            and t.session is not null
            and private.schoolpro_valid_session(btrim(t.session))
          )
        )
        or (
          t.status='draft'
          and t.created_by=(select auth.uid())
          and private.schoolpro_cbt_staff_scope(t.school_id,t.class_id,t.subject_id,t.session)
        )
      )
  )
)
with check (
  exists (
    select 1 from public.schoolpro_cbt_tests t
    where t.id=test_id
      and (
        private.schoolpro_cbt_class_management_access(t.school_id,t.class_id)
        or (
          t.status='draft'
          and t.created_by=(select auth.uid())
          and private.schoolpro_cbt_staff_scope(t.school_id,t.class_id,t.subject_id,t.session)
        )
      )
  )
  and exists (
    select 1 from public.schoolpro_question_bank q
    join public.schoolpro_cbt_tests t on t.id=test_id
    where q.id=question_id
      and q.school_id=t.school_id
      and q.subject_id is not distinct from t.subject_id
      and (q.class_id is null or q.class_id=t.class_id)
      and q.session is not distinct from t.session
  )
);

drop policy if exists "CBT test question assigned session delete" on public.schoolpro_cbt_test_questions;
create policy "CBT test question assigned session delete"
on public.schoolpro_cbt_test_questions
for delete to authenticated
using (
  exists (
    select 1 from public.schoolpro_cbt_tests t
    where t.id=test_id
      and (
        private.schoolpro_cbt_class_management_access(t.school_id,t.class_id)
        or (
          t.status='draft'
          and t.created_by=(select auth.uid())
          and private.schoolpro_cbt_staff_scope(t.school_id,t.class_id,t.subject_id,t.session)
        )
      )
  )
);

-- Eligibility management follows the same class boundary as its parent test.
drop policy if exists "CBT management or assigned author eligibility" on public.schoolpro_cbt_eligibility;
create policy "CBT management or assigned author eligibility"
on public.schoolpro_cbt_eligibility
for all to authenticated
using (
  exists (
    select 1 from public.schoolpro_cbt_tests t
    where t.id=schoolpro_cbt_eligibility.test_id
      and t.school_id=schoolpro_cbt_eligibility.school_id
      and (
        (schoolpro_cbt_eligibility.student_id is null and schoolpro_cbt_eligibility.class_id=t.class_id)
        or private.schoolpro_cbt_student_in_class(
          schoolpro_cbt_eligibility.student_id,t.school_id,t.class_id
        )
        or (
          private.schoolpro_cbt_management_access(t.school_id)
          and schoolpro_cbt_eligibility.student_id is null
          and schoolpro_cbt_eligibility.class_id is null
        )
      )
      and (
        (
          private.schoolpro_cbt_management_access(t.school_id)
          or (
            private.schoolpro_cbt_class_management_access(t.school_id,t.class_id)
            and t.session is not null
            and private.schoolpro_valid_session(btrim(t.session))
          )
        )
        or (
          t.created_by=(select auth.uid())
          and private.schoolpro_cbt_staff_scope(t.school_id,t.class_id,t.subject_id,t.session)
        )
      )
  )
)
with check (
  exists (
    select 1 from public.schoolpro_cbt_tests t
    where t.id=schoolpro_cbt_eligibility.test_id
      and t.school_id=schoolpro_cbt_eligibility.school_id
      and (
        (schoolpro_cbt_eligibility.student_id is null and schoolpro_cbt_eligibility.class_id=t.class_id)
        or private.schoolpro_cbt_student_in_class(
          schoolpro_cbt_eligibility.student_id,t.school_id,t.class_id
        )
        or (
          private.schoolpro_cbt_management_access(t.school_id)
          and schoolpro_cbt_eligibility.student_id is null
          and schoolpro_cbt_eligibility.class_id is null
        )
      )
      and (
        private.schoolpro_cbt_class_management_access(t.school_id,t.class_id)
        or (
          t.created_by=(select auth.uid())
          and schoolpro_cbt_eligibility.assigned_by=(select auth.uid())
          and private.schoolpro_cbt_staff_scope(t.school_id,t.class_id,t.subject_id,t.session)
        )
      )
  )
);

-- Retire unused, broader school-wide public entry points. Current UI uses the
-- four-argument scope-aware authorizer and mark_schoolpro_theory_answer.
revoke all on function public.schoolpro_can_author_cbt(uuid) from public,anon,authenticated;
revoke all on function public.mark_schoolpro_cbt_theory(uuid,uuid,numeric,text) from public,anon,authenticated;
