CREATE TYPE public.carrier AS ENUM ('shopee','imile','total_express');
CREATE TYPE public.pkg_category AS ENUM ('avaria','duplicado','pudo','devolucao');
CREATE TYPE public.pkg_status AS ENUM ('pendente','devolvido');

CREATE TABLE public.return_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  carrier public.carrier NOT NULL,
  label text NOT NULL,
  package_count integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  carrier public.carrier NOT NULL,
  category public.pkg_category NOT NULL,
  status public.pkg_status NOT NULL DEFAULT 'pendente',
  district text,
  weight_kg numeric(10,3),
  notes text,
  batch_id uuid REFERENCES public.return_batches(id),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  returned_at timestamptz,
  returned_by_email text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT code_len CHECK (char_length(code) BETWEEN 3 AND 60),
  CONSTRAINT packages_unique_scan UNIQUE (carrier, code, category)
);
CREATE INDEX packages_carrier_idx ON public.packages (carrier, status, created_at DESC);
CREATE INDEX packages_code_idx ON public.packages (code);

-- Activity log: every change is recorded so no data is ever lost
CREATE TABLE public.package_events (
  id bigserial PRIMARY KEY,
  package_id uuid NOT NULL,
  action text NOT NULL,
  snapshot jsonb NOT NULL,
  actor uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.packages TO authenticated;
GRANT SELECT, INSERT ON public.return_batches TO authenticated;
GRANT SELECT ON public.package_events TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.package_events_id_seq TO authenticated;
GRANT ALL ON public.packages, public.return_batches, public.package_events TO service_role;

ALTER TABLE public.packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.package_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "team reads packages" ON public.packages FOR SELECT TO authenticated USING (true);
CREATE POLICY "team adds packages" ON public.packages FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "team updates packages" ON public.packages FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "team reads batches" ON public.return_batches FOR SELECT TO authenticated USING (true);
CREATE POLICY "team adds batches" ON public.return_batches FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "team reads events" ON public.package_events FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.log_package_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN NEW.updated_at := now(); END IF;
  INSERT INTO public.package_events (package_id, action, snapshot, actor)
  VALUES (NEW.id, lower(TG_OP), to_jsonb(NEW), auth.uid());
  RETURN NEW;
END $$;

CREATE TRIGGER packages_log BEFORE INSERT OR UPDATE ON public.packages
FOR EACH ROW EXECUTE FUNCTION public.log_package_event();