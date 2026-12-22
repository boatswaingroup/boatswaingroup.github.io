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
| `GET /api/staff/workers` | Staff | Filtered worker directory |
| `POST /api/staff/workers` | Admin | Create worker |
| `PATCH /api/staff/workers/:workerId/status` | Admin | Change worker status |
| `GET /api/staff/workers/:workerId/audit` | Staff | Read append-only worker audit |
| `POST /api/staff/workers/:workerId/assignments` | Admin | Assign work |
| `GET /api/staff/assignments` | Staff | List assignments |
| `POST /api/staff/workers/:workerId/timesheets` | Staff | Submit hours |
| `GET /api/staff/timesheets` | Staff | Review queue |
| `PATCH /api/staff/timesheets/:timesheetId/review` | Admin | Approve/reject with maker-checker |
| `GET /api/academy/courses` | Public | Published course catalogue |
| `GET /api/academy/courses/:slug` | Public | Published course content |
| `GET /api/staff/academy/courses` | Staff | Course administration list |
| `POST /api/staff/academy/courses` | Admin | Create course and lessons |
| `PATCH /api/staff/academy/courses/:courseId/status` | Admin | Publish/archive course |
| `GET /api/me/academy/enrollments` | Customer | Private learning record |
| `POST /api/me/academy/enrollments` | Customer | Enrol in a published course |
| `POST /api/me/academy/enrollments/:enrollmentId/lessons/:lessonId/complete` | Customer | Record lesson completion |

## Deployment boundary

The new workforce and LMS APIs are currently implemented in the local Node/Prisma backend. The public GitHub Pages site is static and the currently deployed Supabase Edge Function does not yet expose these new routes or their corresponding Supabase tables/RLS policies. Therefore the two portal pages explicitly report that the service is not deployed when opened on the public site; they do not pretend local records are cloud records. Before production use, port these schemas, access policies, audit controls and endpoints to the approved Supabase backend (or deploy the Node API on an approved host and configure CORS/TLS). This work does not change Render.

## Required operational approvals

- Approve worker data collection, retention and access policy; do not upload identity or health documents into general worker notes.
- Confirm who may create workers, assign work, submit timesheets and review timesheets.
- Configure verified email/WhatsApp delivery and opt-in/quiet-hour policies before sending messages.
- Approve the course syllabus, instructors, assessment rules and any external accreditation/awarding institution before advertising formal qualifications.
