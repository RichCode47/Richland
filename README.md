# Kings and Priests Online University (KPOU)

The public website presents KPOU's ten-program academic catalogue, graduation
gallery, historical intake information, and contact options. Program details,
admission periods, and social media settings are served through Firebase.

## Local setup

Requirements: Node.js 20 or newer, a Firebase project with Authentication and
Cloud Firestore enabled, and Firebase Admin credentials available through
Application Default Credentials.

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env`. Set the Firebase project ID and the web app's
   API key, Auth domain, and App ID. These web configuration values identify
   the Firebase client; they are not service-account credentials.
3. Configure server credentials using Application Default Credentials (for
   local development, `gcloud auth application-default login`; in deployment,
   use the hosting platform's service identity). Do not commit service-account
   keys or place them in browser configuration.
4. Deploy the restrictive Firestore rules with the Firebase CLI:
   `firebase deploy --only firestore:rules`.
5. Seed the canonical ten programs and archive the July 2026 intake with
   `npm run seed`.
6. Start the website with `npm start` and run its tests with `npm test`.

The `academicPrograms`, `admissionPeriods`, and `siteSettings/social` Firestore
documents are accessed through the server API. Direct client access is denied
by Firestore rules. Administrator API requests require a Firebase ID token
whose administrator role was assigned through a trusted Admin SDK identity.
To assign a role, set `KPOU_USER_UID` and `KPOU_USER_ROLE` (`administrator`,
`lecturer`, or `student`) in the local environment, then run `npm run set-role`.

## Running tests

Run `npm test` for the full suite or `npm run test:api` for the versioned API
checks. HTTP tests send requests through Node's HTTP parser and the real Express
middleware and routes using in-memory streams. They run without opening a local
network port and require no additional testing dependencies.

The application tests use database and authentication fixtures. The separate
`npm run test:db` command checks connectivity to the local `kpou_dev` database.

## Vercel website preview

Vercel builds the public website with `node scripts/build-vercel.js`. The
generated `public/` directory contains only the explicitly published website
files, original assets, and Bootstrap distribution files. All preview pages
display an availability notice.

The `api/index.js` entry point exports a read-only Express preview app, while
Vercel serves the explicit `public/` output directory as static files. It presents the
ten programs defined in source and the confirmed social contact settings.
Applications, private status lookups, sign-in, and administrator actions return
an unavailable response. No admission intake is opened. Database readiness
returns HTTP 503 until the hosted PostgreSQL backend is implemented and connected.
Firebase services are not initialized by the preview deployment.

## Public navigation and heroes

The public pages use the installed Bootstrap 6 alpha stylesheet and module
bundle, served locally through two explicit `/vendor/bootstrap/` routes.
The sticky navbar becomes a keyboard-accessible drawer on smaller screens.
The homepage includes a graduation-photo hero, qualification shortcuts that
filter the program catalogue, and an admissions hero linking to published
intake information. Admission availability remains controlled by the API.

The graduation gallery uses a Bootstrap 6 carousel with nine supplied original
photographs, previous/next buttons, slide indicators, keyboard and touch
navigation, and a play/pause control. Photos fit within the frame without
cropping. Autoplay advances every six seconds, stops after manual navigation,
and starts paused when the visitor prefers reduced motion.

## Applicant registration and acceptance letters

Applicants register at `/admissions.html#apply` and receive a reference plus a
private access code. Both are required to check status at
`/admissions.html#track-application`. Downloadable tracking details are shown
after a confirmed submission; the private code is not stored in browser
storage, URLs, or plain text in Firestore. Keep it safe and contact admissions
if it is lost. These details provide access to applicant information.

The active Firebase-backed server stores applications in the `applications`
collection. Submission rechecks the published program and a future, open intake
inside a Firestore transaction. Direct Firestore client access stays denied.
Public submission and lookup requests have per-process rate limits; configure
deployment-level abuse protection and trusted proxy handling for scaled hosting.

Authorized administrators use `/admin.html` to publish confirmed intake dates,
review the latest 100 applications, and record under-review, acceptance, or
rejection decisions. Acceptance requires explicit administrator confirmation.
Final decisions and issued letter snapshots are preserved; repeated acceptance
requests return the original letter rather than issuing a different one.

Only accepted applicants receive a letter through their private status lookup.
The letter uses the supplied KPOU logo, approved applicant/program/intake data,
the issue date, and the Admissions Office designation. It has no invented fees,
signature, enrolment deadline, or accreditation claims. Applicants can print it
or choose Save as PDF in the browser print dialog. No emails are sent
automatically. Live use requires configured Firebase services, administrator
accounts, seeded programs, and an administrator-published future open intake.

## PostgreSQL migration status

The target backend is PostgreSQL with Prisma. The initial relational schema and
SQL migration are in `backend/prisma/`. The reviewed initial migration has been
applied to the local `kpou_dev` database. The public website and existing API
still use Firebase during this staged migration; no Firebase project or data
has been accessed or changed by the PostgreSQL work.

Set `DATABASE_URL` to a local or staging database only when running database
operations. Schema validation and client generation do not connect to a
database; if `DATABASE_URL` is absent, Prisma CLI configuration uses only a
local `kpou_dev` URL. Do not apply migrations to production without explicit
approval.

The versioned Express API is a separate process so PostgreSQL development does
not interrupt the Firebase-backed site:

1. Configure `DATABASE_URL` in the ignored local `.env` file.
2. Generate the Prisma client with `npm run build`.
3. Start the API with `npm run start:api` (default: `127.0.0.1:3001`).
4. Check liveness at `/api/v1/health/live` and database readiness at
   `/api/v1/health/ready`.
5. Run API unit tests with `npm run test:api` and the read-only local database
   connectivity check with `npm run test:db`. The database check runs only
   against localhost `kpou_dev` and does not modify data.

## Social media settings

Open `/admin.html` and sign in with an authorized administrator account to
configure the WhatsApp number/message and visibility, or update the Facebook
destination. The Facebook profile supplied by KPOU and confirmed as official is
published by default. WhatsApp links and the floating button remain hidden
until an administrator confirms that the selected number is WhatsApp-enabled.
No Facebook Page Plugin is enabled.

WhatsApp links use the official `wa.me` click-to-chat format. On supported
phones they may open the WhatsApp app; on desktop they open WhatsApp Web when
available. Verify both configured numbers on real Android and iOS devices
before enabling the feature.

## Local preview without Firebase credentials

Run `npm run start:preview` and open http://127.0.0.1:3000. This serves the
complete public website and original assets with a visible preview notice.
It uses the source programme catalogue and keeps applications, account access,
and administrator actions unavailable. Set PREVIEW_PORT to choose another port.

The separate PostgreSQL API now includes GET /api/v1/programs,
GET /api/v1/programs/:slug and GET /api/v1/announcements. These routes use Prisma,
return active programmes and published announcements, and are not yet connected
to the public preview. Run it with `npm run start:api` on port 3001.

Validation on 26 November 2026: all 54 tests passed. Live PostgreSQL verification
was blocked by connection access being denied to 127.0.0.1:5433. Passing fixture
tests does not establish that the database-backed workflows are operational.
