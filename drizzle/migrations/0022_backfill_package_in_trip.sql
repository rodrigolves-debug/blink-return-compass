ALTER TABLE public.packages DISABLE TRIGGER USER;
UPDATE public.packages p SET in_trip = true
WHERE p.carrier = 'total_express' AND p.in_trip IS NULL
  AND EXISTS (SELECT 1 FROM public.receiving_caf_trips t WHERE t.manifest @> jsonb_build_array(jsonb_build_object('awb', p.code)));
ALTER TABLE public.packages ENABLE TRIGGER USER;