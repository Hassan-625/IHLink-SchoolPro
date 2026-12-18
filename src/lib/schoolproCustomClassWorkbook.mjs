import ExcelJS from "exceljs";
import { populateRosterSubjectRows } from "./resultTemplateRosterBinding.mjs";
import { calculateWorkbookFormulas } from "./excelFormulaCalculation.mjs";
import { configureWorkbookPrintLayout } from "./workbookPrintLayout.mjs";

const STUDENT_FIELDS = new Set([
  "school_name", "school_address", "school_phone", "school_email", "school_website", "school_motto", "class_arm", "student_name", "student_first_name", "student_middle_name",
  "student_last_name", "admission_number", "class_name", "term", "session",
  "gender", "date_of_birth", "subjects_offered", "total_marks_obtained", "total_marks_obtainable",
  "average_score", "overall_grade", "overall_remark", "class_population", "class_position",
  "attendance_recorded", "times_present", "times_absent", "times_on_leave", "form_master_remark",
  "principal_remark", "principal_name", "next_term_begins", "term_ending", "class_days",
  "verification_url", "age", "class_teacher_name", "report_number",
]);

function requiredText(value, label) {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(label + " is required for the custom class workbook.");
  return text;
}

/**
 * Populate the school-assigned workbook as one repeated-block class workbook.
 * This is deliberately fail-closed: the saved template must explicitly define
 * its repeated student block, subject-ID row map and writable assessment columns.
 */
export async function buildSchoolProCustomClassResultWorkbook(options) {
  const {
    templateBuffer, templateConfig, roster, subjects, subjectRowMappings,
    results, assessmentSchemes, gradeScale, schoolName, schoolDetails, fieldValuesByStudent, subjectResultValuesByStudent, className, term, session,
  } = options || {};
  if (!templateBuffer) throw new Error("The saved custom workbook file is unavailable.");
  const config = templateConfig || {};
  const block = config.student_block || {};
  const startRow = Number(block.startRow);
  const endRow = Number(block.endRow);
  const rowStride = block.rowStride == null || block.rowStride === "" ? undefined : Number(block.rowStride);
  if (!Number.isInteger(startRow) || startRow < 1 || !Number.isInteger(endRow) || endRow < startRow ||
      (rowStride !== undefined && (!Number.isInteger(rowStride) || rowStride < endRow - startRow + 1))) {
    throw new Error("Configure a valid repeated student block in the saved workbook before generating the class workbook.");
  }
  if (!Array.isArray(roster) || !roster.length || !Array.isArray(subjects) || !subjects.length) {
    throw new Error("A verified class roster and allocated canonical subjects are required.");
  }
  const subjectIds = new Set(subjects.map(subject => String(subject.subject_id ?? subject.id)));
  if (Object.keys(subjectRowMappings || {}).length !== subjectIds.size ||
      [...subjectIds].some(id => !Number.isInteger(Number(subjectRowMappings[id])))) {
    throw new Error("The saved class workbook must map every allocated subject by its canonical subject ID.");
  }
  if (!Array.isArray(results) || results.some(row => String(row.status).toLowerCase() !== "published" || row.locked !== true)) {
    throw new Error("Every class subject result must be published and locked before the custom class workbook can be generated.");
  }

  const schemesById = new Map((assessmentSchemes || []).map(scheme => [String(scheme.id), scheme]));
  const assessmentComponentsBySubject = {};
  const componentColumns = {};
  for (const subject of subjects) {
    const id = String(subject.subject_id ?? subject.id);
    const rows = results.filter(row => String(row.subject_id) === id);
    const schemeIds = [...new Set(rows.map(row => String(row.assessment_scheme_id ?? "")))];
    if (schemeIds.length !== 1 || !schemeIds[0]) {
      throw new Error("Each allocated subject must have one consistent published assessment scheme across the class.");
    }
    const scheme = schemesById.get(schemeIds[0]);
    if (!scheme || !Array.isArray(scheme.components) || !scheme.components.length) {
      throw new Error("A published subject references a missing assessment scheme definition.");
    }
    assessmentComponentsBySubject[id] = scheme.components.map(component => {
      const key = requiredText(component?.key, "Assessment component key");
      const maxScore = Number(component?.maxScore);
      if (!Number.isFinite(maxScore) || maxScore <= 0) {
        throw new Error("An assessment component has an invalid maximum score.");
      }
      return { key, label: String(component.label || component.name || key), maxScore };
    });
    for (const component of scheme.components) {
      const column = config.component_columns?.[component.key];
      if (typeof column !== "string" || !/^[A-Z]{1,3}$/.test(column.toUpperCase())) {
        throw new Error("Map assessment component " + component.key + " to a workbook column before generating the class workbook.");
      }
      const previous = componentColumns[component.key];
      if (previous && previous.toUpperCase() !== column.toUpperCase()) {
        throw new Error("The same assessment component key maps to conflicting workbook columns.");
      }
      componentColumns[component.key] = column.toUpperCase();
    }
  }

  const gradeBands = Array.isArray(gradeScale) ? gradeScale : [];
  const validatedResults = results.map(row => {
    const subjectId = String(row.subject_id);
    const components = assessmentComponentsBySubject[subjectId] || [];
    const supplied = row.assessment_scores;
    if (!supplied || typeof supplied !== "object" || Array.isArray(supplied) ||
        Object.keys(supplied).length !== components.length ||
        components.some(component => !Object.prototype.hasOwnProperty.call(supplied, component.key))) {
      throw new Error("A published result must contain exactly the configured assessment components.");
    }
    let calculatedTotal = 0;
    for (const component of components) {
      const value = supplied[component.key];
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > component.maxScore) {
        throw new Error("A published result contains a missing or out-of-range assessment component score.");
      }
      calculatedTotal += value;
    }
    const total = Number(row.total_score);
    if (row.total_score === null || row.total_score === undefined || !Number.isFinite(total) ||
        Math.abs(calculatedTotal - total) > 0.000001) {
      throw new Error("A published subject total does not equal the sum of its assessment components.");
    }
    const band = gradeBands.find(item => total >= Number(item.min_score) && total <= Number(item.max_score));
    if ((config.columns?.grade || config.columns?.subject_remark) && (!band || !String(band.label || "").trim())) {
      throw new Error("The active school grading scale does not cover every subject score. Correct the school grading bands before generating the workbook.");
    }
    return { ...row, grade_label: band?.label ?? "", subject_remark: band?.remark ?? "" };
  });

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(templateBuffer);
  const sheetName = requiredText(config.sheet_name, "Worksheet name");
  const worksheet = workbook.getWorksheet(sheetName) || workbook.worksheets[0];
  if (!worksheet) throw new Error("The saved custom workbook does not contain a worksheet.");

  const supportedFieldCells = {};
  for (const [field, address] of Object.entries(config.field_cells || {})) {
    if (!address) continue;
    if (!STUDENT_FIELDS.has(field)) throw new Error("Student field " + field + " is not yet supported by the class-wide custom workbook data contract; remove or remap it before generating this batch.");
    supportedFieldCells[field] = String(address).split(":")[0];
  }
  const customFields = (config.custom_fields || []).filter(field => field && field.enabled !== false && field.cell);
  const customFieldValuesByStudent = {};
  for (const student of roster) {
    const studentId = String(student.id);
    const values = {
      school_name: schoolDetails?.school_name || schoolName,
      school_address: schoolDetails?.school_address || "",
      school_phone: schoolDetails?.school_phone || "",
      school_email: schoolDetails?.school_email || "",
      school_website: schoolDetails?.school_website || "",
      school_motto: schoolDetails?.school_motto || "",
      student_name: [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(" "),
      student_first_name: student.first_name ?? "",
      student_middle_name: student.middle_name ?? "",
      student_last_name: student.last_name ?? "",
      admission_number: student.admission_number ?? "",
      class_name: student.class_name ?? className,
      term, session, gender: student.gender ?? "", date_of_birth: student.date_of_birth ?? "",
      ...(fieldValuesByStudent?.[studentId] || {}),
    };
    customFieldValuesByStudent[studentId] = {};
    for (const field of customFields) {
      if (field.source === "literal") continue;
      if (!STUDENT_FIELDS.has(String(field.source))) {
        throw new Error("Custom field " + (field.label || field.id) + " uses source " + field.source + ", which is not yet available in the class-wide workbook data contract.");
      }
      customFieldValuesByStudent[studentId][field.id] = values[field.source];
    }
  }

  const subjectResultValueMap = new Map();
  for (const [studentId, values] of Object.entries(subjectResultValuesByStudent || {})) {
    for (const value of Array.isArray(values) ? values : []) subjectResultValueMap.set(String(studentId) + "|" + String(value.subject_id), value);
  }
  const classResultRows = validatedResults.map(row => ({ ...row, ...(subjectResultValueMap.get(String(row.student_id) + "|" + String(row.subject_id)) || {}) }));
  const plan = populateRosterSubjectRows({
    worksheet, roster, subjects, subjectRowMappings, results: classResultRows,
    columns: config.columns || {},
    componentColumns,
    assessmentComponentsBySubject,
    studentBlock: { startRow, endRow, ...(rowStride ? { rowStride } : {}) },
    studentFieldCells: supportedFieldCells,
    studentContext: { ...(schoolDetails || {}), schoolName: schoolDetails?.school_name || schoolName, term, session, fieldValuesByStudent: fieldValuesByStudent || {} },
    customFields,
    customFieldValuesByStudent,
  });
  configureWorkbookPrintLayout(worksheet, { orientation: "landscape", fitToHeight: 0 });
  const formulaCalculation = calculateWorkbookFormulas(workbook);
  Object.assign(workbook.calcProperties, { fullCalcOnLoad: true, forceFullCalc: true, calcMode: "auto" });
  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer, formulaCalculation, studentCount: roster.length, subjectCount: subjects.length,
    boundResultCount: plan.boundResultCount, subjectIds: [...subjectIds], worksheetName: worksheet.name,
    repeatedStudentBlock: { startRow, endRow, rowStride: plan.rowStride },
  };
}
