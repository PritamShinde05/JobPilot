import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { ExternalLink, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { Job } from '../types';

interface ApplyRedirectScreenProps {
  jobId: string;
  navigate: (path: string) => void;
}

export function ApplyRedirectScreen({ jobId, navigate }: ApplyRedirectScreenProps) {
  const { notify } = useAuth();
  const params = new URLSearchParams(window.location.search);
  const resumeId = params.get('resumeId') || undefined;
  const optId = params.get('optId') || undefined;

  const [downloadedCheck, setDownloadedCheck] = useState(true);
  const [coverNote, setCoverNote] = useState('');
  const [selectedSourceUrl, setSelectedSourceUrl] = useState('');
  const [promptVisible, setPromptVisible] = useState(false);

  const { data: job, isLoading } = useQuery<Job>({
    queryKey: ['job', jobId],
    queryFn: () => apiFetch(`/jobs/${jobId}`),
  });

  const { data: optData } = useQuery<any>({
    queryKey: ['optimization', optId],
    queryFn: () => apiFetch(`/optimizations/${optId}`),
    enabled: Boolean(optId),
  });

  const applyClickMut = useMutation({
    mutationFn: (sourceUrl: string) =>
      apiFetch(`/jobs/${jobId}/apply-click`, {
        method: 'POST',
        body: JSON.stringify({ sourceUrl }),
      }),
  });

  const createAppMut = useMutation({
    mutationFn: () =>
      apiFetch('/applications', {
        method: 'POST',
        body: JSON.stringify({
          jobId,
          resumeId,
          notes: coverNote,
          status: 'Applied',
        }),
      }),
    onSuccess: () => {
      notify('success', 'Application recorded in Tracker.');
      navigate('/tracker');
    },
    onError: (err: any) => notify('error', err?.message || 'Could not record application.'),
  });

  const saveForLaterMut = useMutation({
    mutationFn: () =>
      apiFetch('/saved', {
        method: 'POST',
        body: JSON.stringify({ jobId }),
      }),
    onSuccess: () => {
      notify('info', 'Kept in Saved Jobs.');
      navigate('/saved');
    },
  });

  if (isLoading) {
    return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  // Order company career site sources first
  const sources = [...(job?.sources || [])].sort((a, b) => {
    const aCompany = /greenhouse|lever|ashby|smartrecruiters|company/i.test(a.source_name) ? 0 : 1;
    const bCompany = /greenhouse|lever|ashby|smartrecruiters|company/i.test(b.source_name) ? 0 : 1;
    return aCompany - bCompany;
  });

  const rawTargetUrl = selectedSourceUrl || sources[0]?.url || '';
  const targetUrl = /^https?:\/\//i.test(rawTargetUrl) ? rawTargetUrl : '';

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <button
        type="button"
        onClick={() => navigate(optId ? `/optimizations/${optId}/preview` : `/jobs/${jobId}`)}
        className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back
      </button>

      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div>
          <div className="text-xs text-slate-500">Step 11 · Apply on Original Listing</div>
          <h1 className="font-display font-bold text-2xl text-slate-900 mt-1">{job?.title}</h1>
          <div className="text-xs text-slate-600 mt-1">
            {job?.companyName} · {job?.location}
            {optData?.scoreAfter ? ` · Tailored ATS Estimate: ${optData.scoreAfter}%` : ''}
          </div>
        </div>

        {/* Checklist */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800">
            <input
              type="checkbox"
              checked={downloadedCheck}
              onChange={(e) => setDownloadedCheck(e.target.checked)}
            />
            <span>Tailored resume PDF/DOCX downloaded and ready to attach</span>
          </label>
          <div>
            <label htmlFor="cover-note" className="block text-xs font-medium text-slate-700 mb-1">
              Optional short cover note (copied into your application notes)
            </label>
            <textarea
              id="cover-note"
              rows={3}
              value={coverNote}
              onChange={(e) => setCoverNote(e.target.value)}
              placeholder="Any key points or recruiter note for this application..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>
        </div>

        {/* Source selection when multiple sources exist */}
        {sources.length > 1 && (
          <div>
            <label htmlFor="apply-source-select" className="block text-xs font-medium text-slate-700 mb-1.5">
              Found on multiple sources (company career page listed first)
            </label>
            <select
              id="apply-source-select"
              value={targetUrl}
              onChange={(e) => setSelectedSourceUrl(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {sources.map((s, i) => (
                <option key={i} value={s.url}>
                  {s.source_name} — {s.url}
                </option>
              ))}
            </select>
          </div>
        )}

        {targetUrl ? (
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              applyClickMut.mutate(targetUrl);
              setPromptVisible(true);
            }}
            className="w-full py-3.5 px-5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 flex items-center justify-center gap-2"
          >
            <span>Open listing and apply</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        ) : (
          <div className="p-4 rounded-lg bg-slate-100 text-xs text-slate-700">
            This job was imported via pasted JD text without an external URL. Confirm below once you submit your application.
            <button
              type="button"
              onClick={() => setPromptVisible(true)}
              className="block mt-2 font-semibold text-sky-700 hover:underline"
            >
              Record application status
            </button>
          </div>
        )}

        {/* Did you apply? prompt */}
        {promptVisible && (
          <div className="p-5 rounded-xl bg-sky-50 border border-sky-200 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <CheckCircle2 className="w-4 h-4 text-sky-700" />
              <span>Did you apply to {job?.companyName}?</span>
            </div>
            <p className="text-xs text-slate-600">
              JobPilot cannot observe external employer portals, so your confirmation keeps the Application Tracker accurate.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                disabled={createAppMut.isPending}
                onClick={() => createAppMut.mutate()}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                Yes, I applied
              </button>
              <button
                type="button"
                onClick={() => saveForLaterMut.mutate()}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Not yet (Keep in Saved)
              </button>
              <button
                type="button"
                onClick={() => navigate('/jobs')}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Skip
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
