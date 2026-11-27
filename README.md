# JobPilot — Personal Job Aggregator & AI Resume Optimizer

JobPilot pulls job openings from sanctioned company career feeds (Greenhouse, Lever, Ashby, SmartRecruiters, Workday/JSON-LD) and manual URL/JD imports into one sortable feed, computes an explainable ATS match estimate, tailors your resume truthfully with AI, and tracks every application through offer.

---

## 1. Architecture Overview

JobPilot includes two synchronized layers:

1. **AI Studio / Local Full-Stack Runtime (`server.ts` + `server/` + `src/`)**
   - Runs directly on port `3000` with Express, Vite + React + Tailwind CSS + TanStack Query + TipTap, SQLite (`data/jobpilot.db`) mirroring the 16-table PRD schema, `@google/genai` (`gemini-4-hydrogen`), `pdfjs-dist` / `mammoth` resume parsing, `pdfkit` / `docx` export generation, and live public ATS connectors.
2. **Production Java 21 / Spring Boot 3 / MySQL 8 / Redis Stack (`backend/` + `docker-compose.yml`)**
   - Java 21, Spring Boot 3.4, Spring Security (BCrypt + 15-min JWT + HttpOnly refresh cookie), MySQL 8 with Flyway (`V1__init_schema.sql`), Redis 7, Spring Scheduler, Apache Tika / POI / PDFBox, and OpenAPI 3 (`/swagger-ui.html`).

---

## 2. All 17 Implemented Screens

1. **Landing & Login** — Email/password login, 5-attempt account lockout, Forgot Password, Create Account.
2. **Sign-Up & Job Preferences** — 3-step onboarding wizard with step persistence and Step 3 skip option.
3. **Resume Upload & Parse Review** — `.pdf` / `.docx` up to 5 MB, two-column raw vs editable parsed review with uncertainty warnings.
4. **Dashboard** — 4 clickable KPI counters, 6 best matches, fresh watched-company openings, source health chip.
5. **Job Feed** — Search by title/skill/company, cursor pagination, URL-synced filters, save/hide, manual URL/JD import.
6. **Filters & Sort Drawer** — Multi-factor filters, named presets, Save as Alert, Reset to defaults.
7. **Job Detail** — 5–8 line AI brief, full JD expander, top 3 matched/missing skills, Optimize / Save / Hide / View Original.
8. **ATS Analysis** — Deterministic 40/25/20/15 score dial (80% target), breakdown bars, implied vs gap keywords, AI launch.
9. **AI Edit & Review (Diff View)** — Section outline, word-level green/red diff, TipTap manual editor, per-change/bulk Accept/Reject, section regeneration, <80 blocker banner.
10. **Optimized Resume Preview & Download** — Single-column, Classic, Compact templates; selectable-text PDF & DOCX exports via 10-min signed URLs with readback check.
11. **Apply Redirect & Confirmation** — Multi-source picker (company career page first), click logging, "Did you apply?" prompt.
12. **Saved Jobs & Collections** — Collections sidebar, inline notes, closed listing status ("No longer listed").
13. **Applications Tracker** — 6-column Kanban (Applied, Screening, Interview, Offer, Rejected, Withdrawn) + Table toggle, detail drawer, status event history, follow-up reminders.
14. **Companies & Sources** — Starter companies list, ATS auto-detection from career URL, watch/mute toggle, platform connector configuration & manual sync.
15. **Alerts & Notifications** — Saved search alerts (instant/daily/weekly), notification bell & full Notification Center.
16. **Resume Library & Versions** — Master resume pinned at top, rename, duplicate, delete, download, Compare with Master, Upload new master.
17. **Settings & Ingestion Health** — Profile, preferences, notifications, AI tone/length/target/guardrail options, JSON data export, account deletion, connector run logs & retry.

---

## 3. Running Locally (AI Studio / Node.js Runtime)

### Prerequisites
- Node.js 20+ and npm

### Linux / macOS
```bash
cp .env.example .env
# Add your GEMINI_API_KEY in .env (or AI Studio Secrets)
npm install
npm run dev
```

### Windows (PowerShell)
```powershell
Copy-Item .env.example .env
# Edit .env and set GEMINI_API_KEY
npm install
npm run dev
```

Open `http://localhost:3000`.

---

## 4. Production Deployment with Docker Compose (Spring Boot + MySQL 8 + Redis)

### Prerequisites
- Docker Engine 24+ and Docker Compose v2

### Startup
```bash
cp .env.example .env
# Fill in MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, JWT_SECRET (32+ chars), CONNECTOR_ENCRYPTION_KEY, GEMINI_API_KEY
docker compose up -d --build
```

- Frontend: `http://localhost:3000`
- Spring Boot API: `http://localhost:8080/api/v1`
- OpenAPI Swagger UI: `http://localhost:8080/swagger-ui.html`

### Shutdown
```bash
docker compose down
```

---

## 5. Database Backup & Restore (MySQL 8)

### Backup
```bash
docker exec jobpilot-mysql mysqldump -u root -p"$MYSQL_ROOT_PASSWORD" jobpilot > jobpilot_backup_$(date +%F).sql
```

### Restore
```bash
docker exec -i jobpilot-mysql mysql -u root -p"$MYSQL_ROOT_PASSWORD" jobpilot < jobpilot_backup_YYYY-MM-DD.sql
```

---

## 6. External Credentials & Configuration Notes

| Integration | Env Variable(s) | Notes |
|---|---|---|
| Gemini AI Optimization & Parsing | `GEMINI_API_KEY`, `AI_MODEL` | Required for AI resume parsing, JD summaries, and AI rewriting. |
| Public ATS Feeds (Greenhouse, Lever, Ashby, SmartRecruiters) | None required | Uses public, unauthenticated career-board endpoints. |
| Licensed Job Aggregator API | `AGGREGATOR_API_PROVIDER`, `AGGREGATOR_API_KEY` | Optional; unconfigured status shown honestly with Manual Import fallback. |
| Job-Alert Mailbox Parsing | `MAILBOX_IMAP_HOST`, `MAILBOX_IMAP_USER`, `MAILBOX_IMAP_PASSWORD` | Optional read-only mailbox integration for LinkedIn/Naukri/Hirist/Unstop alert emails. |
| SMTP Email Digests | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | Optional for email alert digests and password reset emails. |

---

## 7. Sandbox Environment Note

Inside the hosted Google AI Studio container, Java 21 (`mvn`), MySQL daemon, Redis, and Docker daemon are not pre-installed, so the live preview server runs the full-stack Node.js + Express + SQLite + `@google/genai` runtime (`server.ts`) on port `3000`, while the complete Java 21 Spring Boot 3 + Flyway MySQL 8 + Docker Compose stack is included in `backend/` and `docker-compose.yml` for containerized deployment.
