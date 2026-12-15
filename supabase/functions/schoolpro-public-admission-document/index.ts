import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { verifyTurnstile } from '../schoolpro-public-admission/turnstile.mjs';

const allowedOrigins = new Set((Deno.env.get('SCHOOLPRO_ADMISSION_ALLOWED_ORIGINS') || '').split(',').map((v) => v.trim()).filter(Boolean));
const allowedHostnames = new Set((Deno.env.get('TURNSTILE_ALLOWED_HOSTNAMES') || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean));
const MAX_FILE_SIZE = 4 * 1024 * 1024;
const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const allowedDocumentTypes = new Set(['birth_certificate', 'previous_school_report', 'passport_photo', 'immunization_record', 'other']);

function reply(body: unknown, status = 200, origin?: string | null) {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' });
  if (origin && allowedOrigins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info');
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function validFileSignature(bytes: Uint8Array, mime: string) {
  if (mime === 'application/pdf') return bytes.length >= 5 && new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-';
  if (mime === 'image/png') return bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((v, i) => bytes[i] === v);
  if (mime === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return false;
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') {
    if (!origin || !allowedOrigins.has(origin)) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Max-Age': '600', Vary: 'Origin' } });
  }
  if (req.method !== 'POST') return reply({ error: 'Use the admission form to upload documents.' }, 405, origin);
  if (!origin || !allowedOrigins.has(origin)) return reply({ error: 'This admission form origin is not allowed.' }, 403);
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY');
  if (!secret || allowedHostnames.size === 0) return reply({ error: 'Secure document verification is not configured.' }, 503, origin);
  const contentLength = Number(req.headers.get('content-length') || '0');
  if (contentLength > MAX_FILE_SIZE + 32_768) return reply({ error: 'Each document must be 4 MB or smaller.' }, 413, origin);

  let form: FormData;
  try { form = await req.formData(); } catch { return reply({ error: 'Invalid document upload.' }, 400, origin); }
  const publicToken = String(form.get('public_token') || '').trim();
  const turnstileToken = String(form.get('turnstileToken') || '').trim();
  const documentType = String(form.get('document_type') || '').trim();
  const file = form.get('file');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(publicToken)) return reply({ error: 'A valid application upload session is required.' }, 400, origin);
  if (!turnstileToken || turnstileToken.length > 2048) return reply({ error: 'Complete secure verification before uploading.' }, 400, origin);
  if (!allowedDocumentTypes.has(documentType)) return reply({ error: 'Select a valid document type.' }, 400, origin);
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_FILE_SIZE || !allowedTypes.has(file.type)) return reply({ error: 'Upload a PDF, JPEG or PNG file up to 4 MB.' }, 400, origin);

  const verification = await verifyTurnstile({ token: turnstileToken, secret, action: 'schoolpro_public_admission', hostnames: allowedHostnames });
  if (verification.unavailable) return reply({ error: 'Secure verification is temporarily unavailable.' }, 503, origin);
  if (!verification.ok) return reply({ error: 'Secure verification failed. Please verify again.' }, 403, origin);

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !serviceKey) throw new Error('Missing server configuration');
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: application, error: lookupError } = await admin.from('schoolpro_admissions')
      .select('id,school_id,status,submitted_at')
      .eq('public_token', publicToken)
      .not('submitted_at', 'is', null)
      .maybeSingle();
    if (lookupError || !application || ['rejected', 'withdrawn', 'enrolled'].includes(String(application.status).toLowerCase())) {
      return reply({ error: 'This application is not available for document uploads.' }, 404, origin);
    }
    const { count, error: countError } = await admin.from('schoolpro_admission_documents')
      .select('id', { count: 'exact', head: true }).eq('application_id', application.id);
    if (countError) throw countError;
    if ((count || 0) >= 10) return reply({ error: 'The maximum of 10 supporting documents has been reached.' }, 429, origin);

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!validFileSignature(bytes, file.type)) return reply({ error: 'The file contents do not match the selected file type.' }, 400, origin);
    const safeName = file.name.normalize('NFKC').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^\.+/, '').slice(-100) || 'document';
    const path = `${application.school_id}/${application.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await admin.storage.from('schoolpro-admissions').upload(path, bytes, { contentType: file.type, cacheControl: '3600', upsert: false });
    if (uploadError) throw uploadError;
    const { error: insertError } = await admin.from('schoolpro_admission_documents').insert({
      application_id: application.id,
      document_type: documentType,
      file_url: path,
      storage_path: path,
      file_name: safeName,
      mime_type: file.type,
      file_size: file.size,
      verified: false,
    });
    if (insertError) {
      await admin.storage.from('schoolpro-admissions').remove([path]);
      throw insertError;
    }
    return reply({ uploaded: true, file_name: safeName }, 200, origin);
  } catch (error) {
    console.error('Public admission document upload failed:', error instanceof Error ? error.message : 'unknown error');
    return reply({ error: 'The document could not be uploaded. Please try again.' }, 500, origin);
  }
});
