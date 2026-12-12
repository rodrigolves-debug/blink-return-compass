import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { receivingBounds, validateReceiving, type ReceivingFilters, type ReceivingScan } from "./receiving";
import { normalizeCode } from "./returns";
import type { ScanSignal } from "./scan-signal";

export const RECEIVING_COLUMNS = "id,carrier,city,code,scanned_at,scanned_by,scanned_by_email,scanner_id,in_trip";
export async function fetchReceiving(f: ReceivingFilters, all = false, signal?: AbortSignal) {
  const rows = new Map<string, ReceivingScan>();
  const { start, end } = receivingBounds(f);
  // Immutable rows plus a fixed read cutoff prevent concurrent inserts shifting export pages.
  const cutoff = all ? new Date(Math.min(new Date(end).getTime(), Date.now())).toISOString() : end;
  let total = 0;
  for (let from = 0; ; from += 1000) {
    let q = supabase.from("receiving_scans").select(RECEIVING_COLUMNS, { count: "exact" }).is("archived_at", null).lt("scanned_at", cutoff);
    if (start) q = q.gte("scanned_at", start);
    if (f.carrier !== "all") q = q.eq("carrier", f.carrier);
    if (f.city !== "all") q = q.eq("city", f.city);
    const term = normalizeCode(f.search ?? "").replace(/[%_\\]/g, "");
    if (term) q = q.ilike("code", `%${term}%`);
    q = q.order("scanned_at", { ascending: false }).order("id", { ascending: false }).range(from, from + (all ? 999 : 199));
    if (signal) q = q.abortSignal(signal);
    const { data, error, count } = await q;
    if (error) throw error;
    total = count ?? 0;
    for (const r of data ?? []) rows.set(r.id, r);
    if (!all || (data?.length ?? 0) < 1000) break;
  }
  return { rows: [...rows.values()], total };
}
export const receivingQuery = (f: ReceivingFilters, all = false) => queryOptions({ queryKey: ["receiving", all ? "report" : "feed", f], queryFn: ({ signal }) => fetchReceiving(f, all, signal), staleTime: 30_000 });
export type ScanInput = { carrier: ReceivingScan["carrier"]; city: string; code: string; scanner_id: string; scanned_by: string; scanned_by_email: string };
export async function persistReceiving(input: ScanInput): Promise<{ duplicate: boolean; row: ReceivingScan }> {
  const validation = validateReceiving(input.carrier, input.city, input.code);
  if (validation) throw new Error(validation);
  const code = normalizeCode(input.code);
  const { data, error } = await supabase.from("receiving_scans").insert({ ...input, code }).select(RECEIVING_COLUMNS).single();
  if (!error && data) return { duplicate: false, row: data };
  if (error?.code === "23505") {
    const prior = await supabase.from("receiving_scans").select(RECEIVING_COLUMNS).is("archived_at", null).eq("carrier", input.carrier).eq("code", code).single();
    if (prior.error) throw prior.error;
    return { duplicate: true, row: prior.data };
  }
  throw error ?? new Error("Recebimento não confirmado. Tente novamente.");
}

/** Sound is emitted exactly once, only after persistence or a known failure. */
export async function submitReceiving(input: ScanInput, feedback: (signal: ScanSignal) => void, persist = persistReceiving) {
  try {
    const result = await persist(input);
    feedback(result.duplicate ? "duplicate" : "ok");
    return result;
  } catch (error) {
    feedback("error");
    throw error;
  }
}