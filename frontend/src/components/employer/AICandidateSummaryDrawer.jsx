import { AlertTriangle, CheckCircle2, Sparkles, X } from 'lucide-react';

const BREAKDOWN_LABELS = [
  ['skills', 'Skills'],
  ['roleSemantic', 'Role, domain & semantic'],
  ['experience', 'Experience'],
  ['education', 'Education'],
  ['preferences', 'Preferences'],
];

export default function AICandidateSummaryDrawer({ candidate, onClose, onShortlist, onSchedule }) {
  if (!candidate) return null;
  const score = Number(candidate.matchScore) || 0;

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/50 backdrop-blur-[1px]" role="presentation" onClick={onClose}>
      <aside
        aria-label="Candidate match details"
        role="dialog"
        aria-modal="true"
        className="absolute left-0 top-0 h-full w-full max-w-xl animate-[slideIn_.25s_ease-out] overflow-y-auto border-r border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <p className="flex items-center gap-2 text-xs font-black tracking-widest text-violet-600">
              <Sparkles className="h-4 w-4" /> Deterministic match details
            </p>
            <h2 className="mt-2 text-2xl font-black">{candidate.name}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {candidate.currentTitle || 'Candidate'} · {candidate.experienceYears || 0} years experience
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl p-2 text-slate-400 hover:bg-slate-100">
            <X />
          </button>
        </div>

        <div className="space-y-6 pt-6">
          <div className="flex items-center justify-between rounded-2xl bg-violet-50 p-4">
            <div>
              <p className="text-xs font-bold text-violet-600">Match tier</p>
              <p className="mt-1 text-lg font-black text-violet-950">{candidate.matchTier || 'Match'}</p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-black text-violet-700">{score}%</p>
              <p className="text-xs font-bold text-violet-600">match score</p>
            </div>
          </div>

          <section>
            <h3 className="font-black">Match summary</h3>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              {candidate.matchSummary || 'No additional summary is available.'}
            </p>
          </section>

          <section>
            <h3 className="font-black">Match score breakdown</h3>
            <div className="mt-3 space-y-3">
              {BREAKDOWN_LABELS.map(([key, label]) => {
                const value = candidate.breakdown?.[key];
                const applicable = value !== null && value !== undefined;
                const percentage = applicable ? Math.max(0, Math.min(100, Number(value) || 0)) : 0;
                return (
                  <div key={key}>
                    <div className="mb-1 flex justify-between text-xs font-bold">
                      <span>{label}</span>
                      <span>{applicable ? `${Math.round(percentage)}%` : 'Not specified'}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100">
                      <div className="h-2 rounded-full bg-blue-500" style={{ width: `${percentage}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <div>
              <h3 className="font-black text-emerald-700">Matched skills</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {(candidate.matchedSkills || []).map((skill) => (
                  <span key={skill} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">{skill}</span>
                ))}
                {!candidate.matchedSkills?.length && <span className="text-sm text-slate-500">None listed.</span>}
              </div>
            </div>
            <div>
              <h3 className="font-black text-amber-700">Missing skills</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {(candidate.missingSkills || []).length
                  ? candidate.missingSkills.map((skill) => (
                    <span key={skill} className="flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
                      <AlertTriangle className="h-3 w-3" />{skill}
                    </span>
                  ))
                  : <span className="flex items-center gap-1 text-sm text-slate-500"><CheckCircle2 className="h-4 w-4" />No missing required skills.</span>}
              </div>
            </div>
          </section>

          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-5">
            <button type="button" onClick={() => onShortlist?.(candidate)} className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white">Shortlist</button>
            <button type="button" onClick={() => onSchedule?.(candidate)} className="rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white">Schedule Interview</button>
          </div>
        </div>
      </aside>
    </div>
  );
}
