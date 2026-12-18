import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { populateRosterSubjectRows } from "../src/lib/resultTemplateRosterBinding.mjs";
import { buildSchoolProCustomClassResultWorkbook } from "../src/lib/schoolproCustomClassWorkbook.mjs";
import { repeatedBlockImageAnchor, storedWorkbookImageFormat } from "../src/lib/resultTemplateMediaLayout.mjs";
import { configureWorkbookPrintLayout } from "../src/lib/workbookPrintLayout.mjs";
import { expandWorksheetRowsForRoster } from "../src/lib/excelWorksheetRowExpansion.mjs";

const resultPage = readFileSync(new URL("../src/pages/schoolpro/SchoolProResultTemplates.tsx", import.meta.url), "utf8");
assert.match(resultPage, /Repeated student block \(for class-wide custom workbooks\)/);
assert.match(resultPage, /student_block:studentBlock/);
assert.match(resultPage, /buildSchoolProCustomClassResultWorkbook/);
assert.match(resultPage, /assignedTemplateConfig\.student_block/);
assert.match(resultPage, /must define a repeated student block before class-wide generation/);
assert.match(resultPage, /isInbuiltSample/);
assert.match(resultPage, /inbuilt sample cannot be saved or assigned as a production template/);
assert.match(resultPage, /inbuilt sample is testing-only\. Upload and assign your own school workbook before generating production results/);
assert.match(resultPage, /inbuilt sample is testing-only\. Upload and assign your own school workbook before generating a class batch/);
assert.match(resultPage, /Preview inbuilt sample \(testing only\)/);
assert.match(resultPage, /Open full class PDF \(one report per page\)/, "Administrators must be able to open the paginated class PDF directly from result generation.");
assert.match(resultPage, /Open all classes and arms PDF/, "Administrators must be able to print every authorised class and arm in one paginated PDF.");
assert.doesNotMatch(resultPage, /buildSchoolProConsolidatedClassResultWorkbook/, "Production class batches must not fall back to the inbuilt sample workbook.");
assert.match(resultPage, /schoolpro_grade_scale.*is_active.*order\("position"\)/s, "Custom class workbook generation must load active school grading bands.");
assert.match(resultPage, /gradeScale:gradeRows\.data\|\|\[\]/, "Custom class workbook generation must pass active school grading bands.");
assert.match(resultPage, /schoolpro_branding.*school_id/s, "Result generation must load school branding identity.");
assert.match(resultPage, /const emptyFields:Record<string,string>=Object\.fromEntries\(sources\.map/, "New school templates must start with blank field mappings.");
assert.match(resultPage,/overall_grade:"Overall grade".*overall_remark:"Overall remark".*form_master_remark:"Form Master remark".*principal_remark:"Principal remark"/,"The cell-mapping UI must expose overall result, teacher and principal remarks.");
assert.match(resultPage,/total_marks_obtainable:"Total marks obtainable".*attendance_recorded:"Attendance days recorded".*times_present:"Days present".*times_absent:"Days absent"/,"The cell-mapping UI must expose total marks and attendance fields.");
assert.match(resultPage,/select\("id,first_name,middle_name,last_name,admission_number,class_id,class_name,status,photo_storage_path,gender,date_of_birth"\)/,"The result template roster must load student status so the active-only legacy session fallback can populate students when no enrollment-history rows exist.");
assert.match(resultPage, /All cell mappings were cleared/, "Uploading a different workbook must clear old cell addresses before it can be saved.");
assert.match(resultPage, /e\.target\.checked\?\(config\.field_cells\[key\]\|\|"A1"\):""/, "Field toggles must not silently reuse sample-template cell addresses.");
assert.match(resultPage, /schoolpro_site_settings.*school_id/s, "Result generation must load the school contact and website details.");
assert.match(resultPage, /schoolDetails:first\.schoolDetails/, "The consolidated custom workbook must receive the same school identity data as individual results.");
assert.match(resultPage, /fieldValuesByStudent:Object\.fromEntries\(queued\.map/, "The consolidated workbook must receive each student’s validated result-summary fields.");
assert.match(resultPage, /subjectResultValuesByStudent:Object\.fromEntries\(queued\.map/, "The consolidated workbook must receive validated per-subject averages, positions, class averages and remarks.");
assert.match(resultPage, /student_block:\{startRow:String\(t\.student_block\?\.startRow/);
assert.match(resultPage, /Repeated student row stride must fit the configured block height/);

const workbook = new ExcelJS.Workbook();
const sheet = workbook.addWorksheet("Class");
sheet.getCell("A2").value = "Student";
sheet.getCell("B2").value = "Subject";
sheet.getCell("C2").value = "CA";
sheet.getCell("D2").value = "Exam";
sheet.getCell("E2").value = "Total";
sheet.getCell("B3").value = "Mathematics";
sheet.getCell("C3").value = 0;
sheet.getCell("D3").value = 0;
sheet.getCell("E3").value = { formula: "SUM(C3:D3)" };
sheet.getCell("B4").value = "English";
sheet.getCell("C4").value = 0;
sheet.getCell("D4").value = 0;
sheet.getCell("E4").value = { formula: "SUM(C4:D4)" };
sheet.getCell("A3").value = "Student A";
sheet.getCell("A3").style = { font: { bold: true } };
sheet.getRow(3).height = 24;

const roster = [{id:"student-a",first_name:"Amina",middle_name:"M",last_name:"Ali",admission_number:"A001"},{id:"student-b",first_name:"Bala",last_name:"Bello",admission_number:"B002"}];
const subjects = [
  {subject_id:"math-id",name:"Mathematics",code:"MTH"},
  {subject_id:"english-id",name:"English",code:"ENG"},
];
const results = [];
for (const student of roster) {
  results.push(
    {student_id:student.id,subject_id:"math-id",total_score:75,assessment_scores:{ca:25,exam:50},grade_label:"A",subject_average:72,subject_position:1,subject_class_average:70,subject_remark:"Excellent",status:"published"},
    {student_id:student.id,subject_id:"english-id",total_score:68,assessment_scores:{ca:28,exam:40},grade_label:"B",subject_average:68,subject_position:2,subject_class_average:66,subject_remark:"Good",status:"published"},
  );
}
const plan = populateRosterSubjectRows({
  worksheet:sheet,roster,subjects,subjectRowMappings:{"math-id":3,"english-id":4},results,
  columns:{subject:"B",subject_code:"F",grade:"G",status:"H",subject_average:"X",subject_position:"Y",subject_class_average:"Z",subject_remark:"AA"},
  componentColumns:{ca:"C",exam:"D"},
  studentBlock:{startRow:3,endRow:4,rowStride:2},
  studentFieldCells:{student_name:"A3",admission_number:"I3",school_name:"J3",school_address:"P3",school_phone:"Q3",class_arm:"U3",total_marks_obtained:"R3",average_score:"S3",class_position:"T3",term:"K3",session:"L3"},
  studentContext:{schoolName:"IH Academy",schoolAddress:"12 School Road, Zaria",schoolPhone:"+2348000000000",term:"First Term",session:"2026/2027",fieldValuesByStudent:{"student-a":{class_arm:"A",total_marks_obtained:143,average_score:71.5,class_position:1},"student-b":{class_arm:"B",total_marks_obtained:140,average_score:70,class_position:2}}},
  customFields:[
    {id:"house",label:"House",cell:"M3",source:"house",valueType:"text"},
    {id:"fee",label:"Fee",cell:"N3",source:"fee",valueType:"number"},
    {id:"literal",label:"School motto",cell:"O3",source:"literal",value:"Nigeria Greater Tomorrow",valueType:"text"},
  ],
  customFieldValuesByStudent:{
    "student-a":{house:"Blue",fee:"1250"},
    "student-b":{house:"Green",fee:"1500"},
  },
  assessmentComponentsBySubject:{
    "math-id":[{key:"ca",label:"CA",maxScore:30},{key:"exam",label:"Exam",maxScore:70}],
    "english-id":[{key:"ca",label:"CA",maxScore:30},{key:"exam",label:"Exam",maxScore:70}],
  },
});
assert.equal(plan.boundResultCount,4);
assert.equal(sheet.getCell("A3").value,"Amina M Ali");
assert.equal(sheet.getCell("I3").value,"A001");
assert.equal(sheet.getCell("J3").value,"IH Academy");
assert.equal(sheet.getCell("P3").value,"12 School Road, Zaria");
assert.equal(sheet.getCell("Q3").value,"+2348000000000");
assert.equal(sheet.getCell("P5").value,"12 School Road, Zaria");
assert.equal(sheet.getCell("Q5").value,"+2348000000000");
assert.equal(sheet.getCell("U3").value,"A");
assert.equal(sheet.getCell("U5").value,"B");
assert.equal(sheet.getCell("R3").value,143);
assert.equal(sheet.getCell("S3").value,71.5);
assert.equal(sheet.getCell("T3").value,1);
assert.equal(sheet.getCell("R5").value,140);
assert.equal(sheet.getCell("S5").value,70);
assert.equal(sheet.getCell("T5").value,2);
assert.equal(sheet.getCell("K3").value,"First Term");
assert.equal(sheet.getCell("L3").value,"2026/2027");
assert.equal(sheet.getCell("M3").value,"Blue");
assert.equal(sheet.getCell("N3").value,1250);
assert.equal(sheet.getCell("O3").value,"Nigeria Greater Tomorrow");
assert.equal(sheet.getCell("M5").value,"Green");
assert.equal(sheet.getCell("N5").value,1500);
assert.equal(sheet.getCell("O5").value,"Nigeria Greater Tomorrow");
assert.equal(sheet.getCell("A5").value,"Bala Bello");
assert.equal(sheet.getCell("X3").value,72);
assert.equal(sheet.getCell("Y3").value,1);
assert.equal(sheet.getCell("Z3").value,70);
assert.equal(sheet.getCell("AA3").value,"Excellent");
assert.equal(sheet.getCell("X5").value,72);
assert.equal(sheet.getCell("Y5").value,1);
assert.equal(sheet.getCell("Z5").value,70);
assert.equal(sheet.getCell("AA5").value,"Excellent");
assert.equal(sheet.getCell("I5").value,"B002");
assert.deepEqual(plan.students.map(s=>s.subjectRows),[
  {"math-id":3,"english-id":4},{"math-id":5,"english-id":6},
]);
assert.equal(sheet.getCell("C5").value,25);
assert.equal(sheet.getCell("D5").value,50);
assert.equal(sheet.getCell("B6").value,"English");
assert.equal(sheet.getCell("F6").value,"ENG");
assert.equal(sheet.getCell("E5").value.formula,"SUM(C5:D5)");
assert.equal(sheet.getCell("E6").value.formula,"SUM(C6:D6)");
assert.equal(sheet.getRow(5).height,24);
assert.equal(sheet.getCell("A5").style.font.bold,true);

const incomplete = new ExcelJS.Workbook().addWorksheet("Incomplete");
incomplete.getCell("A1").value = "Math";
assert.throws(()=>populateRosterSubjectRows({
  worksheet:incomplete,roster,subjects,subjectRowMappings:{"math-id":1,"english-id":2},studentBlock:{startRow:1,endRow:2},results:results.slice(0,3),
}),/exactly one result row/);
assert.equal(incomplete.rowCount,1,"incomplete result sets must fail before worksheet mutation");

const duplicate = [...results,{...results[0]}];
assert.throws(()=>populateRosterSubjectRows({
  worksheet:new ExcelJS.Workbook().addWorksheet("Duplicate"),roster,subjects,
  subjectRowMappings:{"math-id":1,"english-id":2},studentBlock:{startRow:1,endRow:2},results:duplicate,
}),/Duplicate result rows/);

const formulaTarget = new ExcelJS.Workbook().addWorksheet("Formula");
formulaTarget.getCell("A1").value = {formula:"1+1"};
assert.throws(()=>populateRosterSubjectRows({
  worksheet:formulaTarget,roster:[{id:"student-a"}],subjects:[subjects[0]],
  subjectRowMappings:{"math-id":1},studentBlock:{startRow:1,endRow:1},
  results:[{student_id:"student-a",subject_id:"math-id",total_score:1,assessment_scores:{ca:0,exam:1}}],
  columns:{subject:"A"},assessmentComponentsBySubject:{"math-id":[]},
}),/targets formula cell/);
assert.throws(()=>populateRosterSubjectRows({
  worksheet:formulaTarget,roster:[{id:"student-a"}],subjects:[subjects[0]],
  subjectRowMappings:{"math-id":1},studentBlock:{startRow:1,endRow:1},
  results:[{student_id:"student-a",subject_id:"math-id",total_score:1,assessment_scores:{ca:0,exam:1}}],
  studentFieldCells:{student_name:"A1"},assessmentComponentsBySubject:{"math-id":[]},
}),/targets formula cell/);
const customInvalid = new ExcelJS.Workbook().addWorksheet("Custom invalid");
customInvalid.getRow(1);
assert.throws(()=>populateRosterSubjectRows({
  worksheet:customInvalid,roster:[{id:"student-a"}],subjects:[subjects[0]],
  subjectRowMappings:{"math-id":1},studentBlock:{startRow:1,endRow:1},
  results:[{student_id:"student-a",subject_id:"math-id",total_score:1}],
  customFields:[{id:"x",label:"Custom",cell:"A1",source:"value",valueType:"number"}],
  customFieldValuesByStudent:{"student-a":{x:"not-a-number"}},
}),/finite number/);
const customFormula= new ExcelJS.Workbook().addWorksheet("Custom formula protected");
customFormula.getCell("A1").value={formula:"1+1"};
assert.throws(()=>populateRosterSubjectRows({
  worksheet:customFormula,roster:[{id:"student-a"}],subjects:[subjects[0]],
  subjectRowMappings:{"math-id":1},studentBlock:{startRow:1,endRow:1},
  results:[{student_id:"student-a",subject_id:"math-id",total_score:1}],
  customFields:[{id:"x",label:"Custom",cell:"A1",source:"value"}],
  customFieldValuesByStudent:{"student-a":{x:"unsafe"}},
}),/targets formula cell/);
const customOutside = new ExcelJS.Workbook().addWorksheet("Custom outside block");
customOutside.getRow(1);
assert.throws(()=>populateRosterSubjectRows({
  worksheet:customOutside,roster:[{id:"student-a"}],subjects:[subjects[0]],
  subjectRowMappings:{"math-id":1},studentBlock:{startRow:1,endRow:1},
  results:[{student_id:"student-a",subject_id:"math-id",total_score:1}],
  customFields:[{id:"x",label:"Custom",cell:"A2",source:"value"}],
  customFieldValuesByStudent:{"student-a":{x:"ok"}},
}),/inside the configured repeated student block/);

assert.deepEqual(repeatedBlockImageAnchor("J2",{studentIndex:0,rowStride:10}),{col:9,row:1});
assert.deepEqual(repeatedBlockImageAnchor("J2",{studentIndex:1,rowStride:10}),{col:9,row:11});
assert.deepEqual(repeatedBlockImageAnchor("J2:L5",{studentIndex:2,rowStride:10}),{col:9,row:21});
assert.deepEqual(repeatedBlockImageAnchor("A1",{blockEndRow:10,insertedRows:20}),{col:0,row:0});
assert.deepEqual(repeatedBlockImageAnchor("J40",{blockEndRow:10,insertedRows:20}),{col:9,row:59});
assert.deepEqual(repeatedBlockImageAnchor("B10",{blockEndRow:10,insertedRows:20}),{col:1,row:9});
assert.equal(storedWorkbookImageFormat("school/student-photos/a.png"),"png");
assert.equal(storedWorkbookImageFormat("school/student-photos/b.jpeg"),"jpeg");
assert.equal(storedWorkbookImageFormat("school/student-photos/c.webp"),"webp");
assert.throws(()=>repeatedBlockImageAnchor("not-a-cell",{studentIndex:0,rowStride:10}),/valid Excel cell/);
assert.throws(()=>storedWorkbookImageFormat("school/student-photos/a.svg"),/PNG, JPEG or WebP/);


const noExplicitBlock = new ExcelJS.Workbook().addWorksheet("No block");
assert.throws(()=>populateRosterSubjectRows({
  worksheet:noExplicitBlock,roster:[{id:"student-a"}],subjects:[subjects[0]],
  subjectRowMappings:{"math-id":1},
  results:[{student_id:"student-a",subject_id:"math-id",total_score:1}],
}),/explicit saved student-block/);
assert.equal(noExplicitBlock.rowCount,0,"missing block configuration must fail before worksheet mutation");



console.log("SchoolPro custom class workbook binding regression passed.");

const customSource = new ExcelJS.Workbook();
const customSheet = customSource.addWorksheet("Class");
customSheet.getCell("A3").value = "Student";
customSheet.getCell("B3").value = "Subject";
customSheet.getCell("C3").value = 0;
customSheet.getCell("D3").value = 0;
customSheet.getCell("E3").value = { formula: "SUM(C3:D3)" };
customSheet.getCell("B4").value = "English";
customSheet.getCell("C4").value = 0;
customSheet.getCell("D4").value = 0;
customSheet.getCell("E4").value = { formula: "SUM(C4:D4)" };
const customResults = [];
for (const student of roster) {
  customResults.push(
    { student_id: student.id, subject_id: "math-id", total_score: 75, assessment_scheme_id: "scheme-1", assessment_scores: { ca: 25, exam: 50 }, status: "published", locked: true },
    { student_id: student.id, subject_id: "english-id", total_score: 68, assessment_scheme_id: "scheme-1", assessment_scores: { ca: 28, exam: 40 }, status: "published", locked: true },
  );
}
const customTemplateBuffer = await customSource.xlsx.writeBuffer();
const customOutput = await buildSchoolProCustomClassResultWorkbook({
  templateBuffer: customTemplateBuffer,
  templateConfig: {
    sheet_name: "Class",
    student_block: { startRow: 3, endRow: 4, rowStride: 2 },
    field_cells: { student_name: "A3", admission_number: "F3", school_name: "J3", school_address: "P3", school_phone: "Q3", school_email: "R3", school_website: "S3", school_motto: "T3", class_arm:"N3", total_marks_obtained: "U3", average_score: "V3", class_position: "W3" },
    columns: { subject: "B", grade: "H", subject_remark: "I", subject_average: "AA", subject_position: "AB", subject_class_average: "AC" },
    component_columns: { ca: "C", exam: "D" },
    custom_fields: [{ id: "motto", label: "School motto", cell: "G3", source: "literal", value: "Nigeria Greater Tomorrow", valueType: "text" }, {id:"average",label:"Average",cell:"X3",source:"average_score",valueType:"number"}],
  },
  roster, subjects, subjectRowMappings: { "math-id": 3, "english-id": 4 },
  results: customResults,
  assessmentSchemes: [{ id: "scheme-1", components: [{ key: "ca", label: "CA", maxScore: 30 }, { key: "exam", label: "Exam", maxScore: 70 }] }],
  gradeScale: [{ min_score: 70, max_score: 100, label: "A", remark: "Excellent" }, { min_score: 60, max_score: 69, label: "B", remark: "Very Good" }],
  schoolName: "IH Academy", schoolDetails: {school_name:"IH Academy",school_address:"12 School Road, Zaria",school_phone:"+2348000000000",school_email:"office@ihacademy.example",school_website:"ihacademy.example",school_motto:"Learning for excellence"}, fieldValuesByStudent:{"student-a":{class_arm:"A",total_marks_obtained:143,average_score:71.5,class_position:1},"student-b":{class_arm:"B",total_marks_obtained:140,average_score:70,class_position:2}}, subjectResultValuesByStudent:{"student-a":[{subject_id:"math-id",subject_average:72,subject_position:1,subject_class_average:70,grade_label:"A",subject_remark:"Excellent"},{subject_id:"english-id",subject_average:68,subject_position:2,subject_class_average:66,grade_label:"B",subject_remark:"Very Good"}],"student-b":[{subject_id:"math-id",subject_average:70,subject_position:2,subject_class_average:70,grade_label:"A",subject_remark:"Excellent"},{subject_id:"english-id",subject_average:65,subject_position:1,subject_class_average:66,grade_label:"B",subject_remark:"Very Good"}]}, className: "Basic 1 A", term: "First Term", session: "2026/2027",
});
const customReopened = new ExcelJS.Workbook();
await customReopened.xlsx.load(customOutput.buffer);
const customResultSheet = customReopened.getWorksheet("Class");
assert.equal(customOutput.studentCount, 2);
assert.equal(customOutput.boundResultCount, 4);
assert.equal(customResultSheet.getCell("A3").value, "Amina M Ali");
assert.equal(customResultSheet.getCell("A5").value, "Bala Bello");
assert.equal(customResultSheet.getCell("F5").value, "B002");
assert.equal(customResultSheet.getCell("J3").value, "IH Academy");
assert.equal(customResultSheet.getCell("P3").value, "12 School Road, Zaria");
assert.equal(customResultSheet.getCell("Q3").value, "+2348000000000");
assert.equal(customResultSheet.getCell("R3").value, "office@ihacademy.example");
assert.equal(customResultSheet.getCell("S3").value, "ihacademy.example");
assert.equal(customResultSheet.getCell("T3").value, "Learning for excellence");
assert.equal(customResultSheet.getCell("N3").value, "A");
assert.equal(customResultSheet.getCell("N5").value, "B");
assert.equal(customResultSheet.getCell("P5").value, "12 School Road, Zaria");
assert.equal(customResultSheet.getCell("U3").value, 143);
assert.equal(customResultSheet.getCell("V3").value, 71.5);
assert.equal(customResultSheet.getCell("W3").value, 1);
assert.equal(customResultSheet.getCell("U5").value, 140);
assert.equal(customResultSheet.getCell("V5").value, 70);
assert.equal(customResultSheet.getCell("W5").value, 2);
assert.equal(customResultSheet.getCell("X3").value, 71.5);
assert.equal(customResultSheet.getCell("X5").value, 70);
assert.equal(customResultSheet.getCell("B5").value, "Mathematics");
assert.equal(customResultSheet.getCell("AA3").value, 72);
assert.equal(customResultSheet.getCell("AB3").value, 1);
assert.equal(customResultSheet.getCell("AC3").value, 70);
assert.equal(customResultSheet.getCell("I3").value, "Excellent");
assert.equal(customResultSheet.getCell("AA4").value, 68);
assert.equal(customResultSheet.getCell("AB4").value, 2);
assert.equal(customResultSheet.getCell("AC4").value, 66);
assert.equal(customResultSheet.getCell("AA5").value, 70);
assert.equal(customResultSheet.getCell("AB5").value, 2);
assert.equal(customResultSheet.getCell("AC5").value, 70);
assert.equal(customResultSheet.getCell("AA6").value, 65);
assert.equal(customResultSheet.getCell("AB6").value, 1);
assert.equal(customResultSheet.getCell("AC6").value, 66);
assert.equal(customResultSheet.getCell("H3").value, "A");
assert.equal(customResultSheet.getCell("I3").value, "Excellent");
assert.equal(customResultSheet.getCell("H5").value, "A");
assert.equal(customResultSheet.getCell("I5").value, "Excellent");
assert.equal(customResultSheet.getCell("H6").value, "B");
assert.equal(customResultSheet.getCell("I6").value, "Very Good");
assert.equal(customResultSheet.getCell("C5").value, 25);
assert.equal(customResultSheet.getCell("D5").value, 50);
assert.equal(customResultSheet.getCell("G5").value, "Nigeria Greater Tomorrow");
assert.equal(customResultSheet.getCell("E5").value.formula, "SUM(C5:D5)");
assert.equal(customResultSheet.pageSetup.paperSize, 9);
assert.equal(customResultSheet.pageSetup.orientation, "landscape");
assert.equal(customResultSheet.pageSetup.fitToPage, true);
assert.equal(customResultSheet.pageSetup.fitToWidth, 1);
assert.equal(customResultSheet.pageSetup.fitToHeight, 0);
assert.ok(customResultSheet.pageSetup.printArea, "custom class workbook must carry an explicit print area");
assert.equal(customOutput.formulaCalculation.engine, "hot-formula-parser");
await assert.rejects(() => buildSchoolProCustomClassResultWorkbook({
  templateBuffer: customTemplateBuffer,
  templateConfig: { sheet_name: "Class", columns: { subject: "B" }, component_columns: { ca: "C", exam: "D" } },
  roster, subjects, subjectRowMappings: { "math-id": 3, "english-id": 4 },
  results: customResults,
  assessmentSchemes: [{ id: "scheme-1", components: [{ key: "ca", label: "CA", maxScore: 30 }, { key: "exam", label: "Exam", maxScore: 70 }] }],
  schoolName: "IH Academy", className: "Basic 1 A", term: "First Term", session: "2026/2027",
}), /Configure a valid repeated student block/);
await assert.rejects(() => buildSchoolProCustomClassResultWorkbook({
  templateBuffer: customTemplateBuffer,
  templateConfig: { sheet_name: "Class", student_block: { startRow: 3, endRow: 4 }, columns: { subject: "B" }, component_columns: { ca: "C", exam: "D" } },
  roster, subjects, subjectRowMappings: { "math-id": 3, "english-id": 4 },
  results: customResults.map((row, index) => index === 0 ? { ...row, status: "draft" } : row),
  assessmentSchemes: [{ id: "scheme-1", components: [{ key: "ca", label: "CA", maxScore: 30 }, { key: "exam", label: "Exam", maxScore: 70 }] }],
  schoolName: "IH Academy", className: "Basic 1 A", term: "First Term", session: "2026/2027",
}), /Every class subject result must be published/);
await assert.rejects(() => buildSchoolProCustomClassResultWorkbook({
  templateBuffer: customTemplateBuffer,
  templateConfig: { sheet_name: "Class", student_block: { startRow: 3, endRow: 4 }, columns: { subject: "B" }, component_columns: { ca: "C", exam: "D" } },
  roster, subjects, subjectRowMappings: { "math-id": 3, "english-id": 4 },
  results: customResults.map((row, index) => index === 0 ? { ...row, locked: false } : row),
  assessmentSchemes: [{ id: "scheme-1", components: [{ key: "ca", label: "CA", maxScore: 30 }, { key: "exam", label: "Exam", maxScore: 70 }] }],
  schoolName: "IH Academy", className: "Basic 1 A", term: "First Term", session: "2026/2027",
}), /published and locked/);
await assert.rejects(() => buildSchoolProCustomClassResultWorkbook({
  templateBuffer: customTemplateBuffer,
  templateConfig: { sheet_name: "Class", student_block: { startRow: 3, endRow: 4 }, columns: { subject: "B" }, component_columns: { ca: "C", exam: "D" } },
  roster, subjects, subjectRowMappings: { "math-id": 3, "english-id": 4 },
  results: customResults.map((row, index) => index === 0 ? { ...row, total_score: 74 } : row),
  assessmentSchemes: [{ id: "scheme-1", components: [{ key: "ca", label: "CA", maxScore: 30 }, { key: "exam", label: "Exam", maxScore: 70 }] }],
  schoolName: "IH Academy", className: "Basic 1 A", term: "First Term", session: "2026/2027",
}), /does not equal the sum/);
await assert.rejects(() => buildSchoolProCustomClassResultWorkbook({
  templateBuffer: customTemplateBuffer,
  templateConfig: { sheet_name: "Class", student_block: { startRow: 3, endRow: 4 }, columns: { subject: "B", grade: "H" }, component_columns: { ca: "C", exam: "D" } },
  roster, subjects, subjectRowMappings: { "math-id": 3, "english-id": 4 },
  results: customResults,
  assessmentSchemes: [{ id: "scheme-1", components: [{ key: "ca", label: "CA", maxScore: 30 }, { key: "exam", label: "Exam", maxScore: 70 }] }],
  gradeScale: [{ min_score: 70, max_score: 100, label: "A" }],
  schoolName: "IH Academy", className: "Basic 1 A", term: "First Term", session: "2026/2027",
}), /does not cover every subject score/);


const collisionWorksheet = new ExcelJS.Workbook().addWorksheet("Mapping collision");
collisionWorksheet.getCell("A3").value = "Student name";
assert.throws(() => populateRosterSubjectRows({
  worksheet: collisionWorksheet,
  roster: [{ id: "student-a", first_name: "Amina" }],
  subjects: [{ subject_id: "math-id", name: "Mathematics" }],
  subjectRowMappings: { "math-id": 3 },
  results: [{ student_id: "student-a", subject_id: "math-id", total_score: 10, assessment_scores: { ca: 10 } }],
  studentBlock: { startRow: 3, endRow: 3 },
  studentFieldCells: { student_name: "A3" },
  componentColumns: { ca: "A" },
  assessmentComponentsBySubject: { "math-id": [{ key: "ca", label: "CA", maxScore: 10 }] },
}), /Workbook mapping collision at A3/);
assert.equal(collisionWorksheet.getCell("A3").value, "Student name", "mapping collisions must fail before worksheet expansion or writes");
assert.equal(collisionWorksheet.rowCount, 3, "mapping collisions must fail before row expansion");

const duplicateResultColumnWorksheet = new ExcelJS.Workbook().addWorksheet("Duplicate result columns");
assert.throws(() => populateRosterSubjectRows({
  worksheet: duplicateResultColumnWorksheet,
  roster: [{ id: "student-a" }],
  subjects: [{ subject_id: "math-id", name: "Mathematics" }],
  subjectRowMappings: { "math-id": 1 },
  results: [{ student_id: "student-a", subject_id: "math-id", total_score: 10 }],
  studentBlock: { startRow: 1, endRow: 1 },
  columns: { total: "B", grade: "B" },
}), /Workbook mapping collision at B1/);
assert.equal(duplicateResultColumnWorksheet.rowCount, 0, "duplicate result destinations must fail before row expansion");

console.log("SchoolPro custom class workbook binding regression passed.");

const printWorkbook = new ExcelJS.Workbook();
const printSheet = printWorkbook.addWorksheet("Print");
printSheet.getCell("A1").value = "Student";
printSheet.getCell("J20").value = "Result";
assert.equal(configureWorkbookPrintLayout(printSheet,{orientation:"landscape",fitToHeight:0}),"A1:J20");
assert.equal(printSheet.pageSetup.paperSize,9);
assert.equal(printSheet.pageSetup.orientation,"landscape");
assert.equal(printSheet.pageSetup.fitToPage,true);
assert.equal(printSheet.pageSetup.fitToWidth,1);
assert.equal(printSheet.pageSetup.fitToHeight,0);
assert.equal(printSheet.pageSetup.printArea,"A1:J20");
assert.equal(configureWorkbookPrintLayout(printSheet,{orientation:"portrait",fitToHeight:1}),"A1:J20");
assert.equal(printSheet.pageSetup.orientation,"portrait");
assert.equal(printSheet.pageSetup.fitToHeight,1);
console.log("SchoolPro A4 print layout regression passed.");

const blankTemplateSheet = new ExcelJS.Workbook().addWorksheet("Blank mapped rows");
blankTemplateSheet.getCell("A1").value = "School Result";
const blankBlockExpansion = expandWorksheetRowsForRoster(blankTemplateSheet, {
  startRow: 10, endRow: 12, repeatCount: 2, rowStride: 3,
});
assert.equal(blankBlockExpansion.blocks.length, 2, "A configured blank student block must expand even when it extends below the last non-empty source row.");
assert.equal(blankBlockExpansion.blocks[0].startRow, 10);
assert.equal(blankBlockExpansion.blocks[1].startRow, 13);
assert.equal(blankTemplateSheet.getRow(13).number, 13);
console.log("SchoolPro blank mapped row-block expansion regression passed.");

