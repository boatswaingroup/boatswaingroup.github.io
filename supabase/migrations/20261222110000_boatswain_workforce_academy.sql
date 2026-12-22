CREATE SCHEMA IF NOT EXISTS private;
CREATE TYPE public."WorkerType" AS ENUM ('EMPLOYEE','CONTRACTOR','DAILY_LABOURER');
CREATE TYPE public."WorkerDepartment" AS ENUM ('CONSTRUCTION','FARM','LIVESTOCK','GREENERY','HOTELS','OFFICES','FEED_MILL','ARTISAN','OTHER');
CREATE TYPE public."WorkerStatus" AS ENUM ('ACTIVE','INACTIVE','SUSPENDED','OFFBOARDED');
CREATE TYPE public."AssignmentStatus" AS ENUM ('PLANNED','ACTIVE','COMPLETED','CANCELLED');
CREATE TYPE public."TimesheetStatus" AS ENUM ('SUBMITTED','APPROVED','REJECTED');
CREATE TYPE public."AcademyCourseStatus" AS ENUM ('DRAFT','PUBLISHED','ARCHIVED');
CREATE TYPE public."AcademyEnrollmentStatus" AS ENUM ('ACTIVE','COMPLETED','WITHDRAWN');

CREATE TABLE public."Worker" (
  "id" TEXT PRIMARY KEY,
  "fullName" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "workerType" public."WorkerType" NOT NULL,
  "department" public."WorkerDepartment" NOT NULL,
  "jobTitle" TEXT NOT NULL,
  "site" TEXT NOT NULL,
  "supervisorName" TEXT,
  "birthday" DATE,
  "status" public."WorkerStatus" NOT NULL DEFAULT 'ACTIVE',
  "emailOptIn" BOOLEAN NOT NULL DEFAULT false,
  "whatsappOptIn" BOOLEAN NOT NULL DEFAULT false,
  "createdById" TEXT NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Worker_department_status_idx" ON public."Worker"("department","status");
CREATE INDEX "Worker_workerType_status_idx" ON public."Worker"("workerType","status");
CREATE INDEX "Worker_fullName_idx" ON public."Worker"("fullName");

CREATE TABLE public."WorkAssignment" (
  "id" TEXT PRIMARY KEY,
  "workerId" TEXT NOT NULL REFERENCES public."Worker"("id") ON DELETE RESTRICT,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "site" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3),
  "status" public."AssignmentStatus" NOT NULL DEFAULT 'PLANNED',
  "createdById" TEXT NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkAssignment_dates_check" CHECK ("endsAt" IS NULL OR "endsAt">="startsAt")
);
CREATE INDEX "WorkAssignment_workerId_startsAt_idx" ON public."WorkAssignment"("workerId","startsAt");
CREATE INDEX "WorkAssignment_status_startsAt_idx" ON public."WorkAssignment"("status","startsAt");

CREATE TABLE public."Timesheet" (
  "id" TEXT PRIMARY KEY,
  "workerId" TEXT NOT NULL REFERENCES public."Worker"("id") ON DELETE RESTRICT,
  "assignmentId" TEXT REFERENCES public."WorkAssignment"("id") ON DELETE SET NULL,
  "workDate" DATE NOT NULL,
  "hours" NUMERIC(5,2) NOT NULL CHECK ("hours">0 AND "hours"<=24),
  "workSummary" TEXT NOT NULL,
  "status" public."TimesheetStatus" NOT NULL DEFAULT 'SUBMITTED',
  "submittedByCustomerId" TEXT NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT,
  "reviewedByCustomerId" TEXT REFERENCES public."Customer"("id") ON DELETE RESTRICT,
  "reviewReason" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Timesheet_workerId_workDate_idx" ON public."Timesheet"("workerId","workDate");
CREATE INDEX "Timesheet_status_workDate_idx" ON public."Timesheet"("status","workDate");

CREATE TABLE public."WorkerAuditEvent" (
  "id" TEXT PRIMARY KEY,
  "workerId" TEXT NOT NULL REFERENCES public."Worker"("id") ON DELETE RESTRICT,
  "actorId" TEXT NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT,
  "action" TEXT NOT NULL,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WorkerAuditEvent_workerId_createdAt_idx" ON public."WorkerAuditEvent"("workerId","createdAt");

CREATE OR REPLACE FUNCTION private.prevent_worker_audit_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'Worker audit events are append-only';
END; $$;
REVOKE ALL ON FUNCTION private.prevent_worker_audit_mutation() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER worker_audit_immutable BEFORE UPDATE OR DELETE ON public."WorkerAuditEvent"
FOR EACH ROW EXECUTE FUNCTION private.prevent_worker_audit_mutation();

CREATE TABLE public."AcademyCourse" (
  "id" TEXT PRIMARY KEY,
  "slug" TEXT NOT NULL UNIQUE,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "durationMonths" INTEGER NOT NULL CHECK ("durationMonths" IN (2,6)),
  "credentialLabel" TEXT NOT NULL DEFAULT 'Certificate of completion',
  "accreditationNote" TEXT NOT NULL DEFAULT 'Non-accredited course unless separately verified and approved.',
  "status" public."AcademyCourseStatus" NOT NULL DEFAULT 'DRAFT',
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AcademyCourse_status_publishedAt_idx" ON public."AcademyCourse"("status","publishedAt");

CREATE TABLE public."AcademyLesson" (
  "id" TEXT PRIMARY KEY,
  "courseId" TEXT NOT NULL REFERENCES public."AcademyCourse"("id") ON DELETE CASCADE,
  "title" TEXT NOT NULL,
  "summary" TEXT NOT NULL DEFAULT '',
  "content" TEXT NOT NULL,
  "resourceUrl" TEXT,
  "sequence" INTEGER NOT NULL CHECK ("sequence">0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("courseId","sequence")
);
CREATE INDEX "AcademyLesson_courseId_sequence_idx" ON public."AcademyLesson"("courseId","sequence");

CREATE TABLE public."AcademyEnrollment" (
  "id" TEXT PRIMARY KEY,
  "customerId" TEXT NOT NULL REFERENCES public."Customer"("id") ON DELETE CASCADE,
  "courseId" TEXT NOT NULL REFERENCES public."AcademyCourse"("id") ON DELETE RESTRICT,
  "status" public."AcademyEnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
  "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("customerId","courseId")
);
CREATE INDEX "AcademyEnrollment_customerId_status_idx" ON public."AcademyEnrollment"("customerId","status");

CREATE TABLE public."AcademyLessonProgress" (
  "id" TEXT PRIMARY KEY,
  "enrollmentId" TEXT NOT NULL REFERENCES public."AcademyEnrollment"("id") ON DELETE CASCADE,
  "lessonId" TEXT NOT NULL REFERENCES public."AcademyLesson"("id") ON DELETE CASCADE,
  "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("enrollmentId","lessonId")
);
CREATE INDEX "AcademyLessonProgress_enrollmentId_completedAt_idx" ON public."AcademyLessonProgress"("enrollmentId","completedAt");

-- Service-role Edge API is the only intended writer/reader for staff records and
-- learning records. Direct browser access remains blocked by RLS.
ALTER TABLE public."Worker" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WorkAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Timesheet" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WorkerAuditEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AcademyCourse" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AcademyLesson" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AcademyEnrollment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AcademyLessonProgress" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public."Worker",public."WorkAssignment",public."Timesheet",public."WorkerAuditEvent",
  public."AcademyCourse",public."AcademyLesson",public."AcademyEnrollment",public."AcademyLessonProgress"
FROM anon,authenticated;
GRANT ALL ON public."Worker",public."WorkAssignment",public."Timesheet",public."WorkerAuditEvent",
  public."AcademyCourse",public."AcademyLesson",public."AcademyEnrollment",public."AcademyLessonProgress"
TO service_role;
