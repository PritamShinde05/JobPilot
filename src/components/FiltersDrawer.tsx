import { useState, useEffect } from 'react';
import { X, RotateCcw, BellPlus, BookmarkPlus } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';

export interface JobFilterState {
  titleKeywords: string;
  includeSkills: string[];
  excludeSkills: string[];
  companyTypes: string[];
  excludeCompanies: string[];
  location: string;
  workModes: string[];
  salaryMin: number;
  freshnessDays: number;
  hideApplied: boolean;
  hideHidden: boolean;
  onlySaved: boolean;
  onlyUnseen: boolean;
  onlyNewToday?: boolean;
  minMatchScore?: number;
}

export const DEFAULT_FILTERS: JobFilterState = {
  titleKeywords: '',
  includeSkills: [],
  excludeSkills: [],
  companyTypes: [],
  excludeCompanies: [],
  location: '',
  workModes: [],
  salaryMin: 0,
  freshnessDays: 0,
  hideApplied: false,
  hideHidden: true,
  onlySaved: false,
  onlyUnseen: false,
};

interface FiltersDrawerProps {
  open: boolean;
  onClose: () => void;
  filters: JobFilterState;
  onApply: (next: JobFilterState) => void;
  onSaveAsAlert: (filters: JobFilterState) => void;
  liveCount?: number;
}

export function FiltersDrawer({ open, onClose, filters, onApply, onSaveAsAlert, liveCount }: FiltersDrawerProps) {
  const { notify } = useAuth();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<JobFilterState>(filters);
  const [includeText, setIncludeText] = useState(filters.includeSkills.join(', '));
  const [excludeText, setExcludeText] = useState(filters.excludeSkills.join(', '));
  const [excludeCompText, setExcludeCompText] = useState(filters.excludeCompanies.join(', '));
  const [presetName, setPresetName] = useState('');

  useEffect(() => {
    setDraft(filters);
    setIncludeText(filters.includeSkills.join(', '));
    setExcludeText(filters.excludeSkills.join(', '));
    setExcludeCompText(filters.excludeCompanies.join(', '));
  }, [filters, open]);

  const { data: presets = [] } = useQuery<any[]>({
    queryKey: ['filter-presets'],
    queryFn: () => apiFetch('/filters/presets'),
    enabled: open,
  });

  const savePresetMut = useMutation({
    mutationFn: (payload: { name: string; filters: JobFilterState }) =>
      apiFetch('/filters/presets', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setPresetName('');
      void queryClient.invalidateQueries({ queryKey: ['filter-presets'] });
      notify('success', 'Filter preset saved.');
    },
  });

  if (!open) return null;

  const buildNormalized = (): JobFilterState => ({
    ...draft,
    includeSkills: includeText.split(',').map((s) => s.trim()).filter(Boolean),
    excludeSkills: excludeText.split(',').map((s) => s.trim()).filter(Boolean),
    excludeCompanies: excludeCompText.split(',').map((s) => s.trim()).filter(Boolean),
  });

  const toggleArr = (key: 'companyTypes' | 'workModes', val: string) => {
    setDraft((prev) => ({
      ...prev,
      [key]: prev[key].includes(val) ? prev[key].filter((x) => x !== val) : [...prev[key], val],
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-slate-900/35" onClick={onClose} />
      <aside
        aria-label="Job filters"
        className="relative z-10 w-full max-w-md bg-white h-full flex flex-col shadow-xl border-l border-slate-200"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display font-semibold text-base text-slate-900">Filters &amp; Presets</h2>
            <p className="text-xs text-slate-500">Narrow your feed and save reusable alerts</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Saved Presets */}
          {presets.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">Saved presets</div>
              <div className="flex flex-wrap gap-2">
                {presets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onApply({ ...DEFAULT_FILTERS, ...p.filters });
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Role & Skills */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-200 pb-1.5">Role &amp; Skills</h3>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Title keywords</label>
              <input
                type="text"
                value={draft.titleKeywords}
                onChange={(e) => setDraft({ ...draft, titleKeywords: e.target.value })}
                placeholder="e.g., Backend, Staff, Java"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Include skills (comma-separated)</label>
              <input
                type="text"
                value={includeText}
                onChange={(e) => setIncludeText(e.target.value)}
                placeholder="Java, Spring Boot, Kubernetes"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Exclude skills (comma-separated)</label>
              <input
                type="text"
                value={excludeText}
                onChange={(e) => setExcludeText(e.target.value)}
                placeholder="PHP, WordPress"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Company */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-200 pb-1.5">Company</h3>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'big_tech', label: 'Big Tech' },
                { id: 'mnc', label: 'MNC' },
                { id: 'product', label: 'Product' },
                { id: 'startup', label: 'Startup' },
                { id: 'services', label: 'Services' },
              ].map((ct) => {
                const active = draft.companyTypes.includes(ct.id);
                return (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => toggleArr('companyTypes', ct.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                      active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {ct.label}
                  </button>
                );
              })}
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Exclude companies</label>
              <input
                type="text"
                value={excludeCompText}
                onChange={(e) => setExcludeCompText(e.target.value)}
                placeholder="Company names to exclude"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Location & Work Mode */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-200 pb-1.5">Location &amp; Work Mode</h3>
            <input
              type="text"
              value={draft.location}
              onChange={(e) => setDraft({ ...draft, location: e.target.value })}
              placeholder="City, state, or country"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'remote', label: 'Remote' },
                { id: 'hybrid', label: 'Hybrid' },
                { id: 'onsite', label: 'On-site' },
              ].map((wm) => {
                const active = draft.workModes.includes(wm.id);
                return (
                  <button
                    key={wm.id}
                    type="button"
                    onClick={() => toggleArr('workModes', wm.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                      active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {wm.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pay & Freshness */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Min salary ($)</label>
              <input
                type="number"
                step={5000}
                min={0}
                value={draft.salaryMin}
                onChange={(e) => setDraft({ ...draft, salaryMin: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Freshness</label>
              <select
                value={draft.freshnessDays}
                onChange={(e) => setDraft({ ...draft, freshnessDays: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value={0}>Any time</option>
                <option value={1}>Last 24 hours</option>
                <option value={3}>Last 3 days</option>
                <option value={7}>Last 7 days</option>
                <option value={30}>Last 30 days</option>
              </select>
            </div>
          </div>

          {/* Status */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-200 pb-1.5">Status</h3>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={draft.hideApplied}
                onChange={(e) => setDraft({ ...draft, hideApplied: e.target.checked })}
              />
              Hide already applied jobs
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={draft.onlySaved}
                onChange={(e) => setDraft({ ...draft, onlySaved: e.target.checked })}
              />
              Only saved jobs
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={draft.onlyUnseen}
                onChange={(e) => setDraft({ ...draft, onlyUnseen: e.target.checked })}
              />
              Only unseen jobs
            </label>
          </div>

          {/* Save Preset */}
          <div className="pt-2 border-t border-slate-200 space-y-2">
            <label className="block text-xs font-medium text-slate-700">Save current filters as preset</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="e.g., Remote Java 5+ yrs"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                disabled={!presetName.trim() || savePresetMut.isPending}
                onClick={() => savePresetMut.mutate({ name: presetName.trim(), filters: buildNormalized() })}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1 disabled:opacity-40"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                Save
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(DEFAULT_FILTERS);
                onApply(DEFAULT_FILTERS);
                onClose();
              }}
              className="px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={() => onSaveAsAlert(buildNormalized())}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1"
            >
              <BellPlus className="w-3.5 h-3.5" />
              Save as alert
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              onApply(buildNormalized());
              onClose();
            }}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
          >
            Apply filters{typeof liveCount === 'number' ? ` (${liveCount})` : ''}
          </button>
        </div>
      </aside>
    </div>
  );
}
