import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Copy, Trash2, Upload, Edit3, GitCompare, Check, X } from 'lucide-react';
import { apiFetch, getAccessToken } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { ResumeRecord } from '../types';

interface ResumeLibraryScreenProps {
  navigate: (path: string) => void;
}

export function ResumeLibraryScreen({ navigate }: ResumeLibraryScreenProps) {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [compareResume, setCompareResume] = useState<ResumeRecord | null>(null);

  const { data: resumes = [], isLoading } = useQuery<ResumeRecord[]>({
    queryKey: ['resumes'],
    queryFn: () => apiFetch('/resumes'),
  });

  useEffect(() => {
    if (resumes.length > 0 && !selectedId) {
      setSelectedId(resumes[0].id);
    }
  }, [resumes, selectedId]);

  const selected = resumes.find((r) => r.id === selectedId) || resumes[0] || null;
  const master = resumes.find((r) => r.kind === 'master') || null;

  const renameMut = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      apiFetch(`/resumes/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
    onSuccess: () => {
      setRenamingId(null);
      void queryClient.invalidateQueries({ queryKey: ['resumes'] });
      notify('success', 'Resume renamed.');
    },
  });

  const duplicateMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/resumes/${id}/duplicate`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['resumes'] });
      notify('success', 'Resume duplicated.');
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/resumes/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setSelectedId(null);
      void queryClient.invalidateQueries({ queryKey: ['resumes'] });
      notify('info', 'Resume deleted.');
    },
  });

  const handleDownload = async (id: string, name: string, format: 'pdf' | 'docx') => {
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/v1/resumes/${id}/download?format=${format}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${name.replace(/[^a-z0-9-_ ]/gi, '_')}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      notify('error', err?.message || 'Could not download file.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900">Resume Library &amp; Versions</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Your master resume is pinned at the top. Compare, duplicate, or export any tailored copy.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/resumes/replace-master')}
          className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5 w-fit"
        >
          <Upload className="w-3.5 h-3.5" />
          Upload new master
        </button>
      </div>

      {isLoading ? (
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : resumes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <div className="font-display font-semibold text-base text-slate-900">No resumes uploaded yet</div>
          <p className="text-xs text-slate-600">Upload a .pdf or .docx file to create your master resume.</p>
          <button
            type="button"
            onClick={() => navigate('/resumes/replace-master')}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium"
          >
            Upload master resume
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Table */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Version Name</th>
                  <th className="py-3 px-4 font-semibold">Target Job</th>
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold text-right">ATS</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {resumes.map((r) => {
                  const isMaster = r.kind === 'master';
                  const isSel = selected?.id === r.id;
                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedId(r.id)}
                      className={`cursor-pointer ${isSel ? 'bg-sky-50/70' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-3 px-4">
                        {renamingId === r.id ? (
                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              className="px-2 py-1 border border-slate-300 rounded text-xs w-40"
                            />
                            <button
                              type="button"
                              onClick={() => renameMut.mutate({ id: r.id, name: renameText })}
                              className="p-1 text-emerald-700"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => setRenamingId(null)} className="p-1 text-slate-500">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div>
                            <div className="font-semibold text-slate-900">{r.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {isMaster ? 'Master resume (pinned)' : 'Optimized copy'}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {r.jobId ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/jobs/${r.jobId}`);
                            }}
                            className="text-sky-700 hover:underline text-left"
                          >
                            {r.companyName} · {r.jobTitle}
                          </button>
                        ) : (
                          <span className="text-slate-400">Base</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-500">
                        {new Date(r.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                        {r.atsScore !== null ? `${r.atsScore}%` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Rename"
                            onClick={() => {
                              setRenamingId(r.id);
                              setRenameText(r.name);
                            }}
                            className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Duplicate"
                            onClick={() => duplicateMut.mutate(r.id)}
                            className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {!isMaster && master && (
                            <button
                              type="button"
                              title="Compare with master"
                              onClick={() => setCompareResume(r)}
                              className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
                            >
                              <GitCompare className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!isMaster && (
                            <button
                              type="button"
                              title="Delete"
                              onClick={() => deleteMut.mutate(r.id)}
                              className="p-1.5 rounded text-slate-400 hover:text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Right: Side Preview Panel */}
          {selected && (
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <div className="font-display font-semibold text-sm text-slate-900">{selected.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {selected.kind === 'master' ? 'Master Resume' : 'Optimized Version'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDownload(selected.id, selected.name, 'pdf')}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownload(selected.id, selected.name, 'docx')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> DOCX
                  </button>
                </div>
              </div>

              <div className="space-y-3 text-xs text-slate-700 max-h-[540px] overflow-y-auto">
                <div>
                  <div className="font-bold text-sm text-slate-900">{selected.content.contact.name}</div>
                  <div className="text-slate-500">
                    {[selected.content.contact.email, selected.content.contact.phone, selected.content.contact.location]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                {selected.content.summary && (
                  <div>
                    <div className="font-semibold text-slate-900 uppercase text-[11px] mb-0.5">Summary</div>
                    <p>{selected.content.summary}</p>
                  </div>
                )}
                {selected.content.skills?.length > 0 && (
                  <div>
                    <div className="font-semibold text-slate-900 uppercase text-[11px] mb-0.5">Skills</div>
                    <p>{selected.content.skills.join(', ')}</p>
                  </div>
                )}
                {selected.content.experience?.map((exp, i) => (
                  <div key={i}>
                    <div className="font-semibold text-slate-900">
                      {exp.title} — {exp.company}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-tabular">
                      {exp.startDate} – {exp.endDate}
                    </div>
                    <ul className="list-disc pl-4 mt-1 space-y-0.5">
                      {exp.bullets.map((b, bi) => (
                        <li key={bi}>{b}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Read-only Compare with Master Modal */}
      {compareResume && master && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[85vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display font-semibold text-base text-slate-900">
                  Compare "{compareResume.name}" with Master
                </h2>
                <p className="text-xs text-slate-500">Read-only side-by-side comparison</p>
              </div>
              <button
                type="button"
                onClick={() => setCompareResume(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
              <div className="space-y-3">
                <div className="font-semibold text-slate-900 border-b pb-1">Master Resume ({master.name})</div>
                <p className="p-3 bg-slate-50 rounded-lg">{master.content.summary}</p>
                <div className="p-3 bg-slate-50 rounded-lg">
                  <div className="font-semibold mb-1">Skills</div>
                  {master.content.skills.join(', ')}
                </div>
                {master.content.experience.map((e, idx) => (
                  <div key={idx} className="p-3 bg-slate-50 rounded-lg space-y-1">
                    <div className="font-semibold">{e.title} · {e.company}</div>
                    <ul className="list-disc pl-4 space-y-1">
                      {e.bullets.map((b, bi) => <li key={bi}>{b}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="space-y-3">
                <div className="font-semibold text-emerald-900 border-b pb-1">
                  Optimized ({compareResume.name})
                </div>
                <p className="p-3 bg-emerald-50/50 border border-emerald-200/70 rounded-lg">
                  {compareResume.content.summary}
                </p>
                <div className="p-3 bg-emerald-50/50 border border-emerald-200/70 rounded-lg">
                  <div className="font-semibold mb-1">Skills</div>
                  {compareResume.content.skills.join(', ')}
                </div>
                {compareResume.content.experience.map((e, idx) => (
                  <div key={idx} className="p-3 bg-emerald-50/50 border border-emerald-200/70 rounded-lg space-y-1">
                    <div className="font-semibold">{e.title} · {e.company}</div>
                    <ul className="list-disc pl-4 space-y-1">
                      {e.bullets.map((b, bi) => <li key={bi}>{b}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
