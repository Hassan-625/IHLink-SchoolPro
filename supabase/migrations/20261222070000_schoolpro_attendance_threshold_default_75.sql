-- Keep the standard school attendance eligibility threshold at 75% for new settings rows.
-- Existing school-specific thresholds are intentionally preserved.
alter table public.schoolpro_finance_settings
  alter column minimum_attendance_percent set default 75;
