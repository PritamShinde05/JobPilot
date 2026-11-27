import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { ResumeRecord, AtsBreakdown, KeywordMatchItem } from '../types';

interface AtsAnalysisScreenProps {
  jobId: string;
  navigate: (path: string) => void;
}

export function AtsAnalysisScreen({ jobId, navigate }: AtsAnalysisScreenProps) {
  const { notify } = useAuth();
  const [selectedResumeId, setSelectedResumeId] = useState<string>('');
  const [disabledTerms, setDisabledTerms] = useState<string[]>([]);
  const [optimizingId, setOptimizingId] = useState<string | null>(null);
  const [progressStatus, setProgressStatus] = useState<string>('');
  const [optError, setOptError] = useState<string | null>(null);

  const { data: job } = useQuery<any>({
    queryKey: ['job', jobId],
    queryFn: () => apiFetch(`/jobs/${jobId}`),
  });

  const { data: resumes = [] } = useQuery<ResumeRecord[]>({
    queryKey: ['resumes'],
    queryFn: () => apiFetch('/resumes'),
  });

  useEffect(() => {
    if (resumes.length > 0 && !selectedResumeId) {
      const master = resumes.find((r) => r.kind === 'master') || resumes[0];
      setSelectedResumeId(master.id);
    }
  }, [resumes, selectedResumeId]);

  const { data: atsPreview, isLoading: previewLoading, error: previewErr } = useQuery<any>({
    queryKey: ['ats-preview', jobId, selectedResumeId],
    queryFn: () =>
      apiFetch('/optimizations/preview-ats', {
        method: 'POST',
        body: JSON.stringify({ jobId, resumeId: selectedResumeId }),
      }),
    enabled: Boolean(jobId && selectedResumeId),
  });

  // Poll optimization job status
  useEffect(() => {
    if (!optimizingId) return;
    const timer = setInterval(async () => {
      try {
        const res = await apiFetch<any>(`/optimizations/${optimizingId}`);
        setProgressStatus(res.status);
        if (res.status === 'completed') {
          clearInterval(timer);
          navigate(`/optimizations/${optimizingId}/edit`);
        } else if (res.status === 'failed') {
          clearInterval(timer);
          setOptimizingId(null);
          setOptError(res.errorMessage || 'AI optimization failed.');
        }
      } catch (err: any) {
        clearInterval(timer);
        setOptimizingId(null);
        setOptError(err?.message || 'Error tracking optimization.');
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [optimizingId, navigate]);

  const startOptimization = async () => {
    setOptError(null);
    try {
      const res = await apiFetch<any>('/optimizations', {
        method: 'POST',
        body: JSON.stringify({ jobId, resumeId: selectedResumeId, disabledTerms }),
      });
      setProgressStatus('reading_jd');
      setOptimizingId(res.optimizationId);
    } catch (err: any) {
      const msg = err?.message || 'Could not start optimization.';
      setOptError(msg);
      notify('error', msg);
    }
  };

  const toggleDisabledTerm = (term: string) => {
    setDisabledTerms((prev) => (prev.includes(term) ? prev.filter((t) => t !== term) : [...prev, term]));
  };

  const evalData = atsPreview?.evaluation;
  const score: number = evalData?.totalScore ?? 0;
  const breakdown: AtsBreakdown | undefined = evalData?.breakdown;
  const found: KeywordMatchItem[] = evalData?.foundKeywords || [];
  const missing: KeywordMatchItem[] = evalData?.missingKeywords || [];

  const steps = [
    { id: 'reading_jd', label: 'Reading JD' },
    { id: 'matching', label: 'Matching' },
    { id: 'rewriting', label: 'Rewriting' },
    { id: 'rescoring', label: 'Re-scoring' },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/jobs/${jobId}`)}
          className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to job details
        </button>

        {resumes.length > 1 && (
          <div className="flex items-center gap-2">
            <label htmlFor="base-resume-select" className="text-xs text-slate-600">
              Base resume:
            </label>
            <select
              id="base-resume-select"
              value={selectedResumeId}
              onChange={(e) => setSelectedResumeId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.kind})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Job & Disclaimer Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="text-xs text-slate-500">
            ATS Analysis · {job?.companyName || 'Target Company'}
          </div>
          <h1 className="font-display font-bold text-2xl text-slate-900">{job?.title || 'Loading job...'}</h1>
          <p className="text-xs text-slate-600">
            JobPilot ATS Estimate (not an official employer ATS score) — calculated deterministically from keyword
            coverage, required skills, title fit, and parseable structure.
          </p>
        </div>

        <button
          type="button"
          disabled={!atsPreview || Boolean(optimizingId)}
          onClick={() => void startOptimization()}
          className="px-5 py-3 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-4 h-4" />
          <span>{optimizingId ? 'Optimizing with AI...' : 'Optimize with AI'}</span>
        </button>
      </div>

      {previewErr && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <span>{(previewErr as any).message}</span>
          <button
            type="button"
            onClick={() => navigate('/onboarding/resume')}
            className="px-3.5 py-2 rounded-lg bg-slate-900 text-white font-medium whitespace-nowrap"
          >
            Upload master resume
          </button>
        </div>
      )}

      {optError && (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{optError}</span>
        </div>
      )}

      {optimizingId && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="text-xs font-semibold text-slate-900">Tailoring your resume (2-pass grounded workflow)</div>
          <div className="grid grid-cols-4 gap-2">
            {steps.map((st, idx) => {
              const currentIdx = steps.findIndex((s) => s.id === progressStatus);
              const done = idx < currentIdx;
              const active = idx === currentIdx;
              return (
                <div
                  key={st.id}
                  className={`p-2.5 rounded-lg border text-xs font-medium text-center ${
                    done
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : active
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  {st.label}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {previewLoading ? (
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : (
        evalData && (
          <>
            {/* Score Dial & 4 Breakdown Bars */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center text-center">
                <div className="relative w-36 h-36 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                    <circle cx="60" cy="60" r="52" stroke="#E2E8F0" strokeWidth="10" fill="none" />
                    <circle
                      cx="60"
                      cy="60"
                      r="52"
                      stroke={score >= 80 ? '#16A34A' : score >= 60 ? '#0284C7' : '#D97706'}
                      strokeWidth="10"
                      fill="none"
                      strokeDasharray={326.7}
                      strokeDashoffset={326.7 - (326.7 * Math.min(100, score)) / 100}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-mono-tabular font-bold text-3xl text-slate-900">{score}%</span>
                    <span className="text-[11px] text-slate-500">Target: 80%</span>
                  </div>
                </div>
                <div className="mt-3 text-xs font-medium text-slate-700">
                  {score >= 80 ? 'Meets 80% ATS estimate target' : `${80 - score} points below 80% target`}
                </div>
              </div>

              <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="font-display font-semibold text-sm text-slate-900">Score breakdown</h2>
                {[
                  { label: 'Keyword coverage', weight: '40%', value: breakdown?.keywordCoverage ?? 0 },
                  { label: 'Required skills', weight: '25%', value: breakdown?.requiredSkills ?? 0 },
                  { label: 'Title and seniority fit', weight: '20%', value: breakdown?.titleAndSeniorityFit ?? 0 },
                  { label: 'Resume structure', weight: '15%', value: breakdown?.resumeStructure ?? 0 },
                ].map((bar) => (
                  <div key={bar.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        {bar.label} <span className="text-slate-400">({bar.weight})</span>
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900">{bar.value}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-900 rounded-full"
                        style={{ width: `${bar.value}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Found vs Missing Keywords */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <h2 className="font-display font-semibold text-sm text-slate-900">Found in your resume</h2>
                  <span className="text-xs font-mono-tabular text-emerald-700">{found.length}</span>
                </div>
                {found.length === 0 ? (
                  <p className="text-xs text-slate-500">No matching JD keywords detected yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {found.map((k) => (
                      <li key={k.term} className="flex items-start justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-slate-800">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          {k.term}
                        </span>
                        <span className="text-slate-500 text-right">{k.evidence || k.category}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <h2 className="font-display font-semibold text-sm text-slate-900">Missing from resume</h2>
                  <span className="text-xs font-mono-tabular text-amber-700">{missing.length}</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Untick any implied keyword you do not want the AI to emphasize. Skills marked "gap" are never added automatically.
                </p>
                {missing.length === 0 ? (
                  <p className="text-xs text-emerald-700">All identified JD keywords are present!</p>
                ) : (
                  <ul className="space-y-2.5">
                    {missing.map((k) => {
                      const isImplied = k.status === 'implied';
                      const checked = isImplied && !disabledTerms.includes(k.term);
                      return (
                        <li key={k.term} className="flex items-start justify-between gap-3 text-xs border-b border-slate-100 pb-2 last:border-0">
                          <label className="flex items-start gap-2 cursor-pointer">
                            {isImplied ? (
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleDisabledTerm(k.term)}
                                className="mt-0.5"
                              />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                            )}
                            <div>
                              <div className="font-medium text-slate-900">{k.term}</div>
                              {k.evidence && <div className="text-[11px] text-slate-500">{k.evidence}</div>}
                            </div>
                          </label>
                          <span
                            className={`text-[11px] font-medium shrink-0 ${
                              isImplied ? 'text-sky-700' : 'text-red-700'
                            }`}
                          >
                            {isImplied ? 'you can claim this' : 'gap'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}
