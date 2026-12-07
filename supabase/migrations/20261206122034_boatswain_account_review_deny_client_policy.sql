CREATE POLICY "No direct client access to customer account review audit"
ON public."CustomerAccountReview" FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);