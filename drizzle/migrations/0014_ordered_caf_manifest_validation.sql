CREATE OR REPLACE FUNCTION public.validate_receiving_caf_trip() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE g record; expected jsonb;
BEGIN
 IF jsonb_typeof(NEW.sources)<>'array' OR jsonb_array_length(NEW.sources) NOT BETWEEN 1 AND 100 OR jsonb_typeof(NEW.originals)<>'array' OR jsonb_array_length(NEW.originals) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'CAFs e arquivos obrigatórios'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.sources) x WHERE jsonb_typeof(x->'items')<>'array' OR (x->>'page')::integer<1 OR (x->>'pages')::integer<1 OR (x->>'page')::integer>(x->>'pages')::integer) THEN RAISE EXCEPTION 'Páginas inválidas'; END IF;
 FOR g IN SELECT x->>'caf' caf,count(*) n,count(DISTINCT x->>'page') distinct_pages,min((x->>'pages')::integer) pages,max((x->>'pages')::integer) max_pages,min((x->>'total')::integer) total,max((x->>'total')::integer) max_total,count(DISTINCT x->>'city') cities,sum(jsonb_array_length(x->'items')) items FROM jsonb_array_elements(NEW.sources) x GROUP BY x->>'caf' LOOP
  IF g.n<>g.pages OR g.distinct_pages<>g.pages OR g.pages<>g.max_pages OR g.total<>g.max_total OR g.cities<>1 OR (g.total>0 AND g.items<>g.total) THEN RAISE EXCEPTION 'CAF %: páginas, cidade ou quantidade divergentes',g.caf; END IF;
 END LOOP;
 SELECT jsonb_agg(i.item || jsonb_build_object('caf',p.source->>'caf','city',p.source->>'city','awb',upper(regexp_replace(trim(i.item->>'awb'),'\s','','g'))) ORDER BY p.pos,i.pos) INTO expected FROM jsonb_array_elements(NEW.sources) WITH ORDINALITY p(source,pos) CROSS JOIN LATERAL jsonb_array_elements(p.source->'items') WITH ORDINALITY i(item,pos);
 IF expected IS DISTINCT FROM NEW.manifest THEN RAISE EXCEPTION 'Manifesto divergente das CAFs revisadas'; END IF;
 RETURN NEW;
END $$;