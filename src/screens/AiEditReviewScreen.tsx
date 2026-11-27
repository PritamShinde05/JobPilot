import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, X, RefreshCw, AlertTriangle, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { RichResumeEditor } from '../components/RichResumeEditor';
import type { OptimizationChange, StructuredResume } from '../types';

interface AiEditReviewScreenProps {
  optimizationId: string;
  navigate: (path: string) => void;
  readOnly?: boolean;
}

function renderWordDiff(beforeText: string, afterText: string) {
  const beforeWords = beforeText.split(/\s+/).filter(Boolean);
  const afterWords = afterText.split(/\s+/).filter(Boolean);
  const afterSet = new Set(afterWords);
  const beforeSet = new Set(beforeWords);

  return (
    <div className="space-y-2 text-xs leading-relaxed">
      <div className="p-2.5 rounded bg-red-50/70 border border-red-200/70 text-slate-700">
        <span className="font-semibold text-red-800 mr-1.5">Removed / Original:</span>
        {beforeWords.map((w, i) => (
          <span key={i} className={!afterSet.has(w) ? 'bg-red-200/80 text-red-950 line-through px-0.5 rounded mx-0.5' : 'mx-0.5'}>
            {w}
          </span>
        ))}
      </div>
      <div className="p-2.5 rounded bg-emerald-50/70 border border-emerald-200/70 text-slate-800">
        <span className="font-semibold text-emerald-900 mr-1.5">Added / Tailored:</span>
        {afterWords.map((w, i) => (
          <span key={i} className={!beforeSet.has(w) ? 'bg-emerald-200/80 text-emerald-950 font-medium px-0.5 rounded mx-0.5' : 'mx-0.5'}>
            {w}
          </span>
        ))}
      </div>
    </div>
  );
}

export function AiEditReviewScreen({ optimizationId, navigate, readOnly = false }: AiEditReviewScreenProps) {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [selectedSection, setSelectedSection] = useState<string>('ALL');
  const [regenNote, setRegenNote] = useState('');
  const [truthfulDetail, setTruthfulDetail] = useState('');
  const [confirmLowOpen, setConfirmLowOpen] = useState(false);
  const [manualMode, setManualMode] = useState(false);

  const { data, isLoading } = useQuery<any>({
    queryKey: ['optimization-draft', optimizationId],
    queryFn: () => apiFetch(`/optimizations/${optimizationId}/draft`),
  });

  const patchMut = useMutation({
    mutationFn: (payload: any) =>
      apiFetch(`/optimizations/${optimizationId}/draft`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['optimization-draft', optimizationId] });
    },
    onError: (err: any) => notify('error', err?.message || 'Could not apply edit.'),
  });

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
  }, []);

  const scheduleManualPatch = (nextDraft: StructuredResume) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      patchMut.mutate({ manualDraft: nextDraft });
    }, 500);
  };

  const regenMut = useMutation({
    mutationFn: (payload: { section?: string; note?: string }) =>
      apiFetch(`/optimizations/${optimizationId}/regenerate`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setRegenNote('');
      setTruthfulDetail('');
      void queryClient.invalidateQueries({ queryKey: ['optimization-draft', optimizationId] });
      notify('success', 'Section regenerated and ATS score updated.');
    },
    onError: (err: any) => notify('error', err?.message || 'Regeneration failed.'),
  });

  const changes: OptimizationChange[] = data?.changes || [];
  const draft: StructuredResume | undefined = data?.draft;
  const sections = useMemo(() => {
    const map = new Map<string, number>();
    for (const ch of changes) {
      map.set(ch.section, (map.get(ch.section) || 0) + 1);
    }
    return Array.from(map.entries());
  }, [changes]);

  if (isLoading) {
    return <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  const scoreAfter: number = data?.scoreAfter ?? 0;
  const scoreBefore: number = data?.scoreBefore ?? 0;
  const blockers: string[] = data?.blockedReasons || [];
  const removedHallucinations: string[] = data?.removedHallucinations || [];
  const visibleChanges = selectedSection === 'ALL' ? changes : changes.filter((c) => c.section === selectedSection);

  const handleContinue = () => {
    if (scoreAfter < 80) {
      setConfirmLowOpen(true);
    } else {
      navigate(`/optimizations/${optimizationId}/preview`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(readOnly ? '/resumes' : `/jobs/${data?.job?.id}/ats`)}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <div>
            <h1 className="font-display font-bold text-xl text-slate-900">
              {readOnly ? 'Compare with Master Resume' : 'AI Edit & Diff Review'}
            </h1>
            <p className="text-xs text-slate-500">
              {data?.job?.title} · {data?.job?.company_name}
            </p>
          </div>
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setManualMode((m) => !m)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {manualMode ? 'Show Diff View' : 'Manual Rich Editor'}
            </button>
            <button
              type="button"
              onClick={handleContinue}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5"
            >
              <span>Continue to preview</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Below 80 Blocker Banner */}
      {scoreAfter < 80 && blockers.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Score is below 80% ({scoreAfter}%) — Missing requirements detected</span>
          </div>
          <ul className="list-disc pl-5 text-xs text-amber-800 space-y-0.5">
            {blockers.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
          {!readOnly && (
            <div className="pt-2 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={truthfulDetail}
                onChange={(e) => setTruthfulDetail(e.target.value)}
                placeholder="Have truthful experience left out of your master resume? Add it here (e.g., Built Kafka consumers in 2024)..."
                className="flex-1 px-3 py-1.5 text-xs border border-amber-300 rounded-lg bg-white"
              />
              <button
                type="button"
                disabled={!truthfulDetail.trim() || regenMut.isPending}
                onClick={() => regenMut.mutate({ note: truthfulDetail.trim() })}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
              >
                Add truthful detail
              </button>
            </div>
          )}
        </div>
      )}

      {/* Anti-Hallucination Guardrail Report */}
      {removedHallucinations.length > 0 && (
        <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-300 text-xs text-slate-800 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Truthfulness validator active:</span>{' '}
            {removedHallucinations.join('; ')}
          </div>
        </div>
      )}

      {/* Three-Part Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Section Outline */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-900">Resume sections</div>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setSelectedSection('ALL')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium ${
                selectedSection === 'ALL' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>All sections</span>
              <span className="font-mono-tabular">{changes.length}</span>
            </button>
            {sections.map(([sec, count]) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSelectedSection(sec)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium ${
                  selectedSection === sec ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="truncate">{sec}</span>
                <span className="font-mono-tabular">{count}</span>
              </button>
            ))}
          </div>

          {!readOnly && changes.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <button
                type="button"
                onClick={() =>
                  patchMut.mutate({
                    bulkDecision: 'accepted',
                    sectionFilter: selectedSection === 'ALL' ? undefined : selectedSection,
                  })
                }
                className="w-full py-2 px-3 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
              >
                Accept all {selectedSection === 'ALL' ? '' : 'in section'}
              </button>
              <button
                type="button"
                onClick={() =>
                  patchMut.mutate({
                    bulkDecision: 'rejected',
                    sectionFilter: selectedSection === 'ALL' ? undefined : selectedSection,
                  })
                }
                className="w-full py-2 px-3 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Reject all {selectedSection === 'ALL' ? '' : 'in section'}
              </button>
            </div>
          )}
        </aside>

        {/* Center: Diff Review or Manual TipTap Editor */}
        <div className="lg:col-span-6 space-y-4">
          {!manualMode ? (
            visibleChanges.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                No word differences detected for this selection.
              </div>
            ) : (
              visibleChanges.map((ch) => (
                <div key={ch.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{ch.section}</div>
                      {ch.targetedTerms?.length > 0 && (
                        <div className="text-[11px] text-slate-500">
                          Targets: {ch.targetedTerms.join(', ')}
                        </div>
                      )}
                    </div>
                    {!readOnly && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => patchMut.mutate({ changeId: ch.id, decision: 'accepted' })}
                          className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 border ${
                            ch.decision === 'accepted'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'border-slate-300 text-slate-700 hover:bg-emerald-50'
                          }`}
                        >
                          <Check className="w-3 h-3" /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => patchMut.mutate({ changeId: ch.id, decision: 'rejected' })}
                          className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 border ${
                            ch.decision === 'rejected'
                              ? 'bg-red-600 text-white border-red-600'
                              : 'border-slate-300 text-slate-700 hover:bg-red-50'
                          }`}
                        >
                          <X className="w-3 h-3" /> Reject
                        </button>
                      </div>
                    )}
                  </div>

                  {renderWordDiff(ch.beforeText, ch.afterText)}
                </div>
              ))
            )
          ) : (
            draft && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-900">Summary</label>
                  <RichResumeEditor
                    value={draft.summary}
                    ariaLabel="Edit resume summary"
                    readOnly={readOnly}
                    onChange={(nextSummary) => scheduleManualPatch({ ...draft, summary: nextSummary })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-900">Skills (comma-separated)</label>
                  <input
                    type="text"
                    defaultValue={draft.skills.join(', ')}
                    onBlur={(e) =>
                      patchMut.mutate({
                        manualDraft: {
                          ...draft,
                          skills: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                        },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                {draft.experience.map((exp, idx) => (
                  <div key={exp.id || idx} className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-900">
                      {exp.title} — {exp.company}
                    </label>
                    <RichResumeEditor
                      value={exp.bullets.join('\n')}
                      ariaLabel={`Edit bullets for ${exp.company}`}
                      readOnly={readOnly}
                      onChange={(text) => {
                        const nextExp = [...draft.experience];
                        nextExp[idx] = { ...exp, bullets: text.split('\n').filter(Boolean) };
                        scheduleManualPatch({ ...draft, experience: nextExp });
                      }}
                    />
                  </div>
                ))}
              </div>
            )
          )}

          {!readOnly && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="text-xs font-semibold text-slate-900">Regenerate with instruction</div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={regenNote}
                  onChange={(e) => setRegenNote(e.target.value)}
                  placeholder='Optional note, e.g., "shorter" or "lead with Java"'
                  className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  disabled={regenMut.isPending}
                  onClick={() =>
                    regenMut.mutate({
                      section: selectedSection === 'ALL' ? undefined : selectedSection,
                      note: regenNote || undefined,
                    })
                  }
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${regenMut.isPending ? 'animate-spin' : ''}`} />
                  <span>{regenMut.isPending ? 'Regenerating...' : 'Regenerate section'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Live Score Panel */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-20">
          <div>
            <div className="text-xs text-slate-500">Live ATS Estimate</div>
            <div className="flex items-baseline gap-2 mt-1">
              <span
                className={`font-mono-tabular font-bold text-3xl ${
                  scoreAfter >= 80 ? 'text-emerald-700' : 'text-slate-900'
                }`}
              >
                {scoreAfter}%
              </span>
              <span className="text-xs font-mono-tabular text-slate-500">
                (was {scoreBefore}%)
              </span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">Target: 80% · Estimate only</div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-200 text-xs">
            {[
              { label: 'Keyword coverage', val: data?.breakdown?.keywordCoverage ?? 0 },
              { label: 'Required skills', val: data?.breakdown?.requiredSkills ?? 0 },
              { label: 'Title & seniority', val: data?.breakdown?.titleAndSeniorityFit ?? 0 },
              { label: 'Structure', val: data?.breakdown?.resumeStructure ?? 0 },
            ].map((b) => (
              <div key={b.label} className="flex items-center justify-between">
                <span className="text-slate-600">{b.label}</span>
                <span className="font-mono-tabular font-semibold text-slate-900">{b.val}%</span>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* Confirmation dialog when below 80 */}
      {confirmLowOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h2 className="font-display font-semibold text-lg text-slate-900">Continue below 80% target?</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your current ATS estimate is <span className="font-mono-tabular font-semibold">{scoreAfter}%</span> because some required JD skills are not present in your master resume. You can still export and apply honestly, or add truthful missing details first.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmLowOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
              >
                Stay &amp; edit
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLowOpen(false);
                  navigate(`/optimizations/${optimizationId}/preview`);
                }}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium"
              >
                Continue anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
