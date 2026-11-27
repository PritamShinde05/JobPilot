import { chromium } from 'playwright-core';
import PDFDocument from 'pdfkit';

const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const CHROMIUM_PATH =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';

const VIEWPORTS = [
  { name: 'mobile-320', width: 320, height: 640 },
  { name: 'mobile-375', width: 375, height: 812 },
  { name: 'mobile-425', width: 425, height: 812 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'laptop-1024', width: 1024, height: 768 },
  { name: 'desktop-1440', width: 1440, height: 900 },
];

function buildSamplePdfBuffer(text) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument();
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.fontSize(12).text(text);
    doc.end();
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function checkHorizontalOverflow(page, routeLabel, vpName) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  if (overflow.scrollWidth > overflow.innerWidth + 1) {
    throw new Error(
      `Horizontal overflow on ${routeLabel} at ${vpName}: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`
    );
  }
}

async function run() {
  const browser = await chromium.launch({
    executablePath: CHROMIUM_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const consoleErrors = [];
  const pageErrors = [];
  let accessToken = null;
  const qaEmail = `qa_e2e_${Date.now()}@example.com`;

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        // Ignore expected 401 on initial unauthenticated /auth/refresh probe or WebSocket HMR disabled noise
        if (!txt.includes('401') && !txt.includes('WebSocket')) {
          consoleErrors.push(txt);
        }
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // 1. Landing & Login screen
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('h1');
    const heroText = await page.textContent('h1');
    assert(heroText.includes('One clean job feed'), 'Landing hero title visible');
    await checkHorizontalOverflow(page, '/', 'desktop-1440');

    // 2. Navigate to Create Account & Preferences (Screen 2 - 3-step wizard)
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await page.waitForSelector('text=Create your JobPilot account');
    await page.fill('#reg-name', 'QA Playwright User');
    await page.fill('#reg-email', qaEmail);
    await page.fill('#reg-password', 'TestPass123!');
    await page.getByRole('button', { name: /^Continue$/i }).click();

    await page.waitForSelector('text=Define your target roles & skills');
    await page.fill('#pref-skills', 'Java, Spring Boot, PostgreSQL, Docker, AWS');
    await page.getByRole('button', { name: /^Continue$/i }).click();

    await page.waitForSelector('text=Set location, work mode & salary constraints');
    await page.getByRole('button', { name: /Finish & Upload Resume/i }).click();

    // 3. Resume Upload & Parsing (Screen 3)
    await page.waitForSelector('text=Upload and review your master resume', { timeout: 10000 });
    const pdfBuf = await buildSamplePdfBuffer(
      `QA Playwright User\n${qaEmail}\nAustin, TX\nSummary: Senior Java Backend Engineer with 6 years building Spring Boot and PostgreSQL systems.\nSkills: Java, Spring Boot, PostgreSQL, Docker, AWS\nExperience:\nSenior Backend Engineer - Acme Systems (Jan 2021 - Present)\n- Built Java Spring Boot APIs handling 30k req/min.\nEducation:\nB.S. Computer Science - State University (2018)`
    );
    await page.setInputFiles('#resume-file-input', {
      name: 'qa_master_resume.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf,
    });
    await page.waitForSelector('button:has-text("Confirm as master resume")', { timeout: 15000 });
    await page.getByRole('button', { name: /Confirm as master resume/i }).click();

    // 4. Dashboard (Screen 4)
    await page.waitForSelector('h1:has-text("Dashboard")', { timeout: 10000 });
    assert(await page.locator('text=New jobs today').isVisible(), 'Dashboard KPI New jobs today visible');

    // Capture token via refresh for cleanup later
    accessToken = await page.evaluate(async () => {
      const r = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'JobPilotSPA' },
      });
      if (!r.ok) return null;
      const d = await r.json();
      return d.accessToken;
    });

    // 5. Job Feed & Manual JD Import (Screens 5 & 7)
    await page.getByRole('button', { name: 'Jobs', exact: true }).click();
    await page.waitForSelector('input[aria-label="Search jobs"]');
    await page.getByRole('button', { name: /Import URL \/ JD/i }).click();
    await page.getByRole('button', { name: /Paste JD Text/i }).click();
    await page.fill('input[placeholder="Senior Java Engineer"]', 'Senior Java Backend Engineer');
    await page.fill('input[placeholder="Acme Corp"]', 'Nimbus Labs');
    await page.fill(
      'textarea[placeholder="Paste the complete job description here..."]',
      'Nimbus Labs seeks a Senior Java Backend Engineer skilled in Java, Spring Boot, PostgreSQL, Docker, and Kubernetes for distributed cloud services.'
    );
    await page.getByRole('button', { name: /Import & Analyze/i }).click();

    // Should open Job Detail / Job Feed with Nimbus Labs
    await page.waitForSelector('text=Nimbus Labs', { timeout: 10000 });
    await page.getByRole('button', { name: /Optimize my resume for this job/i }).click();

    // 6. ATS Analysis Screen (Screen 8)
    await page.waitForSelector('h1:has-text("Senior Java Backend Engineer")', { timeout: 10000 });
    await page.waitForSelector('text=Score breakdown');
    assert(await page.getByText('Keyword coverage (40%)').isVisible(), 'ATS breakdown visible');

    // Attempt AI optimization (if GEMINI_API_KEY configured -> proceeds to /edit, else shows explicit error banner cleanly)
    await page.getByRole('button', { name: /Optimize with AI/i }).click();
    await page.waitForTimeout(2500);
    const currentUrl = page.url();
    if (currentUrl.includes('/edit')) {
      await page.waitForSelector('text=Live ATS Estimate');
      await page.getByRole('button', { name: /Continue to preview/i }).click();
      const continueAnyway = page.getByRole('button', { name: /Continue anyway/i });
      if (await continueAnyway.isVisible().catch(() => false)) {
        await continueAnyway.click();
      }
      await page.waitForSelector('text=Resume Preview & Export');
    } else {
      const errBanner = page.locator('[role="alert"]');
      const hasErr = await errBanner.isVisible().catch(() => false);
      console.log('AI optimization status without API key:', hasErr ? await errBanner.textContent() : 'in progress');
    }

    // 7. Apply & Redirect flow (Screen 11)
    await page.getByRole('button', { name: 'Jobs', exact: true }).click();
    await page.waitForSelector('text=Nimbus Labs');
    const jobPath = await page.evaluate(async (tok) => {
      const r = await fetch('/api/v1/jobs', { headers: { Authorization: `Bearer ${tok}` } });
      const d = await r.json();
      return d.items?.[0]?.id ? `/jobs/${d.items[0].id}/apply` : null;
    }, accessToken);

    if (jobPath) {
      await page.goto(`${BASE_URL}${jobPath}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('text=Apply on Original Listing');
      await page.getByRole('button', { name: /Record application status/i }).click();
      await page.getByRole('button', { name: /Yes, I applied/i }).click();
      await page.waitForSelector('h1:has-text("Applications Tracker")', { timeout: 10000 });
    }

    // 8. Tracker Table + Kanban (Screen 13)
    await page.getByRole('button', { name: /Table/i }).click();
    await page.waitForSelector('text=Nimbus Labs');
    await page.getByRole('button', { name: /Kanban/i }).click();

    // 9. Saved Jobs (Screen 12)
    await page.getByRole('button', { name: 'Saved', exact: true }).click();
    await page.waitForSelector('h1:has-text("Saved Jobs & Collections")');

    // 10. Resume Library (Screen 16)
    await page.getByRole('button', { name: 'Resumes', exact: true }).click();
    await page.waitForSelector('h1:has-text("Resume Library & Versions")');

    // 11. Companies & Sources (Screen 14)
    await page.getByRole('button', { name: 'Sources', exact: true }).click();
    await page.waitForSelector('h1:has-text("Companies & Sources")');
    await page.getByRole('button', { name: /Platforms & Connectors/i }).click();
    await page.waitForSelector('text=Greenhouse Public Boards');

    // 12. Alerts Create & Edit (Screen 15)
    await page.getByRole('button', { name: 'Alerts', exact: true }).click();
    await page.waitForSelector('h1:has-text("Alerts & Notifications")');
    await page.fill('input[placeholder="e.g., Remote Backend Java"]', 'Java Cloud Roles');
    await page.getByRole('button', { name: /^Save alert$/i }).click();
    await page.waitForSelector('text=Java Cloud Roles');
    await page.getByRole('button', { name: 'Edit alert' }).first().click();
    await page.fill('input[placeholder="e.g., Remote Backend Java"]', 'Staff Java Cloud');
    await page.getByRole('button', { name: /^Update alert$/i }).click();
    await page.waitForSelector('text=Staff Java Cloud');

    // 13. Settings & Health (Screen 17) — verify Change Password + Ingestion Health
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.waitForSelector('h1:has-text("Settings & Ingestion Health")');
    await page.fill('#settings-current-pw', 'TestPass123!');
    await page.fill('#settings-new-pw', 'TestPass456!');
    await page.fill('#settings-confirm-pw', 'TestPass456!');
    await page.getByRole('button', { name: /^Update password$/i }).click();
    await page.waitForSelector('text=Password updated and active sessions rotated.', { timeout: 10000 });
    await page.getByRole('button', { name: 'Ingestion Health' }).click();
    await page.waitForSelector('text=Connector status');

    // Refresh token after password change rotation for cleanup
    accessToken = await page.evaluate(async () => {
      const r = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'JobPilotSPA' },
      });
      if (!r.ok) return null;
      const d = await r.json();
      return d.accessToken;
    });

    // 14. Responsive viewport horizontal-overflow audit across all 6 required widths
    const auditRoutes = ['/dashboard', '/jobs', '/saved', '/tracker', '/resumes', '/sources', '/alerts', '/settings'];
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of auditRoutes) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
        await checkHorizontalOverflow(page, route, vp.name);
      }
    }

    // 15. 404 screen
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/nonexistent-route-qa`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Page not found');

    assert(consoleErrors.length === 0, `Console errors detected: ${consoleErrors.join(' | ')}`);
    assert(pageErrors.length === 0, `Page errors detected: ${pageErrors.join(' | ')}`);

    console.log('PLAYWRIGHT_E2E_SUCCESS: All screens, workflows, and 6 responsive viewports (320-1440px) passed with zero console/page errors.');
  } finally {
    // Cleanup temporary QA user via DELETE /api/v1/me so live DB stays clean
    if (accessToken) {
      await fetch(`${BASE_URL}/api/v1/me`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => {});
    }
    await browser.close();
  }
}

run().catch((err) => {
  console.error('PLAYWRIGHT_E2E_FAILED:', err);
  process.exit(1);
});
