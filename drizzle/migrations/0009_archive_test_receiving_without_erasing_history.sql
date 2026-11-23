ALTER TABLE public.receiving_scans ADD COLUMN archived_at timestamptz, ADD COLUMN archive_reason text;
COMMENT ON COLUMN public.receiving_scans.archived_at IS 'Administrative one-way archival; original scan payload remains immutable and readable by the team.';
CREATE FUNCTION public.guard_receiving_immutability() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Leituras devem ser preservadas no histórico'; END IF;
IF (to_jsonb(NEW)-ARRAY['archived_at','archive_reason']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['archived_at','archive_reason']) OR OLD.archived_at IS NOT NULL OR NEW.archived_at IS NULL OR nullif(trim(NEW.archive_reason),'') IS NULL THEN RAISE EXCEPTION 'Leitura imutável; somente arquivamento administrativo é permitido'; END IF;
RETURN NEW; END $$;
CREATE TRIGGER guard_receiving_immutability BEFORE UPDATE OR DELETE ON public.receiving_scans FOR EACH ROW EXECUTE FUNCTION public.guard_receiving_immutability();
CREATE UNIQUE INDEX receiving_active_carrier_code_unique ON public.receiving_scans(carrier,code) WHERE archived_at IS NULL;
ALTER TABLE public.receiving_scans DROP CONSTRAINT receiving_carrier_code_unique;
CREATE UNIQUE INDEX packages_active_unique_scan ON public.packages(carrier,code,category) WHERE archived_at IS NULL;
ALTER TABLE public.packages DROP CONSTRAINT packages_unique_scan;