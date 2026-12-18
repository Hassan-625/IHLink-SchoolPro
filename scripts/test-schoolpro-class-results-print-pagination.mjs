import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const printPage = readFileSync(new URL("../src/pages/schoolpro/SchoolProClassResultsPrint.tsx", import.meta.url), "utf8");
const reportCard = readFileSync(new URL("../src/pages/schoolpro/SchoolProReportCard.tsx", import.meta.url), "utf8");

assert.match(printPage, /students\.map\(s\s*=>\s*<div key=\{s\.id\} className="class-result-report-page">/);
assert.match(printPage, /students\.some\(s\s*=>\s*ready\[s\.id\]!==true\)/, "Full-class PDF printing must wait until every included report is ready.");
assert.match(printPage, /schoolSessionStudents\(ctx\.schoolId,session/, "The PDF roster must use the selected session's enrollment history.");
assert.match(printPage, /sessionRoster\.filter\(s=>ids\.includes\(s\.class_id/, "The PDF must include every student enrolled in each authorised class/arm for that session.");
assert.match(printPage, /historicalClasses\\.get\\(original\\.id\\)\\|\\|classLabels\\.get\\(original\\.class_id\\)\\|\\|original\\.class_name/, "Every printed student must retain the historical session class and arm label, with current class and original roster labels as fallbacks.");
assert.match(printPage, /missingResults/);
assert.match(printPage, /Complete class output is blocked/, "The PDF and Excel exports must be blocked when any student is missing a published report or held from access.");
assert.match(printPage, /Print \/ Save PDF/);
assert.match(reportCard, /result-print-page/, "Embedded report cards must expose a print-specific page boundary.");
assert.match(printPage, /\.class-result-report-page\s*\{[^}]*break-after:\s*page\s*!important;[^}]*page-break-after:\s*always\s*!important;/s, "Each student wrapper must start a new printed page.");
assert.match(printPage, /\.class-result-report-page:last-child\s*\{[^}]*break-after:\s*auto\s*!important;[^}]*page-break-after:\s*auto\s*!important;/s, "Only the final student must suppress the trailing page break.");
assert.match(printPage, /\.school-report\.result-print-page\s*\{[^}]*break-inside:\s*avoid\s*!important;[^}]*page-break-inside:\s*avoid\s*!important;/s, "A student report must not be split across pages.");

console.log("SchoolPro full-class report PDF pagination regression passed.");
