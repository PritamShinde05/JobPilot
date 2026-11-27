import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Kanban, Table as TableIcon, X, Calendar, BellRing } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { ApplicationRecord } from '../types';

interface ApplicationsTrackerScreenProps {
  navigate: (path: string) => void;
}

const STATUSES: ApplicationRecord['status'][] = [
  'Applied',
  'Screening',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
];

export function ApplicationsTrackerScreen({ navigate }: ApplicationsTrackerScreenProps) {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [selectedApp, setSelectedApp] = useState<ApplicationRecord | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  // Drawer editable fields
  const [notes, setNotes] = useState('');
  const [contacts, setContacts] = useState('');
  const [interviewDate, setInterviewDate] = useState('');
  const [reminderDays, setReminderDays] = useState(7);

  const { data: apps = [], isLoading } = useQuery<ApplicationRecord[]>({
    queryKey: ['applications'],
    queryFn: () => apiFetch('/applications'),
  });

  const patchMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) =>
      apiFetch(`/applications/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify('success', 'Application updated.');
    },
    onError: (err: any) => notify('error', err?.message || 'Update failed.'),
  });

  const openDrawer = (app: ApplicationRecord) => {
    setSelectedApp(app);
    setNotes(app.notes || '');
    setContacts(app.contacts || '');
    setInterviewDate(app.interviewDate ? app.interviewDate.slice(0, 10) : '');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900">Applications Tracker</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Drag cards across stages or switch to Table view. Every status change is logged in history.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 ${
              viewMode === 'kanban' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Kanban className="w-3.5 h-3.5" />
            Kanban
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 ${
              viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <TableIcon className="w-3.5 h-3.5" />
            Table
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : apps.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <div className="font-display font-semibold text-base text-slate-900">No tracked applications yet</div>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            After optimizing your resume and applying on an employer's portal, confirm "Yes, I applied" to track every stage here.
          </p>
          <button
            type="button"
            onClick={() => navigate('/jobs')}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
          >
            Find openings to apply
          </button>
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 items-start">
          {STATUSES.map((status) => {
            const colApps = apps.filter((a) => a.status === status);
            return (
              <div
                key={status}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedId) {
                    patchMut.mutate({ id: draggedId, payload: { status } });
                    setDraggedId(null);
                  }
                }}
                className="bg-slate-100/80 border border-slate-200 rounded-xl p-3 min-h-[260px] space-y-2.5"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-slate-800">{status}</span>
                  <span className="text-xs font-mono-tabular text-slate-500">{colApps.length}</span>
                </div>

                <div className="space-y-2">
                  {colApps.map((app) => (
                    <div
                      key={app.id}
                      draggable
                      onDragStart={() => setDraggedId(app.id)}
                      onClick={() => openDrawer(app)}
                      className="bg-white border border-slate-200 rounded-lg p-3 cursor-pointer hover:border-slate-400 transition-colors space-y-1.5"
                    >
                      <div className="text-[11px] font-medium text-slate-500 truncate">{app.companyName}</div>
                      <div className="font-display font-semibold text-xs text-slate-900 line-clamp-2">
                        {app.jobTitle}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1">
                        <span className="font-mono-tabular">{new Date(app.appliedAt).toLocaleDateString()}</span>
                        {app.resumeAtsScore !== null && (
                          <span className="font-mono-tabular font-semibold text-slate-800">
                            {app.resumeAtsScore}%
                          </span>
                        )}
                      </div>
                      {app.resumeName && (
                        <div className="text-[10px] text-slate-400 truncate">{app.resumeName}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-3 px-4 font-semibold">Company</th>
                <th className="py-3 px-4 font-semibold">Role</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Applied</th>
                <th className="py-3 px-4 font-semibold">Resume</th>
                <th className="py-3 px-4 font-semibold text-right">ATS Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {apps.map((app) => (
                <tr
                  key={app.id}
                  onClick={() => openDrawer(app)}
                  className="hover:bg-slate-50 cursor-pointer"
                >
                  <td className="py-3 px-4 font-medium text-slate-900">{app.companyName}</td>
                  <td className="py-3 px-4 text-slate-800">{app.jobTitle}</td>
                  <td className="py-3 px-4">
                    <select
                      value={app.status}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => patchMut.mutate({ id: app.id, payload: { status: e.target.value } })}
                      className="px-2 py-1 border border-slate-300 rounded text-xs bg-white"
                    >
                      {STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-slate-500">
                    {new Date(app.appliedAt).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 text-slate-600 truncate max-w-[180px]">{app.resumeName || 'Master'}</td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                    {app.resumeAtsScore !== null ? `${app.resumeAtsScore}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail Drawer */}
      {selectedApp && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-slate-900/35" onClick={() => setSelectedApp(null)} />
          <aside className="relative z-10 w-full max-w-md bg-white h-full flex flex-col shadow-xl border-l border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-xs text-slate-500">{selectedApp.companyName}</div>
                <h2 className="font-display font-semibold text-base text-slate-900 truncate">{selectedApp.jobTitle}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                aria-label="Close drawer"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => navigate(`/jobs/${selectedApp.jobId}`)}
                  className="text-sky-700 font-medium hover:underline"
                >
                  Open job details
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/resumes')}
                  className="text-sky-700 font-medium hover:underline"
                >
                  View resume in library
                </button>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Stage</label>
                <select
                  value={selectedApp.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value as ApplicationRecord['status'];
                    setSelectedApp({ ...selectedApp, status: nextStatus });
                    patchMut.mutate({ id: selectedApp.id, payload: { status: nextStatus } });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                >
                  {STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Contacts / Recruiter</label>
                <input
                  type="text"
                  value={contacts}
                  onChange={(e) => setContacts(e.target.value)}
                  placeholder="Name, email, or LinkedIn"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  Interview date
                </label>
                <input
                  type="date"
                  value={interviewDate}
                  onChange={(e) => setInterviewDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  patchMut.mutate({
                    id: selectedApp.id,
                    payload: { notes, contacts, interviewDate: interviewDate || null },
                  })
                }
                className="w-full py-2.5 rounded-lg bg-slate-900 text-white font-medium hover:bg-slate-800"
              >
                Save application details
              </button>

              {/* Follow-up reminder */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <BellRing className="w-3.5 h-3.5" />
                  Follow-up reminder
                </div>
                <div className="flex gap-2">
                  <select
                    value={reminderDays}
                    onChange={(e) => setReminderDays(Number(e.target.value))}
                    className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={3}>Follow up in 3 days</option>
                    <option value={7}>Follow up in 7 days</option>
                    <option value={14}>Follow up in 14 days</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => patchMut.mutate({ id: selectedApp.id, payload: { reminderDays } })}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-medium text-slate-800 hover:bg-slate-100"
                  >
                    Set reminder
                  </button>
                </div>
              </div>

              {/* Event history */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="font-semibold text-slate-800">Status history</div>
                <ul className="space-y-1.5">
                  {(selectedApp.events || []).map((ev) => (
                    <li key={ev.id} className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>{ev.note || `${ev.from_status || 'New'} → ${ev.to_status}`}</span>
                      <span className="font-mono-tabular text-slate-400">{new Date(ev.at).toLocaleDateString()}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
