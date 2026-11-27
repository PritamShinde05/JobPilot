import React, { useState, useEffect } from 'react';
import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react';
import { apiFetch, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface OnboardingPreferencesScreenProps {
  navigate: (path: string) => void;
}

const ROLE_PRESETS = [
  'Backend Engineer',
  'Full-Stack Engineer',
  'Frontend Engineer',
  'Java Spring Boot Developer',
  'Platform / DevOps Engineer',
  'Data Engineer',
  'ML / AI Engineer',
  'Product Manager',
];

const COMPANY_TYPES = [
  { id: 'big_tech', label: 'Big Tech' },
  { id: 'mnc', label: 'MNC' },
  { id: 'product', label: 'Product' },
  { id: 'startup', label: 'Startup' },
  { id: 'services', label: 'Services' },
];

export function OnboardingPreferencesScreen({ navigate }: OnboardingPreferencesScreenProps) {
  const { user, setSession, notify } = useAuth();
  const [step, setStep] = useState<number>(user ? 2 : 1);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Step 1: Account
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [password, setPassword] = useState('');

  // Step 2: Targets
  const [roles, setRoles] = useState<string[]>(['Backend Engineer']);
  const [customRole, setCustomRole] = useState('');
  const [seniority, setSeniority] = useState('Mid-Senior');
  const [expYears, setExpYears] = useState(3);
  const [skillsInput, setSkillsInput] = useState('Java, Spring Boot, React, TypeScript, MySQL, Docker');

  // Step 3: Constraints
  const [locationsInput, setLocationsInput] = useState('Remote, Bengaluru, San Francisco');
  const [workMode, setWorkMode] = useState('any');
  const [salaryMin, setSalaryMin] = useState(90000);
  const [noticePeriod, setNoticePeriod] = useState('30 days');
  const [companyTypes, setCompanyTypes] = useState<string[]>(['product', 'big_tech', 'startup']);

  useEffect(() => {
    if (user) {
      setStep((s) => (s === 1 ? 2 : s));
      apiFetch('/me')
        .then((me) => {
          if (me.preferences) {
            if (me.preferences.roles?.length) setRoles(me.preferences.roles);
            if (me.preferences.seniority) setSeniority(me.preferences.seniority);
            if (typeof me.preferences.expYears === 'number') setExpYears(me.preferences.expYears);
            if (me.preferences.skills?.length) setSkillsInput(me.preferences.skills.join(', '));
            if (me.preferences.locations?.length) setLocationsInput(me.preferences.locations.join(', '));
            if (me.preferences.workMode) setWorkMode(me.preferences.workMode);
            if (me.preferences.salaryMin) setSalaryMin(me.preferences.salaryMin);
            if (me.preferences.noticePeriod) setNoticePeriod(me.preferences.noticePeriod);
            if (me.preferences.companyTypes?.length) setCompanyTypes(me.preferences.companyTypes);
          }
        })
        .catch(() => {});
    }
  }, [user]);

  const toggleRole = (role: string) => {
    setRoles((prev) => (prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]));
  };

  const addCustomRole = () => {
    const trimmed = customRole.trim();
    if (trimmed && !roles.includes(trimmed)) {
      setRoles((prev) => [...prev, trimmed]);
      setCustomRole('');
    }
  };

  const toggleCompanyType = (id: string) => {
    setCompanyTypes((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));
  };

  const savePreferencesPayload = async () => {
    const skills = skillsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const locations = locationsInput
      .split(',')
      .map((l) => l.trim())
      .filter(Boolean);

    await apiFetch('/me/preferences', {
      method: 'PUT',
      body: JSON.stringify({
        roles,
        seniority,
        expYears: Number(expYears),
        skills,
        locations,
        workMode,
        salaryMin: Number(salaryMin),
        noticePeriod,
        companyTypes,
      }),
    });
  };

  const handleNext = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (step === 1 && !user) {
        const res = await apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        });
        setSession(res.accessToken, res.user);
        setStep(2);
      } else if (step === 2) {
        await savePreferencesPayload();
        setStep(3);
      } else if (step === 3) {
        await savePreferencesPayload();
        notify('success', 'Job preferences saved.');
        navigate('/onboarding/resume');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save step. Please check your entries.');
    } finally {
      setSaving(false);
    }
  };

  const handleBack = async () => {
    setError(null);
    if (step > 1) {
      if (user) {
        try {
          await savePreferencesPayload();
        } catch {
          // Non-blocking save on back
        }
      }
      setStep(step - 1);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(user ? '/dashboard' : '/')}
            className="font-display font-bold text-lg text-slate-900"
          >
            JobPilot
          </button>
          <div className="text-xs font-mono-tabular text-slate-500">Step {step} of 3</div>
        </div>
      </header>

      <main className="flex-1 px-4 py-10">
        <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
          {/* Progress Bar */}
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-6">
            <div
              className="h-full bg-slate-900 transition-all duration-200"
              style={{ width: `${(step / 3) * 100}%` }}
            />
          </div>

          <h1 className="font-display font-bold text-2xl text-slate-900">
            {step === 1 && 'Create your JobPilot account'}
            {step === 2 && 'Define your target roles & skills'}
            {step === 3 && 'Set location, work mode & salary constraints'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {step === 1 && 'Your credentials stay private and isolate all job feeds, resumes, and applications.'}
            {step === 2 && 'Used to rank matches on your Dashboard and initialize default feed filters.'}
            {step === 3 && 'Fine-tune how openings are scored and filtered for your daily loop.'}
          </p>

          {error && (
            <div role="alert" className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleNext} className="mt-6 space-y-5">
            {step === 1 && (
              <>
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Full name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Pritam Shinde"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Email address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>
                <div>
                  <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Password (minimum 8 characters)
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Choose a strong password"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-2">Target job roles</label>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {ROLE_PRESETS.map((r) => {
                      const active = roles.includes(r);
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => toggleRole(r)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {r}
                        </button>
                      );
                    })}
                    {roles
                      .filter((r) => !ROLE_PRESETS.includes(r))
                      .map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => toggleRole(r)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white border border-slate-900 flex items-center gap-1"
                        >
                          <span>{r}</span>
                          <X className="w-3 h-3" />
                        </button>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customRole}
                      onChange={(e) => setCustomRole(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomRole();
                        }
                      }}
                      placeholder="Add custom role (e.g., Distributed Systems Engineer)"
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={addCustomRole}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="pref-seniority" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Seniority level
                    </label>
                    <select
                      id="pref-seniority"
                      value={seniority}
                      onChange={(e) => setSeniority(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Entry / Junior">Entry / Junior</option>
                      <option value="Mid-Level">Mid-Level</option>
                      <option value="Mid-Senior">Mid-Senior</option>
                      <option value="Senior">Senior</option>
                      <option value="Staff / Principal">Staff / Principal</option>
                      <option value="Lead / Manager">Lead / Manager</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pref-exp" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Years of experience
                    </label>
                    <input
                      id="pref-exp"
                      type="number"
                      min={0}
                      max={40}
                      value={expYears}
                      onChange={(e) => setExpYears(Number(e.target.value))}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="pref-skills" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Core technical skills (comma-separated)
                  </label>
                  <textarea
                    id="pref-skills"
                    rows={3}
                    value={skillsInput}
                    onChange={(e) => setSkillsInput(e.target.value)}
                    placeholder="Java, Spring Boot, TypeScript, React, MySQL, Redis, Docker"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div>
                  <label htmlFor="pref-loc" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Preferred locations (comma-separated)
                  </label>
                  <input
                    id="pref-loc"
                    type="text"
                    value={locationsInput}
                    onChange={(e) => setLocationsInput(e.target.value)}
                    placeholder="Remote, Bengaluru, New York, London"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="pref-workmode" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Work mode
                    </label>
                    <select
                      id="pref-workmode"
                      value={workMode}
                      onChange={(e) => setWorkMode(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="any">Any (Remote / Hybrid / Onsite)</option>
                      <option value="remote">Remote only</option>
                      <option value="hybrid">Hybrid</option>
                      <option value="onsite">On-site</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pref-salary" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Minimum annual salary ($)
                    </label>
                    <input
                      id="pref-salary"
                      type="number"
                      min={0}
                      step={5000}
                      value={salaryMin}
                      onChange={(e) => setSalaryMin(Number(e.target.value))}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="pref-notice" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Notice period
                    </label>
                    <input
                      id="pref-notice"
                      type="text"
                      value={noticePeriod}
                      onChange={(e) => setNoticePeriod(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-2">Company types</label>
                  <div className="flex flex-wrap gap-2">
                    {COMPANY_TYPES.map((ct) => {
                      const active = companyTypes.includes(ct.id);
                      return (
                        <button
                          key={ct.id}
                          type="button"
                          onClick={() => toggleCompanyType(ct.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {ct.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {step > 1 && !(step === 2 && user) && (
                  <button
                    type="button"
                    onClick={() => void handleBack()}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back
                  </button>
                )}
                {step === 3 && (
                  <button
                    type="button"
                    onClick={() => navigate('/onboarding/resume')}
                    className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline"
                  >
                    Skip for now
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 flex items-center gap-2"
              >
                <span>{saving ? 'Saving...' : step === 3 ? 'Finish & Upload Resume' : 'Continue'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
