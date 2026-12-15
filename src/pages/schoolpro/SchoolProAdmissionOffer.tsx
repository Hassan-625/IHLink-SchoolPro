import { customerMessage } from '@/lib/customerMessage';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export function SchoolProAdmissionOffer() {
  const { token } = useParams();
  const [offer, setOffer] = useState<any>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  async function load() {
    if (!supabase || !token) {
      setMsg('This admission offer link is invalid.');
      setLoading(false);
      return;
    }
    setLoading(true);
    const result = await supabase.rpc('get_schoolpro_admission_offer', { p_token: token });
    if (result.error) {
      setOffer(null);
      setMsg(customerMessage(result.error.message));
    } else {
      setOffer(result.data);
      setMsg('');
    }
    setLoading(false);
  }

  useEffect(() => { void load(); }, [token]);

  async function accept() {
    if (!supabase || !token || submitting) return;
    if (!name.trim() || !email.trim() || !termsAccepted) {
      setMsg('Enter the accepting guardian’s name and email, and confirm acceptance of the offer terms.');
      return;
    }
    setSubmitting(true);
    setMsg('');
    try {
      const result = await supabase.rpc('accept_schoolpro_admission_offer_with_terms', {
        p_token: token,
        p_name: name.trim(),
        p_email: email.trim(),
        p_notes: null,
        p_terms_accepted: true,
      });
      if (result.error) throw result.error;
      setOffer((current: any) => ({ ...current, status: 'accepted' }));
      setMsg('Admission offer accepted. The school can now continue the enrolment process and portal setup.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The admission offer could not be accepted.';
      setMsg(customerMessage(message));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <main className="p-10">Loading admission offer…</main>;
  if (!offer) return <main className="min-h-screen bg-background p-6 md:p-12"><Card className="mx-auto max-w-3xl"><h1 className="text-2xl font-black">Admission offer unavailable</h1><p role="status" className="mt-3 text-sm">{msg || 'This offer link may be invalid or expired. Contact the school for assistance.'}</p></Card></main>;

  const accepted = offer.status === 'accepted';

  return (
    <main className="min-h-screen bg-background p-6 md:p-12">
      <Card className="mx-auto max-w-3xl">
        <p className="text-sm font-bold uppercase">Admission Offer</p>
        <h1 className="mt-2 text-3xl font-black">{offer.applicant_name}</h1>
        <p className="mt-2 text-muted">Application {offer.application_number} · {offer.offered_class}</p>
        {offer.expires_at && <p className="mt-2 text-xs text-muted">Offer expires: {new Date(offer.expires_at).toLocaleString()}</p>}
        <div className="my-6 whitespace-pre-wrap">{offer.letter_body || 'Congratulations. The school has offered you admission subject to its stated admission conditions.'}</div>
        {offer.acceptance_instructions && <p className="mb-5 text-sm text-muted">{offer.acceptance_instructions}</p>}
        {accepted ? (
          <div role="status" className="rounded-xl border p-4">
            <h2 className="font-bold">Offer accepted</h2>
            <p className="mt-1 text-sm text-muted">The school has received your acceptance. The admissions office will complete the remaining enrolment steps.</p>
          </div>
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="grid gap-1 text-sm"><span className="font-semibold">Parent/guardian accepting offer</span><input required maxLength={120} value={name} onChange={event => setName(event.target.value)} placeholder="Full name" className="rounded-xl border p-3" /></label>
              <label className="grid gap-1 text-sm"><span className="font-semibold">Guardian email</span><input required type="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" className="rounded-xl border p-3" /></label>
            </div>
            <label className="mt-5 flex items-start gap-3 text-sm">
              <input type="checkbox" checked={termsAccepted} onChange={event => setTermsAccepted(event.target.checked)} className="mt-1" />
              <span>I confirm that I have read and agree to this admission offer, its conditions and the school’s acceptance instructions.</span>
            </label>
            <Button className="mt-4" disabled={submitting || !termsAccepted || !name.trim() || !email.trim()} onClick={() => void accept()}>
              {submitting ? 'Submitting acceptance…' : 'Accept Admission Offer'}
            </Button>
          </>
        )}
        {msg && <p role="status" className="mt-4 text-sm font-semibold">{msg}</p>}
      </Card>
    </main>
  );
}
