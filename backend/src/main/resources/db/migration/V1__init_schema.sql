-- JobPilot MySQL 8 Initial Schema (16 Core Tables + Supporting Auth/Preset Tables)
-- Every user-owned table carries user_id with cascading foreign keys and indexes.

CREATE TABLE users (
    id CHAR(36) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    name VARCHAR(150) NOT NULL,
    onboarding_done BOOLEAN NOT NULL DEFAULT FALSE,
    failed_login_attempts INT NOT NULL DEFAULT 0,
    locked_until TIMESTAMP(6) NULL,
    ai_settings_json JSON NOT NULL,
    notification_settings_json JSON NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE refresh_tokens (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMP(6) NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_refresh_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_preferences (
    user_id CHAR(36) PRIMARY KEY,
    roles_json JSON NOT NULL,
    seniority VARCHAR(64) NOT NULL DEFAULT 'Mid-Senior',
    skills_json JSON NOT NULL,
    locations_json JSON NOT NULL,
    salary_min INT NOT NULL DEFAULT 0,
    exp_years INT NOT NULL DEFAULT 3,
    notice_period VARCHAR(64) NOT NULL DEFAULT '30 days',
    company_types_json JSON NOT NULL,
    work_mode VARCHAR(32) NOT NULL DEFAULT 'any',
    updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_prefs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE companies (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    name VARCHAR(200) NOT NULL,
    type VARCHAR(50) NOT NULL DEFAULT 'product',
    website VARCHAR(512) NULL,
    careers_url VARCHAR(512) NOT NULL,
    ats_type VARCHAR(50) NOT NULL DEFAULT 'custom',
    ats_slug VARCHAR(150) NOT NULL DEFAULT '',
    watch BOOLEAN NOT NULL DEFAULT TRUE,
    last_checked_at TIMESTAMP(6) NULL,
    open_roles_found INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_companies_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uk_companies_ats (user_id, ats_type, ats_slug, careers_url(191))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sources (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    name VARCHAR(200) NOT NULL,
    route VARCHAR(32) NOT NULL,
    config_json_encrypted TEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'unconfigured',
    consecutive_failures INT NOT NULL DEFAULT 0,
    last_sync_at TIMESTAMP(6) NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_sources_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE jobs (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    company_id CHAR(36) NULL,
    company_name VARCHAR(200) NOT NULL,
    company_type VARCHAR(50) NOT NULL DEFAULT 'product',
    title VARCHAR(255) NOT NULL,
    location VARCHAR(255) NOT NULL DEFAULT 'Remote',
    city VARCHAR(120) NULL,
    state VARCHAR(120) NULL,
    country VARCHAR(120) NULL,
    work_mode VARCHAR(32) NOT NULL DEFAULT 'remote',
    salary_min INT NULL,
    salary_max INT NULL,
    exp_min INT NULL,
    exp_max INT NULL,
    education VARCHAR(255) NULL,
    description_text MEDIUMTEXT NOT NULL,
    ai_summary TEXT NULL,
    skills_json JSON NOT NULL,
    required_skills_json JSON NOT NULL,
    preferred_skills_json JSON NOT NULL,
    responsibilities_json JSON NOT NULL,
    posted_at TIMESTAMP(6) NOT NULL,
    first_seen_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    last_seen_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    missed_runs INT NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    dedupe_hash CHAR(64) NOT NULL,
    match_score INT NOT NULL DEFAULT 0,
    CONSTRAINT fk_jobs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_jobs_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
    UNIQUE KEY uk_jobs_dedupe (user_id, dedupe_hash),
    INDEX idx_jobs_posted (posted_at DESC),
    INDEX idx_jobs_company (company_id),
    INDEX idx_jobs_user_status (user_id, status),
    FULLTEXT INDEX ft_jobs_title_desc (title, description_text)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE job_sources (
    id CHAR(36) PRIMARY KEY,
    job_id CHAR(36) NOT NULL,
    source_id CHAR(36) NULL,
    source_name VARCHAR(100) NOT NULL,
    source_job_id VARCHAR(255) NOT NULL,
    url VARCHAR(1024) NOT NULL,
    seen_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_js_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
    CONSTRAINT fk_js_source FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE SET NULL,
    UNIQUE KEY uk_job_source (source_id, source_job_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE collections (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_col_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uk_col_user_name (user_id, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE job_user_state (
    user_id CHAR(36) NOT NULL,
    job_id CHAR(36) NOT NULL,
    state VARCHAR(32) NOT NULL DEFAULT 'seen',
    collection_id CHAR(36) NULL,
    note TEXT NOT NULL,
    updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id, job_id),
    CONSTRAINT fk_jus_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_jus_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
    CONSTRAINT fk_jus_col FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE resumes (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    kind VARCHAR(32) NOT NULL DEFAULT 'master',
    parent_id CHAR(36) NULL,
    job_id CHAR(36) NULL,
    name VARCHAR(255) NOT NULL,
    file_key VARCHAR(255) NULL,
    original_filename VARCHAR(255) NULL,
    mime_type VARCHAR(150) NULL,
    content_json JSON NOT NULL,
    ats_score INT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_resumes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_resumes_parent FOREIGN KEY (parent_id) REFERENCES resumes(id) ON DELETE SET NULL,
    CONSTRAINT fk_resumes_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE SET NULL,
    INDEX idx_resumes_user_kind (user_id, kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE optimizations (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    job_id CHAR(36) NOT NULL,
    resume_id CHAR(36) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    score_before INT NOT NULL DEFAULT 0,
    score_after INT NOT NULL DEFAULT 0,
    breakdown_json JSON NOT NULL,
    keyword_analysis_json JSON NOT NULL,
    draft_json JSON NOT NULL,
    blocked_reasons_json JSON NOT NULL,
    removed_hallucinations_json JSON NOT NULL,
    model VARCHAR(100) NOT NULL DEFAULT 'gemini-4-hydrogen',
    error_message TEXT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_opt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_opt_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
    CONSTRAINT fk_opt_resume FOREIGN KEY (resume_id) REFERENCES resumes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE optimization_changes (
    id CHAR(36) PRIMARY KEY,
    optimization_id CHAR(36) NOT NULL,
    section VARCHAR(150) NOT NULL,
    item_path VARCHAR(255) NOT NULL,
    before_text TEXT NOT NULL,
    after_text TEXT NOT NULL,
    targeted_terms_json JSON NOT NULL,
    decision VARCHAR(32) NOT NULL DEFAULT 'pending',
    CONSTRAINT fk_oc_opt FOREIGN KEY (optimization_id) REFERENCES optimizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE applications (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    job_id CHAR(36) NOT NULL,
    resume_id CHAR(36) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Applied',
    applied_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    notes TEXT NOT NULL,
    contacts VARCHAR(255) NOT NULL DEFAULT '',
    interview_date DATE NULL,
    reminder_at TIMESTAMP(6) NULL,
    CONSTRAINT fk_app_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_app_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
    CONSTRAINT fk_app_resume FOREIGN KEY (resume_id) REFERENCES resumes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE application_events (
    id CHAR(36) PRIMARY KEY,
    application_id CHAR(36) NOT NULL,
    from_status VARCHAR(32) NULL,
    to_status VARCHAR(32) NOT NULL,
    note VARCHAR(255) NOT NULL DEFAULT '',
    at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_ae_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE alerts (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    name VARCHAR(200) NOT NULL,
    filters_json JSON NOT NULL,
    frequency VARCHAR(32) NOT NULL DEFAULT 'daily',
    channel VARCHAR(32) NOT NULL DEFAULT 'in_app',
    last_sent_at TIMESTAMP(6) NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_alerts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    ref_type VARCHAR(50) NULL,
    ref_id CHAR(36) NULL,
    read_at TIMESTAMP(6) NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_notif_user_read (user_id, read_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ingestion_runs (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    source_id CHAR(36) NOT NULL,
    source_name VARCHAR(200) NOT NULL,
    started_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    ended_at TIMESTAMP(6) NULL,
    fetched INT NOT NULL DEFAULT 0,
    inserted INT NOT NULL DEFAULT 0,
    updated INT NOT NULL DEFAULT 0,
    errors INT NOT NULL DEFAULT 0,
    log TEXT NOT NULL,
    CONSTRAINT fk_ir_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_ir_source FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE filter_presets (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    name VARCHAR(150) NOT NULL,
    filters_json JSON NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_fp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE apply_clicks (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    job_id CHAR(36) NOT NULL,
    source_url VARCHAR(1024) NOT NULL,
    clicked_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_ac_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_ac_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
