import { useState, useEffect, useCallback } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/AppLayout';
import { LandingLoginScreen } from './screens/LandingLoginScreen';
import { OnboardingPreferencesScreen } from './screens/OnboardingPreferencesScreen';
import { ResumeUploadScreen } from './screens/ResumeUploadScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { JobFeedScreen } from './screens/JobFeedScreen';
import { AtsAnalysisScreen } from './screens/AtsAnalysisScreen';
import { AiEditReviewScreen } from './screens/AiEditReviewScreen';
import { ResumePreviewScreen } from './screens/ResumePreviewScreen';
import { ApplyRedirectScreen } from './screens/ApplyRedirectScreen';
import { SavedJobsScreen } from './screens/SavedJobsScreen';
import { ApplicationsTrackerScreen } from './screens/ApplicationsTrackerScreen';
import { CompaniesSourcesScreen } from './screens/CompaniesSourcesScreen';
import { AlertsNotificationsScreen } from './screens/AlertsNotificationsScreen';
import { ResumeLibraryScreen } from './screens/ResumeLibraryScreen';
import { SettingsHealthScreen } from './screens/SettingsHealthScreen';
import { NotFoundScreen } from './screens/NotFoundScreen';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

function RouterRoot() {
  const { user, loading } = useAuth();
  const [locationPath, setLocationPath] = useState<string>(() => window.location.pathname + window.location.search);

  useEffect(() => {
    const onPop = () => setLocationPath(window.location.pathname + window.location.search);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, '', to);
    setLocationPath(to);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    const p = locationPath.split('?')[0];
    const titles: Array<[RegExp, string]> = [
      [/^\/$/, 'JobPilot — Personal Job Aggregator & AI Resume Optimizer'],
      [/^\/(login|reset-password)$/, 'Sign In — JobPilot'],
      [/^\/(register|onboarding\/preferences)$/, 'Job Preferences — JobPilot'],
      [/^\/onboarding\/resume$/, 'Master Resume Upload — JobPilot'],
      [/^\/resumes\/replace-master$/, 'Replace Master Resume — JobPilot'],
      [/^\/dashboard$/, 'Dashboard — JobPilot'],
      [/^\/jobs$/, 'Job Feed — JobPilot'],
      [/^\/jobs\/[^/]+\/ats$/, 'ATS Analysis — JobPilot'],
      [/^\/jobs\/[^/]+\/apply$/, 'Apply & Confirm — JobPilot'],
      [/^\/jobs\/[^/]+$/, 'Job Details — JobPilot'],
      [/^\/optimizations\/[^/]+\/edit$/, 'AI Edit & Diff Review — JobPilot'],
      [/^\/optimizations\/[^/]+\/preview$/, 'Resume Preview & Export — JobPilot'],
      [/^\/saved$/, 'Saved Jobs — JobPilot'],
      [/^\/tracker$/, 'Applications Tracker — JobPilot'],
      [/^\/sources$/, 'Companies & Sources — JobPilot'],
      [/^\/alerts$/, 'Alerts & Notifications — JobPilot'],
      [/^\/resumes$/, 'Resume Library — JobPilot'],
      [/^\/settings$/, 'Settings & Health — JobPilot'],
    ];
    const matched = titles.find(([re]) => re.test(p));
    document.title = matched ? matched[1] : 'JobPilot';
  }, [locationPath]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-xs font-medium text-slate-500">Loading JobPilot...</div>
      </div>
    );
  }

  const pathname = locationPath.split('?')[0];

  // Unauthenticated routes
  if (!user) {
    if (pathname === '/onboarding/preferences' || pathname === '/register') {
      return <OnboardingPreferencesScreen navigate={navigate} />;
    }
    if (pathname === '/' || pathname === '/login') {
      return <LandingLoginScreen navigate={navigate} />;
    }
    return <LandingLoginScreen navigate={navigate} />;
  }

  // Onboarding routes
  if (pathname === '/' || pathname === '/login') {
    if (user.onboardingDone) {
      return (
        <AppLayout currentPath="/dashboard" navigate={navigate} title="Dashboard">
          <DashboardScreen navigate={navigate} />
        </AppLayout>
      );
    }
    return <OnboardingPreferencesScreen navigate={navigate} />;
  }

  if (pathname === '/onboarding/preferences') {
    return <OnboardingPreferencesScreen navigate={navigate} />;
  }

  if (pathname === '/onboarding/resume') {
    return <ResumeUploadScreen navigate={navigate} />;
  }

  if (pathname === '/resumes/replace-master') {
    return <ResumeUploadScreen navigate={navigate} isReplacingMaster />;
  }

  // Authenticated App Shell routes
  if (pathname === '/dashboard') {
    return (
      <AppLayout currentPath={pathname} navigate={navigate} title="Dashboard">
        <DashboardScreen navigate={navigate} />
      </AppLayout>
    );
  }

  if (pathname === '/jobs') {
    return (
      <AppLayout currentPath={pathname} navigate={navigate} title="Job Feed">
        <JobFeedScreen navigate={navigate} />
      </AppLayout>
    );
  }

  const jobAtsMatch = pathname.match(/^\/jobs\/([^/]+)\/ats$/);
  if (jobAtsMatch) {
    return (
      <AppLayout currentPath={pathname} navigate={navigate} title="ATS Analysis">
        <AtsAnalysisScreen jobId={jobAtsMatch[1]} navigate={navigate} />
      </AppLayout>
    );
  }

  const jobApplyMatch = pathname.match(/^\/jobs\/([^/]+)\/apply$/);
  if (jobApplyMatch) {
    return (
      <AppLayout currentPath={pathname} navigate={navigate} title="Apply & Confirm">
        <ApplyRedirectScreen jobId={jobApplyMatch[1]} navigate={navigate} />
      </AppLayout>
    );
  }

  const jobDetailMatch = pathname.match(/^\/jobs\/([^/]+)$/);
  if (jobDetailMatch) {
    return (
      <AppLayout currentPath="/jobs" navigate={navigate} title="Job Details">
        <JobFeedScreen navigate={navigate} selectedJobId={jobDetailMatch[1]} />
      </AppLayout>
    );
  }

  const optEditMatch = pathname.match(/^\/optimizations\/([^/]+)\/edit$/);
  if (optEditMatch) {
    return (
      <AppLayout currentPath="/jobs" navigate={navigate} title="AI Edit & Diff Review">
        <AiEditReviewScreen optimizationId={optEditMatch[1]} navigate={navigate} />
      </AppLayout>
    );
  }

  const optPreviewMatch = pathname.match(/^\/optimizations\/([^/]+)\/preview$/);
  if (optPreviewMatch) {
    return (
      <AppLayout currentPath="/jobs" navigate={navigate} title="Resume Preview & Export">
        <ResumePreviewScreen optimizationId={optPreviewMatch[1]} navigate={navigate} />
      </AppLayout>
    );
  }

  if (pathname === '/saved') {
    return (
      <AppLayout currentPath={pathname} navigate={navigate} title="Saved Jobs">
        <SavedJobsScreen navigate={navigate} />
      </AppLayout>
    );
  }

  if (pathname === '/tracker') {
    return (
      <AppLayout currentPath={pathname} navigate={navigate} title="Applications Tracker">
        <ApplicationsTrackerScreen navigate={navigate} />
      </AppLayout>
    );
  }

  if (pathname === '/sources') {
    return (
      <AppLayout currentPath={pathname} navigate={navigate} title="Companies & Sources">
        <CompaniesSourcesScreen navigate={navigate} />
      </AppLayout>
    );
  }

  if (pathname === '/alerts') {
    return (
      <AppLayout currentPath={pathname} navigate={navigate} title="Alerts & Notifications">
        <AlertsNotificationsScreen navigate={navigate} />
      </AppLayout>
    );
  }

  if (pathname === '/resumes') {
    return (
      <AppLayout currentPath={pathname} navigate={navigate} title="Resume Library">
        <ResumeLibraryScreen navigate={navigate} />
      </AppLayout>
    );
  }

  if (pathname === '/settings') {
    return (
      <AppLayout currentPath={pathname} navigate={navigate} title="Settings & Ingestion Health">
        <SettingsHealthScreen navigate={navigate} />
      </AppLayout>
    );
  }

  return (
    <AppLayout currentPath={pathname} navigate={navigate} title="Page Not Found">
      <NotFoundScreen navigate={navigate} isAuthed />
    </AppLayout>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterRoot />
      </AuthProvider>
    </QueryClientProvider>
  );
}
