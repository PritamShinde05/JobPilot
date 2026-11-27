import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, SlidersHorizontal, Plus, Bookmark, EyeOff, RefreshCw } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { FiltersDrawer, DEFAULT_FILTERS, type JobFilterState } from '../components/FiltersDrawer';
import { JobDetailPanel } from '../components/JobDetailPanel';
import type { Job } from '../types';

interface JobFeedScreenProps {
  navigate: (path: string) => void;
  selectedJobId?: string;
}

export function JobFeedScreen({ navigate, selectedJobId }: JobFeedScreenProps) {
  const { notify } = useAuth();
  const queryClient = useQueryClient();

  const urlParams = new URLSearchParams(window.location.search);
  const [searchText, setSearchText] = useState(urlParams.get('q') || '');
  const [sort, setSort] = useState(urlParams.get('sort') || 'best_match');
  const [filters, setFilters] = useState<JobFilterState>(() => ({
    ...DEFAULT_FILTERS,
    onlyNewToday: urlParams.get('newToday') === '1',
    minMatchScore: urlParams.get('minMatch') ? Number(urlParams.get('minMatch')) : undefined,
  }));

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(urlParams.get('import') === '1');
  const [activeJob, setActiveJob] = useState<Job | null>(null);
  const [allItems, setAllItems] = useState<Job[]>([]);
  const [cursor, setCursor] = useState<number>(0);
  const [nextCursor, setNextCursor] = useState<number | null>(null);

  // Manual Import modal state
  const [importMode, setImportMode] = useState<'url' | 'text'>('url');
  const [importUrl, setImportUrl] = useState('');
  const [importTitle, setImportTitle] = useState('');
  const [importCompany, setImportCompany] = useState('');
  const [importLocation, setImportLocation] = useState('Remote');
  const [importText, setImportText] = useState('');

  // Sync URL query params for bookmarkable views
  useEffect(() => {
    const params = new URLSearchParams();
    if (searchText) params.set('q', searchText);
    if (sort !== 'best_match') params.set('sort', sort);
    if (filters.onlyNewToday) params.set('newToday', '1');
    if (filters.minMatchScore) params.set('minMatch', String(filters.minMatchScore));
    const qs = params.toString();
    const target = selectedJobId ? `/jobs/${selectedJobId}` : `/jobs${qs ? `?${qs}` : ''}`;
    window.history.replaceState({}, '', target);
  }, [searchText, sort, filters, selectedJobId]);

  const { data: meData } = useQuery<any>({
    queryKey: ['me'],
    queryFn: () => apiFetch('/me'),
  });

  const { data, isLoading, isFetching } = useQuery<any>({
    queryKey: ['jobs', searchText, sort, filters, cursor],
    queryFn: () => {
      const qs = new URLSearchParams({
        q: searchText,
        sort,
        cursor: String(cursor),
        limit: '25',
        filters: JSON.stringify(filters),
      });
      return apiFetch(`/jobs?${qs.toString()}`);
    },
  });

  useEffect(() => {
    if (data?.items) {
      if (cursor === 0) {
        setAllItems(data.items);
      } else {
        setAllItems((prev) => {
          const existingIds = new Set(prev.map((j) => j.id));
          return [...prev, ...data.items.filter((j: Job) => !existingIds.has(j.id))];
        });
      }
      setNextCursor(data.nextCursor);
    }
  }, [data, cursor]);

  // Load direct job if selectedJobId is passed
  useEffect(() => {
    if (selectedJobId) {
      apiFetch<Job>(`/jobs/${selectedJobId}`)
        .then((j) => setActiveJob(j))
        .catch(() => setActiveJob(null));
    } else {
      setActiveJob(null);
    }
  }, [selectedJobId]);

  const saveMut = useMutation({
    mutationFn: ({ jobId, currentlySaved }: { jobId: string; currentlySaved: boolean }) =>
      currentlySaved
        ? apiFetch(`/saved/${jobId}`, { method: 'DELETE' })
        : apiFetch('/saved', { method: 'POST', body: JSON.stringify({ jobId }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['saved'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      if (activeJob) {
        apiFetch<Job>(`/jobs/${activeJob.id}`).then(setActiveJob).catch(() => {});
      }
      notify('success', 'Saved jobs updated.');
    },
  });

  const hideMut = useMutation({
    mutationFn: (jobId: string) => apiFetch(`/jobs/${jobId}/hide`, { method: 'POST' }),
    onSuccess: (_d, jobId) => {
      setAllItems((prev) => prev.filter((j) => j.id !== jobId));
      if (activeJob?.id === jobId) {
        setActiveJob(null);
        navigate('/jobs');
      }
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      notify('info', 'Job hidden from your feed.');
    },
  });

  const importMut = useMutation({
    mutationFn: () =>
      apiFetch('/jobs/import', {
        method: 'POST',
        body: JSON.stringify(
          importMode === 'url'
            ? { url: importUrl, title: importTitle, companyName: importCompany, location: importLocation }
            : { text: importText, title: importTitle, companyName: importCompany, location: importLocation }
        ),
      }),
    onSuccess: (res: any) => {
      setImportOpen(false);
      setImportUrl('');
      setImportText('');
      setImportTitle('');
      setImportCompany('');
      setCursor(0);
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify('success', 'Job imported and scored.');
      if (res.job?.id) {
        setActiveJob(res.job);
      }
    },
    onError: (err: any) => notify('error', err?.message || 'Import failed.'),
  });

  const syncAllMut = useMutation({
    mutationFn: () => apiFetch('/admin/ingestion/retry', { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: (res: any) => {
      setCursor(0);
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      notify('success', `Sync complete: ${res.totalInserted || 0} new job(s) added.`);
    },
    onError: (err: any) => notify('error', err?.message || 'Sync failed.'),
  });

  const handleSaveAsAlert = (f: JobFilterState) => {
    const encoded = encodeURIComponent(JSON.stringify(f));
    navigate(`/alerts?newFilters=${encoded}`);
  };

  return (
    <div className="space-y-5">
      {/* Top Working Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex-1 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => {
                setCursor(0);
                setSearchText(e.target.value);
              }}
              placeholder="Search by title, skill, or company..."
              aria-label="Search jobs"
              className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className="px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters</span>
            </button>

            <select
              aria-label="Sort jobs"
              value={sort}
              onChange={(e) => {
                setCursor(0);
                setSort(e.target.value);
              }}
              className="px-3 py-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700"
            >
              <option value="best_match">Best match</option>
              <option value="newest">Newest</option>
              <option value="salary_desc">Salary high to low</option>
              <option value="company_asc">Company name</option>
              <option value="skills_matched">Most skills matched</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-2.5 shrink-0">
          <span className="text-xs font-mono-tabular text-slate-500">
            {typeof data?.total === 'number' ? `${data.total} openings` : ''}
          </span>
          <button
            type="button"
            disabled={syncAllMut.isPending}
            onClick={() => syncAllMut.mutate()}
            className="px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncAllMut.isPending ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Import URL / JD</span>
          </button>
        </div>
      </div>

      {/* Main Split: List + Screen 7 Side Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className={`${activeJob ? 'hidden lg:block lg:col-span-5' : 'lg:col-span-12'} space-y-3`}>
          {isLoading && cursor === 0 ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : allItems.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <div className="font-display font-semibold text-base text-slate-900">No jobs match these criteria</div>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Sync your watched company feeds or paste a job URL or description directly to add openings.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => syncAllMut.mutate()}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                >
                  Sync watched companies
                </button>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Import job URL / JD
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {allItems.map((job) => {
                const isSelected = activeJob?.id === job.id;
                const isSaved = job.userState?.state === 'saved';
                return (
                  <div
                    key={job.id}
                    className={`p-4 transition-colors flex items-start justify-between gap-3 ${
                      isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveJob(job);
                        if (window.innerWidth < 1024) {
                          navigate(`/jobs/${job.id}`);
                        }
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-700 truncate">{job.companyName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{job.location}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize shrink-0">{job.workMode}</span>
                      </div>
                      <div className="font-display font-semibold text-sm text-slate-900 mt-1">{job.title}</div>
                      <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono-tabular font-semibold text-slate-900">{job.matchScore}% match</span>
                        {job.salaryMax && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              ${Math.round((job.salaryMin || job.salaryMax) / 1000)}k–${Math.round(job.salaryMax / 1000)}k
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{job.sources?.map((s) => s.source_name).join(', ') || 'Direct'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{new Date(job.postedAt).toLocaleDateString()}</span>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => saveMut.mutate({ jobId: job.id, currentlySaved: isSaved })}
                        aria-label={isSaved ? 'Remove from saved' : 'Save job'}
                        className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border transition-colors ${
                          isSaved
                            ? 'bg-sky-50 border-sky-200 text-sky-700'
                            : 'border-slate-200 text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        <Bookmark className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => hideMut.mutate(job.id)}
                        aria-label="Hide job"
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200"
                      >
                        <EyeOff className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {nextCursor !== null && (
                <div className="p-4 text-center">
                  <button
                    type="button"
                    disabled={isFetching}
                    onClick={() => setCursor(nextCursor)}
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {isFetching ? 'Loading...' : 'Load 25 more openings'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Screen 7 Detail Panel */}
        {activeJob && (
          <div className="lg:col-span-7 lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)]">
            <JobDetailPanel
              job={activeJob}
              userSkills={meData?.preferences?.skills || []}
              onClose={() => {
                setActiveJob(null);
                navigate('/jobs');
              }}
              onSave={(id) => saveMut.mutate({ jobId: id, currentlySaved: activeJob.userState?.state === 'saved' })}
              onHide={(id) => hideMut.mutate(id)}
              onOptimize={(job) => {
                if (job.optimization?.status === 'completed') {
                  navigate(`/optimizations/${job.optimization.id}/preview`);
                } else {
                  navigate(`/jobs/${job.id}/ats`);
                }
              }}
            />
          </div>
        )}
      </div>

      {/* Screen 6 Filters Drawer */}
      <FiltersDrawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        onApply={(next) => {
          setCursor(0);
          setFilters(next);
        }}
        onSaveAsAlert={handleSaveAsAlert}
        liveCount={data?.total}
      />

      {/* Manual URL / JD Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-lg text-slate-900">Import job listing</h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>

            <div className="flex gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setImportMode('url')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                  importMode === 'url' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Paste Job URL
              </button>
              <button
                type="button"
                onClick={() => setImportMode('text')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                  importMode === 'text' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Paste JD Text
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                importMut.mutate();
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Job title (optional for URL)</label>
                  <input
                    type="text"
                    required={importMode === 'text'}
                    value={importTitle}
                    onChange={(e) => setImportTitle(e.target.value)}
                    placeholder="Senior Java Engineer"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Company (optional for URL)</label>
                  <input
                    type="text"
                    required={importMode === 'text'}
                    value={importCompany}
                    onChange={(e) => setImportCompany(e.target.value)}
                    placeholder="Acme Corp"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {importMode === 'url' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Public job URL</label>
                  <input
                    type="url"
                    required
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder="https://boards.greenhouse.io/company/jobs/12345"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                    <input
                      type="text"
                      value={importLocation}
                      onChange={(e) => setImportLocation(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full job description text</label>
                    <textarea
                      rows={6}
                      required
                      value={importText}
                      onChange={(e) => setImportText(e.target.value)}
                      placeholder="Paste the complete job description here..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={importMut.isPending}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                >
                  {importMut.isPending ? 'Importing...' : 'Import & Analyze'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
