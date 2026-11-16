# Architecture Implementation Guide

This index is not the full contract. Do not implement from this file alone; follow the artifact paths below.

## Global artifacts

- `unit_graph.yaml` — all implementation workers: runtime entry points, source anchors, dependencies, and shared references. Find the assigned unit and preserve its outward signatures.
- `migration_boundary.yaml` — all workers: scope and staged cleanup. `must_rewrite` defines migration scope; source anchors are evidence, not rewrite targets.
- `wire_contracts.yaml` — API workers: filter by unit and preserve required request/response/error behavior.
- `shared_modules.yaml` — workers touching shared code: filter by `used_by_units`; use only listed `fields`.
- `cross_unit_state.yaml` — auth/API workers: filter flows where writer or reader unit matches the assignment; preserve role/session and verification gates.
- `seams.yaml` — cutover workers: filter `cut_between`; obey frozen Firebase-data rules and use explicit HTTP compatibility adapters.
- `project-structure.md`, `tech-stack.md`, `data-model.md` — all workers: observed source baseline and documented absences.

## Unit implementation guide

Each worker reads the corresponding `units/<name>/behavior.yaml`, `bindings.yaml`, and `unit_decomposition.yaml`. The decomposition file is advisory only (`commit: false`). Filter `wire_contracts.yaml` by `unit`, `shared_modules.yaml` by `used_by_units`, `cross_unit_state.yaml` by `writer.unit`/`reader.unit`, and `seams.yaml` by `cut_between`.

### `public-home` — `GET /`
- Read `units/public-home/*` for catalog/intake loading states, filters, and bindings.
- Preserve `public-program-list` in `wire_contracts.yaml`; use the shared styles, social renderer, and university media entries.
- Before DONE: report artifact paths read, preserved states, deferred enrollment work, and browser/test evidence.

### `program-detail` — `GET /program.html?slug=...`
- Read `units/program-detail/*` for slug handling, unpublished-value states, and route bindings.
- Preserve `public-program-detail`; reuse the shared social renderer/styles/logo.
- Before DONE: report preserved missing/invalid program behavior and tests.

### `admissions-page` — `GET /admissions.html`
- Read `units/admissions-page/*`; preserve the historical intake state and public program/intake contracts.
- Before DONE: report preserved draft filtering and archived July 2026 behavior with tests.

### `contact-page` — `GET /contact.html`
- Read `units/contact-page/*`; preserve both contact telephone links and conditional social link display.
- Before DONE: report social verification behavior and page tests.

### `admin-settings` — `GET /admin.html`
- Read `units/admin-settings/*`; preserve admin-only mutation behavior and follow the identity/data seam.
- Filter auth state in `cross_unit_state.yaml`; do not move secrets into browser code.
- Before DONE: report unauthorized/invalid-input tests and session/CSRF evidence.

### `http-service` — Express static/API process
- Read `units/http-service/*`; preserve all listed API wire contracts until the target endpoint adapter is tested.
- Use `migration_boundary.yaml` for rewrite scope, `shared_modules.yaml` for catalog/bootstrap, and `seams.yaml` before any source-data operation.
- Before DONE: report each rewritten contract, migration counts/checks, tests, and cutover/rollback evidence.

### `program-seed-cli` — `npm run seed`
- Read `units/program-seed-cli/*`; preserve canonical catalog contents and transaction/idempotency behavior.
- No remote migration or source export without the seam's explicit authorization gate.
- Before DONE: report staging-only seed verification and data preservation evidence.

### `role-assignment-cli` — `npm run set-role`
- Read `units/role-assignment-cli/*`; preserve supported roles while replacing Firebase claims only at the approved identity cutover.
- Filter `role-claim` from `cross_unit_state.yaml`.
- Before DONE: report least-privilege and role authorization tests.
