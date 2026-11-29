CREATE FUNCTION public.validate_receiving_caf_trip() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE s jsonb; g record; expected jsonb;
BEGIN
 IF jsonb_typeof(NEW.sources)<>'array' OR jsonb_array_length(NEW.sources) NOT BETWEEN 1 AND 100 OR jsonb_typeof(NEW.originals)<>'array' OR jsonb_array_length(NEW.originals) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'CAFs e arquivos obrigatórios'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.sources) x WHERE jsonb_typeof(x->'items')<>'array' OR (x->>'page')::integer<1 OR (x->>'pages')::integer<1 OR (x->>'page')::integer>(x->>'pages')::integer) THEN RAISE EXCEPTION 'Páginas inválidas'; END IF;
 FOR g IN SELECT x->>'caf' caf, count(*) n,count(DISTINCT x->>'page') distinct_pages,min((x->>'pages')::integer) pages,max((x->>'pages')::integer) max_pages,min((x->>'total')::integer) total,max((x->>'total')::integer) max_total,count(DISTINCT x->>'city') cities,sum(jsonb_array_length(x->'items')) items FROM jsonb_array_elements(NEW.sources) x GROUP BY x->>'caf' LOOP
  IF g.n<>g.pages OR g.distinct_pages<>g.pages OR g.pages<>g.max_pages OR g.total<>g.max_total OR g.cities<>1 OR (g.total>0 AND g.items<>g.total) THEN RAISE EXCEPTION 'CAF %: páginas, cidade ou quantidade divergentes',g.caf; END IF;
 END LOOP;
 SELECT jsonb_agg(item || jsonb_build_object('caf',s->>'caf','city',s->>'city','awb',upper(regexp_replace(trim(item->>'awb'),'\s','','g')))) INTO expected FROM jsonb_array_elements(NEW.sources) s CROSS JOIN LATERAL jsonb_array_elements(s->'items') item;
 IF expected IS DISTINCT FROM NEW.manifest THEN RAISE EXCEPTION 'Manifesto divergente das CAFs revisadas'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_receiving_caf_trip BEFORE INSERT ON public.receiving_caf_trips FOR EACH ROW EXECUTE FUNCTION public.validate_receiving_caf_trip();
CREATE FUNCTION public.guard_receiving_caf_trip() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'CAFs devem ser preservadas'; END IF;
 IF (to_jsonb(NEW)-ARRAY['finalized_at','finalized_by']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['finalized_at','finalized_by']) OR OLD.finalized_at IS NOT NULL OR NEW.finalized_at IS NULL OR NEW.finalized_by IS NULL THEN RAISE EXCEPTION 'CAF imutável; somente finalização permitida'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_receiving_caf_trip BEFORE UPDATE OR DELETE ON public.receiving_caf_trips FOR EACH ROW EXECUTE FUNCTION public.guard_receiving_caf_trip();