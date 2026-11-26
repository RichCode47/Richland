# KPOU technical repair report — 26 November 2026

## 1. Root causes identified

- The old Vercel entry point intentionally selected a read-only preview with no
  application submission or authentication. This was implementation behavior,
  not a PostgreSQL outage.
- Public scripts requested /api routes, while the separate PostgreSQL service
  exposed /api/v1 routes and a different programme response shape.
- PostgreSQL held a comprehensive schema but most application routes were absent.
- Administration loaded Firebase browser SDKs and bearer-token authentication.
- Account, student, course, teaching, announcement and role-dashboard integration
  was missing from the PostgreSQL runtime.
- The local inspection environment denies socket connections, including loopback:
  Node EACCES (errno -4092) and Windows socket error 10013, observed consistently
  on ports 3000, 3001 and 5433. This cannot establish that PostgreSQL is down.
- PostgreSQL 18 binaries are installed. Its postgresql.conf and postmaster.pid
  declare port 5433, matching DATABASE_URL. Service connectivity and credentials
  remain unverified; no firewall or security settings were changed.

## 2. Repairs implemented

The active runtime now uses one same-origin Express application and Prisma/
PostgreSQL. /api and /api/v1 mount the same API router. Public programme DTOs match
the existing frontend. Runtime responses read PostgreSQL; no fallback mock
catalogue is returned when the database is unavailable.

Implemented account creation, login/logout, persisted sessions, profile updates,
optional email verification/recovery, administrator/lecturer/student/applicant
authorization, and role-specific dashboards.

Implemented programme management, intake publication, applications, private
tracking, administrator review, immutable acceptance-letter snapshots, accepted
applicant student registration, unique student numbers and programme association.

Implemented course management and pages, lecturer assignments, secure external
learning-material links, programme/semester-scoped course registration and
self-reported learning progress. Implemented announcement CRUD, publication dates,
drafts and role visibility. Administrator statistics read database counts.

The original logo, images, colours, typography and public page structure remain.
New navigation uses the existing responsive drawer and footer; new pages reuse
existing card/form styling. Screenshot/mobile/browser visual QA remains unverified.

Firebase administration imports and configuration were removed from active pages.
firebase-admin and its dependency tree were removed from package.json and the
lockfile. Legacy server/preview/seed helpers remain isolated for regression
comparison; the active server, API and build do not import them. External Firebase
records/accounts were neither accessed nor migrated.

## 3. Git safety and files

- Original project: C:\Users\gaspe\Downloads\CV_Collection_2026-10-27\Richland
- Pre-repair checkpoint: 53cb2b6.
- Repair branch: repair/postgresql-full-stack.
- No changes have been pushed, merged or deployed.
- Actual .env and generated Prisma files remain ignored.
- The complete modified/new file inventory is appended below.

## 4. Database changes

Migration: backend/prisma/migrations/20261126000000_runtime_integration/migration.sql.

Adds user profile fields, nullable session CSRF hash, programme delivery and
tuition information, application reference/tracking/application details and letter
snapshot, announcement audiences, EmailVerificationToken and RateLimitBucket.
A unique application reference index and token FK/indexes are included.

The migration contains additive DDL only. It preserves all existing rows, password
hashes, IDs and relationships; no table is dropped or reset. Both migrations
executed successfully in the isolated embedded PostgreSQL test engine. A separate
upgrade test inserted an original-schema user, ran the additive migration and
verified that its ID/password data remained intact.

Actual service migration deployment failed with P1001 because the agent cannot
connect. Do not report the installed database as migrated. A manually created,
unbaselined database may require a reviewed Prisma baseline before deploy; README
documents that conditional step without applying it automatically.

## 5. API endpoints

Canonical prefix: /api. /api/v1 is an equivalent alias.

| Area | Implemented endpoints |
| --- | --- |
| Health | GET /health/live, /health/ready, /health |
| Authentication | POST /auth/register, /auth/login, /auth/logout |
| Session/profile | GET /auth/session, /auth/profile; PATCH /auth/profile |
| Email recovery | POST /auth/forgot-password, /auth/reset-password, /auth/request-verification, /auth/verify-email |
| Programmes | GET /programs, /programs/:slug; GET/POST /admin/programs; PUT/DELETE /admin/programs/:slug |
| Admissions | GET /admission-periods; PUT /admin/admission-periods/:slug; POST /applications, /applications/status |
| Reviews | GET /my/applications, /admin/applications; PUT /admin/applications/:reference/decision |
| Student lifecycle | POST /student/register, /student/enrolments; GET /student/profile; PUT /student/progress/:id |
| Courses | GET /courses, /courses/:id, /admin/courses, /lecturer/courses; POST /admin/courses; PUT/DELETE /admin/courses/:id |
| Teaching | PUT /admin/courses/:id/lecturer; POST /courses/:id/materials; PUT /courses/:id/materials/:materialId |
| Calendar | GET /semesters, /admin/academic-years; POST /admin/academic-years, /admin/semesters |
| Announcements | GET /announcements, /admin/announcements; POST /admin/announcements; PUT/DELETE /admin/announcements/:id |
| Management | GET /dashboard, /admin/users, /admin/students, /admin/lecturers; PUT /admin/users/:id, /admin/students/:id |
| Social settings | GET /social-settings, /admin/social-settings; PUT /admin/social-settings |

Programme/course deletion deactivates records, preserving related academic data.
Final admissions decisions and their issued letters cannot be rewritten.
Authenticated state changes require the session-bound CSRF token.
API errors have message plus error.code/error.message/error.requestId.

## 6. Test evidence

| Check | Result |
| --- | --- |
| npm run db:validate | Passed |
| npm run db:generate | Passed |
| npm test | 76 passed; 0 failed; 0 skipped |
| Full-stack SQL/security tests | 22 passed; generated Prisma SQL executed against isolated PostgreSQL WASM engine |
| Initial and additive migration SQL | Passed in isolated SQL engine |
| Existing-record preservation | Passed in additive-upgrade test |
| Frontend script syntax | Passed for account, portal, courses, announcements, admin, shared session and admissions review |
| Public pages/assets/navigation/form identifiers | Passed through real Express middleware and in-memory HTTP |
| npm run build | Passed; public website/portal/assets generated |
| Build output allowlist | Checked; no .env, package or server files published at output root |
| npm run db:migrate / db:status | Failed: P1001, installed service unreachable from this environment |
| npm run test:db / verify:live | Failed: EACCES, Windows 10013 |
| Actual browser and device end-to-end tests | Not verified |
| Hosted deployment | Not performed |

The 76-test suite includes preserved legacy regression tests. Passing them is not
evidence of Firebase connectivity. The 22 new full-stack tests cover live SQL
behavior within the isolated embedded engine, not the installed TCP service.

## 7. Security and integrity improvements

- Per-password random scrypt salts; password hashes never returned.
- Random session/CSRF/tracking/recovery tokens; only their hashes stored.
- Expiring/revocable PostgreSQL sessions; Secure/HttpOnly/SameSite/host-only
  production session cookies. Auth state is not stored in localStorage.
- Origin/Sec-Fetch-Site and session-bound CSRF validation.
- Persistent, shared PostgreSQL rate limits for account and applicant operations.
- Server-side role checks, active-user checks and protected student/teaching data.
- Applicant signup cannot assign privileged roles. Student promotion requires an
  accepted application. Last-active-administrator removal is blocked.
- Assigned teaching permission is separate from student enrolment permission.
- Role changes/password resets revoke sessions; recovery tokens are one-time.
- Parameterized Prisma queries, validation allowlists, bounded result sets,
  security headers, restricted file serving, safe error messages and textContent.
- Serializable transaction/retry boundaries for admissions and student enrolment.
- No security control was bypassed to obtain database access.
- Email transport was capture-tested only. Without configuration, the app reports
  email unavailability rather than pretending delivery occurred.

## 8. Startup and outside-environment verification

Both processes started successfully during this session:
- Unified frontend/API: http://127.0.0.1:3000.
- Optional standalone API: http://127.0.0.1:3001.

The observed startup messages confirm listening processes. Socket restrictions
prevent a real browser-to-server or TCP PostgreSQL verification from this agent.
Refresh the existing browser tab to load the repaired runtime; database-backed
pages will show an error until the actual database is reachable and migrated.

In your normal Windows PowerShell terminal (outside the restricted agent), run:

~~~powershell
Set-Location 'C:\Users\gaspe\Downloads\CV_Collection_2026-10-27\Richland'
& 'C:\Program Files\PostgreSQL\18\bin\pg_isready.exe' -h 127.0.0.1 -p 5433
npm run test:db
npm run db:status
npm run db:migrate
npm run seed:dev
npm run build
npm start
~~~

Keep the existing .env credentials; do not overwrite them. seed:dev only accepts
the dedicated local kpou_dev database and creates missing canonical records
without inventing dates, course content or fees. It is optional on a populated DB.

In a second terminal in the same directory:

~~~powershell
npm run verify:live
~~~

verify:live checks the actual server/database version, performs reversible CRUD
inside a rolled-back transaction, and requests the homepage, database readiness,
programmes, courses and announcements over HTTP.

scripts/start-local.ps1 offers a guarded equivalent: it chooses a free port,
starts a hidden local process, and executes live CRUD/HTTP verification before
reporting success. It stops only its own process if verification fails. Do not modify execution
policy, firewall rules or security settings. Stop the existing project process
before running another server on port 3000, or configure a different PORT and its
matching APP_ORIGIN. First-administrator provisioning instructions in README use
secure interactive password input, never a default credential.

## 9. Deployment preparation

- Static build copies only approved public files/assets.
- Vercel API entry caches the Prisma-backed Express application per instance.
- Configure a reachable hosted PostgreSQL database, provider-pooled TLS URL,
  DATABASE_POOL_MAX=3 and exact HTTPS APP_ORIGIN.
- Configure trusted proxy hops for the verified deployment topology.
- Configure the optional trusted HTTPS email-delivery transport.
- Run reviewed migrations and actual CRUD on staging before releasing.
- Run all tests/build and browser/device workflows against that staging origin.
- No production database, Vercel project or domain was modified.

## 10. Acceptance status and remaining limitations

| Mandatory criterion | Current status |
| --- | --- |
| Frontend starts | Listening process and page-serving tests passed; browser rendering unverified |
| Backend starts | Both unified and standalone startup messages observed |
| Actual PostgreSQL connection verified | Blocked by EACCES/Windows 10013 |
| Actual migrations execute | Pending outside-environment execution; embedded SQL migration tests passed |
| Registration/login | Passed through SQL-backed integration tests; installed-service/browser path pending |
| Consistent API routes/formats | Passed both prefix and frontend contract tests |
| Programmes/courses from PostgreSQL | Passed SQL-backed tests; installed-service data pending |
| Admissions/student registration | Passed SQL-backed tests |
| Announcement creation/display | Passed SQL-backed API tests; browser rendering pending |
| Role dashboards | Passed server-side role/statistics tests; browser UI pending |
| Branding/design preserved | Original assets/styles retained; visual device QA pending |
| Automated tests | 76 passed; separate live database test remains blocked |
| Production build | Passed locally; hosted deployment not verified |

The complete live acceptance criteria have NOT been met. Remaining work requires
an unrestricted terminal for database checks/migrations, a configured email
provider to test actual delivery, and browser/device/staging verification.
External Firebase data/account migration has not been attempted. Material
management currently uses secure external links, not binary file uploads.
Official academic content, fees and future intake dates must be supplied/approved
by KPOU; no invented records are exposed to users.

## Complete file inventory

- .env.example
- .vercelignore
- README.md
- REPAIR_PLAN.md
- REPAIR_REPORT.md
- account.html
- account.js
- admin.html
- admin.js
- admissions.html
- admissions.js
- announcements.html
- announcements.js
- api/index.js
- app.js
- applications-admin.js
- backend/prisma/migrations/20261126000000_runtime_integration/migration.sql
- backend/prisma/schema.prisma
- backend/src/app.js
- backend/src/database/client.js
- backend/src/middleware/error-handler.js
- backend/src/public-files.js
- backend/src/routes/academic-routes.js
- backend/src/routes/admissions-routes.js
- backend/src/routes/auth-routes.js
- backend/src/routes/catalogue-routes.js
- backend/src/routes/management-routes.js
- backend/src/runtime.js
- backend/src/security/passwords.js
- backend/src/security/rate-limit.js
- backend/src/security/session.js
- backend/src/security/validation.js
- backend/src/server.js
- backend/src/services/catalogue-service.js
- backend/src/services/email-service.js
- backend/src/services/transactions.js
- backend/src/services/views.js
- backend/tests/full-stack.test.js
- contact.html
- courses.html
- courses.js
- index.html
- legacy-server.js
- package-lock.json
- package.json
- portal.css
- portal.html
- portal.js
- program.html
- program.js
- registration.js
- scripts/bootstrap-admin.js
- scripts/build-vercel.js
- scripts/seed-postgres.js
- scripts/start-local.ps1
- scripts/verify-live.js
- server.js
- session-client.js
- social.js
- test-support/sql-database.js
- test/preview.test.js
- vercel.json
