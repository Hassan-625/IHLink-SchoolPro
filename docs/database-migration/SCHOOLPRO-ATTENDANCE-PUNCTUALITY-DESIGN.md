# SchoolPro attendance and punctuality calculations — design

**Status:** Design specification carried onto current `main` for Stage C implementation planning. This document defines calculations and acceptance rules; it does not itself change schema, application code, production records, or migrations.

## User-approved requirements carried forward

- Attendance percentage is **attended days (Present + Late) ÷ actual eligible school-open days × 100**. A late arrival counts as present for attendance, but is separately recorded for punctuality monitoring.
- The denominator comes from the school's configured instructional calendar, not a manually guessed weekday count.
- Capture must distinguish present/on-time, late, absent, and excused/approved absence.
- Calculate punctuality percentage and a punctuality grade.
- Schools may enter date-level daily records or a cumulative/periodic class/student summary; daily Form Master entry must not be the only supported method.
- Preserve session/term history and auditable corrections.
- Reports must show the actual numerator and denominator alongside percentages and grades.

## Canonical metric definitions

For a student and a defined school, session, term, and date range:

- `open_days`: count of dates marked instructional by the authoritative school/session calendar in the selected range.
- `present_days`: count of instructional days attended on time.
- `late_days`: count of instructional days attended late; each late day also counts as an attended day for the attendance percentage.
- `absent_days`: count of instructional days missed without an approved excuse.
- `excused_days`: count of instructional days missed with an approved excuse.

Reconciliation invariant:

`present_days + late_days + absent_days + excused_days = open_days`

A school may not submit an aggregate period unless the values reconcile to the configured calendar's open-day count for that student's enrolled period. If a student joined, transferred, withdrew, or was inactive for part of the range, calculate the eligible open-day denominator only for the student's valid enrollment dates; do not penalize days before admission or after withdrawal.

### Attendance percentage

`attendance_percentage = ((present_days + late_days) / open_days) * 100`

A student who arrives late is present at school and must not be treated as absent or have the attendance percentage reduced for that day. Late days remain separately visible and contribute to the lateness concern rules. Excused absences remain in the open-day denominator because the day was open, while remaining separately visible. If `open_days = 0`, return null/not-applicable, never divide by zero or show 0%. If `open_days = 0`, return null/not-applicable, never divide by zero or show 0%.

### Punctuality percentage

`punctuality_percentage = (present_days / (present_days + late_days)) * 100`

This measures punctuality only on days the student attended. Absences and approved absences do not become punctual attendances and do not distort the punctuality denominator. If the student has no attended days (`present_days + late_days = 0`), return null/not-applicable.

The UI and reports must label these metrics distinctly. Attendance percentage is not punctuality percentage.

## Authoritative instructional-day resolution

The server must resolve each candidate date in this order, for the selected school, session, class and student:

1. Clamp the requested range to the selected term's configured start/end dates.
2. Clamp again to the student's admission date and effective transfer/withdrawal date. A missing admission date means the student's session enrolment start, not an assumed first day of term. A student with no valid enrolled interval has no eligible days.
3. Use the selected class's session-specific timetable weekdays when that class has timetable entries for the session. If it has no class-specific timetable, use the session's school-wide timetable weekdays when configured. Only when neither timetable scope exists may the configured session instructional-weekday pattern be used. Never use the staff weekly work schedule as a student calendar.
4. Apply date-level calendar overrides. A public holiday, school holiday or emergency closure removes the date even when it is a normal timetable day. A make-up instructional day adds the date even when it is normally a weekend or non-instructional weekday.
5. A normal calendar event (PTA, sports, assembly, parent meeting, competition or other activity) does not remove an instructional day by itself. An event can affect the denominator only when an authorized administrator explicitly classifies it as an instructional activity, school closure or make-up instructional day. A class-specific event applies only to that class; a school-wide event applies to all classes. If event and exception records conflict, the explicit date-level calendar exception takes precedence and the conflict is visible for administrator review.
6. If the session calendar is not configured, the selected term has no valid date range, or the timetable/calendar configuration is ambiguous, the calculation returns a configuration error rather than guessing from attendance rows, weekdays, or the number of dates with records.

The same date-resolution function must be used by daily attendance validation, eligibility reports, cumulative Form Master summaries, attendance concern lookback windows, and result-release checks. This prevents one module from treating a closure or make-up day differently from another.

The calculation returns the actual open-day count, resolved period boundaries, enrollment boundaries, and the source used (class timetable, school timetable, or configured weekday pattern). Reports display this context with the numerator and denominator. A zero-day interval is not applicable, not 0%.

## Data capture modes

### Date-level capture

- Retain the canonical attendance record for each student and instructional date.
- Status values remain present, absent, late, and excused.
- Database enforcement checks the configured calendar, enrollment, class, school, session and term.
- Daily register must require explicit status for every learner before saving.
- Bulk/date-range capture may generate individual dated records; it must not bypass the calendar or per-student validation.

### Cumulative/periodic capture

- Provide a controlled summary-entry path for an authorized role to enter present, late, absent, and excused day totals for a student/class over a defined period.
- The period must resolve to one school, session, term and date range. The server calculates `open_days` from the calendar and the student's enrollment interval; users must not override the denominator.
- Enforce the reconciliation invariant and reject negative values, fractional days unless an explicit partial-day policy is introduced, totals above open days, overlapping duplicate summaries, and edits to locked/published periods without the designated correction workflow.
- Store the source mode, period boundaries, submitted counts, computed denominator, submitting user, timestamps, approval/lock state, and correction reason.
- Cumulative summaries must remain clearly identified as aggregate-origin data; do not fabricate individual daily attendance rows from totals.
- If date-level rows and cumulative summaries coexist for the same student/period, define one authoritative source and prevent double counting. The safe default is to reject overlapping active sources until a deliberate reconciliation workflow is implemented.

## Configurable punctuality grades

Do not hardcode A–F bands, percentage cutoffs, or an institution-wide threshold. Provide school-owned, versioned grade bands with:

- school ID and effective session/term;
- grade label and optional description;
- inclusive lower/upper percentage bounds, with no gaps or overlaps across the configured scale;
- effective-from date and status;
- creator/editor and audit timestamps.

A grade scale version becomes immutable once used to calculate or publish a result. Later changes create a new version and apply prospectively, unless an authorized correction explicitly recalculates a historical period with a recorded reason and retains the previous calculation version/result.

A result stores the calculation version, raw counts, denominators, unrounded metric values, displayed rounded values, grade band/version, and calculation timestamp. Grade is null/not-applicable where punctuality percentage is undefined.

## Repeated lateness and unexplained-absence concerns

Attendance recording and attendance-concern monitoring are separate responsibilities. A `late` record means the student attended; it must never be silently converted to `absent`. A late record should capture the arrival time where the school enables it, and may include a reason.

- Each school configures its own lateness threshold, instructional-day lookback window, and escalation policy. Do not hardcode a universal disciplinary threshold.
- When the configured repeated-lateness threshold is reached, create one active concern for the relevant monitoring window, attach the triggering dates/count, and notify the Form Master plus the designated school authority/administrator roles.
- An `absent` record with no reason is an unexplained absence and must be flagged for follow-up rather than silently treated as an ordinary explained absence. A reason can be added or reviewed later with an audit trail.
- Schools configure the repeated-unexplained-absence threshold, consecutive-absence threshold, lookback window, and escalation steps. Thresholds count eligible instructional days, not weekends, holidays, closures, or dates before admission/after withdrawal.
- Repeated unexplained absences create or escalate an attendance concern and notify the Form Master and designated school authorities/administrators.
- Parent/guardian notification follows the school's configured workflow: notify after the required school review/escalation step, include the relevant dates and concern type, and record delivery status. A school may configure immediate parent notification for a single unexplained absence.
- Do not send duplicate alerts for every refresh or report run. Deduplicate by student, concern type, monitoring window and escalation level; retain an auditable event history and allow authorized staff to resolve, reopen or correct a concern.
- A subsequently supplied/approved reason changes the concern classification and may resolve the active concern, but must not erase the original attendance entry or notification audit.
- Concern dashboards and reports show current status, triggering count/window, dates, assigned reviewer, parent-notification status, resolution and audit history. Access is restricted to the student's authorized school staff and linked parent/guardian.

## Roles and workflow

- Proprietor/School Administrator: school-wide calendar, grade-scale, aggregate-entry policy and correction authority.
- Form Master: daily class register and authorized class-period capture.
- Subject Teacher: no default attendance write access; only explicit scoped grants if delegated.
- Other staff: only their assigned module/class scope.
- Board designation alone does not grant school-wide access.
- Every cumulative submission, approval, correction, lock, unlock, and recalculation is auditable with actor, timestamp, old/new values, and reason.

## Reporting

Student, class, arm, section, term and session views show:
- present, late, absent, excused;
- open-day denominator and eligible enrollment days;
- attendance percentage (Present + Late ÷ eligible open days);
- on-time, late, explained absence and unexplained absence counts;
- punctuality percentage and grade;
- active attendance concerns, escalation state and parent-notification status for authorized users;
- capture mode (daily or cumulative);
- grade-scale/calculation version and last correction metadata where authorized.

Report cards must not display a percentage without its denominator context. For example, display `Attendance: 42/50 open days (84%)`, and `Punctuality: 42/45 attended days on time (93.3%)`. Example values are illustrative only, not school records or grading thresholds.

## Regression requirements

1. Attendance percentage follows (present + late)/open-days × 100; late is present for attendance.
2. Late days remain separately counted and do not count as on-time days.
3. Punctuality percentage follows present/(present+late) × 100.
4. Absences and excused absences do not inflate punctuality.
5. Excused absences remain visible and reconcile to open days.
6. Zero open days returns not-applicable, not a divide-by-zero or false 0%.
7. Zero attended days returns punctuality not-applicable.
8. Calendar closures/holidays are excluded from open-day denominator.
9. Approved make-up days are included.
10. Enrollment start/end boundaries adjust eligible open days.
11. Cumulative totals must reconcile with the calendar-derived denominator.
12. Negative, fractional (unless explicitly supported), excessive, duplicate, or overlapping aggregates are rejected.
13. Daily and cumulative sources cannot double-count a period.
14. Historical calculations retain their exact grading-rule version.
15. New grading bands cannot retroactively mutate published results.
16. Role and RLS checks prevent cross-school or unauthorized writes.
17. Corrections and recalculations preserve prior values and audit reasons.
18. Repeated lateness triggers an auditable attendance concern using school-configured thresholds and an instructional-day lookback window; Late remains attended for the attendance percentage.
19. Frequent absences trigger a separate concern regardless of whether a reason was supplied; schools configure its threshold and instructional-day lookback window.
20. An absence without a recorded reason is separately flagged as unexplained; repeated unexplained absences trigger their own escalated concern.
21. Attendance concerns are routed to the Form Master and designated school authorities/administrators; parent/guardian notification follows the configured review/escalation workflow.
22. Concern notifications are deduplicated, logged, and linked to the student's dated attendance records; corrections or approved reasons update the concern history without erasing the audit trail.
23. Student/class/section/session reports show consistent raw counts, denominators, percentages and grade.

## Implementation dependency

This design depends on the instructional calendar model documented in `SCHOOLPRO-INSTRUCTIONAL-CALENDAR-DESIGN.md`. The calendar enforcement implementation was merged in PR #156. Stage C must now consume the authoritative configured calendar and validate student enrollment intervals; it must not reintroduce weekday-based or user-entered denominators.

This branch carries the accepted calculation specification onto current `main` so it can be used as the implementation contract. It remains a design/specification change only: do not invent migration timestamps, implement partial frontend calculations against guessed denominators, or apply production SQL.
