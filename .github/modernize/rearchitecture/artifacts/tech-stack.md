# Existing Technology Stack

- **Runtime:** Node.js server; the prior local launch reported Node 26.8.1. `package.json` declares Node `>=20`.
- **Server:** Express `^5.1.0`, Helmet `^8.1.0`, dotenv `^16.6.1`.
- **Backend identity/data:** Firebase Admin `^14.5.0`, Application Default Credentials, Firebase Authentication custom claims, Cloud Firestore.
- **Browser identity:** Firebase Web SDK `11.10.0` imported from `www.gstatic.com` in `admin.js`; session persistence is browser-managed.
- **Client:** plain HTML, CSS, and browser JavaScript; no bundler or frontend framework.
- **Tests:** Node built-in test runner (`node --test`); frontend tests use a small in-file DOM stub.
- **Configuration/runtime delivery:** Express static file serving; `PORT` defaults to 3000. Firebase project/web-app values are read from environment variables.
- **Firebase-specific configuration:** `firebase.json`, `firestore.rules`, Firebase seed and role-assignment scripts.
- **Not present:** `pg`, PostgreSQL client, Prisma, Argon2, server-side session store, CSRF middleware, rate limiter, OpenAPI tooling, object-storage SDK, payment SDK, Docker Compose, or deployment pipeline.
- **Migration blocker:** the running API and administrator authentication currently require Firebase services/credentials; Firebase browser auth configuration is also required for administrator sign-in. No PostgreSQL runtime/configuration is currently available in source.
