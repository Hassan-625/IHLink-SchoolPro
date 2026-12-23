import fs from 'node:fs';
import assert from 'node:assert/strict';

const read=(path)=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const migration=read('../supabase/migrations/20261223130000_schoolpro_competition_result_audience_scope.sql');
const games=read('../src/pages/schoolpro/SchoolProGames.tsx');
const viewer=read('../src/components/SchoolProPublishedCompetitionResults.tsx');
const parent=read('../src/pages/schoolpro/SchoolProParentDashboard.tsx');
const student=read('../src/pages/schoolpro/SchoolProStudentDashboard.tsx');
const teacher=read('../src/pages/schoolpro/SchoolProTeacherDashboard.tsx');
const management=read('../src/pages/schoolpro/SchoolProLiveDashboard.tsx');

assert.match(migration,/private\.schoolpro_is_competition_result_manager/);
assert.match(migration,/m\.role='game_master'/);
assert.match(migration,/Only the active Game Master can publish competition results/);
assert.match(migration,/rr\.status='published'/);
assert.match(migration,/guardian_user_id=auth\.uid\(\).*g\.status='active'/s);
assert.match(migration,/s\.user_id=auth\.uid\(\)/);
assert.match(migration,/m\.id=c\.form_teacher_id/);
assert.match(migration,/schoolpro_house_master_assignments hma/);
assert.match(migration,/hma\.house_id=re\.house_id/);
assert.match(migration,/drop policy if exists "Assigned judges read published event results"/);
assert.match(migration,/drop policy if exists "Assigned judges read published result entries"/);
assert.match(migration,/private\.schoolpro_is_school_admin\(p_school\)/);
assert.match(migration,/e\.result_audience='house'/);
assert.match(migration,/Every entry must have a score for every rubric criterion before approval/);
assert.match(migration,/schoolpro_competition_entry_students/);
assert.match(games,/schoolpro_create_competition_entry/);
assert.match(games,/schoolpro_set_competition_entry_students/);
assert.match(games,/Submitted judging scores/);
assert.match(games,/canPublishResults/);
assert.match(viewer,/schoolpro_competition_results_for_viewer/);
assert.match(migration,/private\.schoolpro_competition_results_for_viewer/);
assert.match(migration,/security invoker/);
assert.match(parent,/SchoolProPublishedCompetitionResults/);
assert.match(student,/SchoolProPublishedCompetitionResults/);
assert.match(teacher,/SchoolProPublishedCompetitionResults/);
assert.match(management,/SchoolProPublishedCompetitionResults/);

assert.match(migration,/drop policy if exists "Games staff manage competition scores"/);
assert.match(migration,/Game Masters read competition result runs/);
assert.match(migration,/Game Masters read competition result entries/);
assert.match(migration,/drop policy if exists "Games staff manage competition entries"/);
assert.match(migration,/Game Masters manage competition entries/);
assert.match(migration,/Only the active Game Master can create result entries/);
assert.match(migration,/Only the active Game Master can update result participants/);
assert.match(migration,/Game Masters read competition scores/);

console.log('Games & Events result audience and publication contracts passed.');
