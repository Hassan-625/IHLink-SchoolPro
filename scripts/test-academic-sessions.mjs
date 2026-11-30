import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const compile=(path)=>ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const exports={};
vm.runInNewContext(compile('src/lib/academicSessions.ts'),{exports});
const sessions=exports.academicSessionOptions(2026);
assert.equal(sessions[0],'2001/2002');
assert.equal(sessions.at(-1),'2026/2027');
assert.equal(sessions.length,26);
assert.ok(sessions.includes('2025/2026'));
assert.equal(new Set(sessions).size,sessions.length);
assert.deepEqual(Array.from(exports.academicSessionOptions(2027).slice(-2)),['2026/2027','2027/2028']);
assert.equal(exports.academicSessionStatus('2026-09-01','2027-07-30','2026-08-31'),'upcoming');
assert.equal(exports.academicSessionStatus('2026-09-01','2027-07-30','2026-09-01'),'active');
assert.equal(exports.academicSessionStatus('2026-09-01','2027-07-30','2027-07-31'),'completed');
assert.equal(exports.academicSessionStatus('2026-09-01','2027-07-30','2026-09-01',true),'archived');

const sessionBar=readFileSync('src/components/SchoolSessionBar.tsx','utf8');
assert.ok(sessionBar.includes('AcademicPeriodSelect'),'Working session bar must use the canonical selector.');
assert.ok(!sessionBar.includes('Array.from({length:31}'),'Working session bar must not maintain a separate rolling range.');
assert.ok(sessionBar.includes('does not promote students'),'Changing the working session must not imply student progression.');

const workingSessionHook=readFileSync('src/hooks/useSchoolSession.ts','utf8');
assert.ok(workingSessionHook.includes("schoolpro_current_academic_period"),'The shared working session must bootstrap from the school calendar when no prior choice exists.');
assert.ok(workingSessionHook.includes("const selected=localStorage.getItem(key)||'';\n    if(selected){setStored({key,value:selected});return;}"),'Calendar bootstrap must preserve an explicitly selected historical working session for the current user and school.');
assert.ok(workingSessionHook.includes("localStorage.setItem(key,current)"),'A calendar-derived default must persist per user and school.');

const studentPage=readFileSync('src/pages/schoolpro/SchoolProStudents.tsx','utf8');
assert.ok(studentPage.includes("const {session:workingSession}=useSchoolSession()"),'New student enrolment must use the shared working session.');
assert.ok(studentPage.includes("enrollment_session:workingSession||''"),'New admissions must follow the selected session instead of a separate current-session lookup.');
assert.ok(!studentPage.includes("rpc('schoolpro_current_academic_period'"),'The student form must not race the shared working-session selection with its own current-period request.');

const feePage=readFileSync('src/pages/schoolpro/SchoolProFees.tsx','utf8');
assert.ok(!feePage.includes('2026/2027'),'Fee structures and session-scoped exceptions must not hard-code a single academic session.');
assert.equal((feePage.match(/session:""/g)||[]).length,3,'Fee structures, fee exceptions and result-access exceptions must start from the shared selector rather than a hard-coded session.');

const calendarManager=readFileSync('src/components/SchoolAcademicSessionManager.tsx','utf8');
assert.ok(calendarManager.includes('updateWorkingSession={false}'),'Editing calendar metadata must not change the globally selected working session.');
assert.ok(calendarManager.includes('function editSession(row:SessionRow)'),'Existing academic sessions must expose an explicit edit workflow.');
assert.ok(calendarManager.includes('start:row.start_date,end:row.end_date,notes:row.notes||\'\''),'Editing an existing session must preload its saved dates and notes.');
assert.ok(calendarManager.includes('function cancelEdit()'),'The session editor must allow users to discard an edit.');
assert.ok(calendarManager.includes('disabled={Boolean(editingSession)}'),'The session identifier must remain fixed while editing an existing session.');
assert.ok(calendarManager.includes("row.status!=='archived'"),'Archived sessions must not be editable or offered for archiving again.');
assert.ok(calendarManager.includes("editingSession?'Update session dates':'Save session dates'"),'The primary action must distinguish creating a session from updating an existing one.');

const calendarEditor=readFileSync('src/components/SchoolAcademicCalendar.tsx','utf8');
assert.ok(calendarEditor.includes('kind="session" value={form.session} updateWorkingSession={false}'),'Editing term dates must not change the globally selected working session.');

const migration=readFileSync('supabase/migrations/20261030190000_schoolpro_academic_session_lifecycle_and_calendar_history.sql','utf8');
for(const expected of ['schoolpro_academic_sessions','schoolpro_academic_calendar_history','schoolpro_reject_calendar_history_mutation','Academic calendar history is immutable','before_state','after_state','schoolpro_save_academic_session','schoolpro_archive_academic_session','Academic sessions cannot be deleted','Academic term records cannot be deleted','status in (\'upcoming\',\'active\',\'completed\',\'archived\')']){
  assert.ok(migration.includes(expected),`B1 migration must include: ${expected}`);
}
assert.ok(migration.includes('schoolpro_module_allowed(p_school, \'calendar\')'),'Session writes must enforce calendar permissions.');
assert.equal((migration.match(/private\.has_school_access\(p_school, array\[/g)||[]).length,2,'Both session save and archive RPCs must use the same school-role boundary as the existing calendar RPC.');
assert.ok(!migration.includes("schoolpro_module_allowed(p_school, 'promotions')"),'Calendar management must not require the separate promotions module.');
assert.ok(migration.includes("'registrar'::public.school_member_role")&&migration.includes("'head_teacher'::public.school_member_role")&&migration.includes("'vice_principal'::public.school_member_role"),'Calendar RPCs must preserve the established calendar-management roles.');
assert.ok(migration.includes('Academic session dates cannot overlap'),'Non-archived session date ranges must not overlap.');
assert.ok(migration.includes('create or replace function private.schoolpro_stamp_activity_period()'),'The proposed session migration must integrate session dates with activity stamping.');
assert.ok(migration.includes('from public.schoolpro_academic_sessions')&&migration.includes('start_date <= activity_date')&&migration.includes('end_date >= activity_date'),'New activity session stamps must be resolved by the configured session date range.');
assert.ok(migration.includes("and status <> 'archived'"),'Archived sessions must not be inferred for new activity records.');
assert.ok(migration.includes('Backward-compatible path until a school configures explicit session ranges.'),'Schools without explicit session records must retain legacy term-date stamping during transition.');
assert.ok(migration.includes('from public.schoolpro_result_term_settings')&&migration.includes('session = selected_session')&&migration.includes('term_start_date <= activity_date')&&migration.includes('term_end_date >= activity_date'),'Term remains independently resolved from the matching session and activity date.');
assert.ok(migration.includes("selected_session := nullif(j->>'session', '')"),'An explicitly supplied session must be preserved instead of overwritten by date inference.');

const integration=readFileSync('scripts/test-academic-sessions-postgres.integration.sql','utf8');
assert.ok(integration.includes('create trigger schoolpro_attendance_stamp_activity_period'),'Disposable integration must execute the activity-period stamping function through an attendance trigger.');
assert.ok(integration.includes("values (school, '2024/2025', 'First Term', date '2024-09-01', date '2024-12-20')"),'Historical session term fixture must exist for explicit-session stamping.');
assert.ok(integration.includes("stamped.session <> '2024/2025' or stamped.term <> 'First Term'"),'Explicit historical session and its matching term must both be preserved.');
assert.ok(integration.includes("'Foreign tenant fixture'"),'RLS negative assertions must include a real foreign-tenant session row.');
assert.ok(integration.includes('Teacher must read own-school session only'),'Authenticated teacher RLS must assert positive own-school and negative foreign-school visibility.');
assert.ok(integration.includes('Exam officer must read all five own-school calendar history rows'),'Authenticated exam-officer RLS must assert own-school history visibility.');
assert.ok(integration.includes('Calendar history must not be visible across tenant boundaries'),'Authenticated history RLS must explicitly reject foreign-tenant visibility.');
assert.ok(!/as \$(?:\r?\n)|^\$;$/m.test(migration),'Migration must not contain malformed single-dollar function delimiters.');
assert.equal((migration.match(/as \$\$/g)||[]).length,(migration.match(/^\$\$;/gm)||[]).length,'Every PL/pgSQL dollar-quoted body must have a matching delimiter.');
assert.ok(!/as \$(?:\\r?\\n)|^\$;$/m.test(migration),'Migration must not contain malformed single-dollar function delimiters.');

assert.ok(migration.includes('school_id uuid not null references public.schoolpro_schools(id) on delete cascade'),'Calendar history must be deleted with its owning school; it must not leave orphan history rows.');
assert.ok(migration.includes("if tg_op = 'DELETE'\n     and not exists ("),'History immutability must permit school-deletion cascades while rejecting ordinary mutations.');
assert.ok(migration.includes("raise exception 'Academic calendar history is immutable'"),'Direct history update/delete must remain prohibited.');
assert.equal((migration.match(/where id = old\.school_id/g)||[]).length,3,'Session, term and history delete triggers must all distinguish school cascades from direct deletes.');
assert.ok(migration.includes("raise exception 'Academic sessions cannot be deleted; archive them instead'"),'Direct session deletion must remain prohibited.');
assert.ok(migration.includes("raise exception 'Academic term records cannot be deleted; amend the calendar instead'"),'Direct term deletion must remain prohibited.');

console.log('PASS: canonical session range, lifecycle date states, shared selector, append-only history, and school-cascade cleanup guards.');
