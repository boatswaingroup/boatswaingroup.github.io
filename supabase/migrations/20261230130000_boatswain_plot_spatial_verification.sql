-- Spatial placement is optional until a measured, approved parcel position exists.
-- Coordinates use the approved 150-acre project-local runtime frame:
-- X in [-500, 500] m and Z in [-303.514, 303.514] m.
ALTER TABLE "Plot"
  ADD COLUMN "worldX" DOUBLE PRECISION,
  ADD COLUMN "worldZ" DOUBLE PRECISION,
  ADD COLUMN "worldRotation" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN "spatialReference" TEXT,
  ADD COLUMN "spatialVerified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "spatialVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "spatialVerifiedBy" TEXT;

ALTER TABLE "Plot"
  ADD CONSTRAINT "Plot_worldX_bounds_check"
    CHECK ("worldX" IS NULL OR "worldX" BETWEEN -500.0 AND 500.0),
  ADD CONSTRAINT "Plot_worldZ_bounds_check"
    CHECK ("worldZ" IS NULL OR "worldZ" BETWEEN -303.514 AND 303.514),
  ADD CONSTRAINT "Plot_world_coordinates_pair_check"
    CHECK (("worldX" IS NULL) = ("worldZ" IS NULL)),
  ADD CONSTRAINT "Plot_world_rotation_check"
    CHECK ("worldRotation" BETWEEN -360.0 AND 360.0),
  ADD CONSTRAINT "Plot_spatial_reference_check"
    CHECK ("spatialReference" IS NULL OR length(btrim("spatialReference")) BETWEEN 3 AND 160),
  ADD CONSTRAINT "Plot_spatial_verified_requirements_check"
    CHECK (
      NOT "spatialVerified"
      OR (
        "worldX" IS NOT NULL
        AND "worldZ" IS NOT NULL
        AND "spatialReference" IS NOT NULL
        AND "spatialVerifiedAt" IS NOT NULL
        AND "spatialVerifiedBy" IS NOT NULL
      )
    );

ALTER TABLE "Plot"
  ADD CONSTRAINT "Plot_spatialVerifiedBy_fkey"
  FOREIGN KEY ("spatialVerifiedBy") REFERENCES "Customer"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Plot_estateId_spatialVerified_idx"
  ON "Plot"("estateId", "spatialVerified")
  WHERE "spatialVerified" = true;

COMMENT ON COLUMN "Plot"."worldX" IS 'Project-local X coordinate in metres; only use in the 3D world when spatialVerified is true.';
COMMENT ON COLUMN "Plot"."worldZ" IS 'Project-local Z coordinate in metres; only use in the 3D world when spatialVerified is true.';
COMMENT ON COLUMN "Plot"."spatialReference" IS 'Survey or approved spatial reference identifier supporting the plot position.';
COMMENT ON COLUMN "Plot"."spatialVerified" IS 'True only after an active administrator has reviewed the spatial reference and project-local coordinates.';
