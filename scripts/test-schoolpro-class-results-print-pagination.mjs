import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const printPage = readFileSync(new URL("../src/pages/schoolpro/SchoolProClassResultsPrint.tsx", import.meta.url), "utf8");
const reportCard = readFileSync(new URL("../src/pages/schoolpro/SchoolProReportCard.tsx", import.meta.url), "utf8");

assert.match(printPage, /students\.map\(s\s*=>\s*<div key=\{s\.id\} className="class-result-report-page">/);
assert.match(printPage, /students\.some\(s\s*=>\s*ready\[s\.id\]!==true\)/, "Full-class PDF printing must wait until every included report is ready.");
assert.match(printPage, /Print \/ Save PDF/);
assert.match(reportCard, /result-print-page/, "Embedded report cards must expose a print-specific page boundary.");
assert.match(printPage, /\.class-result-report-page\s*\{[^}]*break-after:\s*page\s*!important;[^}]*page-break-after:\s*always\s*!important;/s, "Each student wrapper must start a new printed page.");
assert.match(printPage, /\.class-result-report-page:last-child\s*\{[^}]*break-after:\s*auto\s*!important;[^}]*page-break-after:\s*auto\s*!important;/s, "Only the final student must suppress the trailing page break.");
assert.match(printPage, /\.school-report\.result-print-page\s*\{[^}]*break-inside:\s*avoid\s*!important;[^}]*page-break-inside:\s*avoid\s*!important;/s, "A student report must not be split across pages.");

console.log("SchoolPro full-class report PDF pagination regression passed.");
