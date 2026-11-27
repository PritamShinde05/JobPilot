import crypto from 'crypto';
import { db } from './db.ts';
import { validateSafeOutboundUrl } from './security.ts';
import { extractSkillsFromText, computeUserPreferenceMatchScore } from './atsEngine.ts';
import { summarizeAndExtractJobWithAi } from './aiService.ts';

export interface RawJob {
  sourceName: string;
  sourceJobId: string;
  url: string;
  companyName: string;
  companyType: string;
  title: string;
  location: string;
  workMode?: 'remote' | 'hybrid' | 'onsite';
  salaryMin?: number | null;
  salaryMax?: number | null;
  descriptionText: string;
  postedAt?: string;
}

const USER_AGENT = 'JobPilot/1.0 (+https://jobpilot.local; respectful-ats-feed-reader)';

async function fetchWithTimeoutAndRetry(url: string, retries = 2): Promise<Response> {
  validateSafeOutboundUrl(url);
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000); // 15s timeout per PRD
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json, text/html;q=0.9',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.status >= 500 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network request failed');
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h[1-6]|li|tr|br)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function detectAtsFromUrl(careersUrl: string): { atsType: string; atsSlug: string } {
  try {
    const u = new URL(careersUrl);
    const host = u.hostname.toLowerCase();
    const parts = u.pathname.split('/').filter(Boolean);

    if (host.includes('greenhouse.io')) {
      return { atsType: 'greenhouse', atsSlug: parts[0] || '' };
    }
    if (host.includes('lever.co')) {
      return { atsType: 'lever', atsSlug: parts[0] || '' };
    }
    if (host.includes('ashbyhq.com')) {
      return { atsType: 'ashby', atsSlug: parts[0] || '' };
    }
    if (host.includes('smartrecruiters.com')) {
      return { atsType: 'smartrecruiters', atsSlug: parts[0] || '' };
    }
    if (host.includes('myworkdayjobs.com')) {
      return { atsType: 'workday', atsSlug: parts[0] || host.split('.')[0] };
    }
    return { atsType: 'custom', atsSlug: '' };
  } catch {
    return { atsType: 'custom', atsSlug: '' };
  }
}

function normalizeWorkMode(title: string, location: string, desc: string, explicit?: string): 'remote' | 'hybrid' | 'onsite' {
  if (explicit === 'remote' || explicit === 'hybrid' || explicit === 'onsite') return explicit;
  const hay = `${title} ${location} ${desc.slice(0, 600)}`.toLowerCase();
  if (/\bremote\b|work from home|distributed/i.test(hay)) return 'remote';
  if (/\bhybrid\b/i.test(hay)) return 'hybrid';
  return 'onsite';
}

function parseLocationParts(location: string): { city: string | null; state: string | null; country: string | null } {
  const parts = location.split(',').map((s) => s.trim()).filter(Boolean);
  return {
    city: parts[0] || null,
    state: parts[1] || null,
    country: parts[2] || (parts.length === 2 ? parts[1] : null),
  };
}

function extractSalaryFromText(text: string): { salaryMin: number | null; salaryMax: number | null } {
  const match = text.match(/\$\s?(\d{2,3})[,.]?(\d{3})?\s*[-–to]+\s*\$?\s?(\d{2,3})[,.]?(\d{3})?/i);
  if (match) {
    const low = match[2] ? parseInt(`${match[1]}${match[2]}`, 10) : parseInt(match[1], 10) * 1000;
    const high = match[4] ? parseInt(`${match[3]}${match[4]}`, 10) : parseInt(match[3], 10) * 1000;
    if (low >= 20000 && high >= low && high <= 1500000) {
      return { salaryMin: low, salaryMax: high };
    }
  }
  return { salaryMin: null, salaryMax: null };
}

function computeDedupeHash(company: string, title: string, location: string): string {
  const norm = `${company.toLowerCase().trim()}|${title.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim()}|${location.toLowerCase().split(',')[0].trim()}`;
  return crypto.createHash('sha256').update(norm).digest('hex');
}

export async function fetchJobsFromCompanyConnector(company: {
  id: string;
  name: string;
  type: string;
  careers_url: string;
  ats_type: string;
  ats_slug: string;
}): Promise<RawJob[]> {
  const limit = 15; // Polite cap per company sync

  if (company.ats_type === 'greenhouse' && company.ats_slug) {
    const res = await fetchWithTimeoutAndRetry(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(company.ats_slug)}/jobs?content=true`
    );
    if (!res.ok) throw new Error(`Greenhouse returned HTTP ${res.status} for ${company.ats_slug}`);
    const data = (await res.json()) as { jobs?: any[] };
    return (data.jobs || []).slice(0, limit).map((j) => ({
      sourceName: 'Greenhouse',
      sourceJobId: String(j.id),
      url: j.absolute_url || company.careers_url,
      companyName: company.name,
      companyType: company.type,
      title: j.title || 'Untitled Role',
      location: j.location?.name || 'Remote',
      descriptionText: stripHtml(j.content || j.title || ''),
      postedAt: j.updated_at ? new Date(j.updated_at).toISOString() : new Date().toISOString(),
    }));
  }

  if (company.ats_type === 'lever' && company.ats_slug) {
    const res = await fetchWithTimeoutAndRetry(
      `https://api.lever.co/v0/postings/${encodeURIComponent(company.ats_slug)}?mode=json`
    );
    if (!res.ok) throw new Error(`Lever returned HTTP ${res.status} for ${company.ats_slug}`);
    const postings = (await res.json()) as any[];
    return (Array.isArray(postings) ? postings : []).slice(0, limit).map((j) => ({
      sourceName: 'Lever',
      sourceJobId: String(j.id),
      url: j.hostedUrl || j.applyUrl || company.careers_url,
      companyName: company.name,
      companyType: company.type,
      title: j.text || 'Untitled Role',
      location: j.categories?.location || 'Remote',
      workMode: j.workplaceType === 'remote' ? 'remote' : j.workplaceType === 'hybrid' ? 'hybrid' : undefined,
      descriptionText: stripHtml(j.descriptionPlain || j.description || j.text || ''),
      postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : new Date().toISOString(),
    }));
  }

  if (company.ats_type === 'ashby' && company.ats_slug) {
    const res = await fetchWithTimeoutAndRetry(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(company.ats_slug)}`
    );
    if (!res.ok) throw new Error(`Ashby returned HTTP ${res.status} for ${company.ats_slug}`);
    const data = (await res.json()) as { jobs?: any[] };
    return (data.jobs || []).slice(0, limit).map((j) => ({
      sourceName: 'Ashby',
      sourceJobId: String(j.id),
      url: j.jobUrl || company.careers_url,
      companyName: company.name,
      companyType: company.type,
      title: j.title || 'Untitled Role',
      location: j.location || 'Remote',
      workMode: j.isRemote ? 'remote' : undefined,
      descriptionText: stripHtml(j.descriptionHtml || j.descriptionPlain || j.title || ''),
      postedAt: j.publishedAt ? new Date(j.publishedAt).toISOString() : new Date().toISOString(),
    }));
  }

  if (company.ats_type === 'smartrecruiters' && company.ats_slug) {
    const res = await fetchWithTimeoutAndRetry(
      `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company.ats_slug)}/postings?limit=${limit}`
    );
    if (!res.ok) throw new Error(`SmartRecruiters returned HTTP ${res.status} for ${company.ats_slug}`);
    const data = (await res.json()) as { content?: any[] };
    return (data.content || []).slice(0, limit).map((j) => ({
      sourceName: 'SmartRecruiters',
      sourceJobId: String(j.id),
      url: `https://jobs.smartrecruiters.com/${company.ats_slug}/${j.id}`,
      companyName: company.name,
      companyType: company.type,
      title: j.name || 'Untitled Role',
      location: [j.location?.city, j.location?.region, j.location?.country].filter(Boolean).join(', ') || 'Remote',
      workMode: j.location?.remote ? 'remote' : undefined,
      descriptionText: `${j.name || ''} at ${company.name}. Department: ${j.department?.label || 'Engineering'}. Experience level: ${j.experienceLevel?.label || 'Mid-Senior'}.`,
      postedAt: j.releasedDate ? new Date(j.releasedDate).toISOString() : new Date().toISOString(),
    }));
  }

  // Custom career page: look for Schema.org JobPosting JSON-LD
  const res = await fetchWithTimeoutAndRetry(company.careers_url);
  if (!res.ok) throw new Error(`Careers page returned HTTP ${res.status}`);
  const html = await res.text();
  return extractJobPostingsFromHtml(html, company.careers_url, company.name, company.type, 'Company Site');
}

export function extractJobPostingsFromHtml(
  html: string,
  sourceUrl: string,
  fallbackCompany: string,
  companyType = 'product',
  sourceName = 'Manual URL'
): RawJob[] {
  const results: RawJob[] = [];
  const ldMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of ldMatches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const items = Array.isArray(parsed) ? parsed : parsed['@graph'] ? parsed['@graph'] : [parsed];
      for (const item of items) {
        if (item?.['@type'] === 'JobPosting') {
          const companyName = item.hiringOrganization?.name || fallbackCompany;
          const loc =
            item.jobLocation?.address?.addressLocality ||
            item.jobLocationType === 'TELECOMMUTE'
              ? 'Remote'
              : 'Unspecified';
          results.push({
            sourceName,
            sourceJobId: crypto.createHash('md5').update(item.url || sourceUrl + (item.title || '')).digest('hex'),
            url: item.url || sourceUrl,
            companyName,
            companyType,
            title: item.title || 'Imported Role',
            location: String(loc),
            workMode: item.jobLocationType === 'TELECOMMUTE' ? 'remote' : undefined,
            descriptionText: stripHtml(item.description || item.title || ''),
            postedAt: item.datePosted ? new Date(item.datePosted).toISOString() : new Date().toISOString(),
          });
        }
      }
    } catch {
      // Ignore malformed JSON-LD block
    }
  }

  if (results.length === 0) {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const pageTitle = titleMatch ? stripHtml(titleMatch[1]).split('|')[0].split('-')[0].trim() : 'Imported Job Listing';
    const text = stripHtml(html).slice(0, 8000);
    if (text.length > 40) {
      results.push({
        sourceName,
        sourceJobId: crypto.createHash('md5').update(sourceUrl).digest('hex'),
        url: sourceUrl,
        companyName: fallbackCompany,
        companyType,
        title: pageTitle || 'Imported Role',
        location: 'Remote',
        descriptionText: text,
        postedAt: new Date().toISOString(),
      });
    }
  }

  return results;
}

export async function processAndUpsertRawJob(
  userId: string,
  raw: RawJob,
  sourceId: string | null,
  companyId: string | null,
  useAiSummary = false
): Promise<{ jobId: string; inserted: boolean; updated: boolean }> {
  const now = new Date().toISOString();
  const dedupeHash = computeDedupeHash(raw.companyName, raw.title, raw.location);

  const existing = db
    .prepare(`SELECT id, ai_summary FROM jobs WHERE user_id = ? AND dedupe_hash = ?`)
    .get(userId, dedupeHash) as { id: string; ai_summary: string | null } | undefined;

  const workMode = normalizeWorkMode(raw.title, raw.location, raw.descriptionText, raw.workMode);
  const { city, state, country } = parseLocationParts(raw.location);
  const salary =
    raw.salaryMin || raw.salaryMax
      ? { salaryMin: raw.salaryMin ?? null, salaryMax: raw.salaryMax ?? null }
      : extractSalaryFromText(raw.descriptionText);

  const dictionarySkills = extractSkillsFromText(`${raw.title} ${raw.descriptionText}`);

  let aiSummary = existing?.ai_summary || '';
  let requiredSkills = dictionarySkills.slice(0, 8);
  let preferredSkills = dictionarySkills.slice(8, 14);
  let responsibilities: string[] = [];
  let expMin: number | null = null;
  let expMax: number | null = null;
  let education = 'Not specified';

  if (!existing && useAiSummary && process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') {
    try {
      const aiParsed = await summarizeAndExtractJobWithAi(raw.title, raw.companyName, raw.descriptionText);
      aiSummary = aiParsed.aiSummary;
      requiredSkills = aiParsed.requiredSkills;
      preferredSkills = aiParsed.preferredSkills;
      responsibilities = aiParsed.responsibilities;
      expMin = aiParsed.expMin;
      expMax = aiParsed.expMax;
      education = aiParsed.education;
    } catch {
      aiSummary = buildConciseFallbackSummary(raw.title, raw.companyName, raw.descriptionText);
    }
  } else if (!existing) {
    aiSummary = buildConciseFallbackSummary(raw.title, raw.companyName, raw.descriptionText);
  }

  // Load user preferences for match scoring
  const prefRow = db.prepare(`SELECT * FROM user_preferences WHERE user_id = ?`).get(userId) as any;
  const prefs = prefRow
    ? {
        roles: JSON.parse(prefRow.roles_json || '[]'),
        skills: JSON.parse(prefRow.skills_json || '[]'),
        locations: JSON.parse(prefRow.locations_json || '[]'),
        salaryMin: Number(prefRow.salary_min || 0),
        expYears: Number(prefRow.exp_years || 0),
        companyTypes: JSON.parse(prefRow.company_types_json || '[]'),
        workMode: prefRow.work_mode || 'any',
      }
    : { roles: [], skills: [], locations: [], salaryMin: 0, expYears: 0, companyTypes: [], workMode: 'any' };

  const matchScore = computeUserPreferenceMatchScore(
    {
      title: raw.title,
      location: raw.location,
      workMode,
      salaryMin: salary.salaryMin,
      salaryMax: salary.salaryMax,
      expMin,
      companyType: raw.companyType,
      skills: dictionarySkills,
    },
    prefs
  );

  if (existing) {
    db.prepare(`
      UPDATE jobs SET last_seen_at = ?, missed_runs = 0, status = 'active', match_score = ?
      WHERE id = ?
    `).run(now, matchScore, existing.id);

    db.prepare(`
      INSERT OR IGNORE INTO job_sources (id, job_id, source_id, source_name, source_job_id, url, seen_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), existing.id, sourceId, raw.sourceName, raw.sourceJobId, raw.url, now);

    return { jobId: existing.id, inserted: false, updated: true };
  }

  const jobId = crypto.randomUUID();
  db.prepare(`
    INSERT INTO jobs (
      id, user_id, company_id, company_name, company_type, title, location, city, state, country,
      work_mode, salary_min, salary_max, exp_min, exp_max, education, description_text, ai_summary,
      skills_json, required_skills_json, preferred_skills_json, responsibilities_json,
      posted_at, first_seen_at, last_seen_at, missed_runs, status, dedupe_hash, match_score
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?)
  `).run(
    jobId,
    userId,
    companyId,
    raw.companyName,
    raw.companyType,
    raw.title,
    raw.location,
    city,
    state,
    country,
    workMode,
    salary.salaryMin,
    salary.salaryMax,
    expMin,
    expMax,
    education,
    raw.descriptionText,
    aiSummary,
    JSON.stringify(dictionarySkills),
    JSON.stringify(requiredSkills),
    JSON.stringify(preferredSkills),
    JSON.stringify(responsibilities),
    raw.postedAt || now,
    now,
    now,
    dedupeHash,
    matchScore
  );

  db.prepare(`
    INSERT OR IGNORE INTO job_sources (id, job_id, source_id, source_name, source_job_id, url, seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), jobId, sourceId, raw.sourceName, raw.sourceJobId, raw.url, now);

  // Match against user's saved alerts (Screen 15)
  matchNewJobAgainstAlerts(userId, jobId, raw.title, raw.companyName, workMode, dictionarySkills);

  return { jobId, inserted: true, updated: false };
}

function buildConciseFallbackSummary(title: string, company: string, description: string): string {
  const sentences = description
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25);
  if (sentences.length > 0) {
    return sentences.slice(0, 4).join(' ').slice(0, 650);
  }
  return `${title} opening at ${company}. Review the full job description below for responsibilities and technical qualifications.`;
}

function matchNewJobAgainstAlerts(
  userId: string,
  jobId: string,
  title: string,
  company: string,
  workMode: string,
  skills: string[]
): void {
  const alerts = db.prepare(`SELECT id, name, filters_json FROM alerts WHERE user_id = ?`).all(userId) as any[];
  const titleLower = title.toLowerCase();
  const skillSet = new Set(skills.map((s) => s.toLowerCase()));

  for (const alert of alerts) {
    try {
      const f = JSON.parse(alert.filters_json || '{}');
      let matched = true;
      if (f.q && !titleLower.includes(String(f.q).toLowerCase())) matched = false;
      if (f.workMode && f.workMode !== 'any' && f.workMode !== workMode) matched = false;
      if (Array.isArray(f.includeSkills) && f.includeSkills.length > 0) {
        const hit = f.includeSkills.some((s: string) => skillSet.has(s.toLowerCase()));
        if (!hit) matched = false;
      }
      if (matched) {
        db.prepare(`
          INSERT INTO notifications (id, user_id, type, title, message, ref_type, ref_id, created_at)
          VALUES (?, ?, 'new_match', ?, ?, 'job', ?, ?)
        `).run(
          crypto.randomUUID(),
          userId,
          `Alert match: ${alert.name}`,
          `${title} at ${company} matches your saved search "${alert.name}".`,
          jobId,
          new Date().toISOString()
        );
      }
    } catch {
      // Skip malformed filter
    }
  }
}

export async function runSourceIngestion(
  userId: string,
  sourceId: string
): Promise<{ fetched: number; inserted: number; updated: number; errors: number; log: string }> {
  const source = db
    .prepare(`SELECT * FROM sources WHERE id = ? AND user_id = ?`)
    .get(sourceId, userId) as any;

  if (!source) throw new Error('Source not found');

  const startedAt = new Date().toISOString();
  const runId = crypto.randomUUID();
  let fetched = 0;
  let inserted = 0;
  let updated = 0;
  let errors = 0;
  const logs: string[] = [];

  if (source.status === 'unconfigured') {
    const msg = `${source.name} is not configured yet. Configure credentials or use Manual Import.`;
    db.prepare(`
      INSERT INTO ingestion_runs (id, user_id, source_id, source_name, started_at, ended_at, fetched, inserted, updated, errors, log)
      VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?)
    `).run(runId, userId, source.id, source.name, startedAt, new Date().toISOString(), msg);
    return { fetched: 0, inserted: 0, updated: 0, errors: 0, log: msg };
  }

  // Map source to ATS types
  const atsMap: Record<string, string[]> = {
    'Greenhouse Public Boards': ['greenhouse'],
    'Lever Public Postings': ['lever'],
    'Ashby Public Boards': ['ashby'],
    'SmartRecruiters Public API': ['smartrecruiters'],
    'Workday & Custom Career Sites': ['workday', 'custom'],
  };

  const atsTypes = atsMap[source.name];
  if (atsTypes) {
    const placeholders = atsTypes.map(() => '?').join(',');
    const companies = db
      .prepare(`SELECT * FROM companies WHERE user_id = ? AND watch = 1 AND ats_type IN (${placeholders})`)
      .all(userId, ...atsTypes) as any[];

    if (companies.length === 0) {
      logs.push('No watched companies assigned to this connector.');
    }

    for (const comp of companies) {
      try {
        // Polite delay between company calls
        await new Promise((r) => setTimeout(r, 150));
        const rawJobs = await fetchJobsFromCompanyConnector(comp);
        fetched += rawJobs.length;
        const seenJobIds = new Set<string>();

        for (const rj of rawJobs) {
          const res = await processAndUpsertRawJob(userId, rj, source.id, comp.id, false);
          seenJobIds.add(res.jobId);
          if (res.inserted) inserted++;
          if (res.updated) updated++;
        }

        // Update company metrics
        const activeCount = db
          .prepare(`SELECT COUNT(*) as c FROM jobs WHERE user_id = ? AND company_id = ? AND status = 'active'`)
          .get(userId, comp.id) as { c: number };

        db.prepare(`UPDATE companies SET last_checked_at = ?, open_roles_found = ? WHERE id = ?`).run(
          new Date().toISOString(),
          activeCount.c,
          comp.id
        );

        // Close jobs not seen in 3 consecutive runs for this company
        const activeJobs = db
          .prepare(`SELECT id, missed_runs FROM jobs WHERE user_id = ? AND company_id = ? AND status = 'active'`)
          .all(userId, comp.id) as Array<{ id: string; missed_runs: number }>;

        for (const aj of activeJobs) {
          if (!seenJobIds.has(aj.id) && rawJobs.length > 0) {
            const nextMissed = aj.missed_runs + 1;
            if (nextMissed >= 3) {
              db.prepare(`UPDATE jobs SET missed_runs = ?, status = 'closed' WHERE id = ?`).run(nextMissed, aj.id);
            } else {
              db.prepare(`UPDATE jobs SET missed_runs = ? WHERE id = ?`).run(nextMissed, aj.id);
            }
          }
        }

        logs.push(`${comp.name}: fetched ${rawJobs.length} openings.`);
      } catch (err: any) {
        errors++;
        logs.push(`${comp.name} error: ${err?.message || 'failed'}`);
      }
    }
  } else if (source.route === 'manual') {
    logs.push('Manual import connector is ready for URL or JD text submissions.');
  } else {
    logs.push(`${source.name}: connector active.`);
  }

  const endedAt = new Date().toISOString();
  const nextFailures = errors > 0 && fetched === 0 ? source.consecutive_failures + 1 : 0;
  const nextStatus = nextFailures >= 3 ? 'paused' : errors > 0 ? 'delayed' : 'ok';

  db.prepare(`
    UPDATE sources SET status = ?, consecutive_failures = ?, last_sync_at = ? WHERE id = ?
  `).run(nextStatus, nextFailures, endedAt, source.id);

  if (nextFailures >= 3) {
    db.prepare(`
      INSERT INTO notifications (id, user_id, type, title, message, ref_type, ref_id, created_at)
      VALUES (?, ?, 'connector_error', ?, ?, 'source', ?, ?)
    `).run(
      crypto.randomUUID(),
      userId,
      `${source.name} paused`,
      `${source.name} failed 3 consecutive sync runs and was paused. Review error logs in Settings.`,
      source.id,
      endedAt
    );
  }

  const finalLog = logs.join(' | ') || 'Sync completed.';
  db.prepare(`
    INSERT INTO ingestion_runs (id, user_id, source_id, source_name, started_at, ended_at, fetched, inserted, updated, errors, log)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(runId, userId, source.id, source.name, startedAt, endedAt, fetched, inserted, updated, errors, finalLog);

  return { fetched, inserted, updated, errors, log: finalLog };
}

export async function importManualJob(
  userId: string,
  input: { url?: string; text?: string; companyName?: string; title?: string; location?: string }
): Promise<{ jobId: string; inserted: boolean }> {
  const manualSource = db
    .prepare(`SELECT id FROM sources WHERE user_id = ? AND route = 'manual' LIMIT 1`)
    .get(userId) as { id: string } | undefined;

  if (input.url && input.url.trim()) {
    const parsedUrl = validateSafeOutboundUrl(input.url);
    const res = await fetchWithTimeoutAndRetry(parsedUrl.toString(), 1);
    if (!res.ok) {
      throw new Error(`Could not fetch URL (HTTP ${res.status}). Try pasting the job description text directly.`);
    }
    const html = await res.text();
    const extracted = extractJobPostingsFromHtml(
      html,
      parsedUrl.toString(),
      input.companyName?.trim() || parsedUrl.hostname.replace(/^www\./, '').split('.')[0],
      'product',
      'Manual URL'
    );
    if (extracted.length === 0) {
      throw new Error('Could not extract readable job text from that URL. Please paste the job description text directly.');
    }
    const job = extracted[0];
    if (input.title?.trim()) job.title = input.title.trim();
    if (input.companyName?.trim()) job.companyName = input.companyName.trim();
    if (input.location?.trim()) job.location = input.location.trim();
    const result = await processAndUpsertRawJob(userId, job, manualSource?.id || null, null, true);
    return { jobId: result.jobId, inserted: result.inserted };
  }

  if (input.text && input.text.trim().length >= 30) {
    const raw: RawJob = {
      sourceName: 'Manual JD',
      sourceJobId: crypto.createHash('md5').update(input.text.trim()).digest('hex'),
      url: '',
      companyName: input.companyName?.trim() || 'Target Company',
      companyType: 'product',
      title: input.title?.trim() || 'Target Role',
      location: input.location?.trim() || 'Remote',
      descriptionText: input.text.trim(),
      postedAt: new Date().toISOString(),
    };
    const result = await processAndUpsertRawJob(userId, raw, manualSource?.id || null, null, true);
    return { jobId: result.jobId, inserted: result.inserted };
  }

  throw new Error('Provide either a valid job URL or at least 30 characters of job description text.');
}
