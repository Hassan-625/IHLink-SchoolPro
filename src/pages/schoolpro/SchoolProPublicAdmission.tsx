import { customerMessage } from '@/lib/customerMessage';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

const turnstileSiteKey = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '');
const turnstileAction = 'schoolpro_public_admission';

export function SchoolProPublicAdmission() {
  const [params] = useSearchParams();
  const school = params.get('school');
  const [form, setForm] = useState<any>({
    first_name: '', last_name: '', gender: '', date_of_birth: '',
    guardian_name: '', guardian_contact: '', guardian_email: '', class_id: '',
    class_applied: '', previous_school: '', previous_class: '', previous_school_address: '', last_academic_session: '',
    residential_address: '', city: '', state_of_origin: '', local_government_area: '', nationality: '',
    emergency_contact_name: '', emergency_contact_relationship: '', emergency_contact_phone: '',
    second_guardian_name: '', second_guardian_relationship: '', second_guardian_phone: '', second_guardian_email: '',
    disability_status: '', disability_details: '', disabilities_or_support_needs: '', learning_support_needs: '', accessibility_requirements: '', communication_support_needs: '', mobility_support_needs: '', medical_conditions: '', current_medications: '', dietary_requirements: '', preferred_language: '', languages_spoken: '', other_support_notes: '', blood_group: '', recurrent_illnesses: '', immunization_status: '', emergency_notes: '',
  });
  const [classes, setClasses] = useState<any[]>([]);
  const [message, setMessage] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [widgetReady, setWidgetReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [applicationToken, setApplicationToken] = useState('');
  const [applicationNumber, setApplicationNumber] = useState('');
  const [documentType, setDocumentType] = useState('birth_certificate');
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const widgetContainer = useRef<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);

  useEffect(() => {
    if (!supabase || !school) return;
    let cancelled = false;
    void supabase.rpc('list_schoolpro_public_admission_classes', { p_school: school }).then(({ data, error }) => {
      if (cancelled) return;
      if (error) setMessage('The school’s class list could not be loaded. Please refresh or contact the school.');
      else setClasses(data || []);
    });
    return () => { cancelled = true; };
  }, [school]);

  useEffect(() => {
    if (!turnstileSiteKey || !widgetContainer.current) return;
    let cancelled = false;
    const mount = () => {
      const api = (window as any).turnstile;
      if (cancelled || !api || !widgetContainer.current || widgetId.current !== null) return;
      widgetId.current = String(api.render(widgetContainer.current, {
        sitekey: turnstileSiteKey,
        action: turnstileAction,
        callback: (token: string) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => {
          setTurnstileToken('');
          setMessage('Secure verification could not be completed. Please try again.');
        },
        theme: 'auto',
      }));
      setWidgetReady(true);
    };

    if ((window as any).turnstile) {
      mount();
    } else {
      let script = document.querySelector<HTMLScriptElement>('script[data-schoolpro-turnstile]');
      if (!script) {
        script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.dataset.schoolproTurnstile = 'true';
        document.head.appendChild(script);
      }
      script.addEventListener('load', mount);
      script.addEventListener('error', () => setMessage('Secure verification could not load. Please refresh and try again.'), { once: true });
      if ((window as any).turnstile) mount();
    }

    return () => {
      cancelled = true;
      const api = (window as any).turnstile;
      if (widgetId.current !== null && api) api.remove(widgetId.current);
      widgetId.current = null;
    };
  }, []);

  async function submit() {
    if (!supabase || !school) {
      setMessage('A valid school admission link is required.');
      return;
    }
    const requiredProfile = ['residential_address','city','state_of_origin','local_government_area','nationality','emergency_contact_name','emergency_contact_relationship','emergency_contact_phone'];
    const missing = requiredProfile.filter((key) => !String(form[key] || '').trim());
    if (!form.first_name.trim() || !form.last_name.trim() || !form.gender || !form.date_of_birth || !form.guardian_name.trim() || !form.guardian_contact.trim() || !form.class_id || missing.length) {
      setMessage('Complete all required student, guardian, address and emergency-contact fields before submitting.');
      return;
    }
    if (!turnstileSiteKey || !widgetReady) {
      setMessage('Secure admission verification is not configured. Please contact the school.');
      return;
    }
    if (!turnstileToken) {
      setMessage('Complete the secure verification before submitting.');
      return;
    }

    setSubmitting(true);
    setMessage('');
    try {
      const { data, error } = await supabase.functions.invoke('schoolpro-public-admission', {
        body: {
          school,
          first_name: form.first_name,
          last_name: form.last_name,
          gender: form.gender,
          date_of_birth: form.date_of_birth || null,
          guardian_name: form.guardian_name,
          guardian_contact: form.guardian_contact,
          guardian_email: form.guardian_email,
          class_applied: classes.find((item:any) => item.class_id === form.class_id)?.display_name || '',
          class_id: form.class_id,
          previous_school: form.previous_school || null,
          profile: {
            residential_address: form.residential_address, city: form.city, state_of_origin: form.state_of_origin,
            local_government_area: form.local_government_area, nationality: form.nationality,
            emergency_contact_name: form.emergency_contact_name, emergency_contact_relationship: form.emergency_contact_relationship,
            emergency_contact_phone: form.emergency_contact_phone, second_guardian_name: form.second_guardian_name,
            second_guardian_relationship: form.second_guardian_relationship, second_guardian_phone: form.second_guardian_phone,
            second_guardian_email: form.second_guardian_email, previous_class: form.previous_class,
            previous_school_address: form.previous_school_address, last_academic_session: form.last_academic_session,
          },
          support_profile: { disability_status: form.disability_status, disability_details: form.disability_details, disabilities_or_support_needs: form.disabilities_or_support_needs, learning_support_needs: form.learning_support_needs, accessibility_requirements: form.accessibility_requirements, communication_support_needs: form.communication_support_needs, mobility_support_needs: form.mobility_support_needs, medical_conditions: form.medical_conditions, current_medications: form.current_medications, dietary_requirements: form.dietary_requirements, preferred_language: form.preferred_language, languages_spoken: form.languages_spoken, other_support_notes: form.other_support_notes, blood_group: form.blood_group, recurrent_illnesses: form.recurrent_illnesses, immunization_status: form.immunization_status, emergency_notes: form.emergency_notes },
          turnstileToken,
        },
      });
      if (error) throw new Error(data?.error || 'The application could not be submitted. Please try again.');
      if (!data?.public_token || !data?.application_number) throw new Error('The application was received but its secure document session could not be opened. Please contact the school with your submission details.');
      setApplicationToken(data.public_token);
      setApplicationNumber(data.application_number);
      setMessage(customerMessage('Application submitted successfully. Reference: ' + data.application_number));
    } catch (error) {
      const text = error instanceof Error ? error.message : 'The application could not be submitted. Please try again.';
      setMessage(customerMessage(text));
    } finally {
      setSubmitting(false);
      setTurnstileToken('');
      const api = (window as any).turnstile;
      if (widgetId.current !== null && api) api.reset(widgetId.current);
    }
  }

  async function uploadDocument() {
    if (!supabase || !applicationToken || !documentFile) { setMessage('Choose a supporting document before uploading.'); return; }
    if (!turnstileToken) { setMessage('Complete secure verification again before uploading.'); return; }
    if (documentFile.size > 4 * 1024 * 1024 || !['application/pdf','image/jpeg','image/png'].includes(documentFile.type)) { setMessage('Upload a PDF, JPEG or PNG file up to 4 MB.'); return; }
    setUploadingDocument(true);
    setMessage('');
    try {
      const payload = new FormData();
      payload.append('public_token', applicationToken);
      payload.append('document_type', documentType);
      payload.append('turnstileToken', turnstileToken);
      payload.append('file', documentFile);
      const { data, error } = await supabase.functions.invoke('schoolpro-public-admission-document', { body: payload });
      if (error) throw new Error(data?.error || 'The document could not be uploaded. Please try again.');
      setMessage('Document uploaded successfully: ' + (data?.file_name || documentFile.name));
      setDocumentFile(null);
      const input = document.getElementById('admission-supporting-document') as HTMLInputElement | null;
      if (input) input.value = '';
    } catch (error) {
      setMessage(customerMessage(error instanceof Error ? error.message : 'The document could not be uploaded. Please try again.'));
    } finally {
      setUploadingDocument(false);
      setTurnstileToken('');
      const api = (window as any).turnstile;
      if (widgetId.current !== null && api) api.reset(widgetId.current);
    }
  }

  return (
    <main className="min-h-screen bg-background p-4 md:p-10">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-black">Online Admission Application</h1>
        <p className="mt-2 text-muted">Complete the form carefully. The school will review your application and contact the guardian using the supplied details.</p>
        <Card className="mt-6">
          <div className="space-y-6">
            <section>
              <h2 className="mb-3 text-lg font-bold">Student details</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {[
                  ['first_name','First name','text',true,80],['last_name','Surname','text',true,80],
                  ['gender','Gender','select',true],['date_of_birth','Date of birth','date',true],
                  ['class_applied','Class applying for','class',true],['previous_school','Previous school','text',false,160],
                  ['previous_class','Previous class','text',false,80],['previous_school_address','Previous school address','textarea',false,300],
                  ['last_academic_session','Last academic session','text',false,80],
                ].map(([key,label,type,required,maxLength]:any) => (
                  <label key={key} className="grid gap-1 text-sm font-semibold">
                    <span>{label}{required && <span className="text-red-600"> *</span>}</span>
                    {type === 'class' ? (
                      <select required value={form.class_id} onChange={(event) => setForm({...form,class_id:event.target.value})} className="rounded-xl border p-3">
                        <option value="">Select class and arm</option>
                        {classes.map((item:any) => <option key={item.class_id} value={item.class_id}>{item.display_name}</option>)}
                      </select>
                    ) : type === 'select' ? (
                      <select required={required} value={form[key]} onChange={(event) => setForm({...form,[key]:event.target.value})} className="rounded-xl border p-3">
                        <option value="">Select gender</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option><option value="prefer not to say">Prefer not to say</option>
                      </select>
                    ) : type === 'textarea' ? (
                      <textarea required={required} maxLength={maxLength} value={form[key]} onChange={(event) => setForm({...form,[key]:event.target.value})} className="min-h-20 rounded-xl border p-3" />
                    ) : (
                      <input required={required} type={type} maxLength={maxLength} value={form[key]} onChange={(event) => setForm({...form,[key]:event.target.value})} className="rounded-xl border p-3" />
                    )}
                  </label>
                ))}
              </div>
            </section>
            <section>
              <h2 className="mb-3 text-lg font-bold">Parent / guardian details</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {[
                  ['guardian_name','Parent/Guardian full name','text',true,120],['guardian_contact','Guardian phone','tel',true,32],['guardian_email','Guardian email','email',false,254],
                  ['second_guardian_name','Second parent/guardian name','text',false,120],['second_guardian_relationship','Relationship to student','text',false,80],
                  ['second_guardian_phone','Second guardian phone','tel',false,32],['second_guardian_email','Second guardian email','email',false,254],
                ].map(([key,label,type,required,maxLength]:any) => (
                  <label key={key} className="grid gap-1 text-sm font-semibold">
                    <span>{label}{required && <span className="text-red-600"> *</span>}</span>
                    <input required={required} type={type} maxLength={maxLength} value={form[key]} onChange={(event) => setForm({...form,[key]:event.target.value})} className="rounded-xl border p-3" />
                  </label>
                ))}
              </div>
            </section>
            <section>
              <h2 className="mb-3 text-lg font-bold">Residential address and nationality</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {[
                  ['residential_address','Residential address','textarea',true,300],['city','City / town','text',true,100],
                  ['state_of_origin','State of origin','text',true,100],['local_government_area','Local government area','text',true,100],
                  ['nationality','Nationality','text',true,80],
                ].map(([key,label,type,required,maxLength]:any) => (
                  <label key={key} className="grid gap-1 text-sm font-semibold">
                    <span>{label}{required && <span className="text-red-600"> *</span>}</span>
                    {type === 'textarea' ? <textarea required={required} maxLength={maxLength} value={form[key]} onChange={(event) => setForm({...form,[key]:event.target.value})} className="min-h-20 rounded-xl border p-3" /> :
                    <input required={required} type={type} maxLength={maxLength} value={form[key]} onChange={(event) => setForm({...form,[key]:event.target.value})} className="rounded-xl border p-3" />}
                  </label>
                ))}
              </div>
            </section>
            <section>
              <h2 className="mb-3 text-lg font-bold">Emergency contact</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {[
                  ['emergency_contact_name','Emergency contact full name','text',true,120],
                  ['emergency_contact_relationship','Relationship to student','text',true,80],
                  ['emergency_contact_phone','Emergency contact phone','tel',true,32],
                ].map(([key,label,type,required,maxLength]:any) => (
                  <label key={key} className="grid gap-1 text-sm font-semibold">
                    <span>{label}<span className="text-red-600"> *</span></span>
                    <input required={required} type={type} maxLength={maxLength} value={form[key]} onChange={(event) => setForm({...form,[key]:event.target.value})} className="rounded-xl border p-3" />
                  </label>
                ))}
              </div>
            </section>
            <section className="rounded-xl border p-4">
              <h2 className="mb-2 text-lg font-bold">Disability, health and learning support (optional)</h2>
              <p className="mb-3 text-sm text-muted">Please share any disability, accessibility, health, dietary or learning-support information the school should know to support your child. You may leave any field blank or choose not to disclose. This information is kept in the restricted student support profile and is not used to exclude an applicant.</p>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1 text-sm font-semibold">Disability status<select value={form.disability_status} onChange={event=>setForm({...form,disability_status:event.target.value})} className="rounded-xl border p-3"><option value="">Not provided</option><option value="none_disclosed">No disability disclosed</option><option value="disclosed">Disability disclosed</option><option value="assessment_pending">Assessment pending</option><option value="prefer_not_to_say">Prefer not to say</option></select></label>
                <label key="disability_details" className="grid gap-1 text-sm font-semibold">disability details<textarea value={form.disability_details} onChange={event=>setForm({...form,disability_details:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="disabilities_or_support_needs" className="grid gap-1 text-sm font-semibold">disabilities or support needs<textarea value={form.disabilities_or_support_needs} onChange={event=>setForm({...form,disabilities_or_support_needs:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="learning_support_needs" className="grid gap-1 text-sm font-semibold">learning support needs<textarea value={form.learning_support_needs} onChange={event=>setForm({...form,learning_support_needs:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="accessibility_requirements" className="grid gap-1 text-sm font-semibold">accessibility requirements<textarea value={form.accessibility_requirements} onChange={event=>setForm({...form,accessibility_requirements:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="communication_support_needs" className="grid gap-1 text-sm font-semibold">communication support needs<textarea value={form.communication_support_needs} onChange={event=>setForm({...form,communication_support_needs:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="mobility_support_needs" className="grid gap-1 text-sm font-semibold">mobility support needs<textarea value={form.mobility_support_needs} onChange={event=>setForm({...form,mobility_support_needs:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="medical_conditions" className="grid gap-1 text-sm font-semibold">medical conditions<textarea value={form.medical_conditions} onChange={event=>setForm({...form,medical_conditions:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="current_medications" className="grid gap-1 text-sm font-semibold">current medications<textarea value={form.current_medications} onChange={event=>setForm({...form,current_medications:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="dietary_requirements" className="grid gap-1 text-sm font-semibold">dietary requirements<textarea value={form.dietary_requirements} onChange={event=>setForm({...form,dietary_requirements:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="preferred_language" className="grid gap-1 text-sm font-semibold">preferred language<textarea value={form.preferred_language} onChange={event=>setForm({...form,preferred_language:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="languages_spoken" className="grid gap-1 text-sm font-semibold">languages spoken<textarea value={form.languages_spoken} onChange={event=>setForm({...form,languages_spoken:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="other_support_notes" className="grid gap-1 text-sm font-semibold">other support notes<textarea value={form.other_support_notes} onChange={event=>setForm({...form,other_support_notes:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
              </div>
                <label key="blood_group" className="grid gap-1 text-sm font-semibold">blood group<textarea value={form.blood_group} onChange={event=>setForm({...form,blood_group:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="recurrent_illnesses" className="grid gap-1 text-sm font-semibold">recurrent illnesses<textarea value={form.recurrent_illnesses} onChange={event=>setForm({...form,recurrent_illnesses:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="immunization_status" className="grid gap-1 text-sm font-semibold">immunization status<textarea value={form.immunization_status} onChange={event=>setForm({...form,immunization_status:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
                <label key="emergency_notes" className="grid gap-1 text-sm font-semibold">emergency notes<textarea value={form.emergency_notes} onChange={event=>setForm({...form,emergency_notes:event.target.value})} maxLength={2000} rows={2} className="rounded-xl border p-3"/></label>
            </section>
            {turnstileSiteKey ? (
              <div>
                <div ref={widgetContainer} aria-label="Secure admission verification" />
                <p className="mt-1 text-xs text-muted">Secure verification helps protect the school from automated submissions.</p>
              </div>
            ) : (
              <p className="text-sm text-muted">Secure admission verification is not configured yet. Online applications are temporarily unavailable.</p>
            )}
            {applicationToken && (
              <section className="rounded-xl border p-4 space-y-3">
                <h2 className="text-lg font-bold">Supporting documents</h2>
                <p className="text-sm text-muted">Application reference: {applicationNumber}. Upload up to 10 supporting documents. Accepted formats: PDF, JPG or PNG, maximum 4 MB each. The school will verify each document.</p>
                <label className="grid gap-1 text-sm font-semibold">
                  <span>Document type</span>
                  <select value={documentType} onChange={(event) => setDocumentType(event.target.value)} className="rounded-xl border p-3">
                    <option value="birth_certificate">Birth certificate</option>
                    <option value="previous_school_report">Previous school report</option>
                    <option value="passport_photo">Passport photograph</option>
                    <option value="immunization_record">Immunization record</option>
                    <option value="other">Other supporting document</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  <span>Choose file</span>
                  <input id="admission-supporting-document" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setDocumentFile(event.target.files?.[0] || null)} className="rounded-xl border p-3" />
                </label>
                <Button onClick={() => void uploadDocument()} disabled={uploadingDocument || !documentFile || !turnstileToken || !widgetReady}>
                  {uploadingDocument ? 'Uploading…' : 'Upload supporting document'}
                </Button>
                <p className="text-xs text-muted">Complete the secure verification above again for each upload.</p>
              </section>
            )}
            <Button onClick={() => void submit()} disabled={submitting || !turnstileToken || !widgetReady}>
              {submitting ? 'Submitting…' : 'Submit Application'}
            </Button>
          </div>
          {message && <p role="status" className="mt-4 text-sm font-semibold">{message}</p>}
        </Card>
      </div>
    </main>
  );
}
