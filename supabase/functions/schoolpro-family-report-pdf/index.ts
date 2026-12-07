import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Expose-Headers": "Content-Disposition", "Content-Type": "application/json" };
const fail = (message: string, status = 400) => new Response(JSON.stringify({ ok: false, error: message }), { status, headers });
const clean = (value: unknown) => String(value ?? "").replace(/[\r\n\t]+/g, " ").trim();
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return fail("POST is required", 405);
  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) return fail("Authentication required", 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return fail("Your session is invalid. Sign in again.", 401);
    const body = await req.json();
    const studentId = String(body.student_id || "");
    const schoolId = String(body.school_id || "");
    const term = clean(body.term), session = clean(body.session);
    if (!studentId || !schoolId || !term || !session) return fail("Choose a student, school, term and session.");
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: student, error: studentError } = await admin.from("schoolpro_students")
      .select("id,school_id,user_id,first_name,last_name,admission_number,class_name")
      .eq("id", studentId).eq("school_id", schoolId).maybeSingle();
    if (studentError || !student) return fail("This student is not in the selected school.", 403);
    const isStudent = student.user_id === user.id;
    const { data: guardian } = await admin.from("schoolpro_guardian_links").select("id")
      .eq("school_id", schoolId).eq("student_id", studentId).eq("guardian_user_id", user.id).eq("status", "active").maybeSingle();
    if (!isStudent && !guardian) return fail("This account is not linked to the selected student.", 403);
    const { data: access, error: accessError } = await userClient.rpc("schoolpro_result_access", {
      target_student: studentId, target_term: term, target_session: session
    }).maybeSingle();
    if (accessError || !access?.allowed) return fail(access?.reason || "This result is not available for download.", 403);
    const { data: resultRows, error: resultError } = await userClient.rpc("schoolpro_printable_result", {
      p_student: studentId, p_term: term, p_session: session
    });
    if (resultError || !Array.isArray(resultRows) || !resultRows.length) return fail("Only published and locked results can be archived.", 403);
    if (resultRows.some((row: any) => row.school_id !== schoolId || row.status !== "published" || row.locked !== true)) return fail("Only this school's published and locked results can be archived.", 403);
    const [detailsResult, statsResult] = await Promise.all([
      userClient.rpc("schoolpro_report_details", { p_student: studentId, p_term: term, p_session: session }),
      userClient.rpc("schoolpro_subject_statistics", { p_student: studentId, p_term: term, p_session: session })
    ]);
    if (detailsResult.error || statsResult.error) return fail("Full report details are unavailable. Please try again.");
    const reportDetails = detailsResult.data || {};
    const subjectStats = statsResult.data || {};
    const [{ data: school }, { data: subjects }] = await Promise.all([
      admin.from("schoolpro_schools").select("name,address").eq("id", schoolId).single(),
      admin.from("schoolpro_subjects").select("id,name").eq("school_id", schoolId).in("id", [...new Set(resultRows.map((row: any) => row.subject_id).filter(Boolean))])
    ]);
    if (!school) return fail("School details are unavailable.");
    const names = new Map((subjects || []).map((subject: any) => [subject.id, subject.name]));
    const fingerprintInput = JSON.stringify(resultRows.map((r: any) => ({
      id: r.id, total: r.total_score, scores: r.assessment_scores, status: r.status, locked: r.locked, updated_at: r.updated_at
    })));
    const fingerprintBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprintInput));
    const fingerprint = Array.from(new Uint8Array(fingerprintBytes)).map(b => b.toString(16).padStart(2, "0")).join("");
    const pdf = await PDFDocument.create();
    pdf.setTitle(`${school.name} - ${student.first_name} ${student.last_name} - ${term} ${session}`);
    pdf.setAuthor("IHLink SchoolPro");
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    let page = pdf.addPage([595.28, 841.89]);
    let y = 795;
    const draw = (value: string, size = 10, strong = false, x = 42) => {
      const lines = value.match(/.{1,88}(?:\s|$)/g) || [value];
      for (const line of lines) {
        if (y < 48) { page = pdf.addPage([595.28, 841.89]); y = 795; }
        page.drawText(line.trim(), { x, y, size, font: strong ? bold : font, color: rgb(0.12, 0.12, 0.18) });
        y -= size + 5;
      }
    };
    draw(clean(school.name).toUpperCase(), 18, true);
    draw(clean(school.address), 9);
    y -= 8;
    draw(`${term.toUpperCase()} REPORT • ${session} SESSION`, 12, true);
    y -= 8;
    draw(`Student: ${student.first_name} ${student.last_name}`, 11, true);
    draw(`Admission No: ${student.admission_number || "—"}     Class: ${reportDetails.class_name || student.class_name || "—"}`);
    draw(`Gender: ${reportDetails.gender || "—"}     Date of birth: ${reportDetails.date_of_birth || "—"}`);
    y -= 8;
    draw("SUBJECT RESULTS", 11, true);
    page.drawLine({ start: { x: 42, y: y + 3 }, end: { x: 553, y: y + 3 }, thickness: 1, color: rgb(0.35, 0.2, 0.6) });
    y -= 14;
    for (const row of resultRows) {
      const score = Number(row.total_score);
      const components = Object.entries(row.assessment_scores || {}).map(([key, value]) => `${key}: ${clean(value)}`).join("  •  ");
      draw(`${clean(names.get(row.subject_id) || "Subject")}   |   ${Number.isFinite(score) ? score : "—"}`, 10, true);
      if (components) draw(components, 8, false, 54);
    }
    y -= 10;
    draw(`Overall average: ${clean(reportDetails.overall_average ?? reportDetails.average ?? "—")}    Class position: ${clean(reportDetails.rank?.class_position ?? "—")} / ${clean(reportDetails.rank?.class_population ?? "—")}`, 9, true);
    const attendance = reportDetails.attendance || {};
    draw(`Attendance — School days: ${clean(reportDetails.settings?.class_days ?? "—")}; Present: ${clean(attendance.present ?? "—")}; Absent: ${clean(attendance.absent ?? "—")}; Leave: ${clean(attendance.leave ?? "—")}`, 8);
    draw(`Term: ${clean(reportDetails.settings?.term_start_date ?? "—")} to ${clean(reportDetails.settings?.term_end_date ?? "—")}    Next term: ${clean(reportDetails.settings?.next_term_begins ?? "—")}`, 8);
    for (const type of ["affective", "psychomotor"]) {
      const entries = (reportDetails.domains || []).filter((item: any) => item.type === type);
      if (entries.length) {
        draw(type === "affective" ? "BEHAVIOUR AND ATTITUDES" : "PRACTICAL SKILLS", 9, true);
        for (const item of entries) draw(`${clean(item.name)}: ${clean(item.rating)}`, 8);
      }
    }
    draw(`Class teacher's remark: ${clean(resultRows.find((row: any) => row.teacher_comment)?.teacher_comment || reportDetails.settings?.form_master_remark_template || "—")}`, 8);
    draw(`School head's remark: ${clean(resultRows.find((row: any) => row.head_teacher_comment)?.head_teacher_comment || reportDetails.settings?.principal_remark_template || "—")}`, 8);
    draw("This archived copy was generated from the school's published and locked result records.", 8);
    draw(`Generated: ${new Date().toISOString()}`, 8);
    const bytes = await pdf.save({ useObjectStreams: true });
    if (bytes.byteLength > 5 * 1024 * 1024) return fail("The generated report exceeds the compact PDF size limit.");
    // Revalidate the recipient, guardian link, result hold and exact published snapshot after PDF rendering.
    const [{ data: finalStudent, error: finalStudentError }, { data: finalGuardian, error: finalGuardianError }, { data: finalAccess, error: finalAccessError }, { data: finalRows, error: finalRowsError }] = await Promise.all([
      admin.from("schoolpro_students").select("id,school_id,user_id").eq("id", studentId).eq("school_id", schoolId).maybeSingle(),
      admin.from("schoolpro_guardian_links").select("id").eq("school_id", schoolId).eq("student_id", studentId).eq("guardian_user_id", user.id).eq("status", "active").maybeSingle(),
      userClient.rpc("schoolpro_result_access", { target_student: studentId, target_term: term, target_session: session }).maybeSingle(),
      userClient.rpc("schoolpro_printable_result", { p_student: studentId, p_term: term, p_session: session })
    ]);
    if (finalStudentError || !finalStudent || finalStudent.school_id !== schoolId || finalGuardianError || finalAccessError || !finalAccess?.allowed || finalRowsError || !Array.isArray(finalRows) || !finalRows.length) {
      return fail("This report is no longer available. Please refresh and try again.", 403);
    }
    if (finalStudent.user_id !== user.id && !finalGuardian) return fail("This account is no longer linked to the selected student.", 403);
    if (finalRows.some((row: any) => row.school_id !== schoolId || row.status !== "published" || row.locked !== true)) {
      return fail("This report is no longer published and locked.", 403);
    }
    const finalFingerprintInput = JSON.stringify(finalRows.map((r: any) => ({
      id: r.id, total: r.total_score, scores: r.assessment_scores, status: r.status, locked: r.locked, updated_at: r.updated_at
    })));
    const finalFingerprintBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(finalFingerprintInput));
    const finalFingerprint = Array.from(new Uint8Array(finalFingerprintBytes)).map(b => b.toString(16).padStart(2, "0")).join("");
    if (finalFingerprint !== fingerprint) return fail("The report changed while it was being prepared. Please generate it again.", 409);
    const path = `${schoolId}/family-reports/${studentId}/${session.replace(/[^a-zA-Z0-9-]/g, "-")}-${term.replace(/[^a-zA-Z0-9-]/g, "-")}-${crypto.randomUUID()}.pdf`;
    const upload = await admin.storage.from("schoolpro-result-outputs").upload(path, new Blob([bytes], { type: "application/pdf" }), {
      contentType: "application/pdf", upsert: false, cacheControl: "0"
    });
    if (upload.error) throw upload.error;
    const audit = await admin.from("schoolpro_family_report_downloads").insert({
      school_id: schoolId, student_id: studentId, user_id: user.id, term, session,
      result_fingerprint: fingerprint, storage_path: path
    });
    if (audit.error) {
      await admin.storage.from("schoolpro-result-outputs").remove([path]);
      throw audit.error;
    }
    const fileName = `${student.first_name}-${student.last_name}-${term}-${session}-Report.pdf`.replace(/[^a-zA-Z0-9._-]/g, "-");
    return new Response(bytes, {
      status: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Expose-Headers": "Content-Disposition",
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "Pragma": "no-cache",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Could not generate the report PDF.");
  }
});
