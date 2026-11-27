import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Trash2, RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { apiFetch, getAccessToken } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface SettingsHealthScreenProps {
  navigate: (path: string) => void;
}

type SettingsTab = 'profile' | 'preferences' | 'notifications' | 'ai' | 'data' | 'health';

export function SettingsHealthScreen({ navigate }: SettingsHealthScreenProps) {
  const { notify, logout, setSession } = useAuth();
  const queryClient = useQueryClient();
  const initialTab = (new URLSearchParams(window.location.search).get('tab') as SettingsTab) || 'profile';
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const { data: me } = useQuery<any>({
    queryKey: ['me'],
    queryFn: () => apiFetch('/me'),
  });

  const { data: healthData } = useQuery<any>({
    queryKey: ['ingestion-health'],
    queryFn: () => apiFetch('/admin/ingestion-runs'),
    enabled: tab === 'health',
  });

  // Editable states
  const [name, setName] = useState('');
  const [rolesText, setRolesText] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [locationsText, setLocationsText] = useState('');
  const [salaryMin, setSalaryMin] = useState(0);
  const [expYears, setExpYears] = useState(3);
  const [workMode, setWorkMode] = useState('any');

  const [inApp, setInApp] = useState(true);
  const [emailNotif, setEmailNotif] = useState(false);

  const [tone, setTone] = useState<'concise' | 'standard' | 'detailed'>('standard');
  const [resumeLength, setResumeLength] = useState<'1_page' | '2_page'>('1_page');
  const [atsTarget, setAtsTarget] = useState(80);
  const [neverAddMissingSkill, setNeverAddMissingSkill] = useState(true);

  useEffect(() => {
    if (me) {
      setName(me.name || '');
      if (me.preferences) {
        setRolesText((me.preferences.roles || []).join(', '));
        setSkillsText((me.preferences.skills || []).join(', '));
        setLocationsText((me.preferences.locations || []).join(', '));
        setSalaryMin(me.preferences.salaryMin || 0);
        setExpYears(me.preferences.expYears ?? 3);
        setWorkMode(me.preferences.workMode || 'any');
      }
      if (me.notificationSettings) {
        setInApp(me.notificationSettings.inApp !== false);
        setEmailNotif(Boolean(me.notificationSettings.email));
      }
      if (me.aiSettings) {
        setTone(me.aiSettings.tone || 'standard');
        setResumeLength(me.aiSettings.resumeLength || '1_page');
        setAtsTarget(me.aiSettings.atsTarget ?? 80);
        setNeverAddMissingSkill(me.aiSettings.neverAddMissingSkill !== false);
      }
    }
  }, [me]);

  const saveMeMut = useMutation({
    mutationFn: (payload: any) => apiFetch('/me', { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['me'] });
      notify('success', 'Settings saved.');
    },
    onError: (err: any) => notify('error', err?.message || 'Save failed.'),
  });

  const savePrefsMut = useMutation({
    mutationFn: () =>
      apiFetch('/me/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          roles: rolesText.split(',').map((s) => s.trim()).filter(Boolean),
          skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
          locations: locationsText.split(',').map((s) => s.trim()).filter(Boolean),
          salaryMin: Number(salaryMin),
          expYears: Number(expYears),
          workMode,
          companyTypes: me?.preferences?.companyTypes || [],
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['me'] });
      notify('success', 'Job preferences updated.');
    },
  });

  const retryConnectorMut = useMutation({
    mutationFn: (sourceId?: string) =>
      apiFetch('/admin/ingestion/retry', { method: 'POST', body: JSON.stringify({ sourceId }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['ingestion-health'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify('success', 'Connector retry completed.');
    },
    onError: (err: any) => notify('error', err?.message || 'Retry failed.'),
  });

  const changePasswordMut = useMutation({
    mutationFn: () =>
      apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    onSuccess: (res: any) => {
      if (res?.accessToken && res?.user) {
        setSession(res.accessToken, res.user);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      notify('success', 'Password updated and active sessions rotated.');
    },
    onError: (err: any) => notify('error', err?.message || 'Could not change password.'),
  });

  const handleExportJson = async () => {
    try {
      const token = getAccessToken();
      const res = await fetch('/api/v1/me/export', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'jobpilot-data-export.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('success', 'Downloaded your complete JSON data export.');
    } catch (err: any) {
      notify('error', err?.message || 'Export failed.');
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await apiFetch('/me', { method: 'DELETE' });
      await logout();
      navigate('/');
      notify('info', 'Account and all stored files permanently deleted.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not delete account.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-bold text-2xl text-slate-900">Settings &amp; Ingestion Health</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Manage your profile, AI optimization constraints, data privacy, and connector sync logs.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {([
          { id: 'profile', label: 'Profile' },
          { id: 'preferences', label: 'Preferences' },
          { id: 'notifications', label: 'Notifications' },
          { id: 'ai', label: 'AI Options' },
          { id: 'data', label: 'Data & Privacy' },
          { id: 'health', label: 'Ingestion Health' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <div className="space-y-6 max-w-xl">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display font-semibold text-base text-slate-900">Account profile</h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                disabled
                value={me?.email || ''}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
              />
            </div>
            <button
              type="button"
              onClick={() => saveMeMut.mutate({ name })}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
            >
              Save profile
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newPassword !== confirmNewPassword) {
                notify('error', 'New password and confirmation do not match.');
                return;
              }
              changePasswordMut.mutate();
            }}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display font-semibold text-base text-slate-900">Change password</h2>
            <div>
              <label htmlFor="settings-current-pw" className="block text-xs font-medium text-slate-700 mb-1">
                Current password
              </label>
              <input
                id="settings-current-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="settings-new-pw" className="block text-xs font-medium text-slate-700 mb-1">
                New password (min 8 characters)
              </label>
              <input
                id="settings-new-pw"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="settings-confirm-pw" className="block text-xs font-medium text-slate-700 mb-1">
                Confirm new password
              </label>
              <input
                id="settings-confirm-pw"
                type="password"
                required
                minLength={8}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={changePasswordMut.isPending}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              {changePasswordMut.isPending ? 'Updating...' : 'Update password'}
            </button>
          </form>
        </div>
      )}

      {tab === 'preferences' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-4">
          <h2 className="font-display font-semibold text-base text-slate-900">Default job preferences</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Target roles (comma-separated)</label>
            <input
              type="text"
              value={rolesText}
              onChange={(e) => setRolesText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Technical skills (comma-separated)</label>
            <textarea
              rows={2}
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Locations</label>
              <input
                type="text"
                value={locationsText}
                onChange={(e) => setLocationsText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Work mode</label>
              <select
                value={workMode}
                onChange={(e) => setWorkMode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="any">Any</option>
                <option value="remote">Remote</option>
                <option value="hybrid">Hybrid</option>
                <option value="onsite">On-site</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Minimum salary ($)</label>
              <input
                type="number"
                value={salaryMin}
                onChange={(e) => setSalaryMin(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => savePrefsMut.mutate()}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
          >
            Save preferences
          </button>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl space-y-4">
          <h2 className="font-display font-semibold text-base text-slate-900">Notification channels</h2>
          <label className="flex items-center gap-2.5 text-sm text-slate-800">
            <input type="checkbox" checked={inApp} onChange={(e) => setInApp(e.target.checked)} />
            <span>In-app notifications (bell menu and alerts center)</span>
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-800">
            <input type="checkbox" checked={emailNotif} onChange={(e) => setEmailNotif(e.target.checked)} />
            <span>Email digest alerts (requires SMTP configuration)</span>
          </label>
          <button
            type="button"
            onClick={() =>
              saveMeMut.mutate({
                notificationSettings: { inApp, email: emailNotif, dailyDigestHour: 9 },
              })
            }
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium"
          >
            Save notification settings
          </button>
        </div>
      )}

      {tab === 'ai' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl space-y-4">
          <h2 className="font-display font-semibold text-base text-slate-900">AI optimization options</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tone</label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as any)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="concise">Concise</option>
                <option value="standard">Standard</option>
                <option value="detailed">Detailed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Resume length</label>
              <select
                value={resumeLength}
                onChange={(e) => setResumeLength(e.target.value as any)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="1_page">1 page (&lt;8 yrs)</option>
                <option value="2_page">2 pages</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ATS target (%)</label>
              <input
                type="number"
                min={50}
                max={95}
                value={atsTarget}
                onChange={(e) => setAtsTarget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800">
            <input
              type="checkbox"
              checked={neverAddMissingSkill}
              onChange={(e) => setNeverAddMissingSkill(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <strong>Never add a skill that is not in my resume</strong> (strongly recommended — flags missing JD skills as gaps instead of fabricating experience)
            </span>
          </label>

          <button
            type="button"
            onClick={() =>
              saveMeMut.mutate({
                aiSettings: { tone, resumeLength, atsTarget, neverAddMissingSkill },
              })
            }
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium"
          >
            Save AI options
          </button>
        </div>
      )}

      {tab === 'data' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl space-y-6">
          <div className="space-y-2">
            <h2 className="font-display font-semibold text-base text-slate-900">Export your data</h2>
            <p className="text-xs text-slate-600">
              Download your profile, preferences, resume JSON versions, saved jobs, applications, and alerts as JSON.
            </p>
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export all data (JSON)
            </button>
          </div>

          <div className="pt-5 border-t border-slate-200 space-y-2">
            <h2 className="font-display font-semibold text-base text-red-700">Delete account</h2>
            <p className="text-xs text-slate-600">
              Permanently deletes your account, uploaded resume files, tailored versions, applications, and alerts.
            </p>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="px-4 py-2 rounded-lg border border-red-300 text-red-700 text-xs font-medium hover:bg-red-50 flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete my account
              </button>
            ) : (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 space-y-2">
                <div className="text-xs font-semibold text-red-900">Confirm permanent deletion?</div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 rounded bg-white border border-slate-300 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAccount()}
                    className="px-3 py-1.5 rounded bg-red-700 text-white text-xs font-medium"
                  >
                    Yes, delete everything
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'health' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display font-semibold text-sm text-slate-900">Connector status</h2>
              <button
                type="button"
                onClick={() => retryConnectorMut.mutate(undefined)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync all active
              </button>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Connector</th>
                  <th className="py-3 px-4 font-semibold">Route</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Last Sync</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(healthData?.sources || []).map((s: any) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 font-medium text-slate-900">{s.name}</td>
                    <td className="py-3 px-4 font-mono-tabular uppercase text-slate-600">{s.route}</td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 capitalize">
                        {s.status === 'ok' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                        )}
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-500">
                      {s.last_sync_at ? new Date(s.last_sync_at).toLocaleString() : 'Never'}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => navigate('/sources')}
                        className="text-sky-700 hover:underline"
                      >
                        Manage
                      </button>
                      <button
                        type="button"
                        onClick={() => retryConnectorMut.mutate(s.id)}
                        className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-50"
                      >
                        Retry
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display font-semibold text-sm text-slate-900">Recent ingestion run logs</h2>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Connector</th>
                  <th className="py-3 px-4 font-semibold">Started</th>
                  <th className="py-3 px-4 font-semibold text-right">Fetched</th>
                  <th className="py-3 px-4 font-semibold text-right">Inserted</th>
                  <th className="py-3 px-4 font-semibold text-right">Errors</th>
                  <th className="py-3 px-4 font-semibold">Log</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(healthData?.runs || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No ingestion runs logged yet.
                    </td>
                  </tr>
                ) : (
                  (healthData?.runs || []).map((run: any) => (
                    <tr key={run.id}>
                      <td className="py-3 px-4 font-medium text-slate-900">{run.source_name}</td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-500">
                        {new Date(run.started_at).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular">{run.fetched}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular">{run.inserted}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-red-700">{run.errors}</td>
                      <td className="py-3 px-4 text-slate-600 max-w-md truncate" title={run.log}>
                        {run.log}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
