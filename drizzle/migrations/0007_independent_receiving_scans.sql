CREATE TABLE public.receiving_scans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 carrier public.carrier NOT NULL,
 city text NOT NULL,
 code text NOT NULL,
 scanned_at timestamptz NOT NULL DEFAULT now(),
 scanned_by uuid NOT NULL DEFAULT auth.uid(),
 scanned_by_email text NOT NULL DEFAULT (auth.jwt()->>'email'),
 scanner_id uuid NOT NULL,
 CONSTRAINT receiving_city_allowed CHECK (city IN ('Antas','Canudos','Sítio','Novo Triunfo','Pedro Alexandre','Coronel','Jeremoabo') OR (carrier = 'total_express' AND city = 'Uauá')),
 CONSTRAINT receiving_code_valid CHECK (code = upper(regexp_replace(code, '\s', '', 'g')) AND length(code) BETWEEN 3 AND 60 AND code ~ '^[A-Z0-9-]+$' AND (carrier <> 'shopee' OR code LIKE 'BR%')),
 CONSTRAINT receiving_carrier_code_unique UNIQUE(carrier, code)
);
GRANT SELECT, INSERT ON public.receiving_scans TO authenticated;
GRANT ALL ON public.receiving_scans TO service_role;
ALTER TABLE public.receiving_scans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads receiving" ON public.receiving_scans FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
CREATE POLICY "team inserts receiving" ON public.receiving_scans FOR INSERT TO authenticated WITH CHECK (public.is_team_member(auth.uid()) AND scanned_by = auth.uid() AND scanned_by_email = (auth.jwt()->>'email'));
CREATE INDEX receiving_scanned_at_idx ON public.receiving_scans(scanned_at DESC, id);
CREATE INDEX receiving_carrier_city_time_idx ON public.receiving_scans(carrier, city, scanned_at DESC);
CREATE FUNCTION public.stamp_receiving_scan() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 NEW.scanned_at := clock_timestamp();
 RETURN NEW;
END;
$$;
CREATE TRIGGER stamp_receiving_scan BEFORE INSERT ON public.receiving_scans FOR EACH ROW EXECUTE FUNCTION public.stamp_receiving_scan();
ALTER PUBLICATION supabase_realtime ADD TABLE public.receiving_scans;
COMMENT ON COLUMN public.receiving_scans.scanned_by IS 'Authenticated user UUID; intentionally no foreign key to managed auth schema.';