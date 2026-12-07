import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source = readFileSync('supabase/functions/schoolpro-family-report-pdf/index.ts', 'utf8');
const renderEnd = source.indexOf('const bytes = await pdf.save');
const recheckStart = source.indexOf('Revalidate the recipient');
const uploadStart = source.indexOf('.storage.from("schoolpro-result-outputs").upload');
const auditStart = source.indexOf('.from("schoolpro_family_report_downloads").insert');
const signedStart = source.indexOf('createSignedUrl(path, 60)');

assert.ok(renderEnd >= 0 && recheckStart > renderEnd, 'Access must be rechecked after PDF rendering');
assert.ok(recheckStart < uploadStart && uploadStart < auditStart && auditStart < signedStart, 'Recheck must precede archive upload, audit and signed URL issuance');
assert.match(source, /schoolpro_result_access[\s\S]*schoolpro_printable_result/, 'Final access and printable result must both be rechecked');
assert.match(source, /schoolpro_guardian_links[\s\S]*status", "active"/, 'Guardian link must still be active at delivery time');
assert.match(source, /finalFingerprint !== fingerprint/, 'A changed result snapshot must not be delivered');
assert.match(source, /createSignedUrl\(path, 60\)/, 'Signed URL lifetime must be capped at 60 seconds');
assert.match(source, /cacheControl: "0"/, 'Archived PDFs must not be browser-cached');

console.log('PASS: family report PDF revalidates active recipient, result access and unchanged published snapshot before creating a short-lived download link.');
