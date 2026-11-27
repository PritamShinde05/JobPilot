import { useState, useEffect } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Download, Save, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { StructuredResume } from '../types';

interface ResumePreviewScreenProps {
  optimizationId: string;
  navigate: (path: string) => void;
}

type TemplateKind = 'single-column' | 'classic' | 'compact';

export function ResumePreviewScreen({ optimizationId, navigate }: ResumePreviewScreenProps) {
  const { notify } = useAuth();
  const [template, setTemplate] = useState<TemplateKind>('single-column');
  const [filename, setFilename] = useState('');
  const [savedResumeId, setSavedResumeId] = useState<string | null>(null);
  const [exportCheck, setExportCheck] = useState<{ verified: boolean; warnings: string[] } | null>(null);

  const { data, isLoading } = useQuery<any>({
    queryKey: ['optimization-draft', optimizationId],
    queryFn: () => apiFetch(`/optimizations/${optimizationId}/draft`),
  });

  useEffect(() => {
    if (data?.job && !filename) {
      const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      setFilename(`${data.job.company_name} ${data.job.title}, ${dateStr}`);
    }
  }, [data, filename]);

  const exportMut = useMutation({
    mutationFn: (format: 'pdf' | 'docx') =>
      apiFetch(`/optimizations/${optimizationId}/export?format=${format}&template=${template}`, {
        method: 'POST',
        body: JSON.stringify({ filename: filename || 'Optimized_Resume', format, template }),
      }),
    onSuccess: (res: any) => {
      setExportCheck({ verified: res.verified, warnings: res.warnings || [] });
      // Trigger download via 10-minute signed URL
      const a = document.createElement('a');
      a.href = res.downloadUrl;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      notify('success', `Generated ${res.filename} with readback check.`);
    },
    onError: (err: any) => notify('error', err?.message || 'Export failed.'),
  });

  const saveLibMut = useMutation({
    mutationFn: () =>
      apiFetch(`/optimizations/${optimizationId}/save-resume`, {
        method: 'POST',
        body: JSON.stringify({ name: filename }),
      }),
    onSuccess: (res: any) => {
      setSavedResumeId(res.id);
      notify('success', `Saved "${res.name}" to your Resume Library.`);
    },
    onError: (err: any) => notify('error', err?.message || 'Could not save resume.'),
  });

  if (isLoading) {
    return <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  const draft: StructuredResume | undefined = data?.draft;
  const changes: any[] = data?.changes || [];
  const acceptedCount = changes.filter((c) => c.decision === 'accepted').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/optimizations/${optimizationId}/edit`)}
          className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to diff editor
        </button>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {([
            { id: 'single-column', label: 'Single Column' },
            { id: 'classic', label: 'Classic' },
            { id: 'compact', label: 'Compact' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTemplate(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                template === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Page-accurate preview */}
        <div className="lg:col-span-8 bg-white border border-slate-300 rounded-xl shadow-sm p-6 sm:p-10">
          {draft && (
            <article
              className={`space-y-5 text-slate-900 ${
                template === 'classic' ? 'font-serif' : 'font-sans'
              } ${template === 'compact' ? 'text-[13px] leading-snug' : 'text-sm leading-relaxed'}`}
            >
              <header className={template === 'classic' ? 'text-center border-b border-slate-300 pb-4' : 'border-b border-slate-300 pb-4'}>
                <h2 className="font-bold text-2xl text-slate-900">{draft.contact.name}</h2>
                <div className="text-xs text-slate-600 mt-1 flex flex-wrap gap-x-2 gap-y-0.5 justify-start">
                  {[draft.contact.email, draft.contact.phone, draft.contact.location, draft.contact.linkedin, draft.contact.github]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </header>

              {draft.summary && (
                <section>
                  <h3 className="text-xs font-bold tracking-wider uppercase text-slate-800 border-b border-slate-200 pb-1 mb-2">
                    Summary
                  </h3>
                  <p className="text-slate-800">{draft.summary}</p>
                </section>
              )}

              {draft.skills?.length > 0 && (
                <section>
                  <h3 className="text-xs font-bold tracking-wider uppercase text-slate-800 border-b border-slate-200 pb-1 mb-2">
                    Skills
                  </h3>
                  <p className="text-slate-800">{draft.skills.join(' • ')}</p>
                </section>
              )}

              {draft.experience?.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-bold tracking-wider uppercase text-slate-800 border-b border-slate-200 pb-1">
                    Experience
                  </h3>
                  {draft.experience.map((exp, idx) => (
                    <div key={exp.id || idx} className="space-y-1">
                      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                        <div className="font-semibold text-slate-900">
                          {exp.title} — <span className="font-normal text-slate-700">{exp.company}</span>
                        </div>
                        <div className="text-xs text-slate-500 font-mono-tabular">
                          {exp.startDate} – {exp.endDate}
                        </div>
                      </div>
                      <ul className="list-disc pl-5 space-y-1 text-slate-800">
                        {exp.bullets.map((b, bi) => (
                          <li key={bi}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              )}

              {draft.education?.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-bold tracking-wider uppercase text-slate-800 border-b border-slate-200 pb-1">
                    Education
                  </h3>
                  {draft.education.map((ed, idx) => (
                    <div key={ed.id || idx} className="flex items-baseline justify-between gap-2">
                      <div>
                        <span className="font-semibold">{ed.degree}</span>
                        {ed.field ? ` in ${ed.field}` : ''} — {ed.institution}
                      </div>
                      <span className="text-xs text-slate-500 font-mono-tabular">{ed.endDate}</span>
                    </div>
                  ))}
                </section>
              )}
            </article>
          )}
        </div>

        {/* Right: Final score, summary, exports */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 lg:sticky lg:top-20">
          <div>
            <div className="text-xs text-slate-500">Final JobPilot ATS Estimate</div>
            <div className="font-mono-tabular font-bold text-4xl text-slate-900 mt-1">{data?.scoreAfter}%</div>
            <p className="text-xs text-slate-600 mt-1">
              {acceptedCount > 0 ? `${acceptedCount} tailored change(s) applied` : `${changes.length} AI optimization suggestions reviewed`}.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="export-filename" className="block text-xs font-medium text-slate-700">
              File &amp; version name
            </label>
            <input
              id="export-filename"
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={exportMut.isPending}
              onClick={() => exportMut.mutate('pdf')}
              className="w-full py-2.5 px-4 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF (Selectable Text)</span>
            </button>
            <button
              type="button"
              disabled={exportMut.isPending}
              onClick={() => exportMut.mutate('docx')}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Download DOCX</span>
            </button>
            <button
              type="button"
              disabled={saveLibMut.isPending || Boolean(savedResumeId)}
              onClick={() => saveLibMut.mutate()}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-slate-50 text-slate-800 text-xs font-medium hover:bg-slate-100 flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{savedResumeId ? 'Saved to Resume Library' : 'Save to my resumes'}</span>
            </button>
          </div>

          {exportCheck && (
            <div
              className={`p-3 rounded-lg border text-xs ${
                exportCheck.verified
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold">
                {exportCheck.verified ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>ATS readback verified</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>Readback warning</span>
                  </>
                )}
              </div>
              {exportCheck.warnings.length > 0 && (
                <ul className="list-disc pl-4 mt-1 space-y-0.5">
                  {exportCheck.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() =>
                navigate(`/jobs/${data?.job?.id}/apply?optId=${optimizationId}${savedResumeId ? `&resumeId=${savedResumeId}` : ''}`)
              }
              className="w-full py-3 px-4 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 flex items-center justify-center gap-2"
            >
              <span>Continue to apply</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
