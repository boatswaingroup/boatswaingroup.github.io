CREATE TYPE "DesignProjectStatus" AS ENUM ('DRAFT', 'ARCHIVED');

CREATE TABLE "DesignProject" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "estateId" TEXT,
  "plotId" TEXT,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "status" "DesignProjectStatus" NOT NULL DEFAULT 'DRAFT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DesignProject_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DesignVersion" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "versionNumber" INTEGER NOT NULL,
  "document" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DesignVersion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DesignVersion_versionNumber_check" CHECK ("versionNumber" > 0)
);

CREATE TABLE "ConstructionEstimate" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "floorAreaSqm" DECIMAL(12,2) NOT NULL,
  "ratePerSqmKobo" BIGINT NOT NULL,
  "baseAmountKobo" BIGINT NOT NULL,
  "contingencyBasisPts" INTEGER NOT NULL DEFAULT 1000,
  "totalEstimateKobo" BIGINT NOT NULL,
  "assumptions" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConstructionEstimate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ConstructionEstimate_floorAreaSqm_check" CHECK ("floorAreaSqm" > 0),
  CONSTRAINT "ConstructionEstimate_ratePerSqmKobo_check" CHECK ("ratePerSqmKobo" >= 0),
  CONSTRAINT "ConstructionEstimate_contingencyBasisPts_check" CHECK ("contingencyBasisPts" BETWEEN 0 AND 10000),
  CONSTRAINT "ConstructionEstimate_totalEstimateKobo_check" CHECK ("totalEstimateKobo" >= "baseAmountKobo")
);

CREATE UNIQUE INDEX "DesignVersion_projectId_versionNumber_key" ON "DesignVersion"("projectId", "versionNumber");
CREATE INDEX "DesignVersion_projectId_createdAt_idx" ON "DesignVersion"("projectId", "createdAt");
CREATE INDEX "DesignProject_customerId_updatedAt_idx" ON "DesignProject"("customerId", "updatedAt");
CREATE INDEX "DesignProject_estateId_plotId_idx" ON "DesignProject"("estateId", "plotId");
CREATE INDEX "ConstructionEstimate_projectId_createdAt_idx" ON "ConstructionEstimate"("projectId", "createdAt");

ALTER TABLE "DesignProject" ADD CONSTRAINT "DesignProject_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DesignProject" ADD CONSTRAINT "DesignProject_estateId_fkey" FOREIGN KEY ("estateId") REFERENCES "Estate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DesignProject" ADD CONSTRAINT "DesignProject_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DesignVersion" ADD CONSTRAINT "DesignVersion_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "DesignProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConstructionEstimate" ADD CONSTRAINT "ConstructionEstimate_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "DesignProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
