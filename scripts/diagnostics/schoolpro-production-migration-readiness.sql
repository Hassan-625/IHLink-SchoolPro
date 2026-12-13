-- SchoolPro production migration readiness report
-- READ ONLY: safe to run in the Supabase SQL Editor.
-- This script does not apply migrations, alter data, or modify migration history.
-- Review the reported missing objects before any controlled production migration.

with required_relations(name, introduced_by) as (
  values
    ('schoolpro_student_medical_profiles','20261213170000'),
    ('schoolpro_parent_sickness_reports','20261213170000'),
    ('schoolpro_sickness_report_audit','20261213170000'),
    ('schoolpro_exam_fee_schedules','20261213190000'),
    ('schoolpro_exam_candidates','20261213190000'),
    ('schoolpro_remedial_enrolments','20261213200000'),
    ('schoolpro_remedial_sessions','20261213200000'),
    ('schoolpro_exam_timetable_entries','20261213210000'),
    ('schoolpro_imprest_requests','20261213220000'),
    ('schoolpro_expense_entries','20261213220000'),
    ('schoolpro_finance_operation_audit','20261213220000'),
    ('schoolpro_finance_form_configs','20261213230000'),
    ('schoolpro_finance_user_permissions','20261213231000'),
    ('schoolpro_schemes_of_work','20261213232000'),
    ('schoolpro_staff_assessment_criteria','20261213234000'),
    ('schoolpro_staff_assessments','20261213234000'),
    ('schoolpro_staff_assessment_events','20261213234000'),
    ('schoolpro_first_aid_incidents','20261213235000'),
    ('schoolpro_first_aid_events','20261213235000'),
    ('schoolpro_first_aid_records','20261213241000'),
    ('schoolpro_first_aid_record_events','20261213241000'),
    ('schoolpro_admission_requirement_templates','20261213250000'),
    ('schoolpro_admission_requirement_checks','20261213250000')
)
select
  'relation' as check_type,
  r.name as object_name,
  r.introduced_by as migration_version,
  case when to_regclass(format('%I.%I','public',r.name)) is null
       then 'MISSING' else 'PRESENT' end as status
from required_relations r

union all

select
  'function',
  f.signature,
  f.introduced_by,
  case when to_regprocedure(f.signature) is null
       then 'MISSING' else 'PRESENT' end
from (values
  ('public.schoolpro_return_student(uuid,uuid,uuid)','20261213100000'),
  ('public.schoolpro_create_exam_schedule(uuid,uuid,text,date,date)','20261213190000'),
  ('public.schoolpro_review_imprest_request(uuid,text,numeric,text)','20261213220000'),
  ('public.schoolpro_disburse_imprest(uuid,numeric)','20261213220000'),
  ('public.schoolpro_reconcile_imprest(uuid,numeric,text)','20261213220000'),
  ('public.schoolpro_review_expense_entry(uuid,text,text)','20261213220000'),
  ('public.schoolpro_set_finance_user_permission(uuid,uuid,text,boolean)','20261213231000'),
  ('public.schoolpro_finance_user_can(uuid,uuid,text)','20261213231000'),
  ('public.schoolpro_save_scheme_of_work(uuid,jsonb)','20261213232000'),
  ('public.schoolpro_submit_scheme_of_work(uuid)','20261213232000'),
  ('public.schoolpro_review_scheme_of_work(uuid,text,text)','20261213232000'),
  ('public.schoolpro_create_staff_disciplinary_case(uuid,uuid,text,text,text,text,timestamp with time zone)','20261213233000'),
  ('public.schoolpro_create_first_aid_incident(uuid,uuid,text,text,text)','20261213235000'),
  ('public.schoolpro_update_first_aid_incident(uuid,text,text)','20261213235000'),
  ('public.schoolpro_create_first_aid_record(uuid,uuid,text,text,text)','20261213241000'),
  ('public.schoolpro_update_first_aid_follow_up(uuid,text,text)','20261213241000'),
  ('public.schoolpro_close_first_aid_record(uuid,text)','20261213241000')
) as f(signature,introduced_by)

union all

select
  'constraint',
  'schoolpro_staff_disciplinary_cases_action_type_check',
  '20261213233000',
  case
    when exists (
      select 1
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = 'schoolpro_staff_disciplinary_cases'
        and c.conname = 'schoolpro_staff_disciplinary_cases_action_type_check'
        and pg_get_constraintdef(c.oid) ilike '%query%'
        and pg_get_constraintdef(c.oid) ilike '%expulsion%'
    ) then 'PRESENT'
    else 'MISSING_OR_OUTDATED'
  end

union all

select
  'migration_ledger',
  v.version,
  v.version,
  case when exists (
    select 1 from supabase_migrations.schema_migrations m
    where m.version = v.version
  ) then 'RECORDED' else 'NOT_RECORDED' end
from (values
  ('20261213100000'),
  ('20261213170000'),
  ('20261213190000'),
  ('20261213200000'),
  ('20261213210000'),
  ('20261213220000'),
  ('20261213230000'),
  ('20261213231000'),
  ('20261213232000'),
  ('20261213233000'),
  ('20261213234000'),
  ('20261213235000'),
  ('20261213241000'),
  ('20261213250000'),
  ('20261213260000')
) as v(version)

order by check_type, migration_version, object_name;
