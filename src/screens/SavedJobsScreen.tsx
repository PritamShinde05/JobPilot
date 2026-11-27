import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FolderPlus, Trash2, Sparkles, ExternalLink } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface SavedJobsScreenProps {
  navigate: (path: string) => void;
}

export function SavedJobsScreen({ navigate }: SavedJobsScreenProps) {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [activeCollectionId, setActiveCollectionId] = useState<string>('ALL');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery<any>({
    queryKey: ['saved'],
    queryFn: () => apiFetch('/saved'),
  });

  const saveUpdateMut = useMutation({
    mutationFn: (payload: { jobId: string; collectionId?: string | null; note?: string }) =>
      apiFetch('/saved', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['saved'] });
      notify('success', 'Saved job updated.');
    },
  });

  const removeMut = useMutation({
    mutationFn: (jobId: string) => apiFetch(`/saved/${jobId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['saved'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify('info', 'Removed from saved jobs.');
    },
  });

  const collectionMut = useMutation({
    mutationFn: (name: string) => apiFetch('/collections', { method: 'PUT', body: JSON.stringify({ name }) }),
    onSuccess: () => {
      setNewCollectionName('');
      void queryClient.invalidateQueries({ queryKey: ['saved'] });
      notify('success', 'Collection created.');
    },
  });

  const collections: any[] = data?.collections || [];
  const items: any[] = data?.items || [];
  const visibleItems =
    activeCollectionId === 'ALL'
      ? items
      : items.filter((it) => it.collectionId === activeCollectionId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-bold text-2xl text-slate-900">Saved Jobs &amp; Collections</h1>
        <p className="text-sm text-slate-600 mt-0.5">Organize target openings into collections and keep personal notes.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Collections */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-900">Collections</div>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setActiveCollectionId('ALL')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium ${
                activeCollectionId === 'ALL' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>All saved jobs</span>
              <span className="font-mono-tabular">{items.length}</span>
            </button>
            {collections.map((col) => {
              const count = items.filter((it) => it.collectionId === col.id).length;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => setActiveCollectionId(col.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium ${
                    activeCollectionId === col.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{col.name}</span>
                  <span className="font-mono-tabular">{count}</span>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newCollectionName.trim()) collectionMut.mutate(newCollectionName.trim());
            }}
            className="pt-3 border-t border-slate-200 flex gap-1.5"
          >
            <input
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              placeholder="New collection..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              aria-label="Create collection"
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs hover:bg-slate-800 shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </form>
        </aside>

        {/* Right: Saved List */}
        <div className="lg:col-span-9 space-y-3">
          {isLoading ? (
            <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ) : visibleItems.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <div className="font-display font-semibold text-base text-slate-900">No saved jobs here</div>
              <p className="text-xs text-slate-600">Bookmark openings from your Job Feed to review or optimize later.</p>
              <button
                type="button"
                onClick={() => navigate('/jobs')}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                Browse job feed
              </button>
            </div>
          ) : (
            visibleItems.map((job) => {
              const isClosed = job.status === 'closed';
              const noteValue = editingNotes[job.id] !== undefined ? editingNotes[job.id] : job.note || '';
              return (
                <div
                  key={job.id}
                  className={`border rounded-xl p-5 space-y-3 transition-colors ${
                    isClosed ? 'bg-slate-100 border-slate-200 opacity-75' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                        <span className="font-medium text-slate-700">{job.companyName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{job.location}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{job.matchScore}% match</span>
                        {isClosed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-red-700">No longer listed</span>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/jobs/${job.id}`)}
                        className="font-display font-semibold text-base text-slate-900 hover:underline mt-1 text-left"
                      >
                        {job.title}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label="Move to collection"
                        value={job.collectionId || ''}
                        onChange={(e) =>
                          saveUpdateMut.mutate({ jobId: job.id, collectionId: e.target.value || null })
                        }
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">No collection</option>
                        {collections.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      {!isClosed && (
                        <button
                          type="button"
                          onClick={() => navigate(`/jobs/${job.id}/ats`)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Optimize
                        </button>
                      )}

                      {job.sources?.[0]?.url && (
                        <a
                          href={job.sources[0].url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Open original listing"
                          className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => removeMut.mutate(job.id)}
                        aria-label="Remove saved job"
                        className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Note */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={noteValue}
                      onChange={(e) => setEditingNotes({ ...editingNotes, [job.id]: e.target.value })}
                      placeholder="Add personal note (e.g., referral contact, deadline)..."
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => saveUpdateMut.mutate({ jobId: job.id, note: noteValue })}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Save note
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
