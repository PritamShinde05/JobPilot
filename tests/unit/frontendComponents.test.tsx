// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../../src/context/AuthContext';
import { LandingLoginScreen } from '../../src/screens/LandingLoginScreen';
import { NotFoundScreen } from '../../src/screens/NotFoundScreen';
import { JobDetailPanel } from '../../src/components/JobDetailPanel';
import { AlertsNotificationsScreen } from '../../src/screens/AlertsNotificationsScreen';
import type { Job } from '../../src/types';

function renderWithProviders(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>{ui}</AuthProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) {
        return new Response(JSON.stringify({ message: 'No session' }), { status: 401 });
      }
      if (url.includes('/alerts')) {
        return new Response(
          JSON.stringify([
            {
              id: 'alert-1',
              name: 'Backend Java Alert',
              frequency: 'daily',
              channel: 'in_app',
              filters: { q: 'Java', workMode: 'remote' },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/notifications')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
    })
  );
});

describe('Frontend React Components (RTL)', () => {
  it('renders LandingLoginScreen and handles token-based forgot password modal toggle', async () => {
    const navigate = vi.fn();
    renderWithProviders(<LandingLoginScreen navigate={navigate} />);

    expect(screen.getByText(/One clean job feed/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }));
    expect(await screen.findByText(/Reset password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send reset link/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Have a reset token\?/i }));
    expect(screen.getByLabelText(/Reset token/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Set new password/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));

    fireEvent.click(screen.getByRole('button', { name: /Create account & set preferences/i }));
    expect(navigate).toHaveBeenCalledWith('/onboarding/preferences');
  });

  it('renders JobDetailPanel with preference score, external listing link, and action callbacks', () => {
    const onSave = vi.fn();
    const onHide = vi.fn();
    const onOptimize = vi.fn();

    const job: Job = {
      id: 'job-1',
      companyId: null,
      companyName: 'Stripe',
      companyType: 'big_tech',
      title: 'Staff Backend Engineer',
      location: 'Remote',
      city: 'Remote',
      state: null,
      country: 'US',
      workMode: 'remote',
      salaryMin: 180000,
      salaryMax: 240000,
      expMin: 5,
      expMax: 10,
      education: 'B.S. CS',
      descriptionText: 'Build reliable payment APIs with Java and PostgreSQL.',
      aiSummary: 'Build payment infrastructure using Java and PostgreSQL.',
      skills: ['Java', 'PostgreSQL', 'Kubernetes'],
      requiredSkills: ['Java', 'PostgreSQL'],
      preferredSkills: ['Kubernetes'],
      responsibilities: ['Scale APIs'],
      postedAt: '2026-11-20T00:00:00Z',
      firstSeenAt: '2026-11-20T00:00:00Z',
      lastSeenAt: '2026-11-20T00:00:00Z',
      status: 'active',
      matchScore: 91,
      sources: [{ source_name: 'Greenhouse', source_job_id: '123', url: 'https://boards.greenhouse.io/stripe/jobs/123', seen_at: '2026-11-20T00:00:00Z' }],
      userState: null,
      optimization: null,
      application: null,
    };

    render(
      <JobDetailPanel
        job={job}
        userSkills={['Java', 'PostgreSQL']}
        onSave={onSave}
        onHide={onHide}
        onOptimize={onOptimize}
      />
    );

    expect(screen.getByText('91%')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /View original listing/i });
    expect(link).toHaveAttribute('href', 'https://boards.greenhouse.io/stripe/jobs/123');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');

    fireEvent.click(screen.getByRole('button', { name: /Optimize my resume for this job/i }));
    expect(onOptimize).toHaveBeenCalledWith(job);
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(onSave).toHaveBeenCalledWith('job-1');
  });

  it('loads saved alerts in AlertsNotificationsScreen and populates edit form on Edit click', async () => {
    const navigate = vi.fn();
    renderWithProviders(<AlertsNotificationsScreen navigate={navigate} />);

    expect(await screen.findByText('Backend Java Alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Edit alert/i }));

    await waitFor(() => {
      expect(screen.getByText('Edit search alert')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Update alert/i })).toBeInTheDocument();
    });
  });

  it('renders NotFoundScreen and routes back cleanly', () => {
    const navigate = vi.fn();
    render(<NotFoundScreen navigate={navigate} isAuthed />);
    expect(screen.getByText('Page not found')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Return to Dashboard/i }));
    expect(navigate).toHaveBeenCalledWith('/dashboard');
  });
});
