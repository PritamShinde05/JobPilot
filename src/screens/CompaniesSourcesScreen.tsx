import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, Search, Trash2, AlertTriangle, CheckCircle2, KeyRound } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface CompaniesSourcesScreenProps {
  navigate: (path: string) => void;
}

export function CompaniesSourcesScreen({ navigate }: CompaniesSourcesScreenProps) {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'companies' | 'platforms'>('companies');
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('product');
  const [newUrl, setNewUrl] = useState('');

  const [configModalSource, setConfigModalSource] = useState<any | null>(null);
  const [configKeyInput, setConfigKeyInput] = useState('');

  const { data: companies = [] } = useQuery<any[]>({
    queryKey: ['companies'],
    queryFn: () => apiFetch('/companies'),
  });

  const { data: sources = [] } = useQuery<any[]>({
    queryKey: ['sources'],
    queryFn: () => apiFetch('/sources'),
  });

  const addCompanyMut = useMutation({
    mutationFn: () =>
      apiFetch('/companies', {
        method: 'POST',
        body: JSON.stringify({ name: newName, type: newType, careersUrl: newUrl }),
      }),
    onSuccess: (res: any) => {
      setAddOpen(false);
      setNewName('');
      setNewUrl('');
      void queryClient.invalidateQueries({ queryKey: ['companies'] });
      notify('success', `Company added with auto-detected "${res.atsType}" connector.`);
    },
    onError: (err: any) => notify('error', err?.message || 'Failed to add company.'),
  });

  const toggleWatchMut = useMutation({
    mutationFn: ({ id, watch }: { id: string; watch: boolean }) =>
      apiFetch(`/companies/${id}`, { method: 'PATCH', body: JSON.stringify({ watch }) }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['companies'] }),
  });

  const deleteCompanyMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/companies/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['companies'] });
      notify('info', 'Company removed.');
    },
  });

  const syncSourceMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/sources/${id}/sync`, { method: 'POST' }),
    onSuccess: (res: any) => {
      void queryClient.invalidateQueries({ queryKey: ['sources'] });
      void queryClient.invalidateQueries({ queryKey: ['companies'] });
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify('success', `Sync finished: ${res.fetched} fetched, ${res.inserted} new, ${res.errors} error(s).`);
    },
    onError: (err: any) => notify('error', err?.message || 'Source sync failed.'),
  });

  const configSourceMut = useMutation({
    mutationFn: ({ id, config, revoke }: { id: string; config?: any; revoke?: boolean }) =>
      apiFetch(`/sources/${id}`, { method: 'PATCH', body: JSON.stringify({ config, revoke }) }),
    onSuccess: () => {
      setConfigModalSource(null);
      setConfigKeyInput('');
      void queryClient.invalidateQueries({ queryKey: ['sources'] });
      notify('success', 'Connector configuration updated.');
    },
  });

  const filteredCompanies = companies.filter((c) =>
    `${c.name} ${c.ats_type} ${c.type}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900">Companies &amp; Sources</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Manage watched company career pages and sanctioned job board connectors.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setTab('companies')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium ${
              tab === 'companies' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Companies ({companies.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('platforms')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium ${
              tab === 'platforms' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Platforms &amp; Connectors
          </button>
        </div>
      </div>

      {tab === 'companies' ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search companies or ATS type..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5 w-fit"
            >
              <Plus className="w-3.5 h-3.5" />
              Add company
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Company</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold">ATS Connector</th>
                  <th className="py-3 px-4 font-semibold">Last Checked</th>
                  <th className="py-3 px-4 font-semibold text-right">Open Roles</th>
                  <th className="py-3 px-4 font-semibold text-center">Watch</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredCompanies.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{c.name}</div>
                      <a
                        href={c.careers_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-sky-700 hover:underline truncate block max-w-[240px]"
                      >
                        {c.careers_url}
                      </a>
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-600">{c.type.replace('_', ' ')}</td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-800">
                      {c.ats_type}
                      {c.ats_slug ? ` (${c.ats_slug})` : ''}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-500">
                      {c.last_checked_at ? new Date(c.last_checked_at).toLocaleString() : 'Never'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                      {c.open_roles_found || 0}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => toggleWatchMut.mutate({ id: c.id, watch: !c.watch })}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                          c.watch
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {c.watch ? 'Watching' : 'Muted'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => deleteCompanyMut.mutate(c.id)}
                        aria-label={`Remove ${c.name}`}
                        className="p-1.5 rounded text-slate-400 hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sources.map((s) => {
            const isBroken = s.status === 'paused' || s.status === 'delayed' || s.status === 'error';
            return (
              <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display font-semibold text-sm text-slate-900">{s.name}</h2>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Route: <span className="font-mono-tabular text-slate-700 uppercase">{s.route}</span>
                      </div>
                    </div>
                    <span className="flex items-center gap-1 text-xs font-medium">
                      {s.status === 'ok' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      )}
                      <span className="capitalize">{s.status}</span>
                    </span>
                  </div>

                  <div className="text-xs text-slate-500">
                    Last sync: {s.last_sync_at ? new Date(s.last_sync_at).toLocaleString() : 'Not synced yet'}
                  </div>

                  {s.status === 'unconfigured' && (
                    <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                      Not configured. Add an authorized API key or read-only mailbox credential, or use Manual URL/JD Import.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    {(s.route === 'api' || s.route === 'email') && (
                      <button
                        type="button"
                        onClick={() => setConfigModalSource(s)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        {s.has_config ? 'Update / Revoke' : 'Configure'}
                      </button>
                    )}
                    {isBroken && (
                      <button
                        type="button"
                        onClick={() => navigate('/settings?tab=health')}
                        className="text-xs font-medium text-red-700 hover:underline"
                      >
                        View error log
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={syncSourceMut.isPending}
                    onClick={() => syncSourceMut.mutate(s.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncSourceMut.isPending ? 'animate-spin' : ''}`} />
                    Sync now
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Company Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h2 className="font-display font-semibold text-lg text-slate-900">Add watched company</h2>
            <p className="text-xs text-slate-600">
              Paste the company's careers URL. JobPilot automatically detects Greenhouse, Lever, Ashby, SmartRecruiters, or Workday.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addCompanyMut.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Company name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Notion"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Company type</label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="big_tech">Big Tech</option>
                  <option value="mnc">MNC</option>
                  <option value="product">Product</option>
                  <option value="startup">Startup</option>
                  <option value="services">Services</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Careers page URL</label>
                <input
                  type="url"
                  required
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://boards.greenhouse.io/notion"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addCompanyMut.isPending}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium"
                >
                  Add &amp; Watch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Configure Connector Modal */}
      {configModalSource && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h2 className="font-display font-semibold text-lg text-slate-900">
              Configure {configModalSource.name}
            </h2>
            <p className="text-xs text-slate-600">
              Credentials are encrypted at rest with AES-256-GCM and scoped strictly to read-only job alert ingestion.
            </p>
            <input
              type="password"
              value={configKeyInput}
              onChange={(e) => setConfigKeyInput(e.target.value)}
              placeholder={
                configModalSource.route === 'email'
                  ? 'Read-only mailbox token / app password'
                  : 'Licensed aggregator API key'
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <div className="flex items-center justify-between pt-2">
              {configModalSource.has_config ? (
                <button
                  type="button"
                  onClick={() => configSourceMut.mutate({ id: configModalSource.id, revoke: true })}
                  className="px-3 py-2 rounded-lg text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  Revoke access
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfigModalSource(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!configKeyInput.trim()}
                  onClick={() =>
                    configSourceMut.mutate({
                      id: configModalSource.id,
                      config: { credential: configKeyInput.trim() },
                    })
                  }
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-50"
                >
                  Save encrypted
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
