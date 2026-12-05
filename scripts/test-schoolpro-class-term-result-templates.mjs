import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {typedCustomValue} from '../src/lib/resultTemplateTypedValues.mjs';
import {buildRosterSubjectRowPlan} from '../src/lib/resultTemplateRosterLayout.mjs';
import {translateFormulaRows} from '../src/lib/excelFormulaRowTranslation.mjs';

const page=readFileSync('src/pages/schoolpro/SchoolProResultTemplates.tsx','utf8');
const mappingPreview=readFileSync('src/components/schoolpro/WorkbookMappingPreview.tsx','utf8');
const migration=readFileSync('supabase/migrations/20261118100000_schoolpro_class_term_result_template_assignments.sql','utf8');
const subjects=readFileSync('src/pages/schoolpro/SchoolProSubjects.tsx','utf8');
const profiles=readFileSync('src/lib/resultTemplateProfiles.ts','utf8');
const integration=readFileSync('scripts/test-schoolpro-custom-result-template.integration.sql','utf8');
const workflow=readFileSync('.github/workflows/ci.yml','utf8');
const formulaEngine=readFileSync('src/lib/excelFormulaCalculation.mjs','utf8');
assert.match(formulaEngine,/callCellValue/,'Formula dependencies must resolve to live cells rather than cached formula results.');
assert.match(formulaEngine,/callRangeValue/,'Excel range references must be evaluated from the current worksheet cells.');
assert.match(formulaEngine,/Circular formula reference/,'Circular formula dependencies must block generation.');
assert.match(formulaEngine,/MAX_FORMULA_CELLS/,'Formula evaluation must have a bounded workbook resource limit.');
assert.match(formulaEngine,/cell\.value = \{ formula, result \}/,'Calculated values must be written back as formula cached results while preserving formulas.');

assert.match(migration,/unique \(school_id,class_id,term,session\)/i);
assert.match(migration,/c\.form_teacher_id=v_member/i);
assert.doesNotMatch(migration,/schoolpro_is_exam_officer\(p_school\)/i, "Exam Officers consume the saved mapping but do not replace the Form Master/Admin workbook assignment.");
assert.match(migration,/schoolpro_guard_class_subject_catalogue/i,"New class allocations must reference canonical catalogue subjects.");
assert.match(migration,/and not s\.is_catalogue_entry/i,"Result-template assignment must reject legacy non-canonical class allocations.");
assert.match(migration,/Subject rows cannot overwrite the workbook heading/i,"Subject mappings must start at or below the workbook subject-row boundary.");
assert.match(page,/row<Number\(choice\.config\.start_row\|\|1\)/,"The UI must prevent subject rows from overwriting workbook headings.");
assert.match(page,/columnOwners\.forEach/,"Workbook result columns must not collide.");
assert.match(page,/Result output column .* overlaps mapped .* range/,"Repeated subject/result output columns must not overlap student-detail, custom-field or media ranges.");
assert.doesNotMatch(page,/normalizedRole===\x27exam_officer\x27/,"Exam Officers must use the saved class mapping rather than reassigning it.");
assert.match(migration,/private\.has_school_access\(p_school, ARRAY\['proprietor','administrator'\]::public\.school_member_role\[\]\)/i, 'Template administration must use the existing role-scoped school access helper.');
assert.match(migration,/using \(private\.has_school_access\(school_id\)\)/i, 'General school-member read access must remain available where it was previously granted.');
assert.match(migration,/p_template_config->>'storage_path'.*p_school::text/i);
assert.ok(migration.includes("coalesce(v_template_config->>'start_row','') !~ '^[1-9][0-9]{0,4}$'"), 'Trusted template start_row must be a bounded positive integer.');
assert.ok(migration.includes("v_template_config->>'storage_path' is distinct from p_template_config->>'storage_path'"), 'The class assignment must use the exact trusted library storage path.');
assert.match(migration,/storage\.objects o[\s\S]*bucket_id='school-result-templates'/i);
assert.match(migration,/position\('\.\.' in p_template_config->>'storage_path'\)/i);
assert.match(migration,/schoolpro_result_template_assignment_audit/i);
assert.match(migration,/add column if not exists formula_calculation_snapshot jsonb not null default '\{\}'::jsonb/i,'Generated output rows must persist formula calculation provenance.');
assert.match(migration,/p_formula_calculation_snapshot jsonb/,'The atomic output RPC must require formula calculation metadata.');
assert.match(migration,/formula_calculation_snapshot\)/,'The output RPC must insert formula calculation provenance into the generated result row.');
assert.match(integration,/formula_calculation_snapshot/,'The disposable PostgreSQL test must assert formula provenance storage and RPC exposure.');
assert.match(migration,/create table public\.schoolpro_result_template_library/i);
assert.match(migration,/regexp_replace\(lower\(c\.level\),'\[\^a-z0-9\]\+','_','g'\)/i,'Class section detection must lowercase class levels before replacing separators.');
assert.doesNotMatch(migration,/lower\(regexp_replace\(c\.level/i,'Class section detection must not filter uppercase letters before lowercasing.');
assert.match(migration,/create table public\.schoolpro_result_template_section_mappings/i);
assert.match(migration,/section_key text not null check \(section_key in \('nursery','primary','junior_secondary','senior_secondary'\)\)/i);
assert.match(migration,/This custom template has not been mapped to the selected class section/i);
assert.match(migration,/schoolpro_set_result_template_sections/);
assert.match(migration,/v_template_config jsonb/);
assert.match(migration,/v_new_name:=left\(trim\(v_template_config->>'name'\),120\)/i);
assert.match(migration,/p_section_keys text\[\]/);
assert.match(migration,/add column template_id uuid not null/i);
assert.match(page,/schoolpro_set_result_template_sections/);
assert.match(page,/schoolpro_result_template_library/);
assert.match(page,/schoolpro_result_template_section_mappings/);
assert.match(page,/Add another custom template/);
assert.match(page,/The inbuilt sample is for testing only/);
assert.match(page,/custom result template mapped to this section must be assigned/i);
assert.match(migration,/revoke insert,update,delete on public\.schoolpro_result_template_assignments from anon,authenticated/i);
assert.match(page,/schoolpro_result_template_assignments/);
assert.match(page,/student_first_name:student\.first_name/,'Custom workbook fields must bind the actual student first name separately.');
assert.match(page,/student_middle_name:student\.middle_name/,'Custom workbook fields must bind the actual student middle name separately.');
assert.match(page,/student_last_name:student\.last_name/,'Custom workbook fields must bind the actual student last name separately.');
assert.match(page,/subject_code\)writeMappedCell/,'Subject codes must be mapped per canonical subject row, not guessed from display labels.');
assert.match(page,/template\.columns\.subject_code/,'Subject-code output must be formula-protected like other subject-row inputs.');
assert.match(page,/schoolpro_set_class_result_template/);
assert.match(page,/p_class:selectedPupil\.class_id/);
assert.match(page,/p_term:term/);
assert.match(page,/p_session:session/);
assert.match(page,/p_template_config:choice\.config/);
assert.match(page,/classTemplateAssignment\?\.template_config/);
assert.match(page,/templateAssignmentFailed/,'Template lookup failures must block generation rather than silently falling back.');
assert.match(page,/A custom result template mapped to this section must be assigned/);
assert.match(page,/templateLibrary\.length/);
assert.match(page,/draftMappedSections/);
assert.match(page,/schoolpro_result_template_library/);
assert.match(page,/if\(!matchingAssignment\)/,'Production generation must require an explicit class/term/session template assignment.');

assert.match(migration,/add column if not exists is_catalogue_entry boolean not null default false/i);
assert.match(migration,/schoolpro_subjects_canonical_name_uidx/i);
assert.match(migration,/create unique index[\s\S]*where is_catalogue_entry/i);
assert.match(migration,/pg_advisory_xact_lock\(hashtextextended\(new\.school_id::text,0\)\)/i);
assert.match(migration,/schoolpro_guard_canonical_subject_name/i);
assert.match(migration,/old\.is_catalogue_entry=false and new\.is_catalogue_entry=true[\s\S]*existing\.is_catalogue_entry/i,"The database must allow one explicitly selected legacy duplicate to become canonical while preventing a second canonical collision.");
assert.match(subjects,/async function promoteLegacySubject/,"School administrators need a visible workflow to select the canonical record among ambiguous legacy duplicates.");
assert.match(subjects,/Choose as canonical/,"Legacy duplicate resolution must require an explicit record selection.");
assert.match(subjects,/Other historical subject records and their IDs will remain unchanged/,"Legacy subject resolution must not rewrite historical subject identities.");
assert.match(integration,/audited RPC promoted the wrong legacy subject record/,"The SQL regression must prove one chosen legacy record can be promoted.");
assert.match(integration,/RPC promoted a second same-name legacy record/,"The SQL regression must prevent multiple canonical records for one normalized subject name.");

assert.match(migration,/if tg_op='INSERT' then[\s\S]*pg_advisory_xact_lock/i,'The database guard must serialize all new subject inserts, not only flagged canonical rows.');
assert.match(subjects,/is_catalogue_entry:true/,'School Admin-created subjects must enter the canonical school catalogue.');
assert.match(subjects,/already exists in the school catalogue/i,'Duplicate subject creation must direct administrators to reuse the existing record.');
assert.match(migration,/create or replace function public\.schoolpro_form_master_add_class_subject/i);
assert.match(migration,/create table public\.schoolpro_class_subject_selection_audit/i);
assert.match(migration,/schoolpro_class_subject_selection_audit_read/i);
assert.match(migration,/insert into public\.schoolpro_class_subject_selection_audit/i,'A newly added class subject must be audited.');
assert.match(migration,/on conflict\(class_id,subject_id,session\) do nothing/i,'Form Master subject selection must be idempotent and preserve existing teacher assignment rows.');

assert.match(migration,/c\.form_teacher_id=v_member/i,'A Form Master may add catalogue subjects only to their assigned class.');
assert.match(migration,/s\.is_catalogue_entry/i,'Form Masters may select only canonical school-catalogue subjects.');
assert.match(migration,/grant execute on function public\.schoolpro_form_master_add_class_subject\(uuid,uuid,uuid,text\) to authenticated/i);
assert.match(page,/schoolpro_subject_assignments/,'Workbook mapping must use existing class subject assignments.');
assert.match(page,/schoolpro_form_master_add_class_subject/,'Form Masters select existing school catalogue subjects rather than creating duplicates.');
assert.match(page,/p_subject_row_mappings:subjectRowMappings/);
assert.match(page,/subject_row_mappings/);
assert.match(page,/resolveSubjectRowsById/,'Subject-to-row mapping must use stable subject IDs, not display-name matching.');
assert.doesNotMatch(page,/resolveSubjectRows\(/,'Name-based subject matching must not be used for production workbook generation.');
assert.match(profiles,/Every allocated class subject must have exactly one saved workbook row mapping/);
assert.match(profiles,/Two subjects cannot be mapped to the same workbook row/);
assert.match(migration,/previous_subject_row_mappings jsonb/i);
assert.match(migration,/new_subject_row_mappings jsonb/i);
assert.match(page,/forceFullCalc:true/);
assert.match(page,/calcMode:'auto'/);
assert.match(page,/const writeMappedCell=\(address:string,value:any\)=>\{const cell=sheet\.getCell\(mappedAnchor\(address\)\)\.master;if\(!isFormulaCell\(cell\)\)cell\.value=value;\}/);
assert.match(migration,/Every subject allocated to this class and session must be mapped exactly once/i);
assert.match(migration,/Two subjects cannot be mapped to the same workbook row/i);


assert.match(page,/middle_name\?:string\|null/,"The generated report must include the student's middle name when present.");
assert.match(page,/select\("id,first_name,middle_name,last_name,admission_number/,"The result roster query must load the student's middle name.");
assert.match(page,/student_name:\[student\.first_name,student\.middle_name,student\.last_name\]\.filter\(Boolean\)\.join\(" "\)/,'The mapped student name must include first, middle and last names.');
assert.match(page,/filter\(\(r:any\)=>r\.term===term\)\.forEach\(\(r:any\)=>totalsByStudent\.set/,'Grade analysis must use the selected term, not mix all terms in the academic session.');
assert.match(page,/result subjects could not be resolved to the school subject catalogue/,'Missing subject identity must block workbook generation instead of printing a generic Subject label.');

assert.match(page,/setGeneratedPreview\(preview\)/,'The selected student result must be populated into a reviewable workbook preview before finalization.');
assert.match(page,/Verification is not issued before this review/i);
assert.match(page,/async function confirmGeneratedResult/);
assert.match(page,/async function generate\(studentId\?:string\)/,'The generator must accept an explicit student so the class batch can reuse the same validated workbook builder.');
assert.match(page,/async function confirmGeneratedResult\(payload\?:/,'Batch finalization must consume each student’s own generated workbook and metadata rather than shared React state.');
assert.match(page,/async function generateClassBatch\(\)/,'The result page must expose one class-wide batch operation.');
assert.match(page,/if\(batchReviewQueue\.length\)\{setError\("Review or finalize the prepared student workbooks before starting another batch\./,'A second batch must not silently discard student previews awaiting review.');
assert.match(page,/students\.filter\(student=>student\.class_id===classId\)/,'A batch must include only students in the selected class.');
assert.match(page,/for\(const pupil of roster\)/,'Each student workbook preview must be generated sequentially.');
assert.match(page,/queued\.push\(\{id:pupil\.id,label,payload:generated\}\)/,'Each student workbook must be retained with its own preview and metadata for review.');
assert.match(page,/setBatchReviewQueue\(queued\)/,'Batch preparation must stage all successful student previews before any official finalization.');
assert.match(page,/async function finalizeBatchWorkbook\(/,'Each staged workbook must have an independent explicit finalization action.');
assert.match(page,/confirmGeneratedResult\(item\.payload(?:,true)?\)/,'Finalization must use the exact workbook payload that the user reviewed.');
assert.match(page,/confirmGeneratedResult\(item\.payload,true\)/,'Batch finalization must explicitly require official-output finalization for the reviewed student workbook.');
assert.match(page,/Review each student workbook before finalizing/,'The batch UI must clearly require individual student workbook review.');
assert.match(page,/Inspect populated workbook preview/,'The batch UI must expose the populated cell preview before confirmation.');
assert.match(page,/No verification codes or official output records have been created yet/,'Batch preparation must not issue verification or persist official outputs.');
const batchGenerator=page.slice(page.indexOf('async function generateClassBatch()'),page.indexOf('async function finalizeBatchWorkbook('));
assert.doesNotMatch(batchGenerator,/confirmGeneratedResult\(/,'Batch generation must not finalize any student workbook automatically.');
assert.match(page,/if\(!generated\)\{failed\.push\(label(?:\+\(|;\))/, 'A student generation failure must be recorded with its reason without aborting the remaining batch.');
assert.match(page,/Generate separate workbooks for all /,'The user-facing control must make the separate-per-student batch explicit.');
assert.match(page,/return true;/,'Finalization must report per-student success to the batch coordinator.');
assert.match(page,/formulaCalculationVerified:true/,"Published workbooks may proceed only after the supported formula engine recalculates their formulas.");
assert.match(page,/resultMeta\.hasFormulaCells/,'Published workbook finalization must block formulas anywhere in the workbook.');
assert.match(page,/formulaCalculationVerified:true/,'Official publication requires a successful formula calculation result.');
assert.match(page,/p_formula_calculation_snapshot:resultMeta\.formulaCalculation/,'Formula calculation engine provenance is stored with every output.');
assert.match(page,/calculateWorkbookFormulas\(workbook\)/,'All workbook worksheets are recalculated before serialization.');
assert.match(page,/Calculated · /,'The populated preview displays calculated formula values.');
assert.match(formulaEngine,/MAX_FORMULA_CELLS/,'Formula evaluation has a resource ceiling.');
assert.match(page,/p_formula_calculation_snapshot:resultMeta\.formulaCalculation/,'The formula engine/version/count and calculation timestamp must be persisted with each generated output.');
assert.match(page,/formulaCalculation\?\.engine!==\"hot-formula-parser\"/,'The official finalization guard must reject missing or unknown formula calculation provenance.');
assert.match(profiles,/unsupportedWorkbookFormula/,'The shared validator is exported from the formula engine for the upload preview.');
assert.match(formulaEngine,/unsupportedWorkbookFormula\(formula\)/,'The calculator itself must enforce the same allowlist as the UI validator.');
assert.match(formulaEngine,/SUPPORTED_FUNCTIONS/,'Only functions implemented by the selected formula engine may be calculated.');
assert.match(formulaEngine,/rewriteCrossSheetReferences/,'The engine must resolve direct cross-worksheet dependencies.');
assert.match(formulaEngine,/external workbook links are not recalculated/,'The engine must continue to reject external workbook references.');
assert.match(formulaEngine,/SUPPORTED_FORMULAS/,'Formula acceptance must match the actual parser-supported function catalogue.');
assert.match(formulaEngine,/formula function\(s\) not supported for verified calculation/,'Unsupported/custom functions must fail closed.');
assert.match(formulaEngine,/UNSUPPORTED_FUNCTIONS/,'Volatile and date-serial-sensitive functions must not be reported as verified.');
assert.match(page,/calculated workbook formulas/,"The generated preview must state that formulas have been recalculated before finalization.");
assert.match(page,/schoolpro-issue-result-verification/);
assert.match(page,/templateAssignment:\{id:classTemplateAssignment\.id,template_id:classTemplateAssignment\.template_id,updated_at:classTemplateAssignment\.updated_at/,'The preview must snapshot the exact class template assignment.');
assert.match(page,/classId:selected\.class_id/,"The generated preview must retain its class ID for server-side assignment revalidation.");
assert.match(page,/currentAssignment=await supabase\.from\("schoolpro_result_template_assignments"\)/,'Finalization must reload the live class-term-session assignment.');
assert.match(page,/rpc\("schoolpro_record_generated_result_output"/,"Published result metadata must be committed through the atomic database RPC.");
assert.doesNotMatch(page,/from\("schoolpro_generated_result_outputs"\)\.insert\(/,"The browser must not directly insert generated-result provenance rows.");
assert.match(page,/stale preview cannot be finalized/,"A changed template assignment or subject mapping must invalidate an old preview.");
assert.match(page,/p_template_assignment_id:resultMeta\.templateAssignment\.id/,"Generated output history must identify the class result-template assignment through the atomic RPC payload.");
assert.match(page,/p_template_config_snapshot:resultMeta\.templateAssignment\.template_config/,"Generated output history must preserve the exact workbook configuration in the atomic RPC payload.");
assert.match(page,/p_subject_row_mappings_snapshot:resultMeta\.templateAssignment\.subject_row_mappings/,"Generated output history must preserve the exact canonical subject-row mapping in the atomic RPC payload.");
assert.ok(page.indexOf('setGeneratedPreview(preview)')<page.indexOf('schoolpro-issue-result-verification'),'Verification must be deferred until the user confirms the populated preview.');
assert.match(page,/invalidScoreRows/,'Missing, non-numeric and out-of-range assessment scores must block preview generation.');
assert.match(page,/from\("schoolpro_attendance"\)\.select\("school_id,status,attendance_date"\)\.eq\("school_id",schoolId\)\.eq\("student_id",targetStudentId\)/,'Result workbook attendance reads must be constrained to both the active school and selected student.');
assert.match(page,/attendancePeriodConfigured=Boolean\(attendanceStart&&attendanceEnd&&String\(attendanceStart\)<=String\(attendanceEnd\)\)/,'Attendance totals must require a valid, ordered start and end date for the selected term.');
assert.match(page,/attendancePeriodConfigured\?allAttendance\.filter/,'Attendance totals must include only records within the configured term boundaries.');
assert.match(page,/attendance_recorded:attendancePeriodConfigured\?attendance\.length:""/,'Missing term boundaries must leave attendance fields blank instead of presenting all-history totals or misleading zeroes.');
assert.match(page,/class_days:termQuery\.data\?\.class_days\?\?\(attendancePeriodConfigured\?attendance\.length:""\)/,'Class days must not silently fall back to all-history attendance when term dates are missing.');
assert.match(page,/calculateWorkbookFormulas\(workbook\)/,'Every worksheet formula must be recalculated before the output workbook is serialized.');
assert.match(page,/unsupportedWorkbookFormula/,'Workbook formulas must be checked against the supported Excel formula profile.');
assert.match(profiles,/unsupportedWorkbookFormula/,'Unknown custom functions and external/broken references are flagged.');
assert.match(formulaEngine,/xlsx\|xlsm\|xlsb\|xls/,'External workbook references are distinguished from structured table references.');

assert.match(page,/Choose a writable cell; formulas are preserved/,'Mapped input fields must not target formula cells.');
assert.match(page,/Calculated · /,'The populated preview must show calculated formula values rather than formula expressions or stale cached values.');
assert.match(page,/Confirm preview and create workbook/);


assert.match(page,/Score input for/,'Assessment score cells mapped to formula cells must block generation.');
assert.match(page,/Subject-name input for/,'Subject name cells mapped to formula cells must block generation.');
assert.match(page,/mediaCells/,'Image and QR anchors must not overwrite formula cells.');
assert.match(page,/selectedDesignKey,subjectRowMappings/,'Changing an unsaved mapping invalidates an earlier populated preview.');
assert.match(page,/!scheme\?\.components\?\.length/,'Score validation must reject rows with no configured assessment scheme.');
assert.match(page,/maximum<=0/,'Score validation must reject invalid component maxima.');


assert.match(integration,/\\ir \.\.\/supabase\/migrations\/20261118100000_schoolpro_class_term_result_template_assignments\.sql/,'The disposable PostgreSQL fixture must execute the exact migration from this PR.');
assert.match(integration,/has_table_privilege\('authenticated','public\.schoolpro_result_template_assignments','INSERT'\)/i);
assert.match(integration,/can directly forge subject or template audit rows/i);
assert.match(integration,/unflagged duplicate subject insert bypassed the database guard/i);
assert.match(migration,/v_new_name:=left\(trim\(v_template_config->>'name'\),120\)/i,'Class assignments must snapshot the trusted library name, not a caller-supplied label.');
assert.match(integration,/Spoofed caller name/i,'The disposable database test must reject caller-supplied template-name spoofing.');
assert.match(integration,/non-Form-Master member assigned the class result workbook/i,'The assignment RPC must reject non-Form-Master, non-admin actors.');
assert.match(integration,/Form Master selected a subject outside their assigned class/i);
assert.match(integration,/Form Master selection overwrote an existing teacher allocation/i);
assert.match(integration,/subject_row_mappings=v_map/i);
assert.match(integration,/Two subjects cannot be mapped to the same workbook row/i);
assert.match(workflow,/custom-result-template-mapping-integration/,'CI must run the exact migration and subject/mapping authorization tests against disposable PostgreSQL.');

const subjectPage=readFileSync(new URL('../src/pages/schoolpro/SchoolProSubjects.tsx',import.meta.url),'utf8');
const promotionMigration=readFileSync(new URL('../supabase/migrations/20261118143000_schoolpro_audited_legacy_subject_catalogue_promotion.sql',import.meta.url),'utf8');
assert.match(subjectPage,/rpc\("schoolpro_promote_legacy_subject_to_catalogue"/,'Legacy subject promotion must use the audited server-side RPC, not a direct table update.');
assert.doesNotMatch(subjectPage,/from\("schoolpro_subjects"\)\.update\(\{is_catalogue_entry:true\}\)/,'Browser clients must not directly mutate canonical subject markers.');
assert.match(promotionMigration,/private\.has_school_access\(p_school, ARRAY\['proprietor','administrator'\]::public\.school_member_role\[\]\)/,'Only a proprietor or administrator may promote a legacy subject.');
assert.match(promotionMigration,/schoolpro_subject_catalogue_promotion_audit/,'Legacy subject promotion must create an immutable-by-client audit record.');
assert.match(promotionMigration,/for update/i,'Promotion must lock the selected historical subject row.');
assert.match(integration,/schoolpro_promote_legacy_subject_to_catalogue/,'Disposable PostgreSQL tests must exercise the audited promotion RPC.');
assert.match(integration,/non-admin promoted a legacy subject/i,'Disposable PostgreSQL tests must reject non-admin promotion.');
assert.match(workflow,/custom-result-template-mapping-integration/,'The exact promotion migration must be covered by the disposable PostgreSQL job.');

console.log('PASS: custom workbook library, canonical subject catalogue, Form Master selection, audited subject-ID mapping, populated pre-verification preview, score/formula validation and disposable PostgreSQL coverage.');

assert.match(page,/from\("schoolpro_subjects"\)\.select\("id,name"\)\.eq\("school_id",schoolId\)\.in\("id",printableSubjectIds\)/,'Workbook subject resolution must independently enforce the active school tenant boundary.');

assert.match(mappingPreview,/ROW_WINDOW=60/,'Workbook mapping preview must expose worksheet rows beyond the first fixed viewport.');
assert.match(mappingPreview,/COLUMN_WINDOW=20/,'Workbook mapping preview must expose worksheet columns beyond the first fixed viewport.');
assert.match(mappingPreview,/setStartRow\(startRow\+ROW_WINDOW\)/,'Workbook mapping preview must navigate forward through later worksheet rows.');
assert.match(mappingPreview,/setStartColumn\(startColumn\+COLUMN_WINDOW\)/,'Workbook mapping preview must navigate forward through later worksheet columns.');
assert.match(mappingPreview,/disabled=\{cell\.formula\|\|Boolean\(cell\.text\)\}/,'Navigating the workbook must preserve protection for existing text and formula cells.');


// Typed custom workbook mappings must coerce values safely and fail closed.
const typedMappingSource=readFileSync('src/pages/schoolpro/SchoolProResultTemplates.tsx','utf8');
const typedMappingHelper=readFileSync('src/lib/resultTemplateTypedValues.mjs','utf8');
assert.match(typedMappingSource,/valueType\?:'text'\|'number'\|'date'\|'boolean'/,'Custom workbook mappings must persist an explicit supported value type.');
assert.match(typedMappingSource,/typedCustomValue/,'Custom mapped values must pass through the typed conversion boundary.');
assert.match(typedMappingHelper,/must resolve to a finite number/,'Invalid numeric data must block workbook generation.');
assert.match(typedMappingHelper,/must resolve to a valid date/,'Invalid date data must block workbook generation.');
assert.match(typedMappingHelper,/must resolve to true\/false, yes\/no or 1\/0/,'Boolean mappings must reject ambiguous values.');
assert.match(typedMappingSource,/field\.valueType\|\|\"text\"/,'The editor must let administrators select the mapped value type and preserve legacy mappings as text.');
assert.match(typedMappingSource,/typedCustomValue\(field\.source===\"literal\"\?field\.value:/,'The generator must type-coerce the actual bound source value, not a preview-only value.');


// Exercise the production conversion helper with real values and invalid inputs.
assert.equal(typedCustomValue(' 42.5 ','number','Average'),42.5);
assert.equal(typedCustomValue('','number','Average'),'','Blank optional numeric fields remain blank.');
assert.equal(typedCustomValue('yes','boolean','Eligible'),true);
assert.equal(typedCustomValue('0','boolean','Eligible'),false);
assert.equal(typedCustomValue('Term 1','text','Label'),'Term 1');
assert.ok(typedCustomValue('2026-09-01','date','Start date') instanceof Date);
assert.throws(()=>typedCustomValue('not-a-number','number','Average'),/finite number/);
assert.throws(()=>typedCustomValue('not-a-date','date','Start date'),/valid date/);
assert.throws(()=>typedCustomValue('maybe','boolean','Eligible'),/true\/false/);


// Class-roster row expansion planning uses stable student and canonical subject IDs.
const rosterPlan=buildRosterSubjectRowPlan(
  [{id:'student-a'},{id:'student-b'},{id:'student-c'}],
  [{subject_id:'subject-math'},{subject_id:'subject-english'}],
  {'subject-math':'13','subject-english':'14'},
  {studentBlock:{startRow:13,endRow:14}}
);
assert.equal(rosterPlan.rowStride,2);
assert.equal(rosterPlan.students[0].subjectRows['subject-math'],13);
assert.equal(rosterPlan.students[1].subjectRows['subject-math'],15);
assert.equal(rosterPlan.students[2].subjectRows['subject-english'],18);
assert.equal(rosterPlan.finalRow,18);
assert.throws(
  ()=>buildRosterSubjectRowPlan([{id:'student-a'},{id:'student-a'}],[{subject_id:'subject-math'}],{'subject-math':'13'}),
  /unique stable ID/
);
assert.throws(
  ()=>buildRosterSubjectRowPlan([{id:'student-a'}],[{subject_id:'subject-math'},{subject_id:'subject-english'}],{'subject-math':'13','subject-english':'13'}),
  /same workbook row/
);
assert.throws(
  ()=>buildRosterSubjectRowPlan([{id:'student-a'},{id:'student-b'}],[{subject_id:'subject-math'}],{'subject-math':'13'},{studentBlock:{startRow:13,endRow:13},rowStride:0}),
  /row stride/
);
assert.throws(
  ()=>buildRosterSubjectRowPlan([{id:'student-a'},{id:'student-b'}],[{subject_id:'subject-math'}],{'subject-math':'13'},{studentBlock:{startRow:13,endRow:13},maxRows:13}),
  /worksheet row limit/
);

// Repeated roster blocks must translate relative formula rows while preserving absolute rows and string literals.
assert.equal(translateFormulaRows('SUM(B13:B24)',12),'SUM(B25:B36)');
assert.equal(translateFormulaRows('=IF(B13>0,$C$4+D13,$E13)',12),'=IF(B25>0,$C$4+D25,$E25)');
assert.equal(translateFormulaRows('IF(A13="A13",B13,0)',5),'IF(A18="A13",B18,0)');
assert.equal(translateFormulaRows('$A13+A$13+$A$13',3),'$A16+A$13+$A$13');
assert.throws(()=>translateFormulaRows('SUM(Sheet2!A1:A3)',1),/Cross-sheet/);
assert.throws(()=>translateFormulaRows('SUM([Other.xlsx]Sheet1!A1)',1),/Cross-sheet/);
assert.throws(()=>translateFormulaRows('A1',-1),/invalid Excel row/);
assert.throws(()=>translateFormulaRows('A1',1.5),/integer row offset/);
