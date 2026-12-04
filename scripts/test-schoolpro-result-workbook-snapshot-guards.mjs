import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source=await readFile("src/pages/schoolpro/SchoolProResultTemplates.tsx","utf8");
const migration=await readFile("supabase/migrations/20261204164440_schoolpro_guard_generated_workbook_result_snapshots.sql","utf8");
const resumeStart=source.indexOf("async function resumeClassBatch()");
const resumeEnd=source.indexOf("async function finalizeBatchWorkbook(",resumeStart);
assert(resumeStart>=0&&resumeEnd>resumeStart,"Class batch resume/finalize functions must exist");
const resume=source.slice(resumeStart,resumeEnd);
assert.match(resume,/generate\(student\.id\)/,"Resuming a batch must regenerate each pending workbook from current result records");
assert.match(resume,/assignment\?\.updated_at!==batch\.template_assignment_updated_at/,"Resuming must reject a changed saved template assignment");
assert.match(resume,/subject_row_mappings\)!==JSON\.stringify\(batch\.subject_row_mappings_snapshot\)/,"Resuming must reject changed subject-row mappings");
assert.doesNotMatch(resume,/formulaCalculationVerified\s*:\s*true/,"Resume must not mark formulas verified merely by loading an old workbook");
assert.doesNotMatch(resume,/schoolpro-class-result-batches"\)\.download/,"Resume must not trust the previously stored student workbook as current");

assert.match(source,/resultSnapshot:resultRows\.map/,"Individual preview must capture its exact result rows");
assert.doesNotMatch(source,/const grade=\(score:number\)=>score>=80/,"Workbook generation must not contain a hard-coded fallback grading scale");
assert.match(source,/if\(!overall\)throw new Error\("The active grading scale does not cover this overall average/,"Overall workbook grades must require a matching configured school grade band");
assert.match(source,/if\(!band\)throw new Error\("The active grading scale does not cover every subject score/,"Subject workbook grades must require a matching configured school grade band");
assert.doesNotMatch(source,/profileGrade\|\|band\?\.label\|\|grade\(score\)/,"Subject grade output must not fall back to hard-coded grade thresholds");
assert.doesNotMatch(source,/profileGrade|profileRemark|layout\?\.grade_thresholds/,"Template-specific grade thresholds must not override the configured school grading scale");
assert.doesNotMatch(source,/overall\?\.label\|\|grade\(average\)/,"Overall grade output must not fall back to hard-coded grade thresholds");
assert.match(source,/resultSnapshot:\(classResults\.data\|\|\[\]\)\.map/,"Class batch must capture the complete class result snapshot");
assert.doesNotMatch(source,/assessment_scores:row\.assessment_scores,updated_at:row\.updated_at/,"Client snapshots must use the same fields as the database snapshot comparison");
for(const field of ["student_id","subject_id","ca_score","exam_score","total_score","status","locked","assessment_scheme_id","assessment_scores"])
 assert(migration.includes("'"+field+"'"),"Database snapshot comparison must include "+field);
assert.match(migration,/Every student must have a complete, published and locked result/,"Class batch creation must enforce a complete published/locked subject matrix");
assert.match(migration,/Every allocated subject must have a complete, published and locked result/,"Official student output must enforce published/locked allocated subjects");
assert.match(migration,/result scores changed after preview/,"Database must reject stale class workbook snapshots");
assert.match(migration,/student result changed after preview/,"Database must reject stale individual workbook snapshots");
console.log("PASS: class batch resume regenerates from live results; database batch/output RPCs require exact result snapshots and complete published/locked subject matrices.");
