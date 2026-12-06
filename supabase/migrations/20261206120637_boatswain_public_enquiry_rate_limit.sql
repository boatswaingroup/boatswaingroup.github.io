CREATE TABLE private.boatswain_enquiry_rate_limits (
  key_hash text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE private.boatswain_enquiry_rate_limits FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.consume_boatswain_enquiry_limit(p_key_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer;
BEGIN
  INSERT INTO private.boatswain_enquiry_rate_limits(key_hash,window_started_at,request_count,updated_at)
  VALUES(p_key_hash,now(),1,now())
  ON CONFLICT(key_hash) DO UPDATE SET
    request_count=CASE WHEN private.boatswain_enquiry_rate_limits.window_started_at<now()-interval '1 hour' THEN 1 ELSE private.boatswain_enquiry_rate_limits.request_count+1 END,
    window_started_at=CASE WHEN private.boatswain_enquiry_rate_limits.window_started_at<now()-interval '1 hour' THEN now() ELSE private.boatswain_enquiry_rate_limits.window_started_at END,
    updated_at=now()
  RETURNING request_count INTO v_count;
  RETURN v_count<=5;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_boatswain_enquiry_limit(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_boatswain_enquiry_limit(text) TO service_role;