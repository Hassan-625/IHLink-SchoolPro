import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync('src/pages/schoolpro/SchoolProParentDashboard.tsx','utf8');
const paymentHistory=readFileSync('src/pages/schoolpro/SchoolProParentPaymentHistory.tsx','utf8');

assert.match(source,/visibleStudentIds=new Set\(selectedChild\?\[selectedChild\]:students\.map\(child=>child\.id\)\)/,'Dashboard summaries must derive the visible student set from the selected child.');
assert.match(source,/visibleInvoices=invoices\.filter\(item=>visibleStudentIds\.has\(item\.student_id\)\)/,'Outstanding balance must be limited to the selected child.');
assert.match(source,/invoiceOutstanding=\(invoice:Pick<Invoice,'amount_due'\|'amount_paid'\|'status'>\)=>\['paid','waived'\]\.includes\(String\(invoice\.status\|\|''\)\.toLowerCase\(\)\)\?0:Math\.max\(0,Number\(invoice\.amount_due\|\|0\)-Number\(invoice\.amount_paid\|\|0\)\)/,'Paid and waived invoices must not inflate parent balances; overpayments must not create negative balances.');
assert.match(source,/visibleResults=results\.filter\(item=>visibleStudentIds\.has\(item\.student_id\)\)/,'Average score must be limited to the selected child.');
assert.match(source,/visibleAttendance=attendance\.filter\(item=>visibleStudentIds\.has\(item\.student_id\)\)/,'Attendance rate must be limited to the selected child.');
assert.match(source,/visibleCalendarEvents=calendarEvents\.filter\(event=>!event\.class_id\|\|visibleClassIds\.has\(event\.class_id\)\)/,'Class-specific calendar events must be limited to the selected child’s class.');
assert.match(source,/select\('student_id,class_id,session'\)/,'Dashboard class resolution must inspect enrollment history.');
assert.match(source,/studentsWithHistory\.has\(x\.student_id\)\?null:child\.class_id/,'Profile class fallback must not override a student with prior enrollment history.');
assert.match(source,/if\(history\.error\)\{setStudents\(\(s\.data\|\|\[\]\)as Student\[\]\);setCalendarError/,'Calendar must fail closed when enrollment history cannot be read.');

assert.match(paymentHistory,/invoiceBalance=\(invoice:Pick<Invoice,'amount_due'\|'amount_paid'\|'status'>\)=>\['paid','waived'\]\.includes\(String\(invoice\.status\|\|''\)\.toLowerCase\(\)\)\?0:Math\.max\(0,Number\(invoice\.amount_due\|\|0\)-Number\(invoice\.amount_paid\|\|0\)\)/,'Parent payment history must treat paid and waived invoices as having no outstanding balance and clamp overpayments.');
assert.match(paymentHistory,/filter==='outstanding'&&invoiceBalance\(x\)>0/,'Outstanding invoice filter must use the shared balance semantics.');
assert.match(paymentHistory,/filter==='waived'&&String\(x\.status\|\|''\)\.toLowerCase\(\)==='waived'/,'Waived invoices must have a distinct filter.');
assert.match(paymentHistory,/String\(row\.status\|\|''\)\.toLowerCase\(\)==='waived'\?'Waived'/,'Waived invoices must not be mislabeled as paid.');

console.log('PASS: parent dashboard scope and parent payment history invoice balances follow selected-child and waived-invoice semantics.');
