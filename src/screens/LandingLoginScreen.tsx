import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Lock, Mail } from 'lucide-react';
import { apiFetch, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface LandingLoginScreenProps {
  navigate: (path: string) => void;
}

export function LandingLoginScreen({ navigate }: LandingLoginScreenProps) {
  const { setSession, notify } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const initialResetToken = new URLSearchParams(window.location.search).get('token') || '';
  const [forgotOpen, setForgotOpen] = useState(Boolean(initialResetToken));
  const [forgotMode, setForgotMode] = useState<'request' | 'confirm'>(initialResetToken ? 'confirm' : 'request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [newPassword, setNewPassword] = useState('');
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setSession(data.accessToken, data.user);
      notify('success', `Welcome back, ${data.user.name}`);
      navigate(data.user.onboardingDone ? '/dashboard' : '/onboarding/preferences');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to sign in right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMsg(null);
    setForgotBusy(true);
    try {
      if (forgotMode === 'request') {
        const res = await apiFetch('/auth/forgot', {
          method: 'POST',
          body: JSON.stringify({ email: forgotEmail }),
        });
        setForgotMsg(res.message);
      } else {
        const res = await apiFetch('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, newPassword }),
        });
        setForgotMsg(res.message);
        setResetToken('');
        setNewPassword('');
        notify('success', 'Password updated. You can sign in now.');
        setForgotOpen(false);
        if (window.location.pathname === '/reset-password') {
          navigate('/login');
        }
      }
    } catch (err: any) {
      setForgotMsg(err?.message || 'Could not process password reset.');
    } finally {
      setForgotBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="font-display font-bold text-xl tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            JobPilot
          </button>
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/onboarding/preferences')}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Create account
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center px-4 sm:px-6 py-12">
        <div className="max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Left: Product value proposition & 3-step workflow */}
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-4">
              <h1 className="font-display font-bold text-3xl sm:text-5xl tracking-tight text-slate-900 text-balance leading-[1.12]">
                One clean job feed. Truthful AI resume tailoring.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
                JobPilot aggregates verified openings from company career feeds and job boards into a single sortable list,
                computes an explainable ATS match estimate, and tailors your resume without ever inventing experience.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="text-xs font-mono-tabular font-semibold text-sky-700">01. Find jobs</div>
                <div className="font-display font-semibold text-sm text-slate-900">Sanctioned feeds</div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Pull directly from Greenhouse, Lever, Ashby, SmartRecruiters, or paste any job link.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="text-xs font-mono-tabular font-semibold text-sky-700">02. Tailor resume</div>
                <div className="font-display font-semibold text-sm text-slate-900">Transparent ATS score</div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Review word-level diffs, reach the 80% estimate honestly, and export text-based PDF or DOCX.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="text-xs font-mono-tabular font-semibold text-sky-700">03. Apply &amp; track</div>
                <div className="font-display font-semibold text-sm text-slate-900">Full pipeline tracker</div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Open the original listing to apply, confirm submission, and manage interviews in Kanban view.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                No fabricated skills or employers
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Direct apply links to original listings
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Private resume storage
              </span>
            </div>
          </div>

          {/* Right: Login Card */}
          <div className="lg:col-span-5">
            <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
              <h2 className="font-display font-semibold text-xl text-slate-900">Sign in to JobPilot</h2>
              <p className="text-xs text-slate-500 mt-1">Access your personal job feed, saved resumes, and tracker.</p>

              {error && (
                <div
                  role="alert"
                  className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(email);
                        setForgotOpen(true);
                      }}
                      className="text-xs font-medium text-sky-700 hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600">New to JobPilot?</span>
                <button
                  type="button"
                  onClick={() => navigate('/onboarding/preferences')}
                  className="font-semibold text-sky-700 hover:underline"
                >
                  Create account &amp; set preferences
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div>&copy; {new Date().getFullYear()} JobPilot. All rights reserved.</div>
          <a href="mailto:support@jobpilot.local" className="hover:text-slate-900">
            support@jobpilot.local
          </a>
        </div>
      </footer>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl">
            <h3 className="font-display font-semibold text-lg text-slate-900">Reset password</h3>
            <p className="text-xs text-slate-600 mt-1">
              {forgotMode === 'request'
                ? 'Enter your account email to receive a single-use password reset link when SMTP email delivery is enabled.'
                : 'Paste your single-use reset token from your email and choose a new password.'}
            </p>
            <form onSubmit={handleForgot} className="mt-4 space-y-3">
              {forgotMode === 'request' ? (
                <div>
                  <label htmlFor="forgot-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Account email
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="reset-token" className="block text-xs font-medium text-slate-700 mb-1">
                      Reset token
                    </label>
                    <input
                      id="reset-token"
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste reset token"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="forgot-new-pw" className="block text-xs font-medium text-slate-700 mb-1">
                      New password (min 8 characters)
                    </label>
                    <input
                      id="forgot-new-pw"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}

              {forgotMsg && (
                <div className="p-2.5 rounded-lg bg-slate-100 text-xs text-slate-800">{forgotMsg}</div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setForgotMsg(null);
                    setForgotMode((m) => (m === 'request' ? 'confirm' : 'request'));
                  }}
                  className="text-xs font-medium text-sky-700 hover:underline"
                >
                  {forgotMode === 'request' ? 'Have a reset token?' : 'Request a reset link'}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setForgotOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={forgotBusy}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                  >
                    {forgotMode === 'request' ? 'Send reset link' : 'Set new password'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
