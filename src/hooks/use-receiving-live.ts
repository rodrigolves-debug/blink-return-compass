import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useReceivingLive() {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);
  const [recent, setRecent] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    let refresh: ReturnType<typeof setTimeout> | undefined;
    const expiry = new Map<string, ReturnType<typeof setTimeout>>();
    const invalidateReceiving = () => {
      if (!refresh) refresh = setTimeout(() => { refresh = undefined; void qc.invalidateQueries({ queryKey: ["receiving"] }); }, 250);
    };
    const channel = supabase.channel(`receiving-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "receiving_scans" }, ({ new: row }) => {
        const id: unknown = row["id"];
        if (typeof id === "string") {
          setRecent((ids) => new Set([...ids, id]));
          const oldTimer = expiry.get(id);
          if (oldTimer) clearTimeout(oldTimer);
          expiry.set(id, setTimeout(() => { setRecent((ids) => new Set([...ids].filter((v) => v !== id))); expiry.delete(id); }, 7000));
        }
        invalidateReceiving();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "receiving_scans" }, invalidateReceiving)
      .subscribe((status) => {
        setLive(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") void qc.invalidateQueries({ queryKey: ["receiving"] });
      });
    const onOnline = () => { void qc.invalidateQueries({ queryKey: ["receiving"] }); };
    window.addEventListener("online", onOnline);
    return () => { if (refresh) clearTimeout(refresh); for (const t of expiry.values()) clearTimeout(t); window.removeEventListener("online", onOnline); void supabase.removeChannel(channel); };
  }, [qc]);
  return { live, recent };
}