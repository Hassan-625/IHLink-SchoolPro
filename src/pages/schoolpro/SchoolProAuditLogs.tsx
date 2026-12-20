import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Download } from 'lucide-react';
import { ModulePage } from '@/components/ModulePage';
import { Card } from '@/components/ui/Card';
import { schoolSections } from './schoolShared';
import { supabase } from '@/lib/supabase';
import { useSchoolProContext } from '@/hooks/useSchoolProContext';

type AuditRow = {
  id: number;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  actor?: { name: string; role: string; email: string } | null;
};
type ViewAuditRow = {
  viewed_at: string;
  student_name: string;
  admission_number: string | null;
  class_name: string | null;
  term: string;
  session: string;
  viewer_name: string;
  viewer_email: string | null;
  viewer_type: string;
};
type DownloadAuditRow = {
  downloaded_at: string;
  student_name: string;
  admission_number: string | null;
  class_name: string | null;
  term: string;
  session: string;
  downloaded_by: string;
  downloaded_by_email: string | null;
};

export function SchoolProAuditLogs() {
  const ctx = useSchoolProContext();
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [downloads, setDownloads] = useState<DownloadAuditRow[]>([]);
  const [views, setViews] = useState<ViewAuditRow[]>([]);
  const [viewLoading, setViewLoading] = useState(true);
  const [viewError, setViewError] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloadLoading, setDownloadLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [query, setQuery] = useState('');

  async function load() {
    if (!supabase || !ctx.schoolId) {
      setRows([]);
      setDownloads([]);
      setViews([]);
      setLoading(false);
      setDownloadLoading(false);
      setViewLoading(false);
      return;
    }
    setLoading(true);
    setDownloadLoading(true);
    setError('');
    setDownloadError('');
    setViewError('');
    setViewLoading(true);
    const [result, downloadResult, viewResult] = await Promise.all([
      supabase
        .from('schoolpro_audit_logs')
        .select('id,actor_id,action,entity_type,entity_id,metadata,created_at')
        .eq('school_id', ctx.schoolId)
        .order('created_at', { ascending: false })
        .limit(300),
      supabase.rpc('schoolpro_family_report_download_audit', {
        p_school: ctx.schoolId,
        p_limit: 100
      }),
      supabase.rpc('schoolpro_family_report_view_audit', {
        p_school: ctx.schoolId,
        p_limit: 100
      })
    ]);
    if (downloadResult.error) {
      setDownloadError('Family report download history could not be loaded for this account.');
      setDownloads([]);
    } else {
      setDownloads((downloadResult.data || []) as DownloadAuditRow[]);
    }
    setDownloadLoading(false);
    if (viewResult.error) {
      setViewError('Family report view history could not be loaded for this account.');
      setViews([]);
    } else {
      setViews((viewResult.data || []) as ViewAuditRow[]);
    }
    setViewLoading(false);
    if (result.error) {
      setError(result.error.message);
      setRows([]);
      setLoading(false);
      return;
    }
    const logs = (result.data || []) as Omit<AuditRow, 'actor'>[];
    const actorIds = [...new Set(logs.map(row => row.actor_id).filter((id): id is string => Boolean(id)))];
    let actors = new Map<string, AuditRow['actor']>();
    if (actorIds.length) {
      const profiles = await supabase
        .from('profiles')
        .select('id,first_name,middle_name,last_name,role,email')
        .in('id', actorIds);
      if (profiles.error) {
        setError('Audit events loaded, but actor names and roles could not be resolved.');
      } else {
        actors = new Map((profiles.data || []).map(profile => [
          profile.id,
          {
            name: [profile.first_name, profile.middle_name, profile.last_name].filter(Boolean).join(' ') || profile.email || 'Unknown user',
            role: String(profile.role || 'School staff').replaceAll('_', ' '),
            email: profile.email || ''
          }
        ]));
      }
    }
    setRows(logs.map(row => ({ ...row, actor: row.actor_id ? actors.get(row.actor_id) || null : null })));
    setLoading(false);
  }

  useEffect(() => { void load(); }, [ctx.schoolId]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term ? rows.filter(row => [row.action, row.metadata?.actor_name, row.actor?.name, row.actor?.email, row.actor?.role, row.metadata?.actor_email, row.metadata?.actor_role, row.entity_type].some(value => String(value || '').toLowerCase().includes(term))) : rows;
  }, [rows, query]);

  return (
    <ModulePage product="schoolpro" sections={schoolSections} title="School Audit & Access History" description="Review administrative activity and separately recorded access to published student reports." userName={ctx.schoolName} userRole={ctx.role} metrics={[
      { label: 'Recorded events', value: String(rows.length) },
      { label: 'Family report views', value: String(views.length) },
      { label: 'Family report downloads', value: String(downloads.length) },
      { label: 'Workspace', value: ctx.schoolName }
    ]}>
      {error && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{error}</div>}
      <Card padding="lg">
        <div className="mb-4 flex flex-wrap gap-3">
          <label className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted" />
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search activity, name, email or record" className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-4 text-sm" />
          </label>
          <button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold">
            <RefreshCw className={`h-4 w-4 ${loading || downloadLoading || viewLoading ? 'animate-spin' : ''}`} />Refresh
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full table-auto text-left text-sm">
            <thead className="bg-slate-100"><tr>{['Activity','Performed by','Record','Date & time'].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
            <tbody>
              {filtered.map(row => <tr key={row.id} className="border-t align-top">
                <td className="p-3 font-semibold">{row.action.replaceAll('_', ' ')}</td>
                <td className="p-3">{String(row.metadata?.actor_name || row.actor?.name || (row.actor_id ? 'Staff profile unavailable' : 'System'))}<div className="text-xs text-muted">{String(row.metadata?.actor_email || row.actor?.email || '')}</div><div className="text-xs capitalize text-muted">{String(row.metadata?.actor_role || row.actor?.role || '—').replaceAll('_', ' ')}</div></td>
                <td className="p-3 capitalize">{String(row.entity_type || '—').replaceAll('_', ' ')}</td>
                <td className="p-3 whitespace-nowrap">{new Date(row.created_at).toLocaleString()}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        {!loading && !filtered.length && <p className="py-10 text-center text-sm text-muted">No audit events have been recorded for this workspace yet.</p>}
      </Card>
      <Card padding="lg">
        <div className="mb-4 flex items-center gap-2">
          <Search className="h-5 w-5 text-muted" />
          <div><h2 className="font-semibold">Family report access — views</h2><p className="text-xs text-muted">Security history: records who successfully opened a published and locked student report, and when. It does not store marks, comments or report contents. This is separate from ordinary staff activity logs.</p></div>
        </div>
        {viewError && <p role="status" className="mb-3 text-sm text-amber-700">{viewError}</p>}
        {viewLoading ? <p className="py-6 text-center text-sm text-muted">Loading report view history…</p> : views.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] table-auto text-left text-sm">
              <thead className="bg-slate-100"><tr>{['Student','Admission no.','Class','Report period','Viewed by','Viewer type','Date & time'].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
              <tbody>{views.map((row,index) => <tr key={row.viewed_at+'|'+row.admission_number+'|'+index} className="border-t align-top">
                <td className="p-3 font-medium">{row.student_name || 'Student record unavailable'}</td>
                <td className="p-3">{row.admission_number || '—'}</td>
                <td className="p-3">{row.class_name || '—'}</td>
                <td className="p-3">{row.term} · {row.session}</td>
                <td className="p-3">{row.viewer_name}<div className="text-xs text-muted">{row.viewer_email || ''}</div></td>
                <td className="p-3 capitalize">{row.viewer_type.replaceAll('_', ' ')}</td>
                <td className="p-3 whitespace-nowrap">{new Date(row.viewed_at).toLocaleString()}</td>
              </tr>)}</tbody>
            </table>
          </div>
        ) : !viewError ? <p className="py-8 text-center text-sm text-muted">No family report views have been recorded for this school yet.</p> : null}
      </Card>
      <Card padding="lg">
        <div className="mb-4 flex items-center gap-2">
          <Download className="h-5 w-5 text-muted" />
          <div><h2 className="font-semibold">Family report access — PDF downloads</h2><p className="text-xs text-muted">Security history: records successful PDF downloads of published and locked reports, including the student, report period, downloader and time. It does not store the PDF or its marks.</p></div>
        </div>
        {downloadError && <p role="status" className="mb-3 text-sm text-amber-700">{downloadError}</p>}
        {downloadLoading ? <p className="py-6 text-center text-sm text-muted">Loading download history…</p> : downloads.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] table-auto text-left text-sm">
              <thead className="bg-slate-100"><tr>{['Student','Admission no.','Class','Report period','Downloaded by','Date & time'].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
              <tbody>{downloads.map((row,index) => <tr key={row.downloaded_at+'|'+row.admission_number+'|'+index} className="border-t align-top">
                <td className="p-3 font-medium">{row.student_name || 'Student record unavailable'}</td>
                <td className="p-3">{row.admission_number || '—'}</td>
                <td className="p-3">{row.class_name || '—'}</td>
                <td className="p-3">{row.term} · {row.session}</td>
                <td className="p-3">{row.downloaded_by}<div className="text-xs text-muted">{row.downloaded_by_email || ''}</div></td>
                <td className="p-3 whitespace-nowrap">{new Date(row.downloaded_at).toLocaleString()}</td>
              </tr>)}</tbody>
            </table>
          </div>
        ) : !downloadError ? <p className="py-8 text-center text-sm text-muted">No family report PDF downloads have been recorded for this school yet.</p> : null}
      </Card>
    </ModulePage>
  );
}
