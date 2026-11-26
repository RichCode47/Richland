# Kings & Priests Online University (KPOU)

KPOU retains its original public HTML/CSS/JavaScript design, logo, programme catalogue
presentation and graduation gallery. The active Express runtime now uses PostgreSQL
through Prisma for programmes, admissions, accounts, enrolment, courses and announcements.

## Current verification status

- Prisma schema validation and client generation passed.
- Production static build passed.
- 76 automated tests passed, including 22 full-stack SQL/security workflow tests.
- SQL tests execute generated Prisma SQL and both migrations on an isolated PGlite
  PostgreSQL WASM engine through a test-only pool. No fake database responses are
  used in those 22 tests. This does not verify an installed PostgreSQL server.
- Actual localhost PostgreSQL migration and connectivity checks remain blocked
  in the agent environment: Windows socket error 10013 / EACCES. Live service
  readiness and browser end-to-end behavior are not claimed.
- No production deployment, production migration or external email was performed.

## Requirements and setup

Use Node.js 22.12+ or a supported newer Node release, npm, and PostgreSQL.
Prisma's installed requirement is ^20.19 || ^22.12 || >=24.0.

1. Copy .env.example to .env if .env does not already exist.
2. Set DATABASE_URL for your existing local database; the observed configuration
   is 127.0.0.1:5433/kpou_dev. Do not overwrite working credentials.
3. Set APP_ORIGIN to the exact browser origin, e.g. http://127.0.0.1:3000.
4. Run npm ci.
5. Run npm run test:db to verify the actual local service.
6. Run npm run db:validate and npm run db:migrate.
7. Optionally run npm run seed:dev for the confirmed ten programme identities,
   roles and confirmed Facebook setting. It only creates missing development
   records; existing data is preserved. It never opens an intake.
8. Run npm test and npm run build.
9. Run npm start and open http://127.0.0.1:3000.
10. In another terminal, run npm run verify:live.

Run those commands in your normal PowerShell terminal when the agent environment
denies socket access. The guarded launcher checks the real database, applies migrations, tests/builds,
selects a free application port, starts the app hidden, and runs live CRUD/HTTP
verification. It prints the URL and the exact command to stop its process:

~~~powershell
Set-Location 'C:\Users\gaspe\Downloads\CV_Collection_2026-10-27\Richland'
.\scripts\start-local.ps1 -SkipInstall -SeedDevelopmentCatalogue
~~~

Do not change execution policy or firewall rules to run this script. If script
execution is restricted, run the individual npm commands above in PowerShell.

npm start serves the frontend and API together; a separate API process is
optional (npm run start:api, port 3001). The frontend uses relative /api URLs, so
no cross-origin setup is required. npm run start:preview now starts the actual
PostgreSQL application too.

## Safe migration policy

The new migration adds nullable profile/application fields, session CSRF hashes,
programme delivery/tuition information, announcement audiences, email verification
tokens and persistent rate-limit buckets. It does not drop tables or change
existing IDs, passwords, relationships or records. Apply it with migrate deploy.

If the installed database was created manually and Prisma reports P3005 (an
unbaselined nonempty schema), first back up and compare its schema with the initial
migration. Only after confirming that the initial schema was already applied,
record that fact with:

~~~powershell
npx prisma migrate resolve --applied 20261027000000_init
npm run db:migrate
~~~

Never use migrate reset, force-reset or an unreviewed db push on existing records.
The agent has not verified whether that baseline step is necessary on your server.

## First administrator

Self-registration creates applicants only. Roles cannot be supplied by public
registration. Provision an administrator once from a trusted terminal; no default
password is installed.

~~~powershell
$env:ALLOW_ADMIN_BOOTSTRAP = 'true'
$env:KPOU_ADMIN_EMAIL = Read-Host 'Administrator email'
$secretPassword = Read-Host 'Administrator password (12+ characters)' -AsSecureString
$env:KPOU_ADMIN_PASSWORD = [Net.NetworkCredential]::new('', $secretPassword).Password
try { npm run bootstrap:admin }
finally {
  Remove-Item Env:KPOU_ADMIN_PASSWORD,Env:KPOU_ADMIN_EMAIL,Env:ALLOW_ADMIN_BOOTSTRAP -ErrorAction SilentlyContinue
}
~~~

The command refuses to overwrite an existing account. Existing administrators
manage roles from /portal.html. The last active administrator cannot be removed.
Role changes revoke the affected user's sessions.

## User workflows

- /account.html: applicant account creation, login, recovery and email verification.
- /portal.html: profile and role-specific dashboards.
- /admin.html: intake publication, application review, immutable acceptance letters,
  approved programme details and verified social settings.
- /admissions.html: applicant submission, private tracking and printable acceptance letter.
- /courses.html: course catalogue; add ?id=COURSE_UUID for an individual course.
- /announcements.html: public and signed-in role-scoped announcement feed.

Administrators create academic years, semesters, courses and lecturer assignments.
Only an accepted application belonging to the signed-in account can create a student
record. The transaction assigns a unique student number and student role.
Students register for available courses in their approved programme and record
self-reported learning progress. This progress does not modify official grades.
Assigned lecturers publish secure external learning-material links and see their
course registrations. Binary file uploads are not included.

No academic course content, fees, admission dates or accreditation claims are
invented. Publish only information approved by KPOU.

## Authentication and security

Passwords use scrypt with per-password random salts. Sessions use opaque random
tokens stored as SHA-256 hashes in PostgreSQL. Production cookies are Secure,
HttpOnly, SameSite=Lax, host-only and expiring. The CSRF cookie is intentionally
readable by the frontend and is bound to a server-side session hash. Writes check
CSRF and Origin/Sec-Fetch-Site. Authenticated data is not cached.

Authorization is enforced server-side; roles are read from PostgreSQL on each
authenticated request. Input schemas are allowlisted. ORM parameters, restricted
static files, security headers, output via textContent, serializable admissions
transactions and persistent database-backed rate limits protect data.

Configure TRUST_PROXY_HOPS only for your known deployment proxy. The default 0
does not trust arbitrary forwarded headers. Behind Vercel, review proxy topology
before setting it to 1. Rate limits are shared through PostgreSQL.

## Email verification and recovery

Optional server-side EMAIL_DELIVERY_URL (HTTPS) and EMAIL_DELIVERY_KEY integrate
a trusted delivery service. It accepts {to, template, actionUrl}; template is
verify-email or reset-password. APP_ORIGIN generates the browser link. Tokens are
hashed in PostgreSQL, expire, and can be consumed once. Links use URL fragments
and the account page removes them from the address bar on load.

Without a configured delivery service, email recovery/verification report explicit
unavailability. No email delivery is simulated. The transport was tested with a
capture-only function, not a real provider.

## API

/api is canonical; /api/v1 is an equivalent compatibility prefix.

| Area | Routes |
| --- | --- |
| Health | GET /health/live, /health/ready; GET /health aliases readiness |
| Accounts | GET /auth/session, /auth/profile; POST /auth/register, /auth/login, /auth/logout; PATCH /auth/profile |
| Recovery | POST /auth/forgot-password, /auth/reset-password, /auth/request-verification, /auth/verify-email |
| Programmes | GET /programs, /programs/:slug; GET/POST /admin/programs; PUT/DELETE /admin/programs/:slug |
| Intakes | GET /admission-periods; PUT /admin/admission-periods/:slug |
| Applications | POST /applications, /applications/status; GET /my/applications, /admin/applications; PUT /admin/applications/:reference/decision |
| Students | POST /student/register; GET /student/profile; POST /student/enrolments; PUT /student/progress/:courseId |
| Courses | GET /courses, /courses/:id, /lecturer/courses, /admin/courses; POST /admin/courses; PUT/DELETE /admin/courses/:id |
| Teaching | PUT /admin/courses/:id/lecturer; POST /courses/:id/materials; PUT /courses/:id/materials/:materialId |
| Calendar | GET /semesters, /admin/academic-years; POST /admin/academic-years, /admin/semesters |
| Notices | GET /announcements, /admin/announcements; POST /admin/announcements; PUT/DELETE /admin/announcements/:id |
| Administration | GET /dashboard, /admin/users, /admin/students, /admin/lecturers; PUT /admin/users/:id, /admin/students/:id |
| Contacts | GET /social-settings, /admin/social-settings; PUT /admin/social-settings |

Errors contain message plus error.code, error.message and error.requestId. Private
tracking never returns an access-code hash. Public programme fields match the
existing frontend's snake_case contract.

## Vercel preparation

npm run build generates Prisma and copies only allowlisted frontend files/assets
to public/. api/index.js initializes and reuses the PostgreSQL application per
function instance. vercel.json rewrites /api requests to that function.

Use a hosted, TLS-enabled PostgreSQL service reachable from Vercel; localhost in
your laptop cannot serve a hosted deployment. Set DATABASE_URL, APP_ORIGIN to the
exact HTTPS deployment origin, NODE_ENV=production and DATABASE_POOL_MAX=3.
Use a provider's pooled connection URL; configure your deployment's trusted proxy
count. Configure the optional email transport separately.

Apply reviewed migrations to staging using an authorized operator/CI before
deployment. Test actual signup/login, role access, applications, enrolment and
announcement feeds on staging. For production, repeat against the intended
database and exact deployment origin. No secrets belong in frontend code,
public/, Git or build artifacts. Deployment is prepared but has not been run.

## Tests and legacy boundary

npm test runs all unit, regression, frontend-behavior and embedded-SQL tests.
npm run test:sql isolates the 22 new SQL workflow/security tests.
npm run test:db and npm run verify:live require actual network access.

legacy-server.js, applications-api.js and old Firebase seed/test helpers are
retained for historical regression comparison only. They are not imported by the
active runtime or Vercel API; firebase-admin is removed from runtime dependencies
and package-lock.json. No Firebase project was accessed or altered. Any external
Firebase records/accounts have not been imported into PostgreSQL.

See REPAIR_REPORT.md for findings, file inventory, evidence and acceptance status.

## Local icons

Facebook and WhatsApp use local PNG assets extracted from the supplied Vecteezy
sheet. All 18 colour platform icons and the original license PDF are retained
under assets/icons/social. Visible footer attribution is included. Additional
platforms are not linked until KPOU supplies confirmed destinations.
Decorative, colour-inheriting SVG interface icons enhance navigation and account
actions without changing labels or introducing a runtime dependency.

## Downloadable application booklet

assets/downloads/KPOU_Application_Form.pdf contains a confirmed programme overview
and two fillable application pages (14 interactive fields). The admissions page
and homepage footer link to the download. Rebuild it with
python scripts/build-application-form.py using ReportLab. Fees, deadlines and
private return channels must be confirmed by admissions. Completing this PDF does
not submit an online application or create a database record automatically.
