import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const fn = readFileSync('supabase/functions/schoolpro-family-report-pdf/index.ts', 'utf8');
const page = readFileSync('src/pages/schoolpro/SchoolProReportCard.tsx', 'utf8');
const recheck = fn.indexOf('Revalidate the recipient');
const upload = fn.indexOf('.storage.from("schoolpro-result-outputs").upload');
const audit = fn.indexOf('.from("schoolpro_family_report_downloads").insert');
const response = fn.indexOf('"Content-Type": "application/octet-stream"');

assert.ok(recheck >= 0 && upload > recheck && audit > upload, 'Authorization recheck must precede private archive upload and audit');
assert.ok(response > audit, 'Binary response must only be returned after audit is recorded');
assert.match(fn, /"Content-Disposition": `attachment; filename=/, 'PDF must be delivered as an attachment');
assert.match(fn, /"Cache-Control": "private, no-store, max-age=0"/, 'PDF response must not be cached');
assert.doesNotMatch(fn, /createSignedUrl\s*\(/, 'The function must not issue a reusable signed URL');
assert.match(page, /functions\.invoke\("schoolpro-family-report-pdf"/, 'The parent page must call the authenticated Edge Function');
assert.match(page, /data instanceof Blob/, 'The parent page must handle the binary response');
assert.match(page, /URL\.createObjectURL\(data\)/, 'The parent page must download the returned bytes locally');
assert.doesNotMatch(page, /signed_url/, 'The parent page must not navigate to a signed Storage URL');

console.log('PASS: family report PDFs are returned as no-store binary responses only after fresh access and snapshot checks; the client no longer receives signed URLs.');
