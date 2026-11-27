import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, ArrowRight, Plus, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { Job } from '../types';

interface DashboardScreenProps {
  navigate: (path: string) => void;
}

export function DashboardScreen({ navigate }: DashboardScreenProps) {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [syncing, setSyncing] = useState(false);

  const { data, isLoading } = useQuery<any>({
    queryKey: ['dashboard-summary'],
    queryFn: () => apiFetch('/dashboard/summary'),
  });

  const syncWatchedMut = useMutation({
    mutationFn: () => apiFetch('/admin/ingestion/retry', { method: 'POST', body: JSON.stringify({}) }),
    onMutate: () => setSyncing(true),
    onSuccess: (res: any) => {
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      notify('success', `Synced ${res.syncedSources || 0} connector(s), added ${res.totalInserted || 0} new opening(s).`);
    },
    onError: (err: any) => notify('error', err?.message || 'Sync failed.'),
    onSettled: () => setSyncing(false),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  const counters = data?.counters || { newToday: 0, matchingPreferences: 0, savedJobs: 0, applicationsInProgress: 0 };
  const bestMatches: Job[] = data?.bestMatches || [];
  const watchedFresh: Job[] = data?.watchedFresh || [];
  const sources: any[] = data?.sources || [];

  const atsSources = sources.filter((s) => s.route === 'ats');
  const okCount = atsSources.filter((s) => s.status === 'ok').length;
  const issueSources = atsSources.filter((s) => s.status !== 'ok');

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Your daily overview of new openings, preference matches, and pipeline progress.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Source Health Chip linking to Screen 17 */}
          <button
            type="button"
            onClick={() => navigate('/settings?tab=health')}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
          >
            {issueSources.length > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            )}
            <span>
              {okCount}/{atsSources.length} ATS feeds healthy
              {issueSources.length > 0 ? ` · ${issueSources[0].name} ${issueSources[0].status}` : ''}
            </span>
          </button>

          <button
            type="button"
            disabled={syncing}
            onClick={() => syncWatchedMut.mutate()}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing feeds...' : 'Sync watched companies'}</span>
          </button>
        </div>
      </div>

      {/* Prompt if master resume missing */}
      {!data?.hasMasterResume && (
        <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-sky-950">
            <span className="font-semibold">Master resume required for ATS scoring:</span> Upload and confirm your master
            resume so JobPilot can calculate ATS match breakdowns and optimize applications.
          </div>
          <button
            type="button"
            onClick={() => navigate('/onboarding/resume')}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Upload master resume
          </button>
        </div>
      )}

      {/* Top Strip of 4 Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => navigate('/jobs?newToday=1')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-400 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">New jobs today</div>
          <div className="font-mono-tabular font-bold text-3xl text-slate-900 mt-1">{counters.newToday}</div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/jobs?minMatch=65')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-400 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Matching preferences</div>
          <div className="font-mono-tabular font-bold text-3xl text-slate-900 mt-1">{counters.matchingPreferences}</div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/saved')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-400 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Saved jobs</div>
          <div className="font-mono-tabular font-bold text-3xl text-slate-900 mt-1">{counters.savedJobs}</div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/tracker')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-400 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Applications in progress</div>
          <div className="font-mono-tabular font-bold text-3xl text-slate-900 mt-1">{counters.applicationsInProgress}</div>
        </button>
      </div>

      {/* Best Matches For You (6 job cards) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-semibold text-lg text-slate-900">Best matches for you</h2>
          <button
            type="button"
            onClick={() => navigate('/jobs')}
            className="text-xs font-medium text-sky-700 hover:underline flex items-center gap-1"
          >
            <span>View all</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {bestMatches.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <div className="font-display font-semibold text-base text-slate-900">No openings ingested yet</div>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Sync your watched companies from public Greenhouse, Lever, and Ashby career feeds, or paste a job URL or JD manually.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <button
                type="button"
                disabled={syncing}
                onClick={() => syncWatchedMut.mutate()}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                {syncing ? 'Syncing...' : 'Sync watched companies'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/jobs?import=1')}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Import job URL / JD
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {bestMatches.map((job) => (
              <button
                key={job.id}
                type="button"
                onClick={() => navigate(`/jobs/${job.id}`)}
                className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-400 transition-colors flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700 truncate">{job.companyName}</span>
                    <span className="font-mono-tabular font-semibold text-slate-900 shrink-0">{job.matchScore}% match</span>
                  </div>
                  <h3 className="font-display font-semibold text-base text-slate-900 mt-1.5 line-clamp-2">
                    {job.title}
                  </h3>
                </div>
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{job.location}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{job.workMode}</span>
                  <span aria-hidden="true">·</span>
                  <span>{job.sources?.[0]?.source_name || 'Direct'}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Fresh from your watched companies */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-semibold text-lg text-slate-900">Fresh from your watched companies</h2>
          <button
            type="button"
            onClick={() => navigate('/sources')}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline"
          >
            Manage watched companies
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {watchedFresh.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No recent openings from watched companies yet. Click "Sync watched companies" above to fetch live feeds.
            </div>
          ) : (
            watchedFresh.map((job) => (
              <button
                key={job.id}
                type="button"
                onClick={() => navigate(`/jobs/${job.id}`)}
                className="w-full text-left px-5 py-3.5 hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm text-slate-900 truncate">{job.title}</div>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 mt-0.5">
                    <span className="text-slate-700 font-medium">{job.companyName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{job.location}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{job.workMode}</span>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs shrink-0">
                  <span className="font-mono-tabular text-slate-500">
                    {new Date(job.postedAt).toLocaleDateString()}
                  </span>
                  <span className="font-mono-tabular font-semibold text-slate-900">{job.matchScore}%</span>
                </div>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
