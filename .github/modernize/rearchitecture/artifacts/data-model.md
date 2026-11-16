# Existing Data Model (Observed)

The current source accesses Firestore documents; this records observed fields without redesigning them. Remote production contents were not accessed.

| Collection/document | Observed fields and relationships |
|---|---|
| `academicPrograms/{slug}` | Canonical `programs.js` values include name, credential level/name and slug. Seeded/admin fields include description, admission requirements, duration, tuition fees, `isActive`, display order, update timestamp and actor. The ten canonical slugs are the application allowlist. |
| `admissionPeriods/{slug}` | Title, start date, status (`draft`, `open`, `closed`, `archived`), update timestamp and actor. Public API filters drafts; opening a period is limited to future dates. July 2026 is seeded as archived. |
| `siteSettings/social` | WhatsApp number/message/enabled/verified, Facebook URL/verified, social button/contact-link visibility, update timestamp and actor. Public serialization hides unverified destinations. |
| `academicCourses/{id}` | Present in unverified local worktree code: program slug, code, title, description, active flag, create/update timestamps and actor. No stable release or remote collection contents were verified. |
| `courseModules/{id}` | Present in unverified local worktree code: course ID, title, description, display order, active flag, create/update timestamps and actor. No stable release or remote collection contents were verified. |
| Firebase Authentication user | Role custom claim (`administrator`, `lecturer`, or `student`) is assigned by the local role script. The application source does not define a profile, enrolment or academic-history record. |

Observed access patterns: API handlers read/write Firestore documents; program seeding uses one Firestore transaction to preserve configured program values while seeding canonical names and archiving July 2026. Firestore rules deny direct client reads and writes. No relational constraints, indexes, or SQL transaction model exist in the source.

## Key Existing Entities

- **Academic program:** public catalogue entry and administrator-configured descriptive/admissions/fee fields.
- **Admission period:** intake display/status record with explicit historical-period protection.
- **Social settings:** administrator-managed public contact destinations and visibility.
- **Firebase identity:** external UID and role claim used for API authorization.
- **Course and module:** experimental local-only course structure; not a verified existing production model.
