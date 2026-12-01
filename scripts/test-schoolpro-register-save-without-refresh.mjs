import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/pages/schoolpro/SchoolProResults.tsx','utf8');
const start=page.indexOf('async function saveScore');
const end=page.indexOf('useEffect(()=>{let current=true;setDomainRatings',start);
assert.notEqual(start,-1,'Assessment save handler must exist.');
assert.notEqual(end,-1,'Assessment save handler boundary must exist.');
const save=page.slice(start,end);

assert.match(save,/\.upsert\(payload,\{onConflict:"student_id,subject_id,term,session"\}\)\.select\("id,student_id,subject_id,term,session,assessment_scheme_id,assessment_scores,total_score,status,locked"\)\.single\(\)/,'Save must return the persisted row for the current register.');
assert.match(save,/setResults\(current=>\{/,'The saved result must update local register state.');
assert.match(save,/findIndex\(row=>row\.student_id===savedResult\.student_id&&row\.subject_id===savedResult\.subject_id&&row\.term===savedResult\.term&&row\.session===savedResult\.session\)/,'The local update must target the exact student, subject, term and session.');
assert.match(save,/invalidateSchoolData\(resultsCacheKey\)/,'Only the affected results cache should be invalidated for subsequent views.');
assert.doesNotMatch(save,/await load\(true\)/,'Saving one student must not reload all register datasets.');
assert.doesNotMatch(save,/setSubjectTableId\(|setVisibleStudentIds\(/,'Saving must preserve the selected subject and class roster filters.');
assert.match(save,/setEditingRegisterStudent\(""\)/,'Successful save should close the current row editor.');
console.log('PASS: class register saves update only the saved row without reloading the workspace or resetting class/subject filters.');
