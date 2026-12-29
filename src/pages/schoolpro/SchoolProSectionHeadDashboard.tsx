import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useSchoolProContext } from '@/hooks/useSchoolProContext';
import { useSchoolSession } from '@/hooks/useSchoolSession';
import { supabase } from '@/lib/supabase';
import { ModulePage } from '@/components/ModulePage';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { schoolSections } from './schoolShared';

type SchoolClass = { id: string; name: string; arm: string | null; level: string };
type QueueClass = SchoolClass & { submitted: number; sectionApproved: number; awaitingApproval: boolean };
type CorrectionRequest = { id: string; scope: string; class_id: string | null; section: string | null; term: string; session: string; reason: string; status: string; created_at: string };

export function SchoolProSectionHeadDashboard() {
  const ctx = useSchoolProContext();
  const { user } = useAuth();
  const { session } = useSchoolSession();
  const [term, setTerm] = useState('First Term');
  const [sections, setSections] = useState<string[]>([]);
  const [classes, setClasses] = useState<QueueClass[]>([]);
  const [corrections, setCorrections] = useState<CorrectionRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!supabase || !ctx.schoolId || !user?.id || !session) return;
    setLoading(true);
    setError('');
    try {
      const member = await supabase.from('schoolpro_members')
        .select('id,role,position_title').eq('school_id', ctx.schoolId).eq('user_id', user.id)
        .eq('status', 'active').maybeSingle();
      if (member.error) throw member.error;
      if (!member.data?.id) {
        setSections([]); setClasses([]); setCorrections([]);
        return;
      }
      const currentMember = member.data;
      const leadership = await supabase.from('schoolpro_section_leaders')
        .select('section,member_id').eq('school_id', ctx.schoolId).is('ended_at', null);
      if (leadership.error) throw leadership.error;
      const leaderIds = [...new Set((leadership.data || []).map(row => row.member_id))];
      const leaderMembers = leaderIds.length ? await supabase.from('schoolpro_members')
        .select('id,position_title').in('id', leaderIds).eq('school_id', ctx.schoolId)
        .eq('status', 'active').eq('role', 'administrator') : { data: [], error: null };
      if (leaderMembers.error) throw leaderMembers.error;
      const principalIds = new Set((leaderMembers.data || [])
        .filter(row => String(row.position_title || '').trim().toLowerCase() === 'principal')
        .map(row => row.id));
      const principalSections = new Set((leadership.data || [])
        .filter(row => principalIds.has(row.member_id)).map(row => String(row.section || '').trim()));
      const isPrincipal = currentMember.role === 'administrator' &&
        String(currentMember.position_title || '').trim().toLowerCase() === 'principal';
      const assigned = [...new Set((leadership.data || [])
        .filter(row => row.member_id === currentMember.id)
        .map(row => String(row.section || '').trim())
        .filter(section => section && (!principalSections.has(section) || isPrincipal)))];
      setSections(assigned);
      if (!assigned.length) {
        setClasses([]); setCorrections([]);
        return;
      }
      const roster = await supabase.from('schoolpro_classes')
        .select('id,name,arm,level').eq('school_id', ctx.schoolId).in('level', assigned).order('name');
      if (roster.error) throw roster.error;
      const scopedClasses = (roster.data || []) as SchoolClass[];
      const classIds = scopedClasses.map(row => row.id);
      const [reviews, requests, summaries] = await Promise.all([
        classIds.length ? supabase.from('schoolpro_result_first_reviews')
          .select('class_id').eq('school_id', ctx.schoolId).in('class_id', classIds)
          .eq('term', term).eq('session', session).eq('status', 'forwarded') : Promise.resolve({ data: [], error: null }),
        supabase.from('schoolpro_result_correction_batches')
          .select('id,scope,class_id,section,term,session,reason,status,created_at')
          .eq('school_id', ctx.schoolId).eq('status', 'pending_section_review')
          .eq('term', term).eq('session', session).order('created_at'),
        Promise.all(scopedClasses.map(async cls => {
          const result = await supabase.rpc('schoolpro_class_result_workflow_summary', {
            p_school: ctx.schoolId, p_class: cls.id, p_term: term, p_session: session
          });
          if (result.error) throw result.error;
          const statuses: string[] = (result.data || []).map((row: { workflow_status?: string }) => String(row.workflow_status || ''));
          return { classId: cls.id, submitted: statuses.filter(status => status === 'submitted').length,
            sectionApproved: statuses.filter(status => status === 'section_approved').length,
            allSubmitted: statuses.length > 0 && statuses.every(status => status === 'submitted') };
        }))
      ]);
      if (reviews.error) throw reviews.error;
      if (requests.error) throw requests.error;
      const forwarded = new Set((reviews.data || []).map((row: { class_id: string }) => row.class_id));
      const summaryByClass = new Map(summaries.map(row => [row.classId, row]));
      setClasses(scopedClasses.map(cls => {
        const summary = summaryByClass.get(cls.id);
        return { ...cls, submitted: summary?.submitted || 0, sectionApproved: summary?.sectionApproved || 0,
          awaitingApproval: Boolean(summary?.allSubmitted && forwarded.has(cls.id)) };
      }));
      const classLevel = new Map(scopedClasses.map(cls => [cls.id, cls.level]));
      setCorrections(((requests.data || []) as CorrectionRequest[]).filter(request => {
        const requestSection = request.scope === 'section' ? request.section : request.class_id ? classLevel.get(request.class_id) : null;
        return Boolean(requestSection && assigned.includes(requestSection));
      }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Section Head dashboard could not be loaded.');
      setClasses([]); setCorrections([]);
    } finally {
      setLoading(false);
    }
  }, [ctx.schoolId, user?.id, session, term]);

  useEffect(() => { void load(); }, [load]);

  const approvalQueue = useMemo(() => classes.filter(cls => cls.awaitingApproval), [classes]);
  const approvedQueue = useMemo(() => classes.filter(cls => cls.sectionApproved > 0), [classes]);
  const sectionLabel = sections.join(', ');

  return <ModulePage product="schoolpro" sections={schoolSections} title="Section Head Dashboard"
    description="Track results awaiting your section approval and correction requests assigned to your sections."
    userName={ctx.schoolName} userRole={ctx.role}>
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-sm text-muted">Your appointed section(s)</p><p className="font-semibold">{sectionLabel || 'No active section appointment found'}</p></div>
          <div className="flex items-end gap-2">
            <label className="text-sm">Academic term
              <select aria-label="Academic term" value={term} onChange={event => setTerm(event.target.value)} className="mt-1 block rounded-lg border border-border bg-white px-3 py-2">
                <option>First Term</option><option>Second Term</option><option>Third Term</option>
              </select>
            </label>
            <Button onClick={() => void load()} disabled={loading || !session}>{loading ? 'Refreshing…' : 'Refresh'}</Button>
          </div>
        </div>
        {!session && <p role="status" className="mt-3 text-sm text-muted">Select the active academic session to load your approval queue.</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      </Card>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><p className="text-sm text-muted">Classes awaiting your approval</p><p className="mt-1 text-3xl font-semibold">{approvalQueue.length}</p></Card>
        <Card><p className="text-sm text-muted">Correction requests to review</p><p className="mt-1 text-3xl font-semibold">{corrections.length}</p></Card>
        <Card><p className="text-sm text-muted">Classes forwarded after approval</p><p className="mt-1 text-3xl font-semibold">{approvedQueue.length}</p></Card>
      </div>
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Results awaiting Section Head approval</h2><Link className="text-sm font-medium text-primary underline" to="/schoolpro/broadsheet">Open Broadsheet</Link></div>
        {loading ? <p className="text-sm text-muted">Loading section results…</p> : approvalQueue.length ? <div className="divide-y divide-border">{approvalQueue.map(cls => <div key={cls.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{cls.name}{cls.arm ? ` – ${cls.arm}` : ''}</p><p className="text-sm text-muted">{cls.level} · {cls.submitted} submitted result records</p></div><Link className="text-sm font-semibold text-primary underline" to="/schoolpro/broadsheet">Review class</Link></div>)}</div> : <p className="text-sm text-muted">No classes are currently awaiting your approval for this term.</p>}
      </Card>
      <Card>
        <h2 className="mb-3 font-semibold">Correction requests awaiting your review</h2>
        {loading ? <p className="text-sm text-muted">Loading correction requests…</p> : corrections.length ? <div className="divide-y divide-border">{corrections.map(request => <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{request.scope === 'section' ? request.section : classes.find(cls => cls.id === request.class_id)?.name || 'Class request'}</p><p className="text-sm text-muted">{request.reason}</p></div><Link className="text-sm font-semibold text-primary underline" to="/schoolpro/broadsheet">Review request</Link></div>)}</div> : <p className="text-sm text-muted">No correction requests require your review for this term.</p>}
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Already forwarded to the Exam Officer</h2>
        {approvedQueue.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{approvedQueue.map(cls => <li key={cls.id}>{cls.name}{cls.arm ? ` – ${cls.arm}` : ''} ({cls.level})</li>)}</ul> : <p className="text-sm text-muted">No section-approved classes are awaiting final Exam Officer review.</p>}
      </Card>
    </div>
  </ModulePage>;
}
