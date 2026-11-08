# Kings and Priests Online University (KPOU)

KPOU is being developed as an online university platform. This repository
currently contains a static, responsive website with client-side program
discovery; it does not yet include university operations or backend services.

## Codebase audit

The inspected repository contains four files:

- `index.html` — a single-page site with navigation, a hero, six hard-coded
  community listings, three sample events, and resource links.
- `styles.css` — the page's visual styles, mobile breakpoints, and reduced-motion
  handling.
- `app.js` — client-side listing search, category filters, an empty state, and a
  `/` keyboard shortcut to focus search.
- `README.md` — project description.

### Existing behavior and issues

- Search and category filters work together against hard-coded card metadata.
- The page is responsive and includes focus-visible styles and a reduced-motion
  preference.
- Listings and events are explicitly sample content, not university records.
- Resource links use the reserved `.example` email domain and cannot reach a
  real support address.
- Event dates are hard-coded without a year or date-aware behavior.
- There is no build configuration, package manifest, or automated test suite.

### Requested modules not present

There are no MINDSPRINT references or Firebase code/configuration in this
checkout. It has no authentication, Firestore, role-based access control,
admissions workflow, student or lecturer portal, administrator dashboard,
learning management system, course materials, assignments, examinations,
results, transcripts, student information system, or tuition management.
There is no persisted application data to migrate in the inspected files.

## Initial implementation scope

The first implementation step is the public university homepage and academic
program discovery, retaining the existing client-side search/filter behavior.
Admissions, portals, academic records, payments, and Firebase integration
remain future modules and must be designed and tested before being presented as
working services. No Firebase credentials or project configuration were found
in this repository.

## Run locally

Open `index.html` in a browser. The current static page needs no package install
or build step.
