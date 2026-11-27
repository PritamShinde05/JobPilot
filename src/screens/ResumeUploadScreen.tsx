import { useState } from 'react';
import { Upload, AlertTriangle, CheckCircle2, RefreshCw, Plus, Trash2 } from 'lucide-react';
import { apiFetch, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { StructuredResume } from '../types';

interface ResumeUploadScreenProps {
  navigate: (path: string) => void;
  isReplacingMaster?: boolean;
}

export function ResumeUploadScreen({ navigate, isReplacingMaster = false }: ResumeUploadScreenProps) {
  const { refreshUser, notify } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [resumeId, setResumeId] = useState<string | null>(null);
  const [rawText, setRawText] = useState<string>('');
  const [originalFilename, setOriginalFilename] = useState<string>('');
  const [structured, setStructured] = useState<StructuredResume | null>(null);
  const [keepOldVersions, setKeepOldVersions] = useState(true);

  const handleFileSelected = async (file: File) => {
    setError(null);
    if (file.size > 5 * 1024 * 1024) {
      setError('File exceeds the 5 MB upload limit.');
      return;
    }
    const ext = file.name.toLowerCase();
    if (!ext.endsWith('.pdf') && !ext.endsWith('.docx')) {
      setError('Only .pdf and .docx files are supported.');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const data = await apiFetch('/resumes', {
        method: 'POST',
        body: formData,
      });
      setResumeId(data.id);
      setRawText(data.rawText);
      setOriginalFilename(data.originalFilename);
      setStructured(data.content);
      notify('success', `Parsed ${data.originalFilename} (${data.parseMode} mode). Review fields below.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Resume upload or parsing failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmMaster = async () => {
    if (!resumeId || !structured) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/resumes/${resumeId}`, {
        method: 'PUT',
        body: JSON.stringify({
          content: structured,
          confirmMaster: true,
          keepOldVersions,
        }),
      });
      await refreshUser();
      notify('success', 'Master resume confirmed and saved.');
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not confirm master resume.');
    } finally {
      setSaving(false);
    }
  };

  const updateExperience = (idx: number, patch: Partial<StructuredResume['experience'][0]>) => {
    if (!structured) return;
    const next = [...structured.experience];
    next[idx] = { ...next[idx], ...patch };
    setStructured({ ...structured, experience: next });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="font-display font-bold text-lg text-slate-900"
          >
            JobPilot
          </button>
          <span className="text-xs text-slate-500">
            {isReplacingMaster ? 'Replace Master Resume' : 'Step 3 · Master Resume Setup'}
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display font-bold text-2xl text-slate-900">
              Upload and review your master resume
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Your original file is preserved untouched. JobPilot only ever tailors copies of this confirmed structure.
            </p>
          </div>
          {structured && (
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setResumeId(null);
                  setStructured(null);
                }}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Replace file
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmMaster()}
                className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{saving ? 'Saving...' : 'Confirm as master resume'}</span>
              </button>
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}

        {!structured ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 text-center">
            <label
              htmlFor="resume-file-input"
              className="cursor-pointer block border-2 border-dashed border-slate-300 rounded-xl p-10 hover:border-slate-500 hover:bg-slate-50/70 transition-colors"
            >
              <Upload className="w-10 h-10 text-slate-400 mx-auto mb-3" />
              <div className="font-display font-semibold text-base text-slate-900">
                {uploading ? 'Extracting & parsing your resume...' : 'Drop your PDF or DOCX resume here, or click to browse'}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Maximum file size 5 MB · Text-based PDF or DOCX recommended for accurate ATS parsing
              </p>
              <input
                id="resume-file-input"
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                disabled={uploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileSelected(f);
                }}
                className="sr-only"
              />
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Extracted raw file preview */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 truncate">{originalFilename}</span>
                <span className="text-[11px] font-mono-tabular text-slate-500">Original text</span>
              </div>
              <pre className="p-4 text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed max-h-[680px] overflow-y-auto">
                {rawText}
              </pre>
            </div>

            {/* Right Column: Editable parsed fields */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
              {structured.warnings && structured.warnings.length > 0 && (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Fields requiring review</span>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-amber-800 space-y-0.5">
                    {structured.warnings.map((w, i) => (
                      <li key={i}>{w.message}</li>
                    ))}
                  </ul>
                </div>
              )}

              {isReplacingMaster && (
                <label className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <input
                    type="checkbox"
                    checked={keepOldVersions}
                    onChange={(e) => setKeepOldVersions(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Keep previously saved optimized resume versions in my library</span>
                </label>
              )}

              {/* Contact */}
              <section className="space-y-3">
                <h2 className="font-display font-semibold text-sm text-slate-900 border-b border-slate-200 pb-2">
                  Contact details
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Full name</label>
                    <input
                      type="text"
                      value={structured.contact.name}
                      onChange={(e) =>
                        setStructured({ ...structured, contact: { ...structured.contact, name: e.target.value } })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                    <input
                      type="email"
                      value={structured.contact.email}
                      onChange={(e) =>
                        setStructured({ ...structured, contact: { ...structured.contact, email: e.target.value } })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
                    <input
                      type="text"
                      value={structured.contact.phone}
                      onChange={(e) =>
                        setStructured({ ...structured, contact: { ...structured.contact, phone: e.target.value } })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Location</label>
                    <input
                      type="text"
                      value={structured.contact.location}
                      onChange={(e) =>
                        setStructured({ ...structured, contact: { ...structured.contact, location: e.target.value } })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </section>

              {/* Summary */}
              <section className="space-y-2">
                <h2 className="font-display font-semibold text-sm text-slate-900 border-b border-slate-200 pb-2">
                  Summary
                </h2>
                <textarea
                  rows={3}
                  value={structured.summary}
                  onChange={(e) => setStructured({ ...structured, summary: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </section>

              {/* Skills */}
              <section className="space-y-2">
                <h2 className="font-display font-semibold text-sm text-slate-900 border-b border-slate-200 pb-2">
                  Skills (comma-separated)
                </h2>
                <textarea
                  rows={2}
                  value={structured.skills.join(', ')}
                  onChange={(e) =>
                    setStructured({
                      ...structured,
                      skills: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </section>

              {/* Experience */}
              <section className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <h2 className="font-display font-semibold text-sm text-slate-900">Experience</h2>
                  <button
                    type="button"
                    onClick={() =>
                      setStructured({
                        ...structured,
                        experience: [
                          ...structured.experience,
                          { id: `${Date.now()}`, company: '', title: '', startDate: '', endDate: '', bullets: [''] },
                        ],
                      })
                    }
                    className="text-xs font-medium text-sky-700 hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add role
                  </button>
                </div>

                {structured.experience.map((exp, idx) => (
                  <div key={exp.id || idx} className="p-4 border border-slate-200 rounded-lg space-y-3 bg-slate-50/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">Role {idx + 1}</span>
                      {exp.uncertainFields && exp.uncertainFields.length > 0 && (
                        <span className="text-[11px] font-medium text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                          Check: {exp.uncertainFields.join(', ')}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setStructured({
                            ...structured,
                            experience: structured.experience.filter((_, i) => i !== idx),
                          })
                        }
                        aria-label="Remove experience"
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        placeholder="Title"
                        value={exp.title}
                        onChange={(e) => updateExperience(idx, { title: e.target.value })}
                        className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        type="text"
                        placeholder="Company"
                        value={exp.company}
                        onChange={(e) => updateExperience(idx, { company: e.target.value })}
                        className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        type="text"
                        placeholder="Start Date (e.g., Jan 2022)"
                        value={exp.startDate}
                        onChange={(e) => updateExperience(idx, { startDate: e.target.value })}
                        className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        type="text"
                        placeholder="End Date (e.g., Present)"
                        value={exp.endDate}
                        onChange={(e) => updateExperience(idx, { endDate: e.target.value })}
                        className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Bullet points (one per line)
                      </label>
                      <textarea
                        rows={4}
                        value={exp.bullets.join('\n')}
                        onChange={(e) =>
                          updateExperience(idx, {
                            bullets: e.target.value.split('\n'),
                          })
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white leading-relaxed"
                      />
                    </div>
                  </div>
                ))}
              </section>

              {/* Education */}
              <section className="space-y-3">
                <h2 className="font-display font-semibold text-sm text-slate-900 border-b border-slate-200 pb-2">
                  Education
                </h2>
                {structured.education.map((ed, idx) => (
                  <div key={ed.id || idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      placeholder="Degree"
                      value={ed.degree}
                      onChange={(e) => {
                        const next = [...structured.education];
                        next[idx] = { ...ed, degree: e.target.value };
                        setStructured({ ...structured, education: next });
                      }}
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Institution"
                      value={ed.institution}
                      onChange={(e) => {
                        const next = [...structured.education];
                        next[idx] = { ...ed, institution: e.target.value };
                        setStructured({ ...structured, education: next });
                      }}
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Graduation Year"
                      value={ed.endDate}
                      onChange={(e) => {
                        const next = [...structured.education];
                        next[idx] = { ...ed, endDate: e.target.value };
                        setStructured({ ...structured, education: next });
                      }}
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                ))}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
