import { useState } from 'react';
import { Bookmark, ExternalLink, EyeOff, Sparkles, ChevronDown, ChevronUp, X, CheckCircle2 } from 'lucide-react';
import type { Job } from '../types';

interface JobDetailPanelProps {
  job: Job;
  userSkills?: string[];
  onClose?: () => void;
  onSave: (jobId: string) => void;
  onHide: (jobId: string) => void;
  onOptimize: (job: Job) => void;
}

export function JobDetailPanel({ job, userSkills = [], onClose, onSave, onHide, onOptimize }: JobDetailPanelProps) {
  const [showFullDesc, setShowFullDesc] = useState(false);

  const userSkillSet = new Set(userSkills.map((s) => s.toLowerCase()));
  const jobSkills = job.skills?.length ? job.skills : job.requiredSkills || [];
  const matched = jobSkills.filter((s) => userSkillSet.has(s.toLowerCase())).slice(0, 3);
  const missing = jobSkills.filter((s) => !userSkillSet.has(s.toLowerCase())).slice(0, 3);
  const isSaved = job.userState?.state === 'saved';
  const primaryUrl = job.sources?.[0]?.url;

  return (
    <div className="bg-white border border-slate-200 rounded-xl flex flex-col h-full overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-medium text-slate-700">{job.companyName}</span>
            <span aria-hidden="true">·</span>
            <span>{job.location}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{job.workMode}</span>
            {job.salaryMax && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-slate-700">
                  ${Math.round((job.salaryMin || job.salaryMax) / 1000)}k–${Math.round(job.salaryMax / 1000)}k
                </span>
              </>
            )}
          </div>
          <h2 className="font-display font-bold text-xl text-slate-900 mt-1">{job.title}</h2>
          <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
            <span>Posted {new Date(job.postedAt).toLocaleDateString()}</span>
            <span aria-hidden="true">·</span>
            <span>Sources: {job.sources?.map((s) => s.source_name).join(', ') || 'Direct'}</span>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close job details"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* Match summary */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Preference Match Score</span>
            <span className="font-mono-tabular font-bold text-base text-slate-900">{job.matchScore}%</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-slate-500 mb-1">Top matched skills</div>
              <div className="text-emerald-800 font-medium">
                {matched.length > 0 ? matched.join(' · ') : 'Upload skills in profile to compare'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 mb-1">Skills to verify</div>
              <div className="text-amber-800 font-medium">
                {missing.length > 0 ? missing.join(' · ') : 'All listed skills present'}
              </div>
            </div>
          </div>
        </div>

        {/* Primary & Secondary Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOptimize(job)}
            className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors flex items-center gap-1.5"
          >
            {job.optimization?.status === 'completed' ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Open optimized resume ({job.optimization.score_after}%)</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Optimize my resume for this job</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSave(job.id)}
            className={`px-3.5 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
              isSaved
                ? 'bg-sky-50 border-sky-200 text-sky-900'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>{isSaved ? 'Saved' : 'Save'}</span>
          </button>

          {primaryUrl && (
            <a
              href={primaryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View original listing</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => onHide(job.id)}
            className="px-3.5 py-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-red-700 hover:border-red-200 flex items-center gap-1.5"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Hide</span>
          </button>
        </div>

        {/* AI Brief Summary */}
        <div className="space-y-2">
          <h3 className="font-display font-semibold text-sm text-slate-900">Brief summary</h3>
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
            {job.aiSummary || job.descriptionText.slice(0, 480)}
          </p>
          <button
            type="button"
            onClick={() => setShowFullDesc((v) => !v)}
            className="text-xs font-medium text-sky-700 hover:underline flex items-center gap-1 pt-1"
          >
            {showFullDesc ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Hide full description</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Show full description</span>
              </>
            )}
          </button>
          {showFullDesc && (
            <div className="mt-3 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
              {job.descriptionText}
            </div>
          )}
        </div>

        {/* Structured Facts */}
        <div className="space-y-3 pt-2 border-t border-slate-200">
          <h3 className="font-display font-semibold text-sm text-slate-900">Role requirements</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-slate-500 mb-1">Required skills</div>
              <div className="text-slate-800 leading-relaxed">
                {job.requiredSkills?.length ? job.requiredSkills.join(', ') : job.skills.join(', ') || 'See description'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 mb-1">Nice-to-have skills</div>
              <div className="text-slate-800 leading-relaxed">
                {job.preferredSkills?.length ? job.preferredSkills.join(', ') : 'Not specified'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 mb-1">Experience</div>
              <div className="text-slate-800 font-mono-tabular">
                {job.expMin !== null ? `${job.expMin}${job.expMax ? `–${job.expMax}` : '+'} years` : 'See description'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 mb-1">Education</div>
              <div className="text-slate-800">{job.education || 'Not specified'}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
