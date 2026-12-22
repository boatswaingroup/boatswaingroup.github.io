-- Persist customer actions in the 3D demonstration world without treating them as operational care records.
CREATE TABLE public."FarmWorldInteraction" (
  "id" text PRIMARY KEY,
  "customerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE CASCADE,
  "animalReference" text NOT NULL CHECK (length(trim("animalReference")) BETWEEN 3 AND 80),
  "animalType" text NOT NULL CHECK ("animalType" IN ('COW','CHICKEN','HORSE','FISH')),
  "actionType" text NOT NULL CHECK ("actionType" IN ('FEED','WATER','INSPECT','PET')),
  "worldArea" text NOT NULL DEFAULT 'FARM' CHECK ("worldArea" IN ('FARM','AQUACULTURE','LIVESTOCK')),
  "details" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "FarmWorldInteraction_customer_created_idx"
  ON public."FarmWorldInteraction"("customerId","createdAt" DESC);
CREATE INDEX "FarmWorldInteraction_animal_created_idx"
  ON public."FarmWorldInteraction"("animalReference","createdAt" DESC);

ALTER TABLE public."FarmWorldInteraction" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."FarmWorldInteraction" FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public."FarmWorldInteraction" TO service_role;

CREATE FUNCTION public.prevent_farm_world_interaction_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Farm world interaction history is append-only.';
END;
$$;
CREATE TRIGGER "FarmWorldInteraction_immutable"
BEFORE UPDATE OR DELETE ON public."FarmWorldInteraction"
FOR EACH ROW EXECUTE FUNCTION public.prevent_farm_world_interaction_mutation();
