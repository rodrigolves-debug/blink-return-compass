ALTER TABLE public.package_events ADD COLUMN actor_email text;
CREATE OR REPLACE FUNCTION public.log_package_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN NEW.updated_at := now(); END IF;
  INSERT INTO public.package_events(package_id, action, snapshot, actor, actor_email)
  VALUES (NEW.id, lower(TG_OP), to_jsonb(NEW), auth.uid(), auth.jwt()->>'email');
  RETURN NEW;
END $$;
COMMENT ON COLUMN public.package_events.actor_email IS 'Email of the authenticated actor at the time of the event; null for legacy events without recorded email.';