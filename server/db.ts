import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_PATH = process.env.JOBPILOT_DB_PATH
  ? path.resolve(process.env.JOBPILOT_DB_PATH)
  : path.join(DATA_DIR, 'jobpilot.db');
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      onboarding_done INTEGER NOT NULL DEFAULT 0,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      ai_settings_json TEXT NOT NULL DEFAULT '{"tone":"standard","resumeLength":"1_page","atsTarget":80,"neverAddMissingSkill":true}',
      notification_settings_json TEXT NOT NULL DEFAULT '{"inApp":true,"email":false,"dailyDigestHour":9}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_prt_user ON password_reset_tokens(user_id);

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      roles_json TEXT NOT NULL DEFAULT '[]',
      seniority TEXT NOT NULL DEFAULT 'Mid-Senior',
      skills_json TEXT NOT NULL DEFAULT '[]',
      locations_json TEXT NOT NULL DEFAULT '[]',
      salary_min INTEGER NOT NULL DEFAULT 0,
      exp_years INTEGER NOT NULL DEFAULT 3,
      notice_period TEXT NOT NULL DEFAULT '30 days',
      company_types_json TEXT NOT NULL DEFAULT '[]',
      work_mode TEXT NOT NULL DEFAULT 'any',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'product',
      website TEXT,
      careers_url TEXT NOT NULL,
      ats_type TEXT NOT NULL DEFAULT 'custom',
      ats_slug TEXT NOT NULL DEFAULT '',
      watch INTEGER NOT NULL DEFAULT 1,
      last_checked_at TEXT,
      open_roles_found INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, ats_type, ats_slug, careers_url)
    );

    CREATE TABLE IF NOT EXISTS sources (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      route TEXT NOT NULL,
      config_json_encrypted TEXT,
      status TEXT NOT NULL DEFAULT 'unconfigured',
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      last_sync_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
      company_name TEXT NOT NULL,
      company_type TEXT NOT NULL DEFAULT 'product',
      title TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'Remote',
      city TEXT,
      state TEXT,
      country TEXT,
      work_mode TEXT NOT NULL DEFAULT 'remote',
      salary_min INTEGER,
      salary_max INTEGER,
      exp_min INTEGER,
      exp_max INTEGER,
      education TEXT,
      description_text TEXT NOT NULL,
      ai_summary TEXT,
      skills_json TEXT NOT NULL DEFAULT '[]',
      required_skills_json TEXT NOT NULL DEFAULT '[]',
      preferred_skills_json TEXT NOT NULL DEFAULT '[]',
      responsibilities_json TEXT NOT NULL DEFAULT '[]',
      posted_at TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      missed_runs INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      dedupe_hash TEXT NOT NULL,
      match_score INTEGER NOT NULL DEFAULT 0,
      UNIQUE(user_id, dedupe_hash)
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_user_posted ON jobs(user_id, posted_at DESC);
    CREATE INDEX IF NOT EXISTS idx_jobs_user_company ON jobs(user_id, company_id);
    CREATE INDEX IF NOT EXISTS idx_jobs_user_status ON jobs(user_id, status);

    CREATE TABLE IF NOT EXISTS job_sources (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      source_id TEXT REFERENCES sources(id) ON DELETE SET NULL,
      source_name TEXT NOT NULL,
      source_job_id TEXT NOT NULL,
      url TEXT NOT NULL,
      seen_at TEXT NOT NULL,
      UNIQUE(job_id, source_name, source_job_id)
    );

    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, name)
    );

    CREATE TABLE IF NOT EXISTS job_user_state (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      state TEXT NOT NULL DEFAULT 'seen',
      collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL,
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, job_id)
    );

    CREATE TABLE IF NOT EXISTS resumes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'master',
      parent_id TEXT REFERENCES resumes(id) ON DELETE SET NULL,
      job_id TEXT REFERENCES jobs(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      file_key TEXT,
      original_filename TEXT,
      mime_type TEXT,
      content_json TEXT NOT NULL,
      ats_score INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_resumes_user_kind ON resumes(user_id, kind);

    CREATE TABLE IF NOT EXISTS optimizations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      resume_id TEXT NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending',
      score_before INTEGER NOT NULL DEFAULT 0,
      score_after INTEGER NOT NULL DEFAULT 0,
      breakdown_json TEXT NOT NULL DEFAULT '{}',
      keyword_analysis_json TEXT NOT NULL DEFAULT '{}',
      draft_json TEXT NOT NULL DEFAULT '{}',
      blocked_reasons_json TEXT NOT NULL DEFAULT '[]',
      removed_hallucinations_json TEXT NOT NULL DEFAULT '[]',
      model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
      error_message TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS optimization_changes (
      id TEXT PRIMARY KEY,
      optimization_id TEXT NOT NULL REFERENCES optimizations(id) ON DELETE CASCADE,
      section TEXT NOT NULL,
      item_path TEXT NOT NULL,
      before_text TEXT NOT NULL,
      after_text TEXT NOT NULL,
      targeted_terms_json TEXT NOT NULL DEFAULT '[]',
      decision TEXT NOT NULL DEFAULT 'pending'
    );

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      resume_id TEXT REFERENCES resumes(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'Applied',
      applied_at TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      contacts TEXT NOT NULL DEFAULT '',
      interview_date TEXT,
      reminder_at TEXT
    );

    CREATE TABLE IF NOT EXISTS application_events (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      from_status TEXT,
      to_status TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      filters_json TEXT NOT NULL DEFAULT '{}',
      frequency TEXT NOT NULL DEFAULT 'daily',
      channel TEXT NOT NULL DEFAULT 'in_app',
      last_sent_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      ref_type TEXT,
      ref_id TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ingestion_runs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
      source_name TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      fetched INTEGER NOT NULL DEFAULT 0,
      inserted INTEGER NOT NULL DEFAULT 0,
      updated INTEGER NOT NULL DEFAULT 0,
      errors INTEGER NOT NULL DEFAULT 0,
      log TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS filter_presets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      filters_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS apply_clicks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      source_url TEXT NOT NULL,
      clicked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS signed_exports (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_path TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
  `);
}

export function seedUserDefaults(userId: string): void {
  const now = new Date().toISOString();

  // Default preferences row
  db.prepare(`
    INSERT OR IGNORE INTO user_preferences (user_id, roles_json, seniority, skills_json, locations_json, salary_min, exp_years, notice_period, company_types_json, work_mode, updated_at)
    VALUES (?, '[]', 'Mid-Senior', '[]', '[]', 0, 3, '30 days', '[]', 'any', ?)
  `).run(userId, now);

  // Default saved job collections (Screen 12)
  const insertCollection = db.prepare(`
    INSERT OR IGNORE INTO collections (id, user_id, name, created_at) VALUES (?, ?, ?, ?)
  `);
  insertCollection.run(crypto.randomUUID(), userId, 'Dream companies', now);
  insertCollection.run(crypto.randomUUID(), userId, 'This week', now);

  // Starter list of real public ATS companies (Screen 14)
  const starterCompanies = [
    { name: 'Stripe', type: 'big_tech', website: 'https://stripe.com', careers_url: 'https://boards.greenhouse.io/stripe', ats_type: 'greenhouse', ats_slug: 'stripe', watch: 1 },
    { name: 'Figma', type: 'product', website: 'https://figma.com', careers_url: 'https://boards.greenhouse.io/figma', ats_type: 'greenhouse', ats_slug: 'figma', watch: 1 },
    { name: 'Databricks', type: 'big_tech', website: 'https://databricks.com', careers_url: 'https://boards.greenhouse.io/databricks', ats_type: 'greenhouse', ats_slug: 'databricks', watch: 1 },
    { name: 'Cloudflare', type: 'big_tech', website: 'https://cloudflare.com', careers_url: 'https://boards.greenhouse.io/cloudflare', ats_type: 'greenhouse', ats_slug: 'cloudflare', watch: 1 },
    { name: 'Anthropic', type: 'product', website: 'https://anthropic.com', careers_url: 'https://boards.greenhouse.io/anthropic', ats_type: 'greenhouse', ats_slug: 'anthropic', watch: 1 },
    { name: 'Airbnb', type: 'big_tech', website: 'https://airbnb.com', careers_url: 'https://boards.greenhouse.io/airbnb', ats_type: 'greenhouse', ats_slug: 'airbnb', watch: 0 },
    { name: 'Discord', type: 'product', website: 'https://discord.com', careers_url: 'https://boards.greenhouse.io/discord', ats_type: 'greenhouse', ats_slug: 'discord', watch: 0 },
    { name: 'Vercel', type: 'startup', website: 'https://vercel.com', careers_url: 'https://boards.greenhouse.io/vercel', ats_type: 'greenhouse', ats_slug: 'vercel', watch: 1 },
    { name: 'Grafana Labs', type: 'product', website: 'https://grafana.com', careers_url: 'https://boards.greenhouse.io/grafanalabs', ats_type: 'greenhouse', ats_slug: 'grafanalabs', watch: 0 },
    { name: 'Linear', type: 'startup', website: 'https://linear.app', careers_url: 'https://jobs.ashbyhq.com/linear', ats_type: 'ashby', ats_slug: 'linear', watch: 1 },
    { name: 'Ramp', type: 'startup', website: 'https://ramp.com', careers_url: 'https://jobs.ashbyhq.com/ramp', ats_type: 'ashby', ats_slug: 'ramp', watch: 0 },
    { name: 'Plaid', type: 'product', website: 'https://plaid.com', careers_url: 'https://jobs.lever.co/plaid', ats_type: 'lever', ats_slug: 'plaid', watch: 0 },
    { name: 'Spotify', type: 'big_tech', website: 'https://spotify.com', careers_url: 'https://jobs.lever.co/spotify', ats_type: 'lever', ats_slug: 'spotify', watch: 0 },
    { name: 'Bosch', type: 'mnc', website: 'https://bosch.com', careers_url: 'https://jobs.smartrecruiters.com/BoschGroup', ats_type: 'smartrecruiters', ats_slug: 'BoschGroup', watch: 0 },
    { name: 'Visa', type: 'mnc', website: 'https://visa.com', careers_url: 'https://jobs.smartrecruiters.com/Visa', ats_type: 'smartrecruiters', ats_slug: 'Visa', watch: 0 },
  ];

  const insertCompany = db.prepare(`
    INSERT OR IGNORE INTO companies (id, user_id, name, type, website, careers_url, ats_type, ats_slug, watch, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const c of starterCompanies) {
    insertCompany.run(crypto.randomUUID(), userId, c.name, c.type, c.website, c.careers_url, c.ats_type, c.ats_slug, c.watch, now);
  }

  // Starter sources (Screen 14)
  const starterSources = [
    { name: 'Greenhouse Public Boards', route: 'ats', status: 'ok' },
    { name: 'Lever Public Postings', route: 'ats', status: 'ok' },
    { name: 'Ashby Public Boards', route: 'ats', status: 'ok' },
    { name: 'SmartRecruiters Public API', route: 'ats', status: 'ok' },
    { name: 'Workday & Custom Career Sites', route: 'ats', status: 'ok' },
    { name: 'Licensed Job Aggregator API', route: 'api', status: process.env.AGGREGATOR_API_KEY ? 'ok' : 'unconfigured' },
    { name: 'Job-Alert Mailbox Parser (LinkedIn / Naukri / Hirist / Unstop)', route: 'email', status: process.env.MAILBOX_IMAP_USER ? 'ok' : 'unconfigured' },
    { name: 'Manual URL & JD Import', route: 'manual', status: 'ok' },
  ];

  const insertSource = db.prepare(`
    INSERT INTO sources (id, user_id, name, route, status, created_at) VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const s of starterSources) {
    insertSource.run(crypto.randomUUID(), userId, s.name, s.route, s.status, now);
  }
}
