# Project Structure

- **Classification:** fullstack web application; one static HTML/CSS/JavaScript client and one Express API process.
- **Tracked baseline:** the current Git commit tracks `index.html`, `app.js`, `styles.css`, and `README.md`. The KPOU pages, API, Firebase configuration, and tests currently in the worktree are untracked or modified local work.
- **Client pages:** public homepage/catalogue; program detail; admissions; contact; administrator sign-in/settings. No student or lecturer portal page exists.
- **Server layer:** `server.js` serves the static site and exposes public catalogue/intake/social/config endpoints and administrator-only settings endpoints.
- **Data access:** server handlers use Firebase Admin SDK/Firestore directly; Firestore rules deny browser access. There is no repository/service layer or relational ORM.
- **Shared client code:** `styles.css` styles all pages; `social.js` renders social contacts on public pages; `programs.js` owns the canonical ten-program list.
- **CLI entry points:** `scripts/seed-firebase.js` seeds programs and the historical intake; `scripts/set-user-role.js` assigns Firebase custom claims.
- **Configuration:** `package.json`/lockfile, `.env.example`, `.gitignore`, `firebase.json`, `firestore.rules`, and `.vscode/tasks.json`. Local `.env` is ignored and was not read.
- **Measured source inventory:** 5 HTML, 12 JavaScript, 1 CSS, 1 package manifest, 1 Firebase config, 1 rules file, and 1 README, excluding `node_modules`; the 12 JavaScript files include tests and scripts.
- **Absent requested domains:** no PostgreSQL/Prisma schema or migrations, user registration/password/session subsystem, admissions application/document workflow, student/lecturer records, enrolments, LMS materials/assignments, examination engine/question bank, results/transcripts, payment ledger/provider integration, or OpenAPI document was found in the project source.
- **No production data access:** no Firebase export or production database was performed. The source reveals a small set of Firestore document shapes but cannot establish which documents/users exist remotely.
