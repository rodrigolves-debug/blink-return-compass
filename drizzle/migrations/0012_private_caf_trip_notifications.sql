ALTER PUBLICATION supabase_realtime DROP TABLE public.receiving_caf_trips;
CREATE FUNCTION public.notify_receiving_caf_trip() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE member_id uuid;
BEGIN
 FOR member_id IN SELECT user_id FROM public.team_members LOOP
  PERFORM realtime.send('{}'::jsonb,'caf_changed','receiving-caf:'||member_id::text,true);
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER notify_receiving_caf_trip AFTER INSERT OR UPDATE OF finalized_at ON public.receiving_caf_trips FOR EACH ROW EXECUTE FUNCTION public.notify_receiving_caf_trip();
CREATE POLICY "team private CAF notifications" ON realtime.messages FOR SELECT TO authenticated USING(realtime.topic()='receiving-caf:'||auth.uid()::text AND public.is_team_member(auth.uid()));