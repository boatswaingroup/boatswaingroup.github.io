DROP INDEX public."DesignAsset_storagePath_key";
CREATE UNIQUE INDEX "DesignAsset_storagePath_key" ON public."DesignAsset"("storagePath");