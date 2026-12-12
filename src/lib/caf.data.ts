import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { cafDocumentSchema, cafLinkSchema, receivingCafColumns, type CafLink, type CafMatch } from "./caf";
import { normalizeCode } from "./returns";
import { cafSignal, type ScanSignal } from "./scan-signal";

export const cafTripsQuery = queryOptions({ queryKey: ["receiving", "caf-trips"], staleTime: 30000, queryFn: async () => {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("receiving_caf_trips").select("id,name,created_at,finalized_at").order("created_at", { ascending: false }).order("id").range(from, from + 999);
    if (error) throw error;
    rows.push(...data); if (data.length < 1000) break;
  }
  return rows;
} });
export const cafDetailQuery = (id: string) => queryOptions({ queryKey: ["receiving", "caf", id], enabled: !!id, staleTime: 30000, queryFn: async () => {
  const { data: trip, error } = await supabase.from("receiving_caf_trips").select("id,name,sources,finalized_at").eq("id", id).single();
  if (error) throw error;
  const matches: CafMatch[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await supabase.from("receiving_caf_matches").select("code,receiving_scans!inner(scanned_at,scanned_by_email,archived_at)").eq("trip_id", id).is("receiving_scans.archived_at", null).order("id").range(from, from + 999);
    if (e) throw e;
    for (const r of data) matches.push({ code: r.code, scanned_at: r.receiving_scans.scanned_at, scanned_by_email: r.receiving_scans.scanned_by_email });
    if (data.length < 1000) break;
  }
  return { ...trip, sources: cafDocumentSchema.shape.sources.parse(trip.sources), matches };
} });
export const cafScanResultSchema = z.object({ status: z.enum(["success", "invalid", "outside", "duplicate", "city", "closed"]), city: z.string().optional(), scan: z.object({ id: z.string(), code: z.string(), city: z.string(), scanned_at: z.string(), scanned_by_email: z.string(), in_trip: z.boolean().nullish() }).optional() });
export async function scanCaf(trip: string, code: string, city: string, scanner: string) {
  const { data, error } = await supabase.rpc("scan_receiving_caf", { p_trip: trip, p_code: code, p_city: city, p_scanner: scanner });
  if (error) throw error;
  return cafScanResultSchema.parse(data);
}
export async function submitCaf(trip: string, code: string, city: string, scanner: string, feedback: (signal: ScanSignal) => void, persist = scanCaf) {
  try { const result = await persist(trip, code, city, scanner); feedback(cafSignal(result.status)); return result; }
  catch (error) { feedback("error"); throw error; }
}
export async function fetchCafLinks(codes: readonly string[]): Promise<Map<string, CafLink>> {
  const unique = [...new Set(codes.map(normalizeCode).filter(Boolean))];
  const out = new Map<string, CafLink>();
  for (let i = 0; i < unique.length; i += 1000) {
    const { data, error } = await supabase.rpc("caf_awb_details", { p_codes: unique.slice(i, i + 1000) });
    if (error) throw error;
    for (const l of z.array(cafLinkSchema).parse(data ?? [])) out.set(l.awb, l);
  }
  return out;
}
export const cafLinkQuery = (code: string) => queryOptions({ queryKey: ["receiving", "caf-link", code], enabled: !!code, staleTime: 30000, queryFn: async () => (await fetchCafLinks([code])).get(normalizeCode(code)) ?? null });

/** Colunas CAF para exportar recebimentos; undefined quando não há AWB da Total nas linhas. */
export async function fetchReceivingCafColumns(rows: readonly { carrier: string; code: string }[]) {
  const codes = rows.filter((r) => r.carrier === "total_express").map((r) => r.code);
  return codes.length ? receivingCafColumns(await fetchCafLinks(codes)) : undefined;
}
