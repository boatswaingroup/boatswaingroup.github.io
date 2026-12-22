CREATE TYPE "WorkerType" AS ENUM ('EMPLOYEE', 'CONTRACTOR', 'DAILY_LABOURER');
CREATE TYPE "WorkerDepartment" AS ENUM ('CONSTRUCTION', 'FARM', 'LIVESTOCK', 'GREENERY', 'HOTELS', 'OFFICES', 'FEED_MILL', 'ARTISAN', 'OTHER');
CREATE TYPE "WorkerStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'OFFBOARDED');
CREATE TYPE "AssignmentStatus" AS ENUM ('PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED');
CREATE TYPE "TimesheetStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');
CREATE TYPE "AcademyCourseStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "AcademyEnrollmentStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'WITHDRAWN');

CREATE TABLE "Worker" (
  "id" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "workerType" "WorkerType" NOT NULL,
  "department" "WorkerDepartment" NOT NULL,
  "jobTitle" TEXT NOT NULL,
  "site" TEXT NOT NULL,
  "supervisorName" TEXT,
  "birthday" DATE,
  "status" "WorkerStatus" NOT NULL DEFAULT 'ACTIVE',
  "emailOptIn" BOOLEAN NOT NULL DEFAULT false,
  "whatsappOptIn" BOOLEAN NOT NULL DEFAULT false,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Worker_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Worker_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Worker_department_status_idx" ON "Worker"("department", "status");
CREATE INDEX "Worker_workerType_status_idx" ON "Worker"("workerType", "status");
CREATE INDEX "Worker_fullName_idx" ON "Worker"("fullName");

CREATE TABLE "WorkAssignment" (
  "id" TEXT NOT NULL,
  "workerId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "site" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3),
  "status" "AssignmentStatus" NOT NULL DEFAULT 'PLANNED',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WorkAssignment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WorkAssignment_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "WorkAssignment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "WorkAssignment_dates_check" CHECK ("endsAt" IS NULL OR "endsAt" >= "startsAt")
);
CREATE INDEX "WorkAssignment_workerId_startsAt_idx" ON "WorkAssignment"("workerId", "startsAt");
CREATE INDEX "WorkAssignment_status_startsAt_idx" ON "WorkAssignment"("status", "startsAt");

CREATE TABLE "Timesheet" (
  "id" TEXT NOT NULL,
  "workerId" TEXT NOT NULL,
  "assignmentId" TEXT,
  "workDate" DATE NOT NULL,
  "hours" DECIMAL(5,2) NOT NULL,
  "workSummary" TEXT NOT NULL,
  "status" "TimesheetStatus" NOT NULL DEFAULT 'SUBMITTED',
  "submittedByCustomerId" TEXT NOT NULL,
  "reviewedByCustomerId" TEXT,
  "reviewReason" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Timesheet_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Timesheet_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Timesheet_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "WorkAssignment"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Timesheet_submittedByCustomerId_fkey" FOREIGN KEY ("submittedByCustomerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Timesheet_reviewedByCustomerId_fkey" FOREIGN KEY ("reviewedByCustomerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Timesheet_hours_check" CHECK ("hours" > 0 AND "hours" <= 24)
);
CREATE INDEX "Timesheet_workerId_workDate_idx" ON "Timesheet"("workerId", "workDate");
CREATE INDEX "Timesheet_status_workDate_idx" ON "Timesheet"("status", "workDate");
CREATE INDEX "Timesheet_submittedByCustomerId_createdAt_idx" ON "Timesheet"("submittedByCustomerId", "createdAt");

CREATE TABLE "WorkerAuditEvent" (
  "id" TEXT NOT NULL,
  "workerId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkerAuditEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WorkerAuditEvent_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "WorkerAuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "WorkerAuditEvent_workerId_createdAt_idx" ON "WorkerAuditEvent"("workerId", "createdAt");
CREATE INDEX "WorkerAuditEvent_actorId_createdAt_idx" ON "WorkerAuditEvent"("actorId", "createdAt");

CREATE TABLE "AcademyCourse" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "durationMonths" INTEGER NOT NULL,
  "credentialLabel" TEXT NOT NULL DEFAULT 'Certificate of completion',
  "accreditationNote" TEXT NOT NULL DEFAULT 'Non-accredited course unless separately verified and approved.',
  "status" "AcademyCourseStatus" NOT NULL DEFAULT 'DRAFT',
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AcademyCourse_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AcademyCourse_duration_check" CHECK ("durationMonths" IN (2, 6))
);
CREATE UNIQUE INDEX "AcademyCourse_slug_key" ON "AcademyCourse"("slug");
CREATE INDEX "AcademyCourse_status_publishedAt_idx" ON "AcademyCourse"("status", "publishedAt");

CREATE TABLE "AcademyLesson" (
  "id" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "summary" TEXT NOT NULL DEFAULT '',
  "content" TEXT NOT NULL,
  "resourceUrl" TEXT,
  "sequence" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AcademyLesson_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AcademyLesson_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "AcademyCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AcademyLesson_sequence_check" CHECK ("sequence" > 0)
);
CREATE UNIQUE INDEX "AcademyLesson_courseId_sequence_key" ON "AcademyLesson"("courseId", "sequence");
CREATE INDEX "AcademyLesson_courseId_sequence_idx" ON "AcademyLesson"("courseId", "sequence");

CREATE TABLE "AcademyEnrollment" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "status" "AcademyEnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
  "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AcademyEnrollment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AcademyEnrollment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AcademyEnrollment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "AcademyCourse"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AcademyEnrollment_customerId_courseId_key" ON "AcademyEnrollment"("customerId", "courseId");
CREATE INDEX "AcademyEnrollment_customerId_status_idx" ON "AcademyEnrollment"("customerId", "status");

CREATE TABLE "AcademyLessonProgress" (
  "id" TEXT NOT NULL,
  "enrollmentId" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AcademyLessonProgress_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AcademyLessonProgress_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "AcademyEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AcademyLessonProgress_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "AcademyLesson"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AcademyLessonProgress_enrollmentId_lessonId_key" ON "AcademyLessonProgress"("enrollmentId", "lessonId");
CREATE INDEX "AcademyLessonProgress_enrollmentId_completedAt_idx" ON "AcademyLessonProgress"("enrollmentId", "completedAt");

CREATE FUNCTION prevent_worker_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Worker audit events are append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "WorkerAuditEvent_immutable"
BEFORE UPDATE OR DELETE ON "WorkerAuditEvent"
FOR EACH ROW EXECUTE FUNCTION prevent_worker_audit_mutation();
