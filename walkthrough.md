# Security Summary

**Reviewed Files**: 52  
**Issues Resolved**: 13

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Refresh Token Rotation & Replay Detection | `server/security.ts`, `server/routes.ts`, `src/api/client.ts` | 150, 290, 45 | Refresh cookies could be reused multiple times without rotating or detecting stolen token replay, and concurrent frontend requests could race on refresh. | High | Fixed | Implemented atomic single-use refresh token rotation that revokes an entire user's refresh session family upon replay, paired with single-flight deduplication in the frontend client. |
| Unauthenticated Password Reset Overwrite | `server/routes.ts`, `server/security.ts`, `src/screens/LandingLoginScreen.tsx` | 355, 225, 42 | `POST /api/v1/auth/forgot` accepted a new password directly with no verification token and returned different messages depending on email existence. | High | Fixed | Replaced direct overwrite with neutral email-only token creation (`createPasswordResetToken`, SHA-256 stored, 30-min expiry), SMTP dispatch (`sendPasswordResetEmail`), single-use `POST /api/v1/auth/reset-password`, and authenticated `POST /api/v1/auth/change-password`. |
| Manual Resume Draft Anchor Preservation | `server/routes.ts`, `src/screens/AiEditReviewScreen.tsx` | 915, 72 | Direct draft edits bypassed structural checks against the master resume and fired rapid un-debounced saves on every keystroke. | Medium | Fixed | Preserved master structural anchors (contact details, employers, titles, dates, education, certifications) on `PATCH /api/v1/optimizations/:id/draft` and added a 500ms debounce in `AiEditReviewScreen.tsx`. |
| Collection Ownership & Outbound Company URL Checks | `server/routes.ts`, `backend/.../SourcesController.java` | 785, 1140, 57 | `POST /api/v1/saved` did not verify collection ownership, and `POST /api/v1/companies` stored careers URLs without checking private/internal addresses or board slug characters. | Medium | Fixed | Added per-user `collectionId` verification on `POST /saved`, validated `careersUrl` with `validateSafeOutboundUrl` / `OutboundUrlValidator`, and restricted extracted ATS board slugs to `[a-zA-Z0-9._-]+`. |
| Oversized File Upload Error Handling | `server/routes.ts` | 530 | Exceeding the 5 MB resume upload limit threw a raw Multer error instead of a structured client error response. | Medium | Fixed | Wrapped `upload.single('file')` in an explicit middleware returning HTTP `413` (`FILE_TOO_LARGE`) or `400` JSON errors with clean field metadata. |
| Missing Ownership Check on Job & Resume Actions | `server/routes.ts` | 730, 998 | `POST /jobs/:id/apply-click` accepted arbitrary job IDs and unvalidated URLs, and `POST /applications` accepted a `resumeId` without checking account ownership. | Medium | Fixed | Added per-user ownership verification for both `jobId` and `resumeId` and restricted recorded outbound apply URLs to `http://` or `https://`. |
| Unbounded AI Model Calls | `server/aiService.ts` | 29 | Gemini requests did not enforce a request timeout, risking hung worker requests or unhandled malformed responses. | Medium | Fixed | Added a 45-second `AbortController`/timeout wrapper (`withAiTimeout`) and hardened JSON parsing (`safeParseAiJson`) across resume parsing, job extraction, and resume rewriting. |
| AI Section Regeneration Guard Bypass | `server/routes.ts` | 917 | Passing a user `note` to `POST /optimizations/:id/regenerate` could skip strict anti-hallucination validation on other fields and unverified numeric claims. | Medium | Fixed | Enforced `validateOptimizedDraftAgainstMaster` on all regenerated drafts, exempting only gap terms explicitly acknowledged in the user's note while still anchoring employers, titles, dates, education, projects, and unverified metrics. |
| Unsafe External Redirect Trigger | `src/screens/ApplyRedirectScreen.tsx` | 154 | Opening the employer listing relied on `window.open` with minimal URL protocol checking. | Medium | Fixed | Replaced `window.open` with a declarative `<a target="_blank" rel="noopener noreferrer">` anchor gated by an explicit `/^https?:\/\//i` URL check. |
| Missing Security Headers & API Error Boundary | `server.ts` | 31 | Express left `X-Powered-By` enabled and lacked `X-Content-Type-Options`, `Referrer-Policy`, and a clean `/api/*` JSON 404/parse error handler. | Low | Fixed | Disabled `x-powered-by`, added `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`, and added JSON `404` and malformed-JSON error middleware. |
| Java Backend Route Parity & Response Shape | `backend/src/main/java/com/jobpilot/sources/SourcesController.java`, `AuthController.java`, `AlertsController.java` | 31, 47 | Spring Boot codebase had a controller typo, missing DB-backed refresh rotation/reset endpoints, missing ingestion run tracking, and incomplete job/application filtering parity. | Medium | Fixed | Fixed controller types, added Flyway `V2__password_reset_tokens.sql`, DB-backed refresh rotation & password reset/change endpoints, real ingestion run tracking, and full JUnit + Vitest coverage. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Password Storage & Lockout | `server/security.ts`, `server/routes.ts` | Uses Node `crypto.scrypt` with random per-user salts, constant-time `timingSafeEqual` verification, and locks accounts for 15 minutes after 5 failed login attempts. |
| Session Tokens & Refresh CSRF | `server/security.ts`, `server/routes.ts` | Access JWTs stay strictly in memory (never `localStorage`/`sessionStorage`); refresh tokens use `HttpOnly`, `SameSite=Lax` cookies with database-stored SHA-256 hash rotation, replay-family revocation, and `X-Requested-With: JobPilotSPA` header checks. |
| Database Queries | `server/db.ts`, `server/routes.ts` | All SQLite queries use bound `?` parameters via `better-sqlite3`, eliminating SQL concatenation injection. |
| SSRF Protection | `server/security.ts`, `server/ingestion.ts`, `backend/.../OutboundUrlValidator.java` | Validates outbound URLs to permit only `http:`/`https:`, blocking `localhost`, `.local`, `.internal`, IPv6 loopback/ULA/link-local, and RFC1918/CGNAT/AWS IMDS IPv4 ranges before outbound fetches. |
| Path Traversal & Upload Validation | `server/routes.ts` | Resume uploads validate both extension and binary magic bytes (`%PDF-` / `PK` ZIP), store files under UUID keys inside `storage/resumes/`, and confine downloads with `path.resolve` prefix checks. |
| Dependency Security | `bun.lock` | `bun audit` verified 453 installed packages with 0 known vulnerabilities. |

## PoC Verification

### 1. Cross-User Access Isolation (IDOR Prevention)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership Verification |
| Impact | High |
| Affected File | `server/routes.ts:730,998` (and scoped queries across `/jobs`, `/resumes`, `/applications`, `/alerts`) |
| Test Scenario | User B requests User A's private resume (`GET /api/v1/resumes/:id`), private job (`GET /api/v1/jobs/:id`), or creates an application referencing User A's `resumeId` (`POST /api/v1/applications`). |

#### How It Was Fixed
Every user-owned table (`resumes`, `jobs`, `applications`, `alerts`, `sources`, `companies`, `optimizations`) filters `WHERE id = ? AND user_id = ?` using the authenticated `req.user.userId` from the verified JWT, and `POST /applications` verifies `resumeId` belongs to the caller before linking.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User B sends `POST /api/v1/applications` with `{ jobId: userBJobId, resumeId: userAResumeId }` | Request passes `requireAuth` as User B |
| 2 | `server/routes.ts` queries `SELECT id FROM resumes WHERE id = ? AND user_id = ?` with `(userAResumeId, userBId)` | No matching row returned |
| 3 | Route immediately returns HTTP `404` (`NOT_FOUND`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Automated integration tests (`tests/unit/apiSecurityAndCrud.test.ts`) confirmed cross-user reads, downloads, and cross-user resume linking in applications all return `404` without leaking data.

---

### 2. SSRF Rejection on Manual Job URL Import

#### Summary
| Field | Value |
|---|---|
| Issue Type | Server-Side Request Forgery (Internal Network URL) |
| Impact | High |
| Affected File | `server/security.ts` & `server/routes.ts` |
| Test Scenario | Authenticated user submits `http://127.0.0.1:3000/api/health` and `http://169.254.169.254/latest/meta-data/` to `POST /api/v1/jobs/import`. |

#### How It Was Fixed
`validateSafeOutboundUrl` parses the target URL and rejects non-HTTP(S) schemes, credentials in URLs, loopback/local hostnames, link-local metadata IP ranges (`169.254.0.0/16`), and private IPv4/IPv6 addresses prior to executing `fetch`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Import payload arrives at `POST /api/v1/jobs/import` | Handler validates input schema |
| 2 | `fetchJobPostingFromUrl` invokes `validateSafeOutboundUrl(url)` | IP/hostname matched against blocked loopback and metadata CIDR checks |
| 3 | Throws `Blocked private or metadata URL` before any socket opens | **Handled Safely (HTTP 400)** |

#### Conclusion
**Fix Verified** - Integration tests verified both localhost and cloud metadata URLs are rejected with HTTP `400` without making outbound requests.

---

### 3. Path Traversal & Oversized Upload Enforcement

#### Summary
| Field | Value |
|---|---|
| Issue Type | Path Traversal & Unhandled Multipart Size Limit |
| Impact | Medium |
| Affected File | `server/routes.ts:482` |
| Test Scenario | Request to `GET /api/v1/resumes/..%2F..%2Fetc%2Fpasswd/download?format=original` and upload of a 5.5 MB PDF payload to `POST /api/v1/resumes`. |

#### How It Was Fixed
Downloads look up the resume row scoped by `user_id` first, then resolve `path.resolve(RESUME_STORAGE_DIR, path.basename(row.file_key))` and assert containment inside `RESUME_STORAGE_DIR`. Multipart uploads wrap Multer's 5 MB limit error into a structured HTTP `413` JSON response, and check binary magic bytes (`%PDF-` or ZIP `PK`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Traversal path arrives at `GET /api/v1/resumes/:id/download` | Database lookup for `id` + `user_id` returns null (`404`) and `path.resolve` blocks escaping `storage/resumes/` |
| 2 | 5.5 MB upload arrives at `POST /api/v1/resumes` | Multer wrapper catches `LIMIT_FILE_SIZE` and responds with HTTP `413` JSON |
| 3 | Spoofed `.pdf` starting with `NOT_A_PDF` arrives | Magic-byte check rejects upload with HTTP `400` (`INVALID_FILE_SIGNATURE`) |

#### Conclusion
**Fix Verified** - Automated security tests verified `404` on traversal attempts, `413` on >5 MB payloads, and `400` on invalid magic bytes.

---

### 4. Brute-Force Login Lockout & Refresh CSRF Protection

#### Summary
| Field | Value |
|---|---|
| Issue Type | Credential Brute Force & Cookie Refresh CSRF |
| Impact | High |
| Affected File | `server/routes.ts` |
| Test Scenario | 5 consecutive wrong password attempts on `POST /api/v1/auth/login`, and `POST /api/v1/auth/refresh` without the `X-Requested-With: JobPilotSPA` header. |

#### How It Was Fixed
Failed logins increment `failed_login_attempts` atomically and set a 15-minute `locked_until` timestamp after the 5th failure, returning HTTP `423`. `POST /auth/refresh` enforces `X-Requested-With: JobPilotSPA` and rotates the SHA-256 hashed refresh token in SQLite on every call.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | 5 wrong login attempts hit `POST /api/v1/auth/login` | Counter reaches 5 and sets `locked_until` |
| 2 | 6th login attempt (even with correct password) | Returns HTTP `423` (`ACCOUNT_LOCKED`) |
| 3 | `POST /api/v1/auth/refresh` sent without `X-Requested-With` header | Returns HTTP `403` (`CSRF_REQUIRED`) |

#### Conclusion
**Fix Verified** - Integration tests confirmed account lockout (`423`), CSRF header enforcement (`403`), refresh rotation, and logout token revocation (`401`).
