CREATE TABLE "DesignAsset" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL DEFAULT 'model/gltf-binary',
  "byteSize" INTEGER NOT NULL,
  "checksum" TEXT NOT NULL,
  "data" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DesignAsset_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DesignAsset_byteSize_check" CHECK ("byteSize" > 0 AND "byteSize" <= 15728640)
);

CREATE UNIQUE INDEX "DesignAsset_projectId_checksum_key" ON "DesignAsset"("projectId", "checksum");
CREATE INDEX "DesignAsset_projectId_createdAt_idx" ON "DesignAsset"("projectId", "createdAt");

ALTER TABLE "DesignAsset" ADD CONSTRAINT "DesignAsset_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "DesignProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
