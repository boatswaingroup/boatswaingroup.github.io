# Workforce and Academy implementation

## Included in the local full-stack application

The Node/Prisma API now includes persistent workforce and Academy records. Run `npm run dev` from the repository root after installing Docker Desktop/Engine and Node.js 22+.

### Workforce operations

- Staff-only directory reads with department, status and text filters.
- Administrator-only worker creation and status changes.
- Worker categories: employee, contractor and daily labourer.
- Departments: construction, farm, livestock, greenery, hotels, offices, feed mill, artisan and other.
- Site, job title, supervisor, optional birthday, and explicit email/WhatsApp opt-in fields.
- Administrator-created assignments with start/end validation.
- Staff timesheet submission linked to a worker and optional assignment.
- Administrator approval/rejection with a required reason.
- Maker-checker rule: the same staff account that submitted a timesheet cannot approve it.
- Worker audit events are append-only at the PostgreSQL layer.

Approved timesheets are payroll inputs only. They do not calculate statutory deductions, issue payslips or transfer money. Those functions require approved payroll policy, tax/pension configuration and a payment integration.

### Academy LMS

- Public published-course catalogue and lesson outline.
- Administrator course authoring and publish/archive workflow.
- Configurable two-month and six-month courses.
- Authenticated customer enrolment and private learning records.
- Lesson content, completion tracking, percentage progress and completion status.
- Repeated enrolment is idempotent; lesson completion is idempotent.
- Course credentials are labelled as course-completion records unless an awarding body and accreditation are independently verified.

## API routes

| Route | Access | Purpose |
|---|---|---|
| `GET /api/staff/workers` | Admin/Finance | Filtered worker directory |
| `POST /api/staff/workers` | Admin | Create worker |
| `PATCH /api/staff/workers/:workerId/status` | Admin | Change worker status |
| `GET /api/staff/workers/:workerId/audit` | Admin/Finance | Read append-only worker audit |
| `POST /api/staff/workers/:workerId/assignments` | Admin | Assign work |
| `GET /api/staff/assignments` | Admin/Finance | List assignments |
| `POST /api/staff/workers/:workerId/timesheets` | Admin/Finance | Submit hours |
| `GET /api/staff/timesheets` | Admin/Finance | Review queue |
| `PATCH /api/staff/timesheets/:timesheetId/review` | Admin | Approve/reject with maker-checker |
| `GET /api/academy/courses` | Public | Published course catalogue |
| `GET /api/academy/courses/:slug` | Public | Published course content |
| `GET /api/staff/academy/courses` | Admin/Finance | Course administration list |
| `POST /api/staff/academy/courses` | Admin | Create course and lessons |
| `PATCH /api/staff/academy/courses/:courseId/status` | Admin | Publish/archive course |
| `GET /api/me/academy/enrollments` | Customer | Private learning record |
| `POST /api/me/academy/enrollments` | Customer | Enrol in a published course |
| `POST /api/me/academy/enrollments/:enrollmentId/lessons/:lessonId/complete` | Customer | Record lesson completion |

## Deployment boundary

The workforce and LMS APIs are implemented in the local Node/Prisma backend, and cloud parity is now authored in `supabase/migrations/20261222110000_boatswain_workforce_academy.sql` plus `supabase/functions/boatswain-api/index.ts`. The cloud schema and Edge Function changes are in the development branch but have not been applied or deployed to the live Supabase project. The portals use the Node API on localhost and the Supabase Edge API on the public site; the public workflow will only become operational after the migration is applied and the updated Edge Function is deployed and tested. This work does not change Render.

## Required operational approvals

- Approve worker data collection, retention and access policy; do not upload identity or health documents into general worker notes.
- Confirm who may create workers, assign work, submit timesheets and review timesheets.
- Configure verified email/WhatsApp delivery and opt-in/quiet-hour policies before sending messages.
- Approve the course syllabus, instructors, assessment rules and any external accreditation/awarding institution before advertising formal qualifications.
