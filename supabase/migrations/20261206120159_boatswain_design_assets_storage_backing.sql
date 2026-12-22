ALTER TABLE public."DesignAsset" ALTER COLUMN "data" DROP NOT NULL;
ALTER TABLE public."DesignAsset" ADD COLUMN "storagePath" text;
CREATE UNIQUE INDEX "DesignAsset_storagePath_key" ON public."DesignAsset"("storagePath") WHERE "storagePath" IS NOT NULL;