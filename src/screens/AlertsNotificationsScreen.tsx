import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { BellPlus, Trash2, CheckCheck, Pencil } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface AlertsNotificationsScreenProps {
  navigate: (path: string) => void;
}

export function AlertsNotificationsScreen({ navigate }: AlertsNotificationsScreenProps) {
  const { notify } = useAuth();
  const queryClient = useQueryClient();

  const urlParams = new URLSearchParams(window.location.search);
  const prefilled = urlParams.get('newFilters');

  const [editingAlertId, setEditingAlertId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [keywords, setKeywords] = useState('');
  const [workMode, setWorkMode] = useState('any');
  const [frequency, setFrequency] = useState<'instant' | 'daily' | 'weekly'>('daily');
  const [channel, setChannel] = useState<'in_app' | 'email' | 'both'>('in_app');

  useEffect(() => {
    if (prefilled) {
      try {
        const f = JSON.parse(decodeURIComponent(prefilled));
        if (f.titleKeywords) setKeywords(f.titleKeywords);
        if (Array.isArray(f.includeSkills) && f.includeSkills.length) {
          setKeywords((prev) => [prev, ...f.includeSkills].filter(Boolean).join(', '));
        }
        if (Array.isArray(f.workModes) && f.workModes.length === 1) {
          setWorkMode(f.workModes[0]);
        }
        setName(f.titleKeywords ? `${f.titleKeywords} alert` : 'Custom search alert');
      } catch {
        // Ignore
      }
    }
  }, [prefilled]);

  const { data: alerts = [] } = useQuery<any[]>({
    queryKey: ['alerts'],
    queryFn: () => apiFetch('/alerts'),
  });

  const { data: notifications = [] } = useQuery<any[]>({
    queryKey: ['notifications'],
    queryFn: () => apiFetch('/notifications'),
  });

  const createAlertMut = useMutation({
    mutationFn: () => {
      const payload = {
        name,
        frequency,
        channel,
        filters: {
          q: keywords,
          workMode,
          includeSkills: keywords.split(',').map((s) => s.trim()).filter(Boolean),
        },
      };
      if (editingAlertId) {
        return apiFetch(`/alerts/${editingAlertId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/alerts', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      const wasEdit = Boolean(editingAlertId);
      setEditingAlertId(null);
      setName('');
      setKeywords('');
      setWorkMode('any');
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
      notify('success', wasEdit ? 'Saved search alert updated.' : 'Saved search alert created.');
    },
    onError: (err: any) => notify('error', err?.message || 'Could not save alert.'),
  });

  const deleteAlertMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/alerts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
      notify('info', 'Alert removed.');
    },
  });

  const markReadMut = useMutation({
    mutationFn: (id?: string) =>
      apiFetch('/notifications/read', { method: 'POST', body: JSON.stringify(id ? { id } : {}) }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display font-bold text-2xl text-slate-900">Alerts &amp; Notifications</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Automatically match newly ingested openings against your saved search criteria.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Create Saved Search Alert */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display font-semibold text-base text-slate-900 flex items-center gap-2">
            <BellPlus className="w-4 h-4" />
            {editingAlertId ? 'Edit search alert' : 'Create search alert'}
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createAlertMut.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Alert name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Remote Backend Java"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role or skill keywords</label>
              <input
                type="text"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="Java, Spring Boot, Backend"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Work mode</label>
                <select
                  value={workMode}
                  onChange={(e) => setWorkMode(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="any">Any</option>
                  <option value="remote">Remote</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="onsite">On-site</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Frequency</label>
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as any)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="instant">Instant</option>
                  <option value="daily">Daily digest</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as any)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="in_app">In-app</option>
                  <option value="email">Email</option>
                  <option value="both">Both</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              {editingAlertId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingAlertId(null);
                    setName('');
                    setKeywords('');
                    setWorkMode('any');
                  }}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={createAlertMut.isPending}
                className="flex-1 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                {editingAlertId ? 'Update alert' : 'Save alert'}
              </button>
            </div>
          </form>

          {/* Saved Alerts List */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-800">Active saved alerts ({alerts.length})</h3>
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-500">No saved alerts configured yet.</p>
            ) : (
              alerts.map((a) => (
                <div key={a.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{a.name}</div>
                    <div className="text-[11px] text-slate-500 capitalize">
                      {a.frequency} · {a.channel.replace('_', ' ')}
                      {a.filters?.q ? ` · "${a.filters.q}"` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAlertId(a.id);
                        setName(a.name || '');
                        setKeywords(a.filters?.q || (a.filters?.includeSkills || []).join(', '));
                        setWorkMode(a.filters?.workMode || 'any');
                        setFrequency(a.frequency || 'daily');
                        setChannel(a.channel || 'in_app');
                      }}
                      aria-label="Edit alert"
                      className="p-1.5 text-slate-400 hover:text-slate-900"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteAlertMut.mutate(a.id)}
                      aria-label="Delete alert"
                      className="p-1.5 text-slate-400 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Notification Center */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display font-semibold text-base text-slate-900">Notification Center</h2>
            <button
              type="button"
              onClick={() => markReadMut.mutate(undefined)}
              className="text-xs font-medium text-sky-700 hover:underline flex items-center gap-1"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {notifications.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No notifications yet. New alert matches, follow-up reminders, and connector notices will appear here.
              </div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.read_at) markReadMut.mutate(n.id);
                    if (n.ref_type === 'job' && n.ref_id) navigate(`/jobs/${n.ref_id}`);
                    else if (n.ref_type === 'application') navigate('/tracker');
                    else if (n.ref_type === 'source') navigate('/settings?tab=health');
                  }}
                  className={`w-full text-left px-5 py-4 hover:bg-slate-50 transition-colors flex items-start justify-between gap-4 ${
                    !n.read_at ? 'bg-sky-50/40' : ''
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-slate-900">{n.title}</div>
                    <div className="text-xs text-slate-600">{n.message}</div>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                    {new Date(n.created_at).toLocaleDateString()}
                  </div>
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
