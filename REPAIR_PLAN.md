# KPOU repair plan
Checkpoint: 53cb2b6. Working branch: repair/postgresql-full-stack.

1. Preserve existing records and design; extend schema additively.
2. Implement PostgreSQL-backed sessions, CSRF, authorization, password recovery.
3. Mount one same-origin API at /api with /api/v1 aliases and stable public DTOs.
4. Integrate programmes, admissions and immutable acceptance letters.
5. Add enrolment, course access, materials, progress and role-scoped announcements.
6. Preserve public UI; replace Firebase administration login and add portal pages.
7. Validate schema/client/build, run tests and actual DB verification.
8. Document exact outside-sandbox verification commands where connections are denied.

No production deployment or destructive migration is authorized by this plan.
