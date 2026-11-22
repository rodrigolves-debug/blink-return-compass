CREATE TYPE public.pkg_stage AS ENUM ('na_base','enviado_soc','conferencia_legado');
ALTER TABLE public.packages
  ADD COLUMN stage public.pkg_stage NOT NULL DEFAULT 'na_base',
  ADD COLUMN received_at timestamptz,
  ADD COLUMN received_by_email text,
  ADD COLUMN sent_at timestamptz,
  ADD COLUMN sent_by_email text,
  ADD COLUMN shipment_id uuid REFERENCES public.return_batches(id);
UPDATE public.packages SET stage = 'conferencia_legado' WHERE status = 'devolvido';
UPDATE public.packages SET received_at = created_at, received_by_email = created_by_email WHERE status = 'pendente';
COMMENT ON COLUMN public.packages.status IS 'DEPRECATED: legacy, ambiguous; replaced by stage';
COMMENT ON COLUMN public.packages.returned_at IS 'DEPRECATED: legacy; replaced by sent_at';
COMMENT ON COLUMN public.packages.returned_by_email IS 'DEPRECATED: legacy; replaced by sent_by_email';
COMMENT ON COLUMN public.packages.batch_id IS 'DEPRECATED: legacy sheet link; replaced by shipment_id';
CREATE INDEX packages_stage_idx ON public.packages (carrier, stage, created_at DESC);

ALTER TABLE public.return_batches ADD COLUMN kind text NOT NULL DEFAULT 'envio_soc';
UPDATE public.return_batches SET kind = 'legado';

CREATE TABLE public.sheet_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name text NOT NULL,
  carrier public.carrier,
  total_rows integer NOT NULL DEFAULT 0,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.sheet_imports TO authenticated;
GRANT ALL ON public.sheet_imports TO service_role;
ALTER TABLE public.sheet_imports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads imports" ON public.sheet_imports FOR SELECT TO authenticated USING (true);
CREATE POLICY "team adds imports" ON public.sheet_imports FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

CREATE TABLE public.sheet_import_rows (
  id bigserial PRIMARY KEY,
  import_id uuid NOT NULL REFERENCES public.sheet_imports(id),
  row_number integer NOT NULL,
  code text,
  journey_type text,
  result text NOT NULL,
  detail text,
  package_id uuid,
  raw jsonb NOT NULL DEFAULT '{}'::jsonb
);
GRANT SELECT, INSERT ON public.sheet_import_rows TO authenticated;
GRANT USAGE ON SEQUENCE public.sheet_import_rows_id_seq TO authenticated;
GRANT ALL ON public.sheet_import_rows TO service_role;
ALTER TABLE public.sheet_import_rows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads import rows" ON public.sheet_import_rows FOR SELECT TO authenticated USING (true);
CREATE POLICY "team adds import rows" ON public.sheet_import_rows FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.sheet_imports i WHERE i.id = import_id AND i.created_by = auth.uid()));

CREATE TABLE public.pnr_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (char_length(code) BETWEEN 3 AND 60),
  carrier public.carrier NOT NULL,
  notes text,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
GRANT SELECT, INSERT, UPDATE ON public.pnr_items TO authenticated;
GRANT ALL ON public.pnr_items TO service_role;
ALTER TABLE public.pnr_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads pnr" ON public.pnr_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "team adds pnr" ON public.pnr_items FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "team updates pnr" ON public.pnr_items FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE public.pnr_events (
  id bigserial PRIMARY KEY,
  pnr_id uuid NOT NULL,
  action text NOT NULL,
  snapshot jsonb NOT NULL,
  actor uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.pnr_events TO authenticated;
GRANT ALL ON public.pnr_events TO service_role;
ALTER TABLE public.pnr_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads pnr events" ON public.pnr_events FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.log_pnr_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN NEW.updated_at := now(); END IF;
  INSERT INTO public.pnr_events (pnr_id, action, snapshot, actor) VALUES (NEW.id, lower(TG_OP), to_jsonb(NEW), auth.uid());
  RETURN NEW;
END $$;
CREATE TRIGGER pnr_log BEFORE INSERT OR UPDATE ON public.pnr_items FOR EACH ROW EXECUTE FUNCTION public.log_pnr_event();

ALTER PUBLICATION supabase_realtime ADD TABLE public.pnr_items;
ALTER PUBLICATION supabase_realtime ADD TABLE public.return_batches;