\set ON_ERROR_STOP on
DO $
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $test$;
CREATE SCHEMA IF NOT EXISTS private;
CREATE TABLE "Customer" (
  "id" TEXT PRIMARY KEY,
  "fullName" TEXT NOT NULL
);
\ir ../supabase/migrations/20261222110000_boatswain_workforce_academy.sql

INSERT INTO "Customer" ("id","fullName") VALUES
  ('admin-1','Boatswain Admin'),('learner-1','Academy Learner');
INSERT INTO "Worker" ("id","fullName","workerType","department","jobTitle","site","createdById","updatedAt")
VALUES ('worker-1','Test Farm Worker','DAILY_LABOURER','FARM','Field Assistant','Ibadan Farm','admin-1',CURRENT_TIMESTAMP);
INSERT INTO "WorkAssignment" ("id","workerId","title","site","startsAt","createdById","updatedAt")
VALUES ('assignment-1','worker-1','Prepare nursery beds','Ibadan Farm',CURRENT_TIMESTAMP,'admin-1',CURRENT_TIMESTAMP);
INSERT INTO "Timesheet" ("id","workerId","assignmentId","workDate","hours","workSummary","submittedByCustomerId","updatedAt")
VALUES ('timesheet-1','worker-1','assignment-1',CURRENT_DATE,7.5,'Prepared and watered nursery seedling beds.','admin-1',CURRENT_TIMESTAMP);
INSERT INTO "WorkerAuditEvent" ("id","workerId","actorId","action","details")
VALUES ('audit-1','worker-1','admin-1','WORKER_CREATED','{"department":"FARM"}'::jsonb);
INSERT INTO "AcademyCourse" ("id","slug","title","description","durationMonths","status","publishedAt","updatedAt")
VALUES ('course-2','farm-foundations','Farm Operations Foundations','A two-month practical course for farm operations and livestock care.',2,'PUBLISHED',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
       ('course-6','estate-management','Estate Management Practice','A six-month course covering estate operations and facilities management.',6,'PUBLISHED',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
INSERT INTO "AcademyLesson" ("id","courseId","title","content","sequence","updatedAt")
VALUES ('lesson-1','course-2','Farm safety','Understand protective equipment, hazard reporting and safe farm movement.',1,CURRENT_TIMESTAMP),
       ('lesson-2','course-2','Soil preparation','Learn soil preparation, seed selection, planting schedules and irrigation basics.',2,CURRENT_TIMESTAMP);
INSERT INTO "AcademyEnrollment" ("id","customerId","courseId","updatedAt")
VALUES ('enrolment-1','learner-1','course-2',CURRENT_TIMESTAMP);
INSERT INTO "AcademyLessonProgress" ("id","enrollmentId","lessonId")
VALUES ('progress-1','enrolment-1','lesson-1');

DO $$
BEGIN
  IF (SELECT COUNT(*) FROM "Worker" WHERE "department"='FARM') <> 1 THEN RAISE EXCEPTION 'Worker directory fixture missing'; END IF;
  IF (SELECT COUNT(*) FROM "Timesheet" WHERE "hours"=7.5 AND "status"='SUBMITTED') <> 1 THEN RAISE EXCEPTION 'Timesheet fixture missing'; END IF;
  IF (SELECT COUNT(*) FROM "AcademyCourse" WHERE "durationMonths" IN (2,6) AND "status"='PUBLISHED') <> 2 THEN RAISE EXCEPTION 'Two- and six-month courses not supported'; END IF;
  IF (SELECT COUNT(*) FROM "AcademyLessonProgress" WHERE "enrollmentId"='enrolment-1') <> 1 THEN RAISE EXCEPTION 'Lesson progress fixture missing'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='"Worker"'::regclass) THEN RAISE EXCEPTION 'Worker RLS must be enabled'; END IF;
  BEGIN
    UPDATE "WorkerAuditEvent" SET "action"='ALTERED' WHERE "id"='audit-1';
    RAISE EXCEPTION 'Worker audit mutation unexpectedly succeeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Worker audit events are append-only' THEN RAISE; END IF;
  END;
END $$;
