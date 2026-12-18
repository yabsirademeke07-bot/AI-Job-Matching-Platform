import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Mail, Star, UserRound } from 'lucide-react';
import api from '../../services/api';

const BREAKDOWN_LABELS = [
  ['skills', 'Skills'],
  ['roleSemantic', 'Role, domain & semantic'],
  ['experience', 'Experience'],
  ['education', 'Education'],
  ['preferences', 'Preferences'],
];

function toList(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return value.split(',').map((item) => item.trim()).filter(Boolean);
    }
  }
  return [];
}

export default function AIRecommendedTalent({ jobId }) {
  const [talent, setTalent] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/employer/jobs').then(({ data }) => {
      const items = data?.jobs || data || [];
      setJobs(items.filter((job) => (job.status || '').toLowerCase() === 'published'));
    }).catch((requestError) => {
      setError(requestError?.response?.data?.message || 'Unable to load jobs.');
    });
  }, []);

  useEffect(() => {
    if (!jobId) return;
    api.get(`/employer/jobs/${jobId}/ai-talent-pool`).then(({ data }) => {
      setTalent(data?.candidates || data || []);
    }).catch((requestError) => {
      setTalent([]);
      setError(requestError?.response?.data?.message || 'Unable to load relevant candidate matches.');
    });
  }, [jobId]);

  const action = async (candidate, type) => {
    setError('');
    setMessage('');
    if (type === 'shortlist') {
      if (!candidate.applicationId) {
        setError('Candidates from the talent pool must apply before they can be shortlisted.');
        return;
      }
      try {
        await api.patch(`/employer/applications/${candidate.applicationId}/status`, { status: 'shortlisted' });
        setTalent((current) => current.map((item) => item.id === candidate.id ? { ...item, shortlisted: true } : item));
        setMessage(`${candidate.name} moved to shortlist.`);
      } catch (requestError) {
        setError(requestError?.response?.data?.message || 'Unable to shortlist candidate.');
      }
      return;
    }

    const targetJob = jobs.find((job) => String(job.id) === String(jobId));
    if (!targetJob) {
      setError('Publish and select a job before inviting candidates.');
      return;
    }

    try {
      await api.post('/employer/job-invitations', {
        candidateId: candidate.candidateId || candidate.id,
        jobId: targetJob.id,
        message: `Hi ${candidate.name || 'Candidate'}, we would like to invite you to apply for ${targetJob.title}.`,
      });
      setMessage(`Invitation sent to ${candidate.name}.`);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || 'Unable to send invitation.');
    }
  };

  const visibleTalent = jobId ? talent : [];

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-xl font-black text-slate-900">Recommended Employees</h3>
        <p className="text-sm text-slate-500">Relevant candidate profiles ranked by the unified match score.</p>
      </div>
      {message && <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700"><CheckCircle2 className="h-4 w-4" />{message}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
      <div className="space-y-3">
        {visibleTalent.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <UserRound className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 font-bold text-slate-700">No matching candidate profiles yet</p>
            <p className="mt-1 text-sm text-slate-500">Candidates are shown only when their domain is relevant and their score is at least 55%.</p>
          </div>
        )}
        {visibleTalent.map((candidate) => {
          const score = Math.round(Number(candidate.matchScore) || 0);
          const matchedSkills = toList(candidate.matchedSkills);
          const missingSkills = toList(candidate.missingSkills);
          return (
            <article key={candidate.applicationId || candidate.candidateId || candidate.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700"><UserRound className="h-5 w-5" /></div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-black text-slate-900">{candidate.name || candidate.fullName || 'Candidate profile'}</h4>
                      <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-black text-emerald-700">{score}% · {candidate.matchTier}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{candidate.currentTitle || candidate.preferredDepartment || 'Candidate'} · {candidate.experienceYears ?? 0} years</p>
                    <p className="mt-2 text-sm text-slate-500">{candidate.matchSummary || 'Relevant candidate based on cached CV and job data.'}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => action(candidate, 'invite')} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white"><Mail className="h-3.5 w-3.5" /> Invite to Apply</button>
                  {candidate.applicationId && <button type="button" onClick={() => action(candidate, 'shortlist')} className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white"><Star className="h-3.5 w-3.5" /> Directly Shortlist</button>}
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {BREAKDOWN_LABELS.map(([key, label]) => {
                  const value = candidate.breakdown?.[key];
                  const applicable = value !== null && value !== undefined;
                  return <div key={key} className="rounded-xl bg-slate-50 px-3 py-2"><p className="text-[11px] font-bold text-slate-500">{label}</p><p className="mt-1 text-sm font-black text-slate-800">{applicable ? `${Math.round(Number(value))}%` : 'Not specified'}</p></div>;
                })}
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div><p className="mb-2 text-xs font-black tracking-wide text-emerald-700">Matched skills</p><div className="flex flex-wrap gap-2">{matchedSkills.length ? matchedSkills.map((skill) => <span key={skill} className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="mr-1 inline h-3 w-3" />{skill}</span>) : <span className="text-sm text-slate-500">None listed.</span>}</div></div>
                <div><p className="mb-2 text-xs font-black tracking-wide text-amber-700">Missing skills</p><div className="flex flex-wrap gap-2">{missingSkills.length ? missingSkills.map((skill) => <span key={skill} className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700"><AlertTriangle className="mr-1 inline h-3 w-3" />{skill}</span>) : <span className="text-sm text-slate-500">No missing required skills.</span>}</div></div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
