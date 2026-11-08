# Kings and Priests Online University (KPOU)

KPOU is being developed as an online university platform. This repository
currently contains a static, responsive website with client-side program
discovery; it does not yet include university operations or backend services.

## Codebase audit

The inspected repository contains four files:

- `index.html` — a single-page site with navigation, a hero, six illustrative
  academic program cards, three sample learning events, and an admissions
  preview.
- `styles.css` — the page's visual styles, mobile breakpoints, and reduced-motion
  handling.
- `app.js` — client-side program search, credential-level filters, an empty state, and a
  `/` keyboard shortcut to focus search.
- `README.md` — project description.

### Existing behavior and issues

- Search and credential-level filters work together against hard-coded card
  metadata.
- The page is responsive and includes focus-visible styles and a reduced-motion
  preference.
- Programs and events are explicitly illustrative content, not official
  university records or an active calendar.
- The previous community-guide version had resource links pointing to a
  reserved `.example` email domain; those nonfunctional links were removed in
  the rebrand.
- Event dates remain static and are not date-aware.
- There is no build configuration, package manifest, or automated test suite.

### Requested modules not present

There are no MINDSPRINT references or Firebase code/configuration in this
checkout. It has no authentication, Firestore, role-based access control,
admissions workflow, student or lecturer portal, administrator dashboard,
learning management system, course materials, assignments, examinations,
results, transcripts, student information system, or tuition management.
There is no persisted application data to migrate in the inspected files.

## Implemented first step

The public university homepage and academic program discovery are in place,
retaining client-side search and filters. Admissions submission, portals,
academic records, payments, and Firebase integration remain future modules and
must be designed and tested before being presented as working services. No
Firebase credentials or project configuration were found in this repository.

## Run locally

Open `index.html` in a browser. The current static page needs no package install
or build step.
